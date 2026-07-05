// ============================================================
// InputController - 输入控制器
// 职责：监听键盘/按钮输入、记录最近输入序列、计算 A/B 倾向
// 严禁：决定进球、修改比分、播放特效
// ============================================================

import type { InputKey, InputState, InputRecord, Tendency } from '../types';
import type { BalanceConfig } from '../types';

export class InputController {
  private history: InputRecord[] = [];
  private maxHistory: number;
  private comboWindowMs: number;
  private repeatKeyRiskMultiplier: number;
  private alternatingBonusMultiplier: number;

  // 缓存计算结果
  private cachedState: InputState;
  private dirty = true;

  constructor(balance: BalanceConfig) {
    this.maxHistory = balance.maxInputHistory;
    this.comboWindowMs = balance.comboWindowMs;
    this.repeatKeyRiskMultiplier = balance.repeatKeyRiskMultiplier;
    this.alternatingBonusMultiplier = balance.alternatingBonusMultiplier;
    this.cachedState = this.computeState(0);
  }

  /** 记录一次输入 */
  recordInput(key: InputKey, timestampMs: number): void {
    this.history.push({ key, timestampMs });
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
    this.dirty = true;
  }

  /** 获取当前输入状态（带缓存） */
  getState(currentTimeMs: number): InputState {
    if (this.dirty || currentTimeMs - this.cachedState.lastInputTime > 500) {
      this.cachedState = this.computeState(currentTimeMs);
      this.dirty = false;
    }
    return this.cachedState;
  }

  /** 计算输入状态 */
  private computeState(currentTimeMs: number): InputState {
    const history = this.history;
    const len = history.length;

    if (len === 0) {
      return {
        history: [],
        aRatio: 0,
        bRatio: 0,
        clickSpeed: 0,
        maxCombo: 0,
        alternatingRate: 0,
        currentTendency: 'balanced',
        lastInputTime: 0,
        comboCount: 0,
        comboWindowOpen: false,
      };
    }

    // A/B 比例
    let aCount = 0;
    let bCount = 0;
    for (const rec of history) {
      if (rec.key === 'A') aCount++;
      else bCount++;
    }
    const aRatio = aCount / len;
    const bRatio = bCount / len;

    // 点击速度（最近 comboWindowMs 内的点击数 / 秒）
    const windowStart = currentTimeMs - this.comboWindowMs;
    let recentClicks = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].timestampMs >= windowStart) {
        recentClicks++;
      } else {
        break;
      }
    }
    const clickSpeed = recentClicks / (this.comboWindowMs / 1000);

    // 最大连击（连续相同键的最大长度）
    let maxCombo = 1;
    let currentCombo = 1;
    for (let i = 1; i < history.length; i++) {
      if (history[i].key === history[i - 1].key) {
        currentCombo++;
        maxCombo = Math.max(maxCombo, currentCombo);
      } else {
        currentCombo = 1;
      }
    }

    // AB 交替率（相邻输入不同的比例）
    let alternations = 0;
    for (let i = 1; i < history.length; i++) {
      if (history[i].key !== history[i - 1].key) alternations++;
    }
    const alternatingRate = len > 1 ? alternations / (len - 1) : 0;

    // 当前连击数
    let comboCount = 1;
    for (let i = history.length - 1; i > 0; i--) {
      if (history[i].key === history[i - 1].key) comboCount++;
      else break;
    }

    // combo 窗口是否打开
    const lastInputTime = history[history.length - 1].timestampMs;
    const comboWindowOpen = currentTimeMs - lastInputTime < this.comboWindowMs;

    // 计算当前倾向
    const tendency = this.computeTendency(aRatio, bRatio, alternatingRate, clickSpeed, comboCount);

    return {
      history: [...history],
      aRatio,
      bRatio,
      clickSpeed,
      maxCombo,
      alternatingRate,
      currentTendency: tendency,
      lastInputTime,
      comboCount,
      comboWindowOpen,
    };
  }

  /** 计算当前战术倾向 */
  private computeTendency(
    aRatio: number, bRatio: number, alternatingRate: number,
    clickSpeed: number, comboCount: number,
  ): Tendency {
    // 高速乱按（>6次/秒）→ 混乱模式
    if (clickSpeed > 6) {
      return 'chaos';
    }
    // 高频 AB 交替 → 团队配合
    if (alternatingRate > 0.6 && aRatio > 0.25 && bRatio > 0.25) {
      return 'teamwork';
    }
    // A 占比高 → 冲击/压迫
    if (aRatio > 0.65) {
      return 'impact';
    }
    // B 占比高 → 组织/站位
    if (bRatio > 0.65) {
      return 'organize';
    }
    return 'balanced';
  }

  /** 获取风险倍率（连续同键会增加风险） */
  getRiskMultiplier(): number {
    if (this.history.length < 2) return 1;
    let sameKeyCount = 1;
    const lastKey = this.history[this.history.length - 1].key;
    for (let i = this.history.length - 2; i >= 0; i--) {
      if (this.history[i].key === lastKey) sameKeyCount++;
      else break;
    }
    if (sameKeyCount >= 4) {
      return this.repeatKeyRiskMultiplier;
    }
    return 1;
  }

  /** 获取 AB 交替奖励倍率 */
  getAlternatingBonus(): number {
    const state = this.cachedState;
    if (state.alternatingRate > 0.6 && state.aRatio > 0.25 && state.bRatio > 0.25) {
      return this.alternatingBonusMultiplier;
    }
    return 1;
  }

  /** 清空历史（重新开局时） */
  reset(): void {
    this.history = [];
    this.dirty = true;
  }

  /** 获取输入总数 */
  getTotalClicks(): number {
    return this.history.length;
  }
}
