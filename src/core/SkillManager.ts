// ============================================================
// SkillManager - 技能管理器
// 职责：检测条件技能触发、管理技能状态和持续时间
// ============================================================

import type { SkillConfig, MatchState, InputState, BalanceConfig } from '../types';
import { ConfigLoader } from './ConfigLoader';

interface ActiveSkill {
  skill: SkillConfig;
  activatedAt: number;
  expiresAt: number;
}

export class SkillManager {
  private balance: BalanceConfig;
  private activeSkills: ActiveSkill[] = [];
  private skills: SkillConfig[];
  // 追踪状态
  private consecutiveSaves: number = 0;
  private consecutiveMisses: number = 0;
  private lastSkillCheck: number = 0;

  constructor(balance: BalanceConfig) {
    this.balance = balance;
    this.skills = ConfigLoader.load().skills;
  }

  /** 每帧检查技能触发条件 */
  update(matchState: MatchState, inputState: InputState): SkillConfig[] {
    const now = matchState.timeMs;
    const newlyTriggered: SkillConfig[] = [];

    // 清理过期技能
    this.activeSkills = this.activeSkills.filter(s => s.expiresAt > now);

    // 限制检查频率（每500ms检查一次）
    if (now - this.lastSkillCheck < 500) return [];
    this.lastSkillCheck = now;

    for (const skill of this.skills) {
      // 已激活的跳过
      if (this.activeSkills.some(s => s.skill.id === skill.id)) continue;

      if (this.checkTrigger(skill, matchState, inputState)) {
        const duration = skill.durationMs ?? 8000;
        this.activeSkills.push({
          skill,
          activatedAt: now,
          expiresAt: now + duration,
        });
        newlyTriggered.push(skill);
      }
    }

    return newlyTriggered;
  }

  /** 检查技能触发条件 */
  private checkTrigger(skill: SkillConfig, matchState: MatchState, inputState: InputState): boolean {
    const cond = skill.trigger.condition;
    const params = skill.trigger.params ?? {};

    switch (cond) {
      case 'rapid_a_press': {
        const count = params.count ?? 5;
        const windowMs = params.windowMs ?? 2000;
        const windowStart = matchState.timeMs - windowMs;
        const aCount = inputState.history.filter(
          r => r.key === 'A' && r.timestampMs >= windowStart
        ).length;
        return aCount >= count;
      }
      case 'rapid_b_press': {
        const count = params.count ?? 5;
        const windowMs = params.windowMs ?? 2000;
        const windowStart = matchState.timeMs - windowMs;
        const bCount = inputState.history.filter(
          r => r.key === 'B' && r.timestampMs >= windowStart
        ).length;
        return bCount >= count;
      }
      case 'high_alternating': {
        const rate = params.rate ?? 0.6;
        const count = params.count ?? 6;
        return inputState.alternatingRate >= rate && inputState.history.length >= count;
      }
      case 'losing_by': {
        const goals = params.goals ?? 1;
        return matchState.scoreHome <= matchState.scoreAway - goals;
      }
      case 'late_game': {
        const remainSec = (matchState.durationMs - matchState.timeMs) / 1000;
        return remainSec <= (params.remainSec ?? 20);
      }
      case 'consecutive_saves': {
        return this.consecutiveSaves >= (params.count ?? 2);
      }
      case 'consecutive_misses': {
        return this.consecutiveMisses >= (params.count ?? 3);
      }
      default:
        return false;
    }
  }

  /** 记录扑救（用于技能触发追踪） */
  registerSave(): void {
    this.consecutiveSaves++;
    this.consecutiveMisses = 0;
  }

  /** 记录射偏（用于技能触发追踪） */
  registerMiss(): void {
    this.consecutiveMisses++;
    this.consecutiveSaves = 0;
  }

  /** 记录进球（重置计数） */
  registerGoal(): void {
    this.consecutiveMisses = 0;
  }

  /** 获取当前激活的技能列表 */
  getActiveSkills(): SkillConfig[] {
    return this.activeSkills.map(s => s.skill);
  }

  /** 获取技能修正对动作权重的影响 */
  getActionWeightModifier(actionId: string): number {
    let multiplier = 1;
    for (const active of this.activeSkills) {
      for (const mod of active.skill.modifiers) {
        if (mod.target === 'action_weight' && (!mod.actionId || mod.actionId === actionId)) {
          multiplier *= mod.value;
        }
      }
    }
    return multiplier;
  }

  /** 获取技能修正对成功率的影响 */
  getSuccessRateModifier(actionId?: string): number {
    let multiplier = 1;
    for (const active of this.activeSkills) {
      for (const mod of active.skill.modifiers) {
        if (mod.target === 'success_rate' && (!mod.actionId || mod.actionId === actionId)) {
          multiplier *= mod.value;
        }
      }
    }
    return multiplier;
  }

  /** 获取稀有事件概率修正 */
  getRareChanceModifier(): number {
    let multiplier = 1;
    for (const active of this.activeSkills) {
      for (const mod of active.skill.modifiers) {
        if (mod.target === 'rare_chance') {
          multiplier *= mod.value;
        }
      }
    }
    return multiplier;
  }

  /** 获取行动条增速修正 */
  getChargeSpeedModifier(): number {
    let multiplier = 1;
    for (const active of this.activeSkills) {
      for (const mod of active.skill.modifiers) {
        if (mod.target === 'charge_speed') {
          multiplier *= mod.value;
        }
      }
    }
    return multiplier;
  }

  /** 重置 */
  reset(): void {
    this.activeSkills = [];
    this.consecutiveSaves = 0;
    this.consecutiveMisses = 0;
    this.lastSkillCheck = 0;
  }
}
