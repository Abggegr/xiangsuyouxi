// ============================================================
// DramaDirector - 戏剧导演
// 职责：控制节奏（不指定胜负）、抑制重复、提升末段戏剧性
//       长时间平淡时提高高光权重、适度帮助落后方
// 严禁：强制某队获胜、修改已生成事件、暗中取消玩家成功
// ============================================================

import type { DramaState, DramaModifier, MatchState, BalanceConfig } from '../types';
import { RNG } from './RNG';

export class DramaDirector {
  private state: DramaState;
  private balance: BalanceConfig;
  private rng: RNG;

  constructor(balance: BalanceConfig, rng?: RNG) {
    this.balance = balance;
    this.rng = rng ?? new RNG(Date.now());
    this.state = this.createInitialState();
  }

  private createInitialState(): DramaState {
    return {
      boredomLevel: 0,
      lastHighlightTime: 0,
      recentGoalCount: 0,
      recentGoalWindowStart: 0,
      suppressionMap: new Map(),
      intensity: this.balance.dramaIntensity,
      modifiers: [],
    };
  }

  /**
   * 每帧更新戏剧导演状态
   * 检测平淡度、清理过期修正、管理进球冷却
   */
  update(matchState: MatchState, deltaMs: number): void {
    const now = matchState.timeMs;

    // 平淡度增长：自上次事件以来
    const timeSinceLastEvent = now - matchState.lastEventTime;
    if (timeSinceLastEvent > 5000) {
      this.state.boredomLevel = Math.min(1, this.state.boredomLevel + deltaMs / 15000);
    } else {
      this.state.boredomLevel = Math.max(0, this.state.boredomLevel - 0.2);
    }

    // 清理过期修正
    this.state.modifiers = this.state.modifiers.filter(m => {
      if (m.expiresAt === undefined) return true;
      return m.expiresAt > now;
    });

    // 进球冷却窗口管理
    if (now - this.state.recentGoalWindowStart > this.balance.postGoalCooldownMs) {
      this.state.recentGoalCount = 0;
      this.state.recentGoalWindowStart = now;
    }
  }

  /**
   * 计算对动作权重的修正
   * 返回修正列表，每个修正包含目标动作和修正值
   */
  getWeightModifiers(matchState: MatchState): DramaModifier[] {
    const mods: DramaModifier[] = [];
    const now = matchState.timeMs;

    // 1. 重复事件抑制
    for (const [eventType, suppressUntil] of this.state.suppressionMap) {
      if (now < suppressUntil) {
        mods.push({
          name: 'repeat_suppress',
          target: eventType,
          value: 0.3, // 降低到30%
          reason: `重复抑制: ${eventType}`,
          expiresAt: suppressUntil,
        });
      }
    }

    // 2. 平淡提升高光权重
    if (this.state.boredomLevel > 0.4) {
      const boost = 1 + this.state.boredomLevel * 0.8;
      mods.push({
        name: 'boredom_boost',
        target: 'shot',
        value: boost,
        reason: `平淡度提升射门权重 (${this.state.boredomLevel.toFixed(2)})`,
      });
      mods.push({
        name: 'boredom_boost',
        target: 'breakthrough',
        value: boost,
        reason: `平淡度提升突破权重`,
      });
      mods.push({
        name: 'boredom_boost',
        target: 'long_shot',
        value: boost * 1.2,
        reason: `平淡度大幅提升远射权重`,
      });
    }

    // 3. 末段戏剧性提升
    const remainSec = (matchState.durationMs - now) / 1000;
    if (remainSec <= this.balance.lateGameStartSec) {
      const lateBoost = 1 + (1 - remainSec / this.balance.lateGameStartSec) * 0.6;
      mods.push({
        name: 'late_game_boost',
        target: 'shot',
        value: lateBoost,
        reason: `末段射门加权 (${remainSec.toFixed(0)}s)`,
      });
      mods.push({
        name: 'late_game_boost',
        target: 'long_shot',
        value: lateBoost * 1.1,
        reason: `末段远射加权`,
      });
      mods.push({
        name: 'late_game_boost',
        target: 'breakthrough',
        value: lateBoost,
        reason: `末段突破加权`,
      });
      // 末段提升稀有事件概率
      mods.push({
        name: 'late_game_rare',
        target: '_rare_chance',
        value: lateBoost,
        reason: `末段稀有事件加权`,
      });
    }

    // 4. 落后方加成
    const losingSide = matchState.scoreHome < matchState.scoreAway ? 'home' :
                       matchState.scoreAway < matchState.scoreHome ? 'away' : null;
    if (losingSide) {
      const boost = 1 + this.balance.losingSideAggressionBonus;
      mods.push({
        name: 'losing_boost',
        target: '_losing_side',
        value: boost,
        reason: `落后方进攻加成 (${losingSide})`,
      });
    }

    // 5. 进球后冷却（降低短时间内再次进球概率）
    if (this.state.recentGoalCount >= 1) {
      mods.push({
        name: 'post_goal_cooldown',
        target: 'shot',
        value: 0.6,
        reason: `进球后冷却 (近期${this.state.recentGoalCount}球)`,
        expiresAt: this.state.recentGoalWindowStart + this.balance.postGoalCooldownMs,
      });
    }

    // 6. 戏剧强度模式
    if (this.state.intensity === 'chaos') {
      mods.push({
        name: 'chaos_mode',
        target: '_rare_chance',
        value: 1.8,
        reason: '混沌模式: 稀有事件概率翻倍',
      });
      mods.push({
        name: 'chaos_mode',
        target: '_chain_chance',
        value: 1.5,
        reason: '混沌模式: 连锁概率提升',
      });
    } else if (this.state.intensity === 'high') {
      mods.push({
        name: 'high_drama',
        target: '_rare_chance',
        value: 1.3,
        reason: '高戏剧模式',
      });
    }

    return mods;
  }

  /** 事件发生后，记录到抑制表中 */
  registerEvent(eventType: string, now: number): void {
    this.state.suppressionMap.set(eventType, now + this.balance.repeatSuppressionWindowMs);

    // 高光事件重置平淡度
    if (eventType.startsWith('rare_') || eventType === 'goal') {
      this.state.boredomLevel = 0;
      this.state.lastHighlightTime = now;
    }
  }

  /** 进球后调用 */
  registerGoal(now: number): void {
    if (now - this.state.recentGoalWindowStart > this.balance.postGoalCooldownMs) {
      this.state.recentGoalCount = 0;
      this.state.recentGoalWindowStart = now;
    }
    this.state.recentGoalCount++;
    this.state.boredomLevel = 0;
    this.state.lastHighlightTime = now;
  }

  /** 判断是否应该触发连锁事件 */
  shouldChain(matchState: MatchState, currentDepth: number): boolean {
    if (currentDepth >= this.balance.maxChainDepth) return false;
    let baseChance = this.balance.chainEventChance;

    // 混沌模式提升连锁
    if (this.state.intensity === 'chaos') baseChance *= 1.5;

    // 平淡时提升连锁（增加变化）
    if (this.state.boredomLevel > 0.5) baseChance *= 1.3;

    // 末段提升连锁
    const remainSec = (matchState.durationMs - matchState.timeMs) / 1000;
    if (remainSec <= this.balance.lateGameStartSec) baseChance *= 1.2;

    // 深度越深概率越低
    const depthMultiplier = Math.pow(0.65, currentDepth);

    return this.rng.chance(baseChance * depthMultiplier);
  }

  /** 获取稀有事件概率修正 */
  getRareChanceModifier(matchState: MatchState): number {
    const mods = this.getWeightModifiers(matchState);
    let multiplier = 1;
    for (const mod of mods) {
      if (mod.target === '_rare_chance') {
        multiplier *= mod.value;
      }
    }
    return multiplier;
  }

  /** 获取连锁概率修正 */
  getChainChanceModifier(matchState: MatchState): number {
    const mods = this.getWeightModifiers(matchState);
    let multiplier = 1;
    for (const mod of mods) {
      if (mod.target === '_chain_chance') {
        multiplier *= mod.value;
      }
    }
    return multiplier;
  }

  /** 获取对某动作的权重修正 */
  getActionWeightModifier(actionId: string, matchState: MatchState): number {
    const mods = this.getWeightModifiers(matchState);
    let multiplier = 1;
    for (const mod of mods) {
      if (mod.target === actionId) {
        multiplier *= mod.value;
      }
    }
    return multiplier;
  }

  /** 获取落后方修正 */
  getLosingSideModifier(matchState: MatchState): number {
    const mods = this.getWeightModifiers(matchState);
    let multiplier = 1;
    for (const mod of mods) {
      if (mod.target === '_losing_side') {
        multiplier *= mod.value;
      }
    }
    return multiplier;
  }

  /** 设置戏剧强度 */
  setIntensity(intensity: 'low' | 'normal' | 'high' | 'chaos'): void {
    this.state.intensity = intensity;
  }

  /** 获取当前状态 */
  getState(): DramaState {
    return this.state;
  }

  /** 重置 */
  reset(): void {
    this.state = this.createInitialState();
  }

  /** 获取 debug 信息 */
  getDebugInfo(): { boredom: number; intensity: string; recentGoals: number; modifiers: DramaModifier[] } {
    return {
      boredom: this.state.boredomLevel,
      intensity: this.state.intensity,
      recentGoals: this.state.recentGoalCount,
      modifiers: this.state.modifiers,
    };
  }
}
