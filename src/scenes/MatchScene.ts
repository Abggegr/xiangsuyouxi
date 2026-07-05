// ============================================================
// MatchScene - 比赛主场景
// Phaser 渲染球场动态 + HTML overlay 渲染 HUD
// 连接所有核心系统：InputController、MatchEngine、EventEngine、
// DramaDirector、OpponentAI、SkillManager、Presenter、FXSystem、EntityManager
// ============================================================

import Phaser from 'phaser';
import { RNG } from '../core/RNG';
import { ConfigLoader } from '../core/ConfigLoader';
import { InputController } from '../core/InputController';
import { MatchEngine } from '../core/MatchEngine';
import { EventEngine } from '../core/EventEngine';
import { DramaDirector } from '../core/DramaDirector';
import { OpponentAI } from '../core/OpponentAI';
import { SkillManager } from '../core/SkillManager';
import { FXSystem } from '../presenter/FXSystem';
import { Presenter } from '../presenter/Presenter';
import { EntityManager } from '../presenter/EntityManager';
import { AudioManager } from '../audio/AudioManager';
import { uiOverlay, CloseUpData, ChainItem, RarityData } from '../ui/UIOverlayManager';
import type { MatchEvent, SettlementData, Possession, InputKey } from '../types';

export class MatchScene extends Phaser.Scene {
  // 核心系统
  private rng!: RNG;
  private balance = ConfigLoader.load().balance;
  private inputCtrl!: InputController;
  private matchEngine!: MatchEngine;
  private eventEngine!: EventEngine;
  private drama!: DramaDirector;
  private opponentAI!: OpponentAI;
  private skillMgr!: SkillManager;
  private fx!: FXSystem;
  private presenter!: Presenter;
  private entityManager!: EntityManager;

  // 球场元素（Phaser 渲染）
  private players: Phaser.GameObjects.Image[] = [];
  private ball!: Phaser.GameObjects.Image;

  // 状态
  private isProcessing = false;
  private lastTendency = 'balanced';
  private totalClicks = 0;
  private aClicks = 0;
  private bClicks = 0;
  private allHighlights: MatchEvent[] = [];
  private maxChainDepth = 0;
  private rareEventCount = 0;
  private seed = 0;
  private dramaIntensity: 'low' | 'normal' | 'high' | 'chaos' = 'high';
  private eventCount = 0;
  private currentChainEvents: MatchEvent[] = [];
  private _lastPossession: 'home' | 'away' | 'loose' = 'loose';
  private audio = AudioManager.getInstance();
  private bgmTense = false;  // 是否已切换到紧张 BGM
  private processingTimeout: number | null = null;  // 超时保护计时器
  private isEnded = false;  // 比赛是否已结束（防止 endMatch 重复调用）
  private eventTimeoutIds: number[] = [];  // 事件序列 setTimeout 的 id 列表

  // 事件处理器引用（用于清理）
  private onBtnAClick = () => this.handleInput('A');
  private onBtnBClick = () => this.handleInput('B');

  constructor() {
    super('MatchScene');
  }

  init(data: { dramaIntensity?: 'low' | 'normal' | 'high' | 'chaos' }): void {
    this.dramaIntensity = data.dramaIntensity ?? 'high';
    this.seed = Math.floor(Math.random() * 0xffffffff);
  }

  create(): void {
    // 重置状态（再来一局时复用同一实例，必须清空）
    this.players = [];
    this.allHighlights = [];
    this.currentChainEvents = [];
    this.totalClicks = 0;
    this.aClicks = 0;
    this.bClicks = 0;
    this.maxChainDepth = 0;
    this.rareEventCount = 0;
    this.eventCount = 0;
    this.isProcessing = false;
    this._lastPossession = 'loose';
    this.lastTendency = 'balanced';
    this.isEnded = false;
    this.clearProcessingTimeout();
    this.clearEventTimeouts();

    // 初始化核心系统
    this.rng = new RNG(this.seed);
    this.balance = ConfigLoader.load().balance;
    this.inputCtrl = new InputController(this.balance);
    this.matchEngine = new MatchEngine(this.balance, this.rng);
    this.drama = new DramaDirector(this.balance, this.rng);
    this.drama.setIntensity(this.dramaIntensity);
    this.opponentAI = new OpponentAI(this.rng, this.balance, 'balanced');
    this.skillMgr = new SkillManager(this.balance);
    this.eventEngine = new EventEngine(this.rng, this.balance, this.drama);

    this.fx = new FXSystem(this, this.balance.fxIntensity, this.balance.shakeIntensity);
    this.presenter = new Presenter(this.fx, this.rng, {
      onScoreUpdate: (h, a) => uiOverlay.updateScore(h, a),
      onPossessionChange: (p) => uiOverlay.updatePossession(p as 'home' | 'away' | 'loose'),
      onCommentary: (text, tone) => this.showCommentary(text, tone),
      onChargeUpdate: () => {},
      onSkillTriggered: (name) => uiOverlay.showSkillPopup(name),
      onHighlight: (evt) => this.allHighlights.push(evt),
      onTimeUpdate: () => {},
      onTendencyChange: (t) => uiOverlay.updateTendency(t),
    });

    // 加载比赛页 HTML overlay
    uiOverlay.loadScreen('match');
    this.setupMatchOverlay();

    // 绑定 A/B 按钮点击
    uiOverlay.on('click:arcade-btn-a', this.onBtnAClick);
    uiOverlay.on('click:arcade-btn-b', this.onBtnBClick);

    // 球场渲染（Phaser 层）
    this.drawPitch();
    this.createPlayers();
    this.createBall();

    // 实体管理器
    const initState = this.matchEngine.getState();
    this.entityManager = new EntityManager(
      this, this.players, this.ball, this.rng, initState.zone, initState.possession,
    );

    this.setupInput();

    this.matchEngine.setCallbacks({
      onChargeFull: (side) => this.handleChargeFull(side),
    });

    this.matchEngine.start();
    this.showCommentary('比赛开始！快速点击 A/B 加速行动条', 'hype');

    // 显示比赛开始操作提示（3秒后自动消失）
    uiOverlay.showMatchStartHint();

    // 音频：比赛开始哨声 + BGM
    this.audio.playSfx('sfx_match_start');
    this.audio.playBGM('match', 0.8);
    this.bgmTense = false;
  }

  /** 配置比赛 overlay：隐藏 HTML 球场元素（Phaser 渲染球场） */
  private setupMatchOverlay(): void {
    // 隐藏 HTML player/ball/trail 元素（Phaser 渲染这些）
    uiOverlay.querySelectorAll('.player, #ball, .ball-trail, .dust-container, .carrier-ball-indicator').forEach((el) => {
      (el as HTMLElement).style.display = 'none';
    });
    // pitch-area 透明（让 Phaser 球场可见）
    const pitchArea = uiOverlay.querySelectorAll('#pitch-area');
    pitchArea.forEach((el) => {
      (el as HTMLElement).style.background = 'transparent';
    });
    const pitch = uiOverlay.querySelectorAll('#pitch');
    pitch.forEach((el) => {
      (el as HTMLElement).style.background = 'transparent';
      (el as HTMLElement).style.border = 'none';
    });
    // 隐藏球场标线（Phaser 绘制）
    uiOverlay.querySelectorAll('.pitch-ad-strip, .pitch-center-line, .pitch-center-circle, .pitch-center-dot, .penalty-area-left, .penalty-area-right, .goal-area-left, .goal-area-right, .penalty-arc-left, .penalty-arc-right').forEach((el) => {
      (el as HTMLElement).style.display = 'none';
    });
    // 初始隐藏覆盖层
    uiOverlay.querySelectorAll('.close-up-overlay, .pitch-dim-overlay, .chain-event-panel, #rarity-overlay, #skill-popup, .candidate-roulette').forEach((el) => {
      (el as HTMLElement).classList.add('hidden');
    });
  }

  // ==================== 场景绘制 ====================

  private drawPitch(): void {
    const pitchW = this.scale.width;
    const pitchH = 360;
    const pitchY = 80;
    this.add.tileSprite(0, pitchY, pitchW, pitchH, 'grass').setOrigin(0, 0);
    const g = this.add.graphics();
    g.lineStyle(2, 0xffffff, 0.6);
    g.strokeRect(20, pitchY + 10, pitchW - 40, pitchH - 20);
    g.beginPath();
    g.moveTo(pitchW / 2, pitchY + 10);
    g.lineTo(pitchW / 2, pitchY + pitchH - 10);
    g.strokePath();
    g.strokeCircle(pitchW / 2, pitchY + pitchH / 2, 50);
    g.strokeRect(20, pitchY + 80, 80, pitchH - 160);
    g.strokeRect(pitchW - 100, pitchY + 80, 80, pitchH - 160);
  }

  private createPlayers(): void {
    const pitchY = 80;
    const pitchH = 360;
    const pitchW = this.scale.width;
    const homePos = [
      { x: 80, y: pitchY + pitchH / 2 }, { x: 180, y: pitchY + 100 },
      { x: 180, y: pitchY + 260 }, { x: 320, y: pitchY + 140 },
      { x: 320, y: pitchY + 220 }, { x: 420, y: pitchY + 120 },
      { x: 420, y: pitchY + 240 },
    ];
    const awayPos = homePos.map((p) => ({ x: pitchW - p.x, y: p.y }));
    [...homePos, ...awayPos].forEach((pos) => {
      const tex = pos.x < pitchW / 2 ? 'player_home' : 'player_away';
      const player = this.add.image(pos.x, pos.y, tex).setScale(2.0);
      this.players.push(player);
    });
  }

  /** 持球者纹理切换（光环由 EntityManager 处理） */
  private updateCarrier(possession: 'home' | 'away' | 'loose'): void {
    // 持球者索引：home=5, away=12（与 EntityManager.calcCarrierIndex 一致）
    const carrierIdx = possession === 'home' ? 5 : possession === 'away' ? 12 : -1;
    this.players.forEach((player, i) => {
      const isHome = i < 7;
      const baseTex = isHome ? 'player_home' : 'player_away';
      const carrierTex = isHome ? 'player_home_carrier' : 'player_away_carrier';
      if (i === carrierIdx) {
        player.setTexture(carrierTex).setScale(2.0);
      } else {
        player.setTexture(baseTex).setScale(2.0);
      }
    });
  }

  private createBall(): void {
    this.ball = this.add.image(400, 260, 'ball').setScale(2.0).setDepth(5);
  }

  // ==================== 输入处理 ====================

  private setupInput(): void {
    this.input.keyboard?.on('keydown-A', () => this.handleInput('A'));
    this.input.keyboard?.on('keydown-B', () => this.handleInput('B'));
    this.input.keyboard?.on('keydown-J', () => this.handleInput('A'));
    this.input.keyboard?.on('keydown-K', () => this.handleInput('B'));
  }

  private handleInput(key: InputKey): void {
    if (this.matchEngine.isFinished() || this.isProcessing) return;
    const now = this.matchEngine.getState().timeMs;
    this.inputCtrl.recordInput(key, now);
    this.totalClicks++;
    if (key === 'A') this.aClicks++; else this.bClicks++;

    // 键盘输入时同步触发按钮 pressed 动画
    const btnId = key === 'A' ? 'arcade-btn-a' : 'arcade-btn-b';
    const btn = uiOverlay.getElement(btnId);
    if (btn) {
      btn.classList.add('pressed');
      setTimeout(() => btn.classList.remove('pressed'), 120);
    }

    const chargeBoost = this.balance.playerChargePerPress * this.skillMgr.getChargeSpeedModifier();
    this.matchEngine.addPlayerCharge(chargeBoost);
    this.presenter.playClickFeedback(key);

    const inputState = this.inputCtrl.getState(now);
    if (inputState.currentTendency !== this.lastTendency) {
      this.lastTendency = inputState.currentTendency;
      this.presenter.playTendencyChange(inputState.currentTendency);
    }

    const matchState = this.matchEngine.getState();
    const newSkills = this.skillMgr.update(matchState, inputState);
    for (const skill of newSkills) {
      this.presenter.playSkillTrigger(skill.name, skill.commentaryKey);
    }
  }

  // ==================== 行动条蓄满处理 ====================

  private handleChargeFull(side: Possession): void {
    if (this.isProcessing) return;
    this.isProcessing = true;

    // 超时保护：5 秒后强制解除 isProcessing
    this.resetProcessingTimeout(2000);

    const actingSide = side;
    console.log('[Charge]', actingSide, '行动条满', '控球:', this.matchEngine.getState().possession);
    this.presenter.playChargeFull(actingSide === 'loose' ? 'home' : actingSide);

    // 行动条 burst + 候选闪现（仅我方）
    if (actingSide === 'home' || actingSide === 'loose') {
      uiOverlay.showActionBarBurst();
      const matchStateBefore = this.matchEngine.getState();
      const isDefending = matchStateBefore.possession === 'away';
      const isLoose = matchStateBefore.possession === 'loose';
      if (isLoose) {
        // 争抢转盘
        const candidates = ['争抢', '抢断', '拦截', '凌空'];
        const selected = this.rng.rangeInt(0, Math.min(4, candidates.length) - 1);
        uiOverlay.showCandidateRoulette(candidates, selected, 'defense');
      } else if (isDefending) {
        // 防守转盘
        const candidates = ['抢断', '拦截', '封堵', '解围'];
        const selected = this.rng.rangeInt(0, Math.min(4, candidates.length) - 1);
        uiOverlay.showCandidateRoulette(candidates, selected, 'defense');
      } else {
        // 进攻转盘
        const candidates = ['直塞', '远射', '盘带', '突破'];
        const selected = this.rng.rangeInt(0, Math.min(4, candidates.length) - 1);
        uiOverlay.showCandidateRoulette(candidates, selected, 'attack');
      }
    }

    const matchState = this.matchEngine.getState();
    const inputState = this.inputCtrl.getState(matchState.timeMs);
    const events = this.eventEngine.generateAction(matchState, inputState, actingSide);
    console.log('[Events]', events.length, '个事件生成', events.map((e) => `${e.actionType}→${e.outcome}`));
    this.currentChainEvents = [];
    // 争抢事件后，实际执行方由 event.possession 决定
    const processSide: 'home' | 'away' = events.length > 0 && events[0].possession !== 'loose'
      ? events[0].possession as 'home' | 'away'
      : (actingSide === 'loose' ? 'home' : actingSide);
    this.processEventSequence(events, 0, processSide);
  }

  // ==================== 事件序列处理 ====================

  private processEventSequence(events: MatchEvent[], index: number, side: 'home' | 'away'): void {
    if (index >= events.length) {
      this.finalizeAction(side);
      return;
    }
    const event = events[index];
    const delay = index === 0 ? 50 : 100 + event.chainDepth * 40;

    // 使用 window.setTimeout 替代 this.time.delayedCall，避免场景暂停时回调丢失
    const timeoutId = window.setTimeout(() => {
      // 从数组移除已执行的 id
      const idx = this.eventTimeoutIds.indexOf(timeoutId);
      if (idx >= 0) this.eventTimeoutIds.splice(idx, 1);

      // 检查场景是否还活着
      if (!this.scene.isActive() || this.matchEngine.isFinished()) {
        this.isProcessing = false;
        return;
      }

      console.log('[Event]', event.actionType, '→', event.outcome, '深度:', event.chainDepth, '稀有:', event.rarity);
      this.eventCount++;

      // 每个事件步骤重置超时保护（2 秒）
      this.resetProcessingTimeout(2000);

      // 1. 播放事件特效和文案
      this.presenter.playEvent(event);

      // 2. 连锁事件处理
      if (event.isChain) {
        this.currentChainEvents.push(event);
        this.maxChainDepth = Math.max(this.maxChainDepth, event.chainDepth + 1);
        const chainItems: ChainItem[] = this.currentChainEvents.map((e, i) => {
          const isLast = i === this.currentChainEvents.length - 1;
          let state: 'completed' | 'critical' | 'current' = isLast ? 'current' : 'completed';
          let icon = '✓';
          if (e.tags.includes('post') || e.tags.includes('save') || e.outcome === 'post') {
            state = isLast ? 'current' : 'critical';
            icon = '✱';
          }
          if (isLast) icon = '▶';
          return { icon, text: `${this.getActionLabel(e.actionType)}!`, state };
        });
        uiOverlay.showChainPanel(event.chainDepth + 1, chainItems);
      } else {
        this.currentChainEvents = [event];
        uiOverlay.hideChainPanel();
      }
      if (event.isRare) this.rareEventCount++;

      // 2.5 稀有事件连击动画
      if (event.isRare) {
        const combo = this.eventEngine.getRareCombo();
        if (combo >= 2) {
          this.presenter.playRareCombo(combo);
        }
      }

      // 3. 稀有事件全屏覆盖层
      if ((event.rarity === 'epic' || event.rarity === 'legendary') && event.excitement >= 5) {
        const rarityData: RarityData = {
          label: event.rarity === 'legendary' ? '传说事件' : '史诗事件',
          name: this.getEventDisplayName(event),
          subtitle: this.getEventSubtitle(event),
          rarity: event.rarity as 'epic' | 'legendary',
        };
        uiOverlay.showRarityOverlay(rarityData);
      }

      // 4. 特写覆盖层（高光事件，仅我方触发）
      const shouldShowCloseUp = (event.rarity === 'epic' || event.rarity === 'legendary' || event.excitement >= 4) && side === 'home';

      // 安全执行动画的包装器：确保回调一定会被调用
      const safeAnimate = (animCallback: () => void) => {
        let called = false;
        const safeCb = () => {
          if (called) return;
          called = true;
          try {
            animCallback();
          } catch (e) {
            console.error('[MatchScene] continueSequence 异常:', e);
            this.isProcessing = false;
            this.clearProcessingTimeout();
            uiOverlay.hideChainPanel();
            uiOverlay.hideCloseUp();
            uiOverlay.hideRarityOverlay();
          }
        };
        return safeCb;
      };

      const continueSequence = () => {
        try {
          this.applyEventToMatch(event, side);
          this.handleEventOutcome(event, side);
        } catch (e) {
          console.error('[MatchScene] applyEvent/handleOutcome 异常:', e);
        }
        this.processEventSequence(events, index + 1, side);
      };

      if (shouldShowCloseUp) {
        const closeUpData: CloseUpData = {
          imageUrl: this.getCloseUpImage(event),
          label: '慢镜头',
          rarityLabel: event.rarity === 'legendary' ? '传说' : event.rarity === 'epic' ? '史诗' : '稀有',
          eventText: `${this.getEventDisplayName(event)}!`,
          resultText: '结果判定中...',
        };
        uiOverlay.showCloseUp(closeUpData, () => {
          this.entityManager.animateEvent(event, safeAnimate(continueSequence));
        });
      } else {
        this.entityManager.animateEvent(event, safeAnimate(continueSequence));
      }
    }, delay);
    this.eventTimeoutIds.push(timeoutId);
  }

  /** 处理事件结果（进球/扑救/射门计数等） */
  private handleEventOutcome(event: MatchEvent, side: 'home' | 'away'): void {
    if (event.outcome === 'goal') {
      this.matchEngine.addGoal(side);
      const state = this.matchEngine.getState();
      uiOverlay.updateScore(state.scoreHome, state.scoreAway);
      uiOverlay.updateCloseUpResult('进球!', true);
      // 触发3秒进球庆典动画+音效
      this.playGoalCelebration(side);
    } else if (event.outcome === 'own_goal') {
      const ownSide: 'home' | 'away' = side === 'home' ? 'away' : 'home';
      this.matchEngine.addGoal(ownSide);
      const state = this.matchEngine.getState();
      uiOverlay.updateScore(state.scoreHome, state.scoreAway);
      uiOverlay.updateCloseUpResult('乌龙!', false);
      // 乌龙球也触发庆典（对得分方）
      this.playGoalCelebration(ownSide);
    } else if (event.outcome === 'saved') {
      uiOverlay.updateCloseUpResult('扑救!', false);
    } else if (event.outcome === 'missed') {
      uiOverlay.updateCloseUpResult('打飞了!', false);
    } else if (event.outcome === 'post') {
      uiOverlay.updateCloseUpResult('门柱!', false);
    }

    if (['shot', 'long_shot', 'header', 'volley'].includes(event.actionType)) {
      this.matchEngine.addShot(side);
    }
    if (event.outcome === 'saved') this.skillMgr.registerSave();
    if (event.outcome === 'missed') this.skillMgr.registerMiss();
    if (event.outcome === 'goal') this.skillMgr.registerGoal();

    this.matchEngine.addEvent(side, event.actionType);
    if (event.excitement >= 4) this.matchEngine.addHighlight(event);
  }

  /** 进球庆典：1秒动画+音效（30秒赛制） */
  private playGoalCelebration(scoringSide: 'home' | 'away'): void {
    // 播放进球庆典音效
    this.audio.playSfx('fx_goal_celebration');
    // 播放爆发 BGM
    this.audio.playBGM('goalBurst', 0.1);
    // 观众欢呼声
    this.audio.playSfx('sfx_crowd_cheer');

    // 观众席欢呼动画
    const crowdStands = document.querySelectorAll('.crowd-stand');
    crowdStands.forEach(stand => stand.classList.add('cheering'));

    // 触发1秒进球动画
    this.presenter.playGoalCinematic();

    // 1秒后恢复：移除观众欢呼 + 恢复比赛 BGM
    this.time.delayedCall(1000, () => {
      crowdStands.forEach(stand => stand.classList.remove('cheering'));
      if (!this.matchEngine.isFinished()) {
        this.audio.playBGM(this.bgmTense ? 'tense' : 'match', 0.2);
      }
    });
  }

  private applyEventToMatch(event: MatchEvent, side: 'home' | 'away'): void {
    if (event.zoneTo) this.matchEngine.setZone(event.zoneTo);

    // 争抢事件：胜方获得球权
    if (event.actionType === 'scramble') {
      if (event.outcome === 'goal') {
        this.matchEngine.setPossession(side === 'home' ? 'away' : 'home');
        this.matchEngine.setZone('midfield');
      } else if (event.outcome === 'out' || event.outcome === 'foul') {
        this.matchEngine.setZone('midfield');
        // 犯规/出界后重新争球
        this.matchEngine.setPossession(event.possession);
      } else {
        // 争抢成功 → 胜方控球
        this.matchEngine.setPossession(event.possession);
      }
      return;
    }

    if (event.outcome === 'turnover' || event.outcome === 'intercepted') {
      this.matchEngine.setPossession(side === 'home' ? 'away' : 'home');
    } else if (event.outcome === 'goal' || event.outcome === 'out' || event.outcome === 'offside') {
      this.matchEngine.setPossession(side === 'home' ? 'away' : 'home');
      this.matchEngine.setZone('midfield');
    } else if (event.outcome === 'foul') {
      // 犯规 → 对方球权
      this.matchEngine.setPossession(side === 'home' ? 'away' : 'home');
    }
  }

  private finalizeAction(side: 'home' | 'away'): void {
    // 清除超时保护
    this.clearProcessingTimeout();
    this.matchEngine.consumeCharge(side, 0);
    if (side === 'away') this.opponentAI.consumeCharge(0);
    this.time.delayedCall(300, () => uiOverlay.hideChainPanel());
    this.isProcessing = false;
    if (this.matchEngine.isFinished()) this.endMatch();
  }

  /** 清除超时保护计时器 */
  private clearProcessingTimeout(): void {
    if (this.processingTimeout !== null) {
      clearTimeout(this.processingTimeout);
      this.processingTimeout = null;
    }
  }

  /** 清理事件序列的所有 setTimeout */
  private clearEventTimeouts(): void {
    this.eventTimeoutIds.forEach((id) => window.clearTimeout(id));
    this.eventTimeoutIds = [];
  }

  /** 重置超时保护计时器 */
  private resetProcessingTimeout(ms: number): void {
    this.clearProcessingTimeout();
    this.processingTimeout = window.setTimeout(() => {
      if (this.isProcessing) {
        console.warn('[MatchScene] isProcessing 超时，强制解除并继续');
        // 清理所有处理状态
        this.isProcessing = false;
        this.currentChainEvents = [];
        this.maxChainDepth = 0;
        // 清理所有 pending 的事件 timeout
        this.eventTimeoutIds.forEach(id => clearTimeout(id));
        this.eventTimeoutIds = [];
        // 隐藏所有覆盖层
        uiOverlay.hideChainPanel();
        uiOverlay.hideCloseUp();
        uiOverlay.hideRarityOverlay();
        // 重置实体管理器
        this.entityManager.forceReset();
        // 强制恢复比赛引擎运转
        this.matchEngine.consumeCharge('home', 0);
        this.matchEngine.consumeCharge('away', 0);
      }
    }, ms);
  }

  // ==================== 每帧更新 ====================

  update(_time: number, deltaMs: number): void {
    if (this.matchEngine.isFinished()) return;
    const matchState = this.matchEngine.getState();
    this.drama.update(matchState, deltaMs);

    if (!this.isProcessing) {
      const oppCharge = this.opponentAI.update(deltaMs, matchState);
      this.matchEngine.setOpponentCharge(oppCharge);
    }

    const skillChargeMod = this.skillMgr.getChargeSpeedModifier();
    const chargeBoost = skillChargeMod > 1 ? (skillChargeMod - 1) * this.balance.playerBaseChargePerSec : 0;
    this.matchEngine.update(deltaMs, chargeBoost);

    const state = this.matchEngine.getState();
    // 持球者纹理切换（光环由 EntityManager 处理）
    if (state.possession !== this._lastPossession) {
      this._lastPossession = state.possession;
      this.updateCarrier(state.possession);
    }
    this.entityManager.update(deltaMs, state.zone, state.possession);

    // 推送状态到 HTML overlay
    const inputState = this.inputCtrl.getState(state.timeMs);
    uiOverlay.updateMatch({
      scoreHome: state.scoreHome,
      scoreAway: state.scoreAway,
      remainSec: this.matchEngine.getRemainingSec(),
      possession: state.possession,
      chargeHome: state.chargeHome,
      chargeAway: state.chargeAway,
      tendency: inputState.currentTendency,
      zoneLabel: this.zoneLabel(state.zone),
      comboA: inputState.aRatio > 0 ? Math.floor(inputState.aRatio * 10) : 0,
      comboB: inputState.bRatio > 0 ? Math.floor(inputState.bRatio * 10) : 0,
      opponentStyleLabel: '均衡型',
    });

    if (!this.isProcessing) {
      const newSkills = this.skillMgr.update(state, inputState);
      for (const skill of newSkills) {
        this.presenter.playSkillTrigger(skill.name, skill.commentaryKey);
      }
    }

    // 末段切换紧张 BGM
    if (!this.bgmTense && this.matchEngine.getRemainingSec() <= this.balance.lateGameStartSec) {
      this.bgmTense = true;
      this.audio.playBGM('tense', 1.0);
    }

    if (this.matchEngine.isFinished() && !this.isProcessing) {
      this.endMatch();
    }
  }

  // ==================== UI 更新（通过 overlay）====================

  private showCommentary(text: string, tone: string): void {
    uiOverlay.showCommentary(text, tone);
  }

  // ==================== 工具方法 ====================

  private getActionLabel(actionType: string): string {
    const labels: Record<string, string> = {
      pass: '短传', long_pass: '长传', through_ball: '直塞',
      shot: '射门', long_shot: '远射', header: '头球', volley: '凌空',
      dribble: '盘带', breakthrough: '突破', cross: '传中',
      tackle: '铲断', intercept: '拦截', block: '封堵',
      foul: '犯规', yellow_card: '黄牌', offside: '越位',
      save: '扑救', clearance: '解围',
    };
    return labels[actionType] ?? actionType;
  }

  private getEventDisplayName(event: MatchEvent): string {
    const action = this.getActionLabel(event.actionType);
    if (event.outcome === 'goal') return `${action}·破门`;
    if (event.outcome === 'saved') return `${action}·扑救`;
    if (event.outcome === 'post') return `${action}·门柱`;
    if (event.outcome === 'missed') return `${action}·打飞`;
    if (event.outcome === 'own_goal') return `${action}·乌龙`;
    return action;
  }

  private getEventSubtitle(event: MatchEvent): string {
    if (event.chainDepth >= 3) return '连锁混乱';
    if (event.tags.includes('post')) return '门柱惊魂';
    if (event.tags.includes('bicycle')) return '倒钩特技';
    if (event.tags.includes('long_shot')) return '远射世界波';
    return '精彩时刻';
  }

  private getCloseUpImage(event: MatchEvent): string {
    const base = '/pixel-chaos-football/assets';

    // 传奇事件专属图
    if (event.rarity === 'legendary') {
      const legendaryMap: Record<string, string> = {
        rare_late_winner: `${base}/legendary-stoppage-winner.jpg`,
        rare_own_goal: `${base}/legendary-own-goal-winner.jpg`,
        rare_halfield_shot: `${base}/rare-halfway-lob.jpg`,
        rare_double_post: `${base}/legendary-stoppage-winner.jpg`,
      };
      return legendaryMap[event.rareEventId ?? ''] ?? `${base}/event-legendary-moment.jpg`;
    }

    // 史诗事件专属图
    if (event.rarity === 'epic') {
      const epicMap: Record<string, string> = {
        rare_bicycle: `${base}/closeup-bicycle-kick.jpg`,
        rare_line_clearance: `${base}/rare-goal-line-clearance.jpg`,
        rare_post_in: `${base}/rare-post-rebound-goal.jpg`,
        rare_double_save: `${base}/rare-triple-save.jpg`,
        rare_counter_late: `${base}/event-goal-celebration.jpg`,
        rare_keeper_assist: `${base}/legendary-gk-assist.jpg`,
      };
      return epicMap[event.rareEventId ?? ''] ?? `${base}/event-goal-celebration.jpg`;
    }

    // 稀有事件专属图
    if (event.rarity === 'rare' || (event.isRare && event.rarity === 'uncommon')) {
      const rareMap: Record<string, string> = {
        rare_nutmeg: `${base}/highlight-nutmeg-through.jpg`,
        rare_throughball_outerfoot: `${base}/highlight-outside-foot-pass.jpg`,
        rare_one_two_combo: `${base}/highlight-one-two-pass.jpg`,
        rare_solo_run: `${base}/highlight-one-on-one.jpg`,
        rare_keeper_drop: `${base}/rare-gk-fumble.jpg`,
        rare_ref_block: `${base}/legendary-ref-deflection.jpg`,
      };
      return rareMap[event.rareEventId ?? ''] ?? `${base}/event-goal-celebration.jpg`;
    }

    // 普通事件按结果/动作映射
    if (event.outcome === 'saved') return `${base}/closeup-epic-save.jpg`;
    if (event.outcome === 'missed') return `${base}/event-fail-shot-wide.jpg`;
    if (event.outcome === 'post') return `${base}/rare-post-rebound-goal.jpg`;
    if (event.outcome === 'goal') return `${base}/event-goal-celebration.jpg`;

    const actionMap: Record<string, string> = {
      volley: `${base}/closeup-bicycle-kick.jpg`,
      header: `${base}/closeup-bicycle-kick.jpg`,
      through_ball: `${base}/highlight-outside-foot-pass.jpg`,
      breakthrough: `${base}/highlight-one-on-one.jpg`,
      long_shot: `${base}/highlight-one-on-one.jpg`,
    };
    return actionMap[event.actionType] ?? `${base}/event-goal-celebration.jpg`;
  }

  private zoneLabel(zone: string): string {
    const labels: Record<string, string> = {
      own_box: '我方禁区', own_half: '我方后场', midfield: '中场',
      opp_half: '对方后场', opp_box: '对方禁区',
    };
    return labels[zone] ?? zone;
  }

  // ==================== 比赛结束 ====================

  private endMatch(): void {
    if (this.isEnded) return;
    this.isEnded = true;

    // 音频：终场哨声 + 停止 BGM
    this.audio.stopBGM(0.5);
    this.audio.playSfx('sfx_match_end');

    const state = this.matchEngine.getState();
    const result = state.scoreHome > state.scoreAway ? 'win' :
                   state.scoreHome < state.scoreAway ? 'lose' : 'draw';

    const settlement: SettlementData = {
      scoreHome: state.scoreHome,
      scoreAway: state.scoreAway,
      result,
      shotsHome: state.shotsHome,
      shotsAway: state.shotsAway,
      eventsHome: state.eventsHome,
      eventsAway: state.eventsAway,
      highlightCount: this.allHighlights.length,
      maxChainDepth: this.maxChainDepth,
      rareEventCount: this.rareEventCount,
      mvpPlayerId: 'p_home_fwd1',
      topHighlights: this.allHighlights.sort((a, b) => b.excitement - a.excitement).slice(0, 5),
      title: this.generateTitle(),
      tendencyUsed: this.lastTendency as any,
      totalClicks: this.totalClicks,
      aRatio: this.totalClicks > 0 ? this.aClicks / this.totalClicks : 0,
      bRatio: this.totalClicks > 0 ? this.bClicks / this.totalClicks : 0,
    };

    this.showCommentary(result === 'win' ? '胜利！' : result === 'lose' ? '失败...' : '平局', 'hype');
    this.time.delayedCall(500, () => {
      this.cameras.main.fadeOut(300, 0, 0, 0);
      this.time.delayedCall(300, () => {
        this.scene.start('SettlementScene', { settlement });
      });
    });
  }

  private generateTitle(): string {
    const titles: string[] = [];
    if (this.rareEventCount >= 3) titles.push('奇迹召唤师');
    if (this.maxChainDepth >= 4) titles.push('混乱制造者');
    if (this.aClicks > this.bClicks * 2) titles.push('铁血压迫者');
    if (this.bClicks > this.aClicks * 2) titles.push('手术刀指挥官');
    if (this.allHighlights.some((e) => e.tags.includes('post'))) titles.push('门柱收藏家');
    if (this.allHighlights.some((e) => e.tags.includes('own_goal'))) titles.push('乌龙见证者');
    if (this.allHighlights.some((e) => e.tags.includes('legendary'))) titles.push('绝杀导演');
    if (this.totalClicks > 200) titles.push('无情连点机器');
    if (this.lastTendency === 'chaos') titles.push('节奏失控者');
    if (titles.length === 0) titles.push('平凡球员');
    return this.rng.pick(titles);
  }

  shutdown(): void {
    uiOverlay.off('click:arcade-btn-a', this.onBtnAClick);
    uiOverlay.off('click:arcade-btn-b', this.onBtnBClick);
    this.clearProcessingTimeout();
    this.clearEventTimeouts();
    this.fx?.destroy();
  }
}
