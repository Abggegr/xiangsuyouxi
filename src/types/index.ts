// ============================================================
// 核心类型定义 - 所有模块共享的数据契约
// ============================================================

/** 球场区域 */
export type PitchZone = 'own_box' | 'own_half' | 'midfield' | 'opp_half' | 'opp_box';

/** 控球权 */
export type Possession = 'home' | 'away' | 'loose';

/** 比赛阶段 */
export type MatchPhase = 'build_up' | 'attack' | 'defense' | 'transition' | 'set_piece';

/** 行动倾向（由玩家输入决定） */
export type Tendency = 'impact' | 'organize' | 'pressure' | 'shape' | 'balanced' | 'chaos' | 'teamwork';

/** 稀有度等级 */
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

/** 事件结果类型 */
export type EventOutcome =
  | 'success' | 'partial' | 'intercepted' | 'blocked'
  | 'saved' | 'missed' | 'post' | 'foul'
  | 'offside' | 'out' | 'goal' | 'own_goal'
  | 'turnover' | 'deflected';

/** 防守响应类型 */
export type DefenseResponse =
  | 'none' | 'stand' | 'press' | 'tackle' | 'block'
  | 'intercept' | 'sweep' | 'keeper_save' | 'keeper_rush';

/** 动作类别 */
export type ActionCategory = 'pass' | 'dribble' | 'shot' | 'defense' | 'set_piece' | 'special';

/** 输入键 */
export type InputKey = 'A' | 'B';

/** 反馈等级 1-5 */
export type FeedbackLevel = 1 | 2 | 3 | 4 | 5;

// ============================================================
// 比赛事件 - 核心数据结构
// ============================================================

export interface MatchEvent {
  id: string;
  timestampMs: number;
  possession: Possession;
  phase: MatchPhase;
  zoneFrom: PitchZone;
  zoneTo?: PitchZone;
  actorId: string;
  targetId?: string;
  defenderId?: string;
  actionType: string;
  actionStyle?: string;
  defenseResponse?: DefenseResponse;
  outcome: EventOutcome;
  chainDepth: number;
  rarity: Rarity;
  excitement: 1 | 2 | 3 | 4 | 5;
  scoreDelta?: { home: number; away: number };
  tags: string[];
  commentaryKey: string;
  fxPreset: string;
  soundPreset?: string;
  isChain?: boolean;
  isRare?: boolean;
  rareEventId?: string;    // 触发的稀有事件ID（用于特写图片映射）
  debug?: EventDebugInfo;
}

export interface EventDebugInfo {
  seed: number;
  rollValue: number;
  baseWeight: number;
  finalWeight: number;
  dramaModifier: number;
  modifiers: string[];
}

// ============================================================
// 动作配置
// ============================================================

export interface ActionConfig {
  id: string;
  name: string;
  category: ActionCategory;
  phases: MatchPhase[];
  allowedZones: PitchZone[];
  baseWeight: number;
  attackBias: number;      // A键进攻时权重加成
  organizeBias: number;    // B键进攻时权重加成
  pressureBias: number;    // A键防守时权重加成
  shapeBias: number;       // B键防守时权重加成
  successBase: number;     // 基础成功率 0-1
  risk: number;            // 风险系数 0-1
  excitement: 1 | 2 | 3 | 4 | 5;
  followUps: string[];     // 可触发的后续事件ID
  cooldownMs?: number;
  possessionRequired?: Possession;
  rareEventId?: string;    // 关联的稀有事件
  styles?: string[];       // 动作变体
}

// ============================================================
// 稀有事件配置
// ============================================================

export interface RareEventConfig {
  id: string;
  name: string;
  rarity: Rarity;
  excitement: 1 | 2 | 3 | 4 | 5;
  triggerAction: string;   // 触发它的基础动作
  chance: number;          // 触发概率 0-1
  cooldownMs: number;
  minChainDepth: number;   // 最小连锁深度要求
  fxPreset: string;
  commentaryKey: string;
  soundPreset: string;
  forceOutcome?: EventOutcome; // 强制结果
  tags: string[];
}

// ============================================================
// 技能配置
// ============================================================

export interface SkillConfig {
  id: string;
  name: string;
  type: 'passive' | 'conditional';
  trigger: SkillTrigger;
  modifiers: SkillModifier[];
  durationMs?: number;
  fxPreset: string;
  commentaryKey: string;
}

export interface SkillTrigger {
  condition: string; // 条件表达式描述
  params?: Record<string, number>;
}

export interface SkillModifier {
  target: 'action_weight' | 'success_rate' | 'risk' | 'charge_speed' | 'rare_chance';
  actionId?: string;
  value: number;
}

// ============================================================
// 球员特性
// ============================================================

export interface TraitConfig {
  id: string;
  name: string;
  description: string;
  modifiers: TraitModifier[];
}

export interface TraitModifier {
  target: 'action_weight' | 'success_rate' | 'risk' | 'rare_chance';
  actionId?: string;
  value: number;
}

// ============================================================
// 球员与球队
// ============================================================

export interface PlayerConfig {
  id: string;
  name: string;
  position: 'GK' | 'DEF' | 'MID' | 'FWD';
  team: string;
  attrs: PlayerAttrs;
  traits: string[];
  placeholder?: boolean;
}

export interface PlayerAttrs {
  attack: number;    // 1-99
  passing: number;
  dribble: number;
  defense: number;
  shooting: number;
  goalkeeping: number;
  stability: number; // 稳定性
  risk: number;      // 风险倾向
}

export interface TeamConfig {
  id: string;
  name: string;
  color: string;
  colorSecondary: string;
  style: string;
  players: string[]; // player IDs
  placeholder?: boolean;
}

// ============================================================
// 解说文案
// ============================================================

export interface CommentaryEntry {
  key: string;
  variants: string[];
  cooldownMs: number;
  tone: 'positive' | 'negative' | 'neutral' | 'hype' | 'epic' | 'legendary';
}

// ============================================================
// 对手AI风格
// ============================================================

export interface OpponentStyleConfig {
  id: string;
  name: string;
  chargeRate: number;       // 行动条增速倍率
  attackWeight: number;     // 进攻倾向
  defenseWeight: number;    // 防守倾向
  riskMultiplier: number;   // 风险倍率
  losingBoost: number;      // 落后时加成
  lateGameBoost: number;    // 末段加成
  preferredActions: string[];
}

// ============================================================
// 比赛状态
// ============================================================

export interface MatchState {
  timeMs: number;
  durationMs: number;
  scoreHome: number;
  scoreAway: number;
  possession: Possession;
  zone: PitchZone;
  phase: MatchPhase;
  chargeHome: number;   // 0-100
  chargeAway: number;   // 0-100
  shotsHome: number;
  shotsAway: number;
  eventsHome: number;
  eventsAway: number;
  highlights: MatchEvent[];
  lastEventTime: number;
  lastEventType: string;
  lastGoalTime: number;
  recentEventTypes: string[]; // 最近的事件类型（用于重复抑制）
  isRunning: boolean;
  isPaused: boolean;
}

// ============================================================
// 输入状态
// ============================================================

export interface InputState {
  history: InputRecord[];
  aRatio: number;
  bRatio: number;
  clickSpeed: number;      // 每秒点击数
  maxCombo: number;
  alternatingRate: number; // AB交替率 0-1
  currentTendency: Tendency;
  lastInputTime: number;
  comboCount: number;
  comboWindowOpen: boolean;
}

export interface InputRecord {
  key: InputKey;
  timestampMs: number;
}

// ============================================================
// 戏剧导演状态
// ============================================================

export interface DramaState {
  boredomLevel: number;     // 0-1 平淡度
  lastHighlightTime: number;
  recentGoalCount: number;
  recentGoalWindowStart: number;
  suppressionMap: Map<string, number>; // 事件类型 -> 抑制到期时间
  intensity: 'low' | 'normal' | 'high' | 'chaos';
  modifiers: DramaModifier[];
}

export interface DramaModifier {
  name: string;
  target: string;
  value: number;
  reason: string;
  expiresAt?: number;
}

// ============================================================
// FX预设
// ============================================================

export interface FxPreset {
  id: string;
  level: FeedbackLevel;
  shakeIntensity: number;
  flashColor: string;
  flashAlpha: number;
  particleCount: number;
  particleColor: string;
  zoomScale: number;
  freezeMs: number;
  bannerText?: string;
  bannerColor?: string;
}

// ============================================================
// 结算数据
// ============================================================

export interface SettlementData {
  scoreHome: number;
  scoreAway: number;
  result: 'win' | 'lose' | 'draw';
  shotsHome: number;
  shotsAway: number;
  eventsHome: number;
  eventsAway: number;
  highlightCount: number;
  maxChainDepth: number;
  rareEventCount: number;
  mvpPlayerId: string;
  topHighlights: MatchEvent[];
  title: string;          // 本场称号
  tendencyUsed: Tendency;
  totalClicks: number;
  aRatio: number;
  bRatio: number;
}

// ============================================================
// 平衡配置
// ============================================================

export interface BalanceConfig {
  matchDurationSec: number;
  playerBaseChargePerSec: number;
  playerChargePerPress: number;
  opponentChargePerSec: number;
  maxInputHistory: number;
  comboWindowMs: number;
  repeatKeyRiskMultiplier: number;
  alternatingBonusMultiplier: number;
  baseGoalChance: number;
  baseSaveChance: number;
  baseFoulChance: number;
  rareEventChance: number;
  chainEventChance: number;
  maxChainDepth: number;
  repeatSuppressionWindowMs: number;
  highlightCooldownMs: number;
  dramaIntensity: 'low' | 'normal' | 'high' | 'chaos';
  lateGameStartSec: number;
  losingSideAggressionBonus: number;
  postGoalCooldownMs: number;
  fxIntensity: number;
  shakeIntensity: number;
  commentaryDensity: number;
  audioVolume: number;
}
