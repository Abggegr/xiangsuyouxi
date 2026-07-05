// ============================================================
// OpponentAI - 对手 AI
// 职责：对手行动条增长、风格参数、进攻防守倾向、动态调整
// 不读取未来随机结果，不通过作弊逻辑强行进球
// ============================================================

import type { MatchState, Possession, OpponentStyleConfig, BalanceConfig } from '../types';
import { RNG } from './RNG';
import { ConfigLoader } from './ConfigLoader';

export class OpponentAI {
  private rng: RNG;
  private balance: BalanceConfig;
  private style: OpponentStyleConfig;
  private currentCharge: number = 0;

  constructor(rng: RNG, balance: BalanceConfig, styleId: string = 'balanced') {
    this.rng = rng;
    this.balance = balance;
    this.style = ConfigLoader.getOpponentStyle(styleId) ?? ConfigLoader.load().opponentStyles[0];
  }

  /** 每帧更新对手行动条 */
  update(deltaMs: number, matchState: MatchState): number {
    const dtSec = deltaMs / 1000;
    let chargeRate = this.balance.opponentChargePerSec * this.style.chargeRate;

    // 落后时加速
    if (matchState.scoreAway < matchState.scoreHome) {
      chargeRate *= (1 + this.style.losingBoost);
    }

    // 末段加速
    const remainSec = (matchState.durationMs - matchState.timeMs) / 1000;
    if (remainSec <= this.balance.lateGameStartSec) {
      chargeRate *= (1 + this.style.lateGameBoost);
    }

    this.currentCharge += chargeRate * dtSec;
    return Math.min(100, this.currentCharge);
  }

  /** 获取当前行动条值 */
  getCharge(): number {
    return this.currentCharge;
  }

  /** 消耗行动条 */
  consumeCharge(retainPercent: number = 0): void {
    this.currentCharge = 100 * retainPercent;
  }

  /** 获取当前风格 */
  getStyle(): OpponentStyleConfig {
    return this.style;
  }

  /** 判断对手当前更倾向进攻还是防守 */
  getTendency(matchState: MatchState): 'attack' | 'defense' {
    let attackWeight = this.style.attackWeight;
    let defenseWeight = this.style.defenseWeight;

    // 落后时更倾向进攻
    if (matchState.scoreAway < matchState.scoreHome) {
      attackWeight *= 1.3;
    }

    // 领先时更倾向防守
    if (matchState.scoreAway > matchState.scoreHome) {
      defenseWeight *= 1.2;
    }

    // 末段更倾向进攻
    const remainSec = (matchState.durationMs - matchState.timeMs) / 1000;
    if (remainSec <= this.balance.lateGameStartSec) {
      attackWeight *= 1.2;
    }

    return attackWeight > defenseWeight ? 'attack' : 'defense';
  }

  /** 获取风险倍率 */
  getRiskMultiplier(matchState: MatchState): number {
    let risk = this.style.riskMultiplier;

    // 末段提升风险
    const remainSec = (matchState.durationMs - matchState.timeMs) / 1000;
    if (remainSec <= this.balance.lateGameStartSec) {
      risk *= 1.2;
    }

    // 落后时提升风险
    if (matchState.scoreAway < matchState.scoreHome) {
      risk *= 1.15;
    }

    return risk;
  }

  /** 获取偏好的动作列表 */
  getPreferredActions(matchState: MatchState): string[] {
    const tendency = this.getTendency(matchState);
    if (tendency === 'attack') {
      return this.style.preferredActions.filter(a =>
        ['breakthrough', 'long_shot', 'shot', 'through_ball', 'cross', 'dribble'].includes(a)
      );
    }
    return this.style.preferredActions.filter(a =>
      ['tackle', 'interception', 'block', 'clearance'].includes(a)
    );
  }

  /** 设置风格 */
  setStyle(styleId: string): void {
    const style = ConfigLoader.getOpponentStyle(styleId);
    if (style) this.style = style;
  }

  /** 重置 */
  reset(): void {
    this.currentCharge = 0;
  }
}
