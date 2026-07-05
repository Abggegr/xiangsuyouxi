// ============================================================
// ConfigLoader - 统一加载所有 JSON 数据配置
// 数据驱动：动作池、稀有事件、技能、特性、球队、文案、平衡参数
// ============================================================

import type {
  ActionConfig, BalanceConfig, CommentaryEntry, FxPreset,
  OpponentStyleConfig, PlayerConfig, RareEventConfig,
  SkillConfig, TeamConfig, TraitConfig,
} from '../types';

// 直接 import JSON，Vite + resolveJsonModule 支持
import balanceJson from '../../data/balance.json';
import actionsJson from '../../data/actions.json';
import rareEventsJson from '../../data/rare-events.json';
import skillsJson from '../../data/skills.json';
import traitsJson from '../../data/traits.json';
import teamsJson from '../../data/teams.json';
import commentaryJson from '../../data/commentary.json';
import fxPresetsJson from '../../data/fx-presets.json';
import opponentStylesJson from '../../data/opponent-styles.json';

export interface GameConfig {
  balance: BalanceConfig;
  actions: ActionConfig[];
  rareEvents: RareEventConfig[];
  skills: SkillConfig[];
  traits: TraitConfig[];
  teams: TeamConfig[];
  players: PlayerConfig[];
  commentary: CommentaryEntry[];
  fxPresets: FxPreset[];
  opponentStyles: OpponentStyleConfig[];
}

export class ConfigLoader {
  private static instance: GameConfig | null = null;

  static load(): GameConfig {
    if (this.instance) return this.instance;

    this.instance = {
      balance: balanceJson as BalanceConfig,
      actions: (actionsJson as { actions: ActionConfig[] }).actions,
      rareEvents: (rareEventsJson as { rareEvents: RareEventConfig[] }).rareEvents,
      skills: (skillsJson as unknown as { skills: SkillConfig[] }).skills,
      traits: (traitsJson as { traits: TraitConfig[] }).traits,
      teams: (teamsJson as { teams: TeamConfig[]; players: PlayerConfig[] }).teams,
      players: (teamsJson as { teams: TeamConfig[]; players: PlayerConfig[] }).players,
      commentary: (commentaryJson as { commentary: CommentaryEntry[] }).commentary,
      fxPresets: (fxPresetsJson as { fxPresets: FxPreset[] }).fxPresets,
      opponentStyles: (opponentStylesJson as { opponentStyles: OpponentStyleConfig[] }).opponentStyles,
    };
    return this.instance;
  }

  /** 根据 ID 查找动作 */
  static getAction(id: string): ActionConfig | undefined {
    return this.load().actions.find(a => a.id === id);
  }

  /** 根据 ID 查找稀有事件 */
  static getRareEvent(id: string): RareEventConfig | undefined {
    return this.load().rareEvents.find(e => e.id === id);
  }

  /** 根据 ID 查找球员 */
  static getPlayer(id: string): PlayerConfig | undefined {
    return this.load().players.find(p => p.id === id);
  }

  /** 根据 ID 查找球队 */
  static getTeam(id: string): TeamConfig | undefined {
    return this.load().teams.find(t => t.id === id);
  }

  /** 根据 ID 查找特性 */
  static getTrait(id: string): TraitConfig | undefined {
    return this.load().traits.find(t => t.id === id);
  }

  /** 根据 ID 查找 FX 预设 */
  static getFxPreset(id: string): FxPreset | undefined {
    return this.load().fxPresets.find(f => f.id === id);
  }

  /** 根据 commentaryKey 查找文案 */
  static getCommentary(key: string): CommentaryEntry | undefined {
    return this.load().commentary.find(c => c.key === key);
  }

  /** 根据 ID 查找对手风格 */
  static getOpponentStyle(id: string): OpponentStyleConfig | undefined {
    return this.load().opponentStyles.find(s => s.id === id);
  }
}
