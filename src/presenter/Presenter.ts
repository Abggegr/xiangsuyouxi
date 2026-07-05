// ============================================================
// Presenter - 表现控制器
// 职责：消费 MatchEvent → 调用 FXSystem 播放特效 → 显示解说文案 → 通知 UI 更新
// 表现系统只能消费已生成事件，不得改变事件结果
// ============================================================

import type { MatchEvent, CommentaryEntry } from '../types';
import { ConfigLoader } from '../core/ConfigLoader';
import { FXSystem } from './FXSystem';
import { RNG } from '../core/RNG';
import { AudioManager } from '../audio/AudioManager';

export interface PresenterCallbacks {
  onScoreUpdate?: (home: number, away: number) => void;
  onPossessionChange?: (possession: string) => void;
  onCommentary?: (text: string, tone: string) => void;
  onChargeUpdate?: (home: number, away: number) => void;
  onSkillTriggered?: (skillName: string) => void;
  onHighlight?: (event: MatchEvent) => void;
  onTimeUpdate?: (remainSec: number) => void;
  onTendencyChange?: (tendency: string) => void;
}

export class Presenter {
  private fx: FXSystem;
  private rng: RNG;
  private callbacks: PresenterCallbacks;
  private audio = AudioManager.getInstance();
  private commentaryHistory: string[] = []; // 最近的文案（用于去重）
  private commentaryCooldowns: Map<string, number> = new Map();
  private maxHistorySize = 5;

  constructor(fx: FXSystem, rng: RNG, callbacks: PresenterCallbacks) {
    this.fx = fx;
    this.rng = rng;
    this.callbacks = callbacks;
  }

  /** 播放一个事件的表现 */
  playEvent(event: MatchEvent): void {
    // 1. 根据事件类型选择演出级别
    const isGoal = event.outcome === 'goal' || event.outcome === 'own_goal';
    const isRare = event.isRare;
    const isKeyChance = event.excitement >= 3 && !isGoal && !isRare;
    const rarity = event.rarity;

    // 2. 播放组合演出（优先于普通 FX 预设）
    if (isGoal) {
      // 进球：全屏冲击演出 + 进球横幅
      this.fx.goalCinematic();
      this.fx.showBanner('进球!', '#00ff88');
    } else if (isRare) {
      // 稀有事件：特写演出 + 横幅
      this.fx.rareEventCinematic(rarity);
      if (rarity === 'legendary') {
        this.fx.showBanner('传说!', '#ff00ff');
      } else if (rarity === 'epic') {
        this.fx.showBanner('史诗!', '#ff8800');
      } else {
        this.fx.showBanner('稀有!', '#bb44ff');
      }
    } else if (isKeyChance) {
      // 关键机会：定格+闪光 + 横幅
      this.fx.keyChanceCinematic();
      const actionLabels: Record<string, string> = {
        'shot': '射门', 'long_shot': '远射', 'header': '头球', 'volley': '凌空',
        'through_ball': '直塞', 'cross': '传中', 'breakthrough': '突破',
      };
      const label = actionLabels[event.actionType] || '关键';
      this.fx.showBanner(label + '!', '#00d4ff');
    } else {
      // 普通事件：标准 FX 预设
      this.fx.play(event.fxPreset);
    }

    // 2.5 播放音效（优先 soundPreset，回退 fxPreset）
    this.audio.playEventSound(event.soundPreset, event.fxPreset);

    // 3. 显示解说文案（稀有事件升级 tone）
    const commentary = this.pickCommentary(event.commentaryKey, event.timestampMs);
    if (commentary) {
      const entry = ConfigLoader.getCommentary(event.commentaryKey);
      let tone = entry?.tone ?? 'neutral';
      // 稀有事件升级 tone
      if (isRare && rarity === 'legendary') tone = 'legendary';
      else if (isRare && rarity === 'epic') tone = 'epic';
      else if (isGoal) tone = 'hype';
      this.callbacks.onCommentary?.(commentary, tone);
    }

    // 4. 高光事件记录
    if (event.excitement >= 4 || event.isRare) {
      this.callbacks.onHighlight?.(event);
    }

    // 5. 连锁事件文案
    if (event.isChain && event.chainDepth > 0) {
      const chainKey = event.chainDepth >= 3 ? 'chain_deep' : 'chain_continue';
      const chainText = this.pickCommentary(chainKey, event.timestampMs);
      if (chainText) {
        setTimeout(() => {
          this.callbacks.onCommentary?.(chainText, 'hype');
        }, 200 * event.chainDepth);
      }
    }
  }

  /** 播放点击反馈 */
  playClickFeedback(key: 'A' | 'B'): void {
    const presetId = key === 'A' ? 'fx_click_a' : 'fx_click_b';
    this.fx.play(presetId);
    this.audio.playClick(key);
  }

  /** 播放行动条蓄满 */
  playChargeFull(side: 'home' | 'away'): void {
    this.fx.play('fx_charge_full');
    this.audio.playSfx('fx_charge_full');
    const key = side === 'home' ? 'charge_full_home' : 'charge_full_away';
    const text = this.pickCommentary(key, Date.now());
    if (text) {
      this.callbacks.onCommentary?.(text, 'neutral');
    }
  }

  /** 播放稀有事件连击动画 */
  playRareCombo(combo: number): void {
    // 连击越高，特效越强
    const comboColors = ['#00d4ff', '#ffd700', '#ff9f43', '#ff00ff', '#ff0088'];
    const color = comboColors[Math.min(combo - 2, comboColors.length - 1)];

    // 闪光 + 震动 + 缩放冲击
    this.fx.flash(color, 0.4);
    this.fx.shake(Math.min(0.3 + combo * 0.1, 0.8));
    this.fx.zoomPunch(1 + combo * 0.03);

    // 连击 ≥3 时加粒子爆发
    if (combo >= 3) {
      this.fx.burstParticles(combo * 8, color, 4);
    }

    // 连击 ≥4 时定格
    if (combo >= 4) {
      this.fx.freeze(200);
    }

    // 连击横幅
    const labels = ['', '', '连击!', '三连击!', '四连击!!', '五连击!!!', '疯狂连击!!!!'];
    const label = labels[Math.min(combo, labels.length - 1)] || `${combo}连击!`;
    this.fx.showBanner(label, color);

    // 解说文案
    const comboTexts = [
      '', '',
      '稀有连击! 好运加成!',
      '三连稀有! 概率飙升!',
      '四连稀有!! 疯狂模式!',
      '五连稀有!!! 神级表现!',
      '连击狂潮!!! 势不可挡!',
    ];
    const text = comboTexts[Math.min(combo, comboTexts.length - 1)] || `${combo}连击!`;
    this.callbacks.onCommentary?.(text, combo >= 4 ? 'legendary' : 'hype');
  }

  /** 播放进球庆典动画 */
  playGoalCinematic(): void {
    this.fx.goalCinematic();
  }

  /** 播放技能触发 */
  playSkillTrigger(skillName: string, commentaryKey: string): void {
    this.fx.play('fx_skill_orange');
    this.audio.playSfx('fx_skill_orange');
    const text = this.pickCommentary(commentaryKey, Date.now());
    if (text) {
      this.callbacks.onCommentary?.(text, 'positive');
    }
    this.callbacks.onSkillTriggered?.(skillName);
  }

  /** 播放倾向变化 */
  playTendencyChange(tendency: string): void {
    const key = `tendency_${tendency}`;
    const text = this.pickCommentary(key, Date.now());
    if (text) {
      this.callbacks.onCommentary?.(text, 'neutral');
    }
    this.callbacks.onTendencyChange?.(tendency);
  }

  /** 挑选文案（带去重和冷却） */
  private pickCommentary(key: string, currentTimeMs: number): string | null {
    const entry = ConfigLoader.getCommentary(key);
    if (!entry || entry.variants.length === 0) return null;

    // 冷却检查
    const cooldownUntil = this.commentaryCooldowns.get(key) ?? 0;
    if (currentTimeMs < cooldownUntil) return null;

    // 过滤最近使用过的文案
    const available = entry.variants.filter(v => !this.commentaryHistory.includes(v));
    const pool = available.length > 0 ? available : entry.variants;

    const picked = this.rng.pick(pool);

    // 记录历史
    this.commentaryHistory.push(picked);
    if (this.commentaryHistory.length > this.maxHistorySize) {
      this.commentaryHistory.shift();
    }

    // 设置冷却
    this.commentaryCooldowns.set(key, currentTimeMs + entry.cooldownMs);

    return picked;
  }

  /** 更新比分显示 */
  updateScore(home: number, away: number): void {
    this.callbacks.onScoreUpdate?.(home, away);
  }

  /** 更新控球权显示 */
  updatePossession(possession: string): void {
    this.callbacks.onPossessionChange?.(possession);
  }

  /** 更新行动条显示 */
  updateCharge(home: number, away: number): void {
    this.callbacks.onChargeUpdate?.(home, away);
  }

  /** 更新时间显示 */
  updateTime(remainSec: number): void {
    this.callbacks.onTimeUpdate?.(remainSec);
  }

  /** 重置 */
  reset(): void {
    this.commentaryHistory = [];
    this.commentaryCooldowns.clear();
  }
}
