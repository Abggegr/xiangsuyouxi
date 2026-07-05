// ============================================================
// MatchEngine - 比赛引擎
// 职责：比赛时间、比分、控球权、球场区域、行动条、基础状态流转
// 严禁：直接写 UI DOM、播放特效
// ============================================================

import type { MatchState, PitchZone, Possession, MatchPhase, BalanceConfig } from '../types';
import { RNG } from './RNG';

export class MatchEngine {
  private state: MatchState;
  private balance: BalanceConfig;
  private rng: RNG;
  private onStateChange?: (state: MatchState) => void;
  private onChargeFull?: (side: Possession) => void;

  constructor(balance: BalanceConfig, rng: RNG) {
    this.balance = balance;
    this.rng = rng;
    this.state = this.createInitialState();
  }

  private createInitialState(): MatchState {
    return {
      timeMs: 0,
      durationMs: this.balance.matchDurationSec * 1000,
      scoreHome: 0,
      scoreAway: 0,
      possession: this.rng.chance(0.5) ? 'home' : 'away',
      zone: 'midfield',
      phase: 'build_up',
      chargeHome: 0,
      chargeAway: 0,
      shotsHome: 0,
      shotsAway: 0,
      eventsHome: 0,
      eventsAway: 0,
      highlights: [],
      lastEventTime: 0,
      lastEventType: '',
      lastGoalTime: -99999,
      recentEventTypes: [],
      isRunning: false,
      isPaused: false,
    };
  }

  /** 开始比赛 */
  start(): void {
    this.state.isRunning = true;
    this.state.isPaused = false;
  }

  /** 暂停 */
  pause(): void {
    this.state.isPaused = true;
  }

  /** 恢复 */
  resume(): void {
    this.state.isPaused = false;
  }

  /** 每帧更新 */
  update(deltaMs: number, playerChargeBoost: number = 0): void {
    if (!this.state.isRunning || this.state.isPaused) return;

    // 推进时间
    this.state.timeMs += deltaMs;
    if (this.state.timeMs >= this.state.durationMs) {
      this.state.timeMs = this.state.durationMs;
      this.state.isRunning = false;
      this.notifyChange();
      return;
    }

    // 行动条自动增长
    const dtSec = deltaMs / 1000;
    this.state.chargeHome += (this.balance.playerBaseChargePerSec + playerChargeBoost) * dtSec;
    this.state.chargeAway += this.balance.opponentChargePerSec * dtSec;

    // 检查行动条满
    if (this.state.chargeHome >= 100) {
      this.state.chargeHome = 100;
      this.onChargeFull?.('home');
    }
    if (this.state.chargeAway >= 100) {
      this.state.chargeAway = 100;
      this.onChargeFull?.('away');
    }

    this.notifyChange();
  }

  /** 玩家点击增加行动条 */
  addPlayerCharge(amount: number): void {
    this.state.chargeHome = Math.min(100, this.state.chargeHome + amount);
    if (this.state.chargeHome >= 100) {
      this.onChargeFull?.('home');
    }
    this.notifyChange();
  }

  /** 设置对手行动条（由 AI 控制） */
  setOpponentCharge(value: number): void {
    this.state.chargeAway = Math.min(100, Math.max(0, value));
    if (this.state.chargeAway >= 100) {
      this.onChargeFull?.('away');
    }
  }

  /** 消耗行动条（行动后调用） */
  consumeCharge(side: Possession, retainPercent: number = 0): void {
    if (side === 'home') {
      this.state.chargeHome = 100 * retainPercent;
    } else {
      this.state.chargeAway = 100 * retainPercent;
    }
  }

  /** 更新比分 */
  addGoal(side: 'home' | 'away'): void {
    if (side === 'home') {
      this.state.scoreHome++;
    } else {
      this.state.scoreAway++;
    }
    this.state.lastGoalTime = this.state.timeMs;
    this.notifyChange();
  }

  /** 更新控球权 */
  setPossession(p: Possession): void {
    this.state.possession = p;
    if (p !== 'loose') {
      this.updatePhase();
    }
    this.notifyChange();
  }

  /** 更新球场区域 */
  setZone(zone: PitchZone): void {
    this.state.zone = zone;
    this.updatePhase();
    this.notifyChange();
  }

  /** 根据区域更新阶段——始终从控球方视角判断 */
  private updatePhase(): void {
    const isHome = this.state.possession === 'home';
    const zone = this.state.zone;
    // 球在控球方自己的半场 → build_up
    // home 的 own = own_box/own_half；away 的 own = opp_half/opp_box（视角反转）
    const inOwnHalf = isHome
      ? (zone === 'own_box' || zone === 'own_half')
      : (zone === 'opp_half' || zone === 'opp_box');
    if (inOwnHalf) {
      this.state.phase = 'build_up';
    } else if (zone === 'midfield') {
      this.state.phase = 'transition';
    } else {
      this.state.phase = 'attack';
    }
  }

  /** 记录射门 */
  addShot(side: 'home' | 'away'): void {
    if (side === 'home') this.state.shotsHome++;
    else this.state.shotsAway++;
  }

  /** 记录事件计数 */
  addEvent(side: 'home' | 'away', eventType: string): void {
    if (side === 'home') this.state.eventsHome++;
    else this.state.eventsAway++;

    this.state.lastEventTime = this.state.timeMs;
    this.state.lastEventType = eventType;
    this.state.recentEventTypes.push(eventType);
    if (this.state.recentEventTypes.length > 10) {
      this.state.recentEventTypes.shift();
    }
  }

  /** 添加高光事件 */
  addHighlight(event: MatchState['highlights'][0]): void {
    this.state.highlights.push(event);
  }

  /** 比赛是否结束 */
  isFinished(): boolean {
    return !this.state.isRunning && this.state.timeMs >= this.state.durationMs;
  }

  /** 是否在末段时间 */
  isLateGame(): boolean {
    const remainSec = (this.state.durationMs - this.state.timeMs) / 1000;
    return remainSec <= this.balance.lateGameStartSec;
  }

  /** 获取落后方 */
  getLosingSide(): Possession | null {
    if (this.state.scoreHome === this.state.scoreAway) return null;
    return this.state.scoreHome < this.state.scoreAway ? 'home' : 'away';
  }

  /** 获取剩余时间（秒） */
  getRemainingSec(): number {
    return Math.max(0, (this.state.durationMs - this.state.timeMs) / 1000);
  }

  /** 获取当前状态快照 */
  getState(): MatchState {
    return { ...this.state, highlights: [...this.state.highlights], recentEventTypes: [...this.state.recentEventTypes] };
  }

  /** 获取完整状态（含 highlights 引用） */
  getFullState(): MatchState {
    return this.state;
  }

  /** 设置回调 */
  setCallbacks(callbacks: {
    onStateChange?: (state: MatchState) => void;
    onChargeFull?: (side: Possession) => void;
  }): void {
    this.onStateChange = callbacks.onStateChange;
    this.onChargeFull = callbacks.onChargeFull;
  }

  private notifyChange(): void {
    this.onStateChange?.(this.getState());
  }

  /** 重置（再来一局） */
  reset(): void {
    this.state = this.createInitialState();
    this.notifyChange();
  }

  /** 生成随机球场区域推进 */
  rollZoneProgress(currentZone: PitchZone, isAttacking: boolean): PitchZone {
    const zones: PitchZone[] = ['own_box', 'own_half', 'midfield', 'opp_half', 'opp_box'];
    const idx = zones.indexOf(currentZone);
    // 60% 概率前进，25% 保持，15% 后退
    const roll = this.rng.nextFloat();
    if (roll < 0.6) {
      return zones[Math.min(zones.length - 1, idx + (isAttacking ? 1 : -1))] ?? currentZone;
    } else if (roll < 0.85) {
      return currentZone;
    } else {
      return zones[Math.max(0, idx + (isAttacking ? -1 : 1))] ?? currentZone;
    }
  }
}
