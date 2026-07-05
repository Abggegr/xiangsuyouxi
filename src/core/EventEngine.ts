// ============================================================
// EventEngine - 事件引擎（戏剧性核心）
// 职责：生成候选动作 → 计算权重 → 抽取 → 防守响应 → 结果判定
//       → 连锁事件 → 稀有事件 → 输出标准化 MatchEvent
// 严禁：动画播放代码决定结果
// ============================================================

import type {
  MatchEvent, ActionConfig, MatchState, InputState, BalanceConfig,
  EventOutcome, DefenseResponse, PitchZone, Possession, PlayerConfig,
  RareEventConfig, Rarity,
} from '../types';
import { RNG } from './RNG';
import { ConfigLoader } from './ConfigLoader';
import { DramaDirector } from './DramaDirector';

export class EventEngine {
  private rng: RNG;
  private balance: BalanceConfig;
  private drama: DramaDirector;
  private config: ReturnType<typeof ConfigLoader.load>;
  // 稀有事件冷却追踪
  private rareCooldowns: Map<string, number> = new Map();
  private eventCounter = 0;
  // 稀有事件连击计数器
  private rareComboCount = 0;
  private lastRareTimeMs = -99999;

  constructor(rng: RNG, balance: BalanceConfig, drama: DramaDirector) {
    this.rng = rng;
    this.balance = balance;
    this.drama = drama;
    this.config = ConfigLoader.load();
  }

  /** 获取当前稀有事件连击数 */
  getRareCombo(): number {
    return this.rareComboCount;
  }

  /** 重置连击（比赛重开时） */
  resetCombo(): void {
    this.rareComboCount = 0;
    this.lastRareTimeMs = -99999;
  }

  /**
   * 生成一次完整行动（可能包含连锁事件）
   * 返回一个事件数组（主事件 + 连锁事件）
   */
  generateAction(
    matchState: MatchState,
    inputState: InputState,
    actingSide: Possession,
  ): MatchEvent[] {
    const events: MatchEvent[] = [];

    // loose 状态：生成争抢事件，胜方获得球权
    if (matchState.possession === 'loose' || actingSide === 'loose') {
      const scrambleEvent = this.generateScrambleEvent(matchState, inputState);
      events.push(scrambleEvent);
      return events;
    }

    this.generateChain(events, matchState, inputState, actingSide, 0);
    return events;
  }

  /**
   * 生成争抢事件（loose 状态）
   * 球在人群中，双方争抢，胜方获得球权
   */
  private generateScrambleEvent(matchState: MatchState, inputState: InputState): MatchEvent {
    // 争抢胜方：50/50 概率，但玩家方输入活跃时有优势
    const playerAdvantage = inputState.aRatio > 0.3 || inputState.bRatio > 0.3 ? 0.15 : 0;
    const homeWins = this.rng.chance(0.5 + playerAdvantage);
    const winner: Possession = homeWins ? 'home' : 'away';

    // 争抢可能有特殊结果
    const roll = this.rng.nextFloat();
    let outcome: EventOutcome = 'success';
    let commentaryKey = 'scramble_win';
    let fxPreset = 'fx_normal';
    let excitement: 1 | 2 | 3 | 4 | 5 = 2;
    let tags = ['scramble'];

    if (roll < 0.08) {
      // 稀有：争抢中凌空抽射
      outcome = homeWins ? 'goal' : 'missed';
      commentaryKey = 'scramble_volley';
      fxPreset = 'fx_goal';
      excitement = 5;
      tags = ['scramble', 'volley', 'rare'];
    } else if (roll < 0.15) {
      // 争抢中犯规
      outcome = 'foul';
      commentaryKey = 'scramble_foul';
      fxPreset = 'fx_key_chance';
      excitement = 3;
      tags = ['scramble', 'foul'];
    } else if (roll < 0.25) {
      // 争抢中球弹出界外
      outcome = 'out';
      commentaryKey = 'scramble_out';
      fxPreset = 'fx_normal';
      excitement = 1;
      tags = ['scramble', 'out'];
    }

    const actor = this.selectActor(
      { id: 'scramble', name: '争抢', category: 'defense', phases: [], allowedZones: [], baseWeight: 0, attackBias: 0, organizeBias: 0, pressureBias: 0, shapeBias: 0, successBase: 0.5, risk: 0.2, excitement: 2, followUps: [] },
      winner,
      matchState,
    );

    const event: MatchEvent = {
      id: `evt_${++this.eventCounter}_${Date.now()}`,
      timestampMs: matchState.timeMs,
      possession: winner,
      phase: matchState.phase,
      zoneFrom: matchState.zone,
      zoneTo: matchState.zone,
      actorId: actor.id,
      actionType: 'scramble',
      outcome,
      chainDepth: 0,
      rarity: excitement >= 4 ? 'epic' : 'common',
      excitement,
      tags,
      commentaryKey,
      fxPreset,
      isChain: false,
      isRare: excitement >= 4,
    };

    return event;
  }

  /**
   * 递归生成连锁事件
   */
  private generateChain(
    events: MatchEvent[],
    matchState: MatchState,
    inputState: InputState,
    actingSide: Possession,
    depth: number,
  ): void {
    if (depth >= this.balance.maxChainDepth) return;

    // 1. 获取候选动作池
    const candidates = this.getCandidateActions(matchState, actingSide);
    if (candidates.length === 0) return;

    // 2. 计算权重
    const weighted = candidates.map(action => {
      const weight = this.calculateActionWeight(action, matchState, inputState, actingSide, depth);
      return { action, weight: Math.max(0.1, weight) };
    });

    // 3. 加权抽取
    const picked = this.rng.weightedPick(weighted);
    const action = picked.action;

    // 4. 检查稀有事件
    const rareEvent = this.tryRareEvent(action, matchState, depth, actingSide);

    // 4.5 更新稀有事件连击计数
    if (rareEvent) {
      // 10 秒内连续触发稀有事件 → 连击+1
      if (matchState.timeMs - this.lastRareTimeMs < 2000) {
        this.rareComboCount++;
      } else {
        this.rareComboCount = 1;
      }
      this.lastRareTimeMs = matchState.timeMs;
    } else if (depth === 0) {
      // 非连锁的首个事件不是稀有事件 → 重置连击
      this.rareComboCount = 0;
    }

    // 5. 选择动作变体
    const style = action.styles ? this.rng.pick(action.styles) : undefined;

    // 6. 生成防守响应
    const defenseResponse = this.generateDefenseResponse(action, matchState, actingSide);

    // 7. 判定结果
    const outcome = this.determineOutcome(action, rareEvent, defenseResponse, matchState, inputState, actingSide);

    // 8. 计算区域变化
    const zoneTo = this.calculateZoneTo(matchState.zone, action, outcome, actingSide);

    // 9. 选择球员
    const actor = this.selectActor(action, actingSide, matchState);
    const defender = defenseResponse !== 'none' ? this.selectDefender(actingSide, matchState) : undefined;

    // 10. 构建事件
    const event: MatchEvent = {
      id: `evt_${++this.eventCounter}_${Date.now()}`,
      timestampMs: matchState.timeMs,
      possession: actingSide,
      phase: matchState.phase,
      zoneFrom: matchState.zone,
      zoneTo,
      actorId: actor.id,
      defenderId: defender?.id,
      actionType: action.id,
      actionStyle: style,
      defenseResponse,
      outcome,
      chainDepth: depth,
      rarity: rareEvent?.rarity ?? (action.excitement >= 4 ? 'uncommon' : 'common'),
      excitement: (rareEvent?.excitement ?? action.excitement) as 1 | 2 | 3 | 4 | 5,
      tags: rareEvent ? [...rareEvent.tags] : [action.category],
      commentaryKey: rareEvent?.commentaryKey ?? this.getCommentaryKey(action, outcome),
      fxPreset: rareEvent?.fxPreset ?? this.getFxPreset(action, outcome, defenseResponse),
      soundPreset: rareEvent?.soundPreset,
      isChain: depth > 0,
      isRare: !!rareEvent,
      rareEventId: rareEvent?.id,
      debug: {
        seed: this.rng.seed,
        rollValue: this.rng.nextFloat(),
        baseWeight: picked.weight,
        finalWeight: picked.weight,
        dramaModifier: this.drama.getActionWeightModifier(action.id, matchState),
        modifiers: [],
      },
    };

    // 稀有事件覆盖
    if (rareEvent) {
      event.tags = [...event.tags, ...rareEvent.tags];
      event.fxPreset = rareEvent.fxPreset;
      event.commentaryKey = rareEvent.commentaryKey;
      event.rarity = rareEvent.rarity;
      event.excitement = rareEvent.excitement;
      if (rareEvent.forceOutcome) {
        event.outcome = rareEvent.forceOutcome;
      }
    }

    events.push(event);

    // 注册到戏剧导演
    this.drama.registerEvent(event.actionType, matchState.timeMs);

    // 进球处理
    if (outcome === 'goal' || outcome === 'own_goal') {
      this.drama.registerGoal(matchState.timeMs);
    }

    // 11. 检查连锁
    const shouldChain = this.shouldChainAfter(event, matchState, depth);
    if (shouldChain && event.outcome !== 'goal' && event.outcome !== 'out') {
      // 连锁使用新的比赛状态（模拟状态推进）
      // 关键修复：球权转换时必须同步更新 chainState.possession
      const chainSide = outcome === 'turnover' || outcome === 'intercepted'
        ? (actingSide === 'home' ? 'away' : 'home')
        : actingSide;
      const chainState = {
        ...matchState,
        zone: zoneTo ?? matchState.zone,
        possession: chainSide as Possession,  // 同步球权
      };
      this.generateChain(events, chainState, inputState, chainSide, depth + 1);
    }
  }

  /** 获取候选动作 - 严格控球权约束 */
  private getCandidateActions(matchState: MatchState, side: Possession): ActionConfig[] {
    // loose 状态不生成常规动作（由特殊事件处理）
    if (matchState.possession === 'loose' || side === 'loose') {
      return [];
    }

    const isDefending = side !== matchState.possession;

    return this.config.actions.filter(action => {
      const isDefenseAction = action.category === 'defense';

      // 核心规则：
      // - 进攻动作（pass/shot/dribble）只有控球方能用
      // - 防守动作（tackle/interception等）只有非控球方能用
      if (isDefenseAction && !isDefending) return false;  // 控球方不能用防守动作
      if (!isDefenseAction && isDefending) return false;  // 非控球方不能用进攻动作

      // 防守动作不受阶段限制，但受区域限制
      if (isDefenseAction) {
        if (!action.allowedZones.includes(matchState.zone)) return false;
        return true;
      }

      // 进攻动作：阶段过滤
      if (!action.phases.includes(matchState.phase)) {
        // build_up 阶段也允许 attack 动作
        if (!(matchState.phase === 'build_up' && action.phases.includes('attack'))) {
          return false;
        }
      }
      // 区域过滤
      if (!action.allowedZones.includes(matchState.zone)) return false;
      // 控球权过滤（actions.json 中的 possessionRequired）
      if (action.possessionRequired && action.possessionRequired !== side) return false;

      return true;
    });
  }

  /** 计算动作权重 */
  private calculateActionWeight(
    action: ActionConfig,
    matchState: MatchState,
    inputState: InputState,
    side: Possession,
    depth: number,
  ): number {
    let weight = action.baseWeight;

    // 输入倾向影响（只对玩家方 home 生效）
    if (side === 'home') {
      const tendency = inputState.currentTendency;
      const isAttacking = action.category !== 'defense';

      if (isAttacking) {
        switch (tendency) {
          case 'impact':
            weight *= action.attackBias;
            // A 键多时额外提升射门权重
            if (action.category === 'shot') {
              weight *= 1 + inputState.aRatio * 0.8;
            }
            break;
          case 'organize':
            weight *= action.organizeBias;
            // B 键多时额外提升传球权重
            if (action.category === 'pass') {
              weight *= 1 + inputState.bRatio * 0.6;
            }
            break;
          case 'teamwork':
            weight *= (action.attackBias + action.organizeBias) * 0.6;
            break;
          case 'chaos':
            // 混乱模式：高风险动作权重提升
            weight *= 1 + action.risk * 0.8;
            break;
        }
      } else {
        switch (tendency) {
          case 'impact':
            weight *= action.pressureBias;
            break;
          case 'organize':
            weight *= action.shapeBias;
            break;
        }
      }

      // AB 交替奖励
      if (inputState.alternatingRate > 0.6 && action.category === 'pass') {
        weight *= this.balance.alternatingBonusMultiplier;
      }
    }

    // 戏剧导演修正
    weight *= this.drama.getActionWeightModifier(action.id, matchState);

    // 球员属性修正
    const actor = this.selectActor(action, side, matchState);
    if (actor) {
      weight *= this.getPlayerActionModifier(actor, action);
    }

    // 连锁深度衰减
    if (depth > 0) {
      weight *= Math.pow(0.7, depth);
    }

    return weight;
  }

  /** 球员属性对动作权重的影响 */
  private getPlayerActionModifier(player: PlayerConfig, action: ActionConfig): number {
    const attrs = player.attrs;
    let mod = 1;

    switch (action.category) {
      case 'pass':
        mod = 0.7 + (attrs.passing / 100) * 0.6;
        break;
      case 'dribble':
        mod = 0.7 + (attrs.dribble / 100) * 0.6;
        break;
      case 'shot':
        mod = 0.6 + (attrs.shooting / 100) * 0.8;
        break;
      case 'defense':
        mod = 0.7 + (attrs.defense / 100) * 0.6;
        break;
    }

    // 特性修正
    for (const traitId of player.traits) {
      const trait = this.config.traits.find(t => t.id === traitId);
      if (!trait) continue;
      for (const tmod of trait.modifiers) {
        if (tmod.target === 'action_weight' && (!tmod.actionId || tmod.actionId === action.id)) {
          mod *= tmod.value;
        }
      }
    }

    // 稳定性波动
    const stabilityFactor = 0.9 + (attrs.stability / 100) * 0.2;
    mod *= stabilityFactor;

    return mod;
  }

  /** 生成防守响应 */
  private generateDefenseResponse(
    action: ActionConfig,
    matchState: MatchState,
    actingSide: Possession,
  ): DefenseResponse {
    // 非进攻动作不需要防守响应
    if (action.category === 'defense') return 'none';

    // 射门类动作 → 门将响应（降低扑救触发率，让进球更多）
    if (action.category === 'shot') {
      const roll = this.rng.nextFloat();
      if (roll < 0.28) return 'keeper_save';
      if (roll < 0.38) return 'block';
      return 'stand';
    }

    // 传球/盘带 → 可能被拦截/抢断（降低拦截率，让进攻更流畅）
    if (action.category === 'pass' || action.category === 'dribble') {
      const roll = this.rng.nextFloat();
      if (roll < 0.14) return 'intercept';
      if (roll < 0.26) return 'tackle';
      if (roll < 0.36) return 'press';
      return 'stand';
    }

    return 'stand';
  }

  /** 判定结果 */
  private determineOutcome(
    action: ActionConfig,
    rareEvent: RareEventConfig | null,
    defense: DefenseResponse,
    matchState: MatchState,
    inputState: InputState,
    side: Possession,
  ): EventOutcome {
    // 稀有事件可能强制结果
    if (rareEvent?.forceOutcome) {
      return rareEvent.forceOutcome;
    }

    // 基础成功率
    let successRate = action.successBase;

    // 球员属性修正
    const actor = this.selectActor(action, side, matchState);
    if (actor) {
      successRate *= this.getPlayerSuccessModifier(actor, action);
    }

    // 输入倾向修正（玩家方）
    if (side === 'home') {
      // 风险倍率
      const riskMult = this.rng.chance(action.risk * inputState.aRatio * 0.5);
      if (riskMult && action.category !== 'defense') {
        successRate *= 0.85;
      }
      // 组织倾向提升传球成功率
      if (inputState.currentTendency === 'organize' && action.category === 'pass') {
        successRate *= 1.1;
      }
    }

    // 防守响应修正
    switch (defense) {
      case 'intercept':
        successRate *= 0.6;
        break;
      case 'tackle':
        successRate *= 0.55;
        break;
      case 'press':
        successRate *= 0.8;
        break;
      case 'block':
        successRate *= 0.5;
        break;
      case 'keeper_save':
        if (action.category === 'shot') successRate *= 0.45;
        break;
      case 'keeper_rush':
        successRate *= 0.5;
        break;
    }

    // 戏剧导演：末段和落后方修正
    if (side === this.getLosingSide(matchState)) {
      successRate *= 1.05;
    }

    // 稀有事件连击加成：每连击 +8% 成功率
    if (this.rareComboCount > 0) {
      const comboBonus = Math.min(this.rareComboCount * 0.08, 0.4);
      successRate += comboBonus;
      console.log('[EventEngine] 稀有连击加成:', this.rareComboCount, '+', comboBonus.toFixed(2), '成功率');
    }

    // 射门结果判定
    if (action.category === 'shot') {
      return this.rollShotOutcome(successRate, defense);
    }

    // 传球/盘带结果
    const roll = this.rng.nextFloat();
    if (roll < successRate) {
      return 'success';
    } else if (roll < successRate + action.risk * 0.5) {
      return defense === 'intercept' || defense === 'tackle' ? 'intercepted' : 'partial';
    } else if (roll < successRate + action.risk) {
      return 'turnover';
    } else {
      return defense === 'intercept' ? 'intercepted' : 'turnover';
    }
  }

  /** 射门结果判定 */
  private rollShotOutcome(baseSuccess: number, defense: DefenseResponse): EventOutcome {
    const roll = this.rng.nextFloat();

    // 进球
    if (roll < baseSuccess) {
      return 'goal';
    }
    // 被扑救
    if (defense === 'keeper_save' && roll < baseSuccess + this.balance.baseSaveChance) {
      return 'saved';
    }
    // 被封堵
    if (defense === 'block' && roll < baseSuccess + 0.15) {
      return 'blocked';
    }
    // 门柱
    if (roll < baseSuccess + this.balance.baseSaveChance + 0.06) {
      return 'post';
    }
    // 打偏
    if (roll < baseSuccess + this.balance.baseSaveChance + 0.2) {
      return 'missed';
    }
    // 默认打偏
    return 'missed';
  }

  /** 尝试触发稀有事件 */
  private tryRareEvent(
    action: ActionConfig,
    matchState: MatchState,
    depth: number,
    side: Possession,
  ): RareEventConfig | null {
    if (!action.rareEventId) return null;

    const rareEvent = this.config.rareEvents.find(e => e.id === action.rareEventId);
    if (!rareEvent) return null;

    // 冷却检查
    const cooldownUntil = this.rareCooldowns.get(rareEvent.id) ?? 0;
    if (matchState.timeMs < cooldownUntil) return null;

    // 连锁深度要求
    if (depth < rareEvent.minChainDepth) return null;

    // 补时绝杀只在末段触发
    if (rareEvent.id === 'rare_late_winner') {
      const remainSec = (matchState.durationMs - matchState.timeMs) / 1000;
      if (remainSec > 5) return null;
    }

    // 基础概率
    let chance = rareEvent.chance;

    // ===== 时间曲线：前5秒1.5x，5-25s线性，25-30s指数 =====
    const totalMs = matchState.durationMs;
    const elapsedMs = matchState.timeMs;
    const earlyBoostEndMs = 5000; // 前5秒高概率
    let timeMultiplier: number;

    if (elapsedMs < earlyBoostEndMs) {
      // 前5秒：固定 1.5x（高概率开局）
      timeMultiplier = 1.5;
    } else {
      // 5秒之后：原曲线等比缩放
      // 前 2/3（5-25s）：线性 0.6 → 1.2
      // 后 1/3（25-30s）：指数 1.2 → 3.5
      const remainingMs = totalMs - earlyBoostEndMs;
      const adjustedElapsed = elapsedMs - earlyBoostEndMs;
      const progress = Math.max(0, Math.min(1, adjustedElapsed / remainingMs));

      if (progress < 2 / 3) {
        // 线性上升：0.6 → 1.2
        timeMultiplier = 0.6 + (progress / (2 / 3)) * 0.6;
      } else {
        // 指数上升：1.2 → 3.5
        const expProgress = (progress - 2 / 3) / (1 / 3);
        timeMultiplier = 1.2 + Math.pow(expProgress, 2.5) * 2.3;
      }
    }
    chance *= timeMultiplier;

    // 戏剧导演修正
    chance *= this.drama.getRareChanceModifier(matchState);

    // 落后方提升
    if (side === this.getLosingSide(matchState)) {
      chance *= 1.2;
    }

    if (this.rng.chance(chance)) {
      // 设置冷却
      this.rareCooldowns.set(rareEvent.id, matchState.timeMs + rareEvent.cooldownMs);
      return rareEvent;
    }

    return null;
  }

  /** 是否应该在事件后连锁 */
  private shouldChainAfter(event: MatchEvent, matchState: MatchState, depth: number): boolean {
    if (depth >= this.balance.maxChainDepth) return false;
    if (event.outcome === 'goal') return false;

    // 特定结果更容易连锁
    let chainBonus = 1;
    if (event.outcome === 'post' || event.outcome === 'saved' || event.outcome === 'blocked') {
      chainBonus = 2.5; // 门柱/扑救/封堵后高概率连锁
    }
    if (event.outcome === 'deflected' || event.outcome === 'partial') {
      chainBonus = 2;
    }
    if (event.outcome === 'turnover' || event.outcome === 'intercepted') {
      chainBonus = 1.8; // 球权转换后可能连锁
    }

    let baseChance = this.balance.chainEventChance * chainBonus;
    baseChance *= this.drama.getChainChanceModifier(matchState);

    // 深度衰减
    baseChance *= Math.pow(0.6, depth);

    return this.rng.chance(baseChance);
  }

  /** 计算区域变化 */
  private calculateZoneTo(
    currentZone: PitchZone,
    action: ActionConfig,
    outcome: EventOutcome,
    side: Possession,
  ): PitchZone | undefined {
    const zones: PitchZone[] = ['own_box', 'own_half', 'midfield', 'opp_half', 'opp_box'];
    const idx = zones.indexOf(currentZone);

    if (outcome === 'turnover' || outcome === 'intercepted') {
      return currentZone; // 球权转换，区域不变
    }

    if (outcome === 'goal' || outcome === 'out' || outcome === 'offside') {
      return 'midfield'; // 回到中场
    }

    // 进攻方动作推进
    const isAttacker = action.category !== 'defense';
    if (!isAttacker) return currentZone;

    let delta = 0;
    switch (action.id) {
      case 'short_pass': delta = this.rng.chance(0.5) ? 1 : 0; break; // 短传可能推进
      case 'long_pass': delta = this.rng.chance(0.7) ? 2 : 1; break; // 长传大幅推进
      case 'through_ball': delta = 2; break; // 直塞直接推进 2 格
      case 'cross': delta = 1; break;
      case 'dribble': delta = this.rng.chance(0.6) ? 1 : 0; break; // 盘带更可能推进
      case 'breakthrough': delta = 2; break; // 突破直接推进 2 格
      case 'shot':
      case 'long_shot':
      case 'header':
      case 'volley':
        return currentZone; // 射门不改区域
      default: delta = 0;
    }

    if (outcome === 'partial' || outcome === 'deflected') delta = Math.max(0, delta - 1);

    // 进攻方向：主队从左往右（own→opp），客队从右往左（opp→own）
    const direction = side === 'home' ? 1 : -1;
    const newIdx = Math.max(0, Math.min(zones.length - 1, idx + delta * direction));
    return zones[newIdx];
  }

  /** 选择执行球员 */
  private selectActor(action: ActionConfig, side: Possession, matchState: MatchState): PlayerConfig {
    const teamId = side === 'home' ? 'home' : 'away';
    let players = this.config.players.filter(p => p.team === teamId);

    // 根据动作类型筛选位置
    switch (action.category) {
      case 'shot':
        players = players.filter(p => p.position === 'FWD' || p.position === 'MID');
        break;
      case 'defense':
      case 'pass':
        if (matchState.zone === 'own_box' || matchState.zone === 'own_half') {
          // 后场更可能是后卫
          const defenders = players.filter(p => p.position === 'DEF' || p.position === 'GK');
          if (defenders.length > 0 && this.rng.chance(0.6)) players = defenders;
        }
        break;
    }

    if (action.id === 'keeper_save' || action.id === 'keeper_rush') {
      const gk = players.find(p => p.position === 'GK');
      if (gk) return gk;
    }

    // 加权选择：相关属性越高越可能被选中
    const weighted = players.map(p => {
      let weight = 1;
      const attrs = p.attrs;
      switch (action.category) {
        case 'shot': weight = attrs.shooting / 50; break;
        case 'pass': weight = attrs.passing / 50; break;
        case 'dribble': weight = attrs.dribble / 50; break;
        case 'defense': weight = attrs.defense / 50; break;
      }
      return { player: p, weight: Math.max(0.2, weight) };
    });

    // 随机抽取（带权重）
    const totalWeight = weighted.reduce((s, w) => s + w.weight, 0);
    let roll = this.rng.nextFloat() * totalWeight;
    for (const w of weighted) {
      roll -= w.weight;
      if (roll <= 0) return w.player;
    }
    return weighted[0].player;
  }

  /** 选择防守球员 */
  private selectDefender(actingSide: Possession, matchState: MatchState): PlayerConfig | undefined {
    const defTeamId = actingSide === 'home' ? 'away' : 'home';
    const players = this.config.players.filter(p => p.team === defTeamId);
    // 后卫和门将更可能防守
    const defenders = players.filter(p => p.position === 'DEF' || p.position === 'GK');
    if (defenders.length > 0 && this.rng.chance(0.7)) {
      return this.rng.pick(defenders);
    }
    return this.rng.pick(players);
  }

  /** 球员成功率修正 */
  private getPlayerSuccessModifier(player: PlayerConfig, action: ActionConfig): number {
    const attrs = player.attrs;
    let mod = 1;

    switch (action.category) {
      case 'pass': mod = 0.8 + (attrs.passing / 100) * 0.4; break;
      case 'dribble': mod = 0.75 + (attrs.dribble / 100) * 0.5; break;
      case 'shot': mod = 0.7 + (attrs.shooting / 100) * 0.6; break;
      case 'defense': mod = 0.8 + (attrs.defense / 100) * 0.4; break;
    }

    // 特性修正
    for (const traitId of player.traits) {
      const trait = this.config.traits.find(t => t.id === traitId);
      if (!trait) continue;
      for (const tmod of trait.modifiers) {
        if (tmod.target === 'success_rate' && (!tmod.actionId || tmod.actionId === action.id)) {
          mod *= tmod.value;
        }
      }
    }

    return mod;
  }

  /** 获取解说文案 key */
  private getCommentaryKey(action: ActionConfig, outcome: EventOutcome): string {
    if (outcome === 'goal') return 'goal';
    if (outcome === 'own_goal') return 'own_goal';
    if (outcome === 'post') return 'post';
    if (outcome === 'saved') return 'saved';
    if (outcome === 'missed') return 'missed';
    if (outcome === 'intercepted') return 'intercepted';
    if (outcome === 'turnover') return 'turnover';
    if (outcome === 'blocked') return 'block';
    if (outcome === 'foul') return 'foul';
    if (outcome === 'offside') return 'offside';
    return action.id;
  }

  /** 获取 FX 预设 */
  private getFxPreset(action: ActionConfig, outcome: EventOutcome, defense: DefenseResponse): string {
    if (outcome === 'goal') return 'fx_goal';
    if (outcome === 'post') return 'fx_key_chance';
    if (outcome === 'saved') return 'fx_key_chance';
    if (action.excitement >= 4) return 'fx_key_chance';
    if (action.excitement >= 3) return 'fx_key_chance';
    if (outcome === 'missed' || outcome === 'turnover' || outcome === 'intercepted') return 'fx_fail';
    return 'fx_normal';
  }

  /** 获取落后方 */
  private getLosingSide(matchState: MatchState): Possession | null {
    if (matchState.scoreHome === matchState.scoreAway) return null;
    return matchState.scoreHome < matchState.scoreAway ? 'home' : 'away';
  }

  /** 重置冷却 */
  reset(): void {
    this.rareCooldowns.clear();
  }
}
