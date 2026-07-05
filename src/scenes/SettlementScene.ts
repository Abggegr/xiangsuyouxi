// ============================================================
// SettlementScene - 结算页
// 使用 HTML overlay 加载设计稿结算页，填充比赛数据
// ============================================================

import Phaser from 'phaser';
import { uiOverlay } from '../ui/UIOverlayManager';
import type { SettlementData, MatchEvent } from '../types';

export class SettlementScene extends Phaser.Scene {
  // 事件处理器引用（用于清理）
  private onPlayAgain = () => {
    this.cameras.main.fadeOut(300, 0, 0, 0);
    this.time.delayedCall(300, () => {
      this.scene.start('MatchScene', { dramaIntensity: 'high' });
    });
  };

  private onBackToStart = () => {
    this.cameras.main.fadeOut(300, 0, 0, 0);
    this.time.delayedCall(300, () => {
      this.scene.start('StartScene');
    });
  };

  constructor() {
    super('SettlementScene');
  }

  create(data: { settlement: SettlementData }): void {
    const s = data.settlement;

    // 加载结算页 HTML overlay
    uiOverlay.loadScreen('settlement');

    // 准备统计数据
    const stats = [
      { label: '射门', home: s.shotsHome, away: s.shotsAway },
      { label: '事件', home: s.eventsHome, away: s.eventsAway },
      { label: '高光', home: s.highlightCount, isSingle: true },
      { label: '最大连锁', home: `×${s.maxChainDepth}`, isSingle: true },
      { label: '稀有事件', home: s.rareEventCount, isSingle: true },
      { label: '总点击', home: s.totalClicks, isSingle: true },
    ];

    // 准备高光描述
    const highlightDesc = s.topHighlights[0]
      ? `${this.getActionLabel(s.topHighlights[0].actionType)} - ${this.getOutcomeLabel(s.topHighlights[0].outcome)}!`
      : '比赛结束';

    // 准备稀有度统计
    const raritySummary = this.aggregateRarities(s.topHighlights);

    // 填充数据
    uiOverlay.updateSettlement({
      result: s.result,
      scoreHome: s.scoreHome,
      scoreAway: s.scoreAway,
      title: s.title,
      stats,
      highlightImage: s.topHighlights[0] ? this.getHighlightImage(s.topHighlights[0]) : '/pixel-chaos-football/assets/highlight-card.jpg',
      highlightDesc,
      rarityLabel: s.topHighlights[0]?.rarity,
      mvpName: '9号 前锋 - 锋刃',
      mvpNumber: '9',
      mvpTrait: '大心脏',
      raritySummary,
    });

    // 绑定按钮事件
    uiOverlay.on('click:btn-play-again', this.onPlayAgain);
    uiOverlay.on('click:btn-back-to-start', this.onBackToStart);

    // 键盘快捷键
    this.input.keyboard?.once('keydown-SPACE', () => {
      this.scene.start('MatchScene', { dramaIntensity: 'high' });
    });
    this.input.keyboard?.once('keydown-ESC', () => {
      this.scene.start('StartScene');
    });
  }

  shutdown(): void {
    uiOverlay.off('click:btn-play-again', this.onPlayAgain);
    uiOverlay.off('click:btn-back-to-start', this.onBackToStart);
  }

  /** 根据高光事件选择对应图片 */
  private getHighlightImage(event: MatchEvent): string {
    const base = '/pixel-chaos-football/assets';
    if (event.rarity === 'legendary') {
      const map: Record<string, string> = {
        rare_late_winner: `${base}/legendary-stoppage-winner.jpg`,
        rare_own_goal: `${base}/legendary-own-goal-winner.jpg`,
        rare_halfield_shot: `${base}/rare-halfway-lob.jpg`,
        rare_double_post: `${base}/legendary-stoppage-winner.jpg`,
      };
      return map[event.rareEventId ?? ''] ?? `${base}/event-legendary-moment.jpg`;
    }
    if (event.rarity === 'epic') {
      const map: Record<string, string> = {
        rare_bicycle: `${base}/closeup-bicycle-kick.jpg`,
        rare_line_clearance: `${base}/rare-goal-line-clearance.jpg`,
        rare_post_in: `${base}/rare-post-rebound-goal.jpg`,
        rare_double_save: `${base}/rare-triple-save.jpg`,
        rare_keeper_assist: `${base}/legendary-gk-assist.jpg`,
      };
      return map[event.rareEventId ?? ''] ?? `${base}/event-goal-celebration.jpg`;
    }
    if (event.isRare) {
      const map: Record<string, string> = {
        rare_nutmeg: `${base}/highlight-nutmeg-through.jpg`,
        rare_throughball_outerfoot: `${base}/highlight-outside-foot-pass.jpg`,
        rare_one_two_combo: `${base}/highlight-one-two-pass.jpg`,
        rare_solo_run: `${base}/highlight-one-on-one.jpg`,
        rare_keeper_drop: `${base}/rare-gk-fumble.jpg`,
        rare_ref_block: `${base}/legendary-ref-deflection.jpg`,
      };
      return map[event.rareEventId ?? ''] ?? `${base}/highlight-card.jpg`;
    }
    if (event.outcome === 'missed') return `${base}/event-fail-shot-wide.jpg`;
    if (event.outcome === 'goal') return `${base}/event-goal-celebration.jpg`;
    return `${base}/highlight-card.jpg`;
  }

  /** 聚合稀有度统计 */
  private aggregateRarities(highlights: MatchEvent[]): { rarity: string; count: number }[] {
    const counts: Record<string, number> = {};
    highlights.forEach((e) => {
      counts[e.rarity] = (counts[e.rarity] ?? 0) + 1;
    });
    const order = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
    return order
      .filter((r) => counts[r])
      .map((r) => ({ rarity: r, count: counts[r] }));
  }

  /** 动作中文标签 */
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

  /** 结果中文标签 */
  private getOutcomeLabel(outcome: string): string {
    const labels: Record<string, string> = {
      goal: '破门', saved: '扑救', post: '门柱', missed: '打飞',
      own_goal: '乌龙', turnover: '转换', intercepted: '拦截',
      success: '成功', out: '出界', offside: '越位',
    };
    return labels[outcome] ?? outcome;
  }
}
