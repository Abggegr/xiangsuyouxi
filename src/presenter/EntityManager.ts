// ============================================================
// EntityManager - 视觉实体管理器
// 职责：管理球员精灵和足球精灵的位置、带球者追踪、事件动画
// 让比赛"看得见"——带球者有光环、球跟着人走、事件触发可见的动作
// 主语永远是"带球的球员"——防守时聚焦附近的防守球员
// ============================================================

import Phaser from 'phaser';
import type { MatchEvent, PitchZone, Possession } from '../types';
import type { RNG } from '../core/RNG';

// 球场尺寸常量
const PITCH = {
  W: 960, H: 540,
  TOP: 80, BOTTOM: 440,
  CY: 260, // 球场中心Y
  GOAL_HOME: 60, // 左球门X
  GOAL_AWAY: 900, // 右球门X
};

// 区域 → 球的X坐标（主队从左往右攻）
const ZONE_X: Record<PitchZone, number> = {
  own_box: 90, own_half: 230, midfield: 400, opp_half: 600, opp_box: 850,
};

export class EntityManager {
  private scene: Phaser.Scene;
  private players: Phaser.GameObjects.Image[];
  private ball: Phaser.GameObjects.Image;
  private rng: RNG;
  private carrierAura: Phaser.GameObjects.Arc;
  private carrierIndex = 5; // 默认主队前锋
  private currentZone: PitchZone;
  private currentPossession: Possession;
  private isAnimating = false;
  private idleTime = 0;

  constructor(
    scene: Phaser.Scene,
    players: Phaser.GameObjects.Image[],
    ball: Phaser.GameObjects.Image,
    rng: RNG,
    initialZone: PitchZone,
    initialPossession: Possession,
  ) {
    this.scene = scene;
    this.players = players;
    this.ball = ball;
    this.rng = rng;
    this.currentZone = initialZone;
    this.currentPossession = initialPossession;

    // 创建带球者光环
    this.carrierAura = scene.add.circle(0, 0, 14, 0xffdd00, 0.15);
    this.carrierAura.setDepth(4);
    this.carrierAura.setStrokeStyle(1.5, 0xffdd00, 0.7);
    this.carrierAura.setVisible(false);

    // 初始阵型（立即定位）
    this.updateFormation(true);
  }

  /** 强制重置（超时保护用） */
  forceReset(): void {
    this.isAnimating = false;
    // 停止所有 tweens
    this.scene.tweens.killAll();
    // 重置球员位置到阵型默认位置
    this.currentZone = 'midfield';
    this.updateFormation(true);
  }

  // ==================== 每帧更新 ====================

  update(deltaMs: number, zone: PitchZone, possession: Possession): void {
    // 阵型更新（非动画中）
    if (!this.isAnimating) {
      if (zone !== this.currentZone || possession !== this.currentPossession) {
        this.currentZone = zone;
        this.currentPossession = possession;
        this.updateFormation();
      }

      // 混合方案：按角色差异化微调位置
      if (this.carrierIndex >= 0) {
        this.updatePlayerRoles(deltaMs);
      }
    }

    // 球跟着带球者（非动画中）
    if (!this.isAnimating && this.carrierIndex >= 0) {
      const c = this.players[this.carrierIndex];
      this.ball.setPosition(c.x + 8, c.y + 6);
    }

    // 光环跟随带球者
    if (this.carrierIndex >= 0) {
      const c = this.players[this.carrierIndex];
      this.carrierAura.setPosition(c.x, c.y);
      this.carrierAura.setVisible(true);
      this.idleTime += deltaMs;
      const pulse = 1 + Math.sin(this.idleTime / 200) * 0.08;
      this.carrierAura.setScale(pulse);
    } else {
      this.carrierAura.setVisible(false);
    }
  }

  /**
   * 按角色差异化微调位置（混合方案 - 平时行为）
   * - 进攻方：前锋前插、中场跟进接应、后卫保持
   * - 防守方：最近防守者向持球者逼近施压，其他保持阵型
   */
  private updatePlayerRoles(deltaMs: number): void {
    const isHomeAttacking = this.currentPossession === 'home';
    const ballX = this.ball.x;
    const ballY = this.ball.y;
    const moveSpeed = 0.008 * deltaMs; // 微调速度（比之前的 0.012 更慢）

    this.players.forEach((player, i) => {
      if (i === this.carrierIndex) return; // 跳过带球者

      const isHomePlayer = i < 7;
      const isAttacker = isHomePlayer === isHomeAttacking; // 是否为进攻方
      // 位置角色：0-2=后卫, 3-4=中场, 5-6=前锋 (home); 7-9=后卫, 10-11=中场, 12-13=前锋 (away)
      const posInTeam = i % 7;
      const isForward = posInTeam >= 6;     // 前锋
      const isMidfield = posInTeam >= 3 && posInTeam < 6; // 中场
      const isDefender = posInTeam < 3;     // 后卫

      let targetX = player.x;
      let targetY = player.y;

      if (isAttacker) {
        // 进攻方：向球的方向适度靠近
        const dx = ballX - player.x;
        const dy = ballY - player.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (isForward && dist > 40) {
          // 前锋：前插，向球的方向靠近但保持一定距离
          targetX = player.x + dx * 0.3;
          targetY = player.y + dy * 0.2;
        } else if (isMidfield && dist > 60) {
          // 中场：跟进接应，靠近速度慢一些
          targetX = player.x + dx * 0.15;
          targetY = player.y + dy * 0.1;
        }
        // 后卫：保持阵型不动
      } else {
        // 防守方：最近防守者逼近持球者施压
        const carrier = this.players[this.carrierIndex];
        const dx = carrier.x - player.x;
        const dy = carrier.y - player.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (isDefender && dist < 120 && dist > 25) {
          // 后卫：距离持球者近时上前逼抢
          targetX = player.x + dx * 0.25;
          targetY = player.y + dy * 0.2;
        } else if (isMidfield && dist < 100 && dist > 35) {
          // 中场：适度回防
          targetX = player.x + dx * 0.12;
          targetY = player.y + dy * 0.1;
        }
        // 前锋：基本不回防，保持前场
      }

      // 平滑移动到目标位置
      const lerp = Math.min(moveSpeed, 0.05);
      const newX = player.x + (targetX - player.x) * lerp;
      const newY = player.y + (targetY - player.y) * lerp;
      player.x = Phaser.Math.Clamp(newX, 30, PITCH.W - 30);
      player.y = Phaser.Math.Clamp(newY, PITCH.TOP + 15, PITCH.BOTTOM - 15);
    });
  }

  // ==================== 阵型管理 ====================

  private updateFormation(instant = false): void {
    const positions = this.getFormationPositions(this.currentZone, this.currentPossession);
    positions.forEach((pos, i) => {
      if (i >= this.players.length) return;
      if (instant) {
        this.players[i].setPosition(pos.x, pos.y);
      } else {
        this.scene.tweens.add({
          targets: this.players[i],
          x: pos.x, y: pos.y,
          duration: 350,
          ease: 'Sine.easeOut',
        });
      }
    });
    this.carrierIndex = this.calcCarrierIndex();
  }

  /** 计算两队14名球员的位置 */
  private getFormationPositions(zone: PitchZone, possession: Possession): { x: number; y: number }[] {
    const home = this.getTeamFormation(zone, true, possession === 'home');
    const away = this.getTeamFormation(zone, false, possession === 'away');
    return [...home, ...away];
  }

  /** 单队7人阵型：[GK, DEF, DEF, MID, MID, FWD, FWD] */
  private getTeamFormation(zone: PitchZone, isHome: boolean, hasBall: boolean): { x: number; y: number }[] {
    const ballX = isHome ? ZONE_X[zone] : (PITCH.W - ZONE_X[zone]);
    const dir = isHome ? 1 : -1; // 进攻方向
    const goalX = isHome ? PITCH.GOAL_HOME : PITCH.GOAL_AWAY;
    const cy = PITCH.CY;
    // 用 rng 产生确定性抖动，避免 Math.random()
    const jitter1 = (this.rng.nextFloat() - 0.5) * 30;
    const jitter2 = (this.rng.nextFloat() - 0.5) * 20;

    if (hasBall) {
      // 进攻阵型：球员向前展开
      return [
        { x: goalX, y: cy },                              // GK 守门
        { x: ballX - 110 * dir, y: cy - 75 },             // DEF 左
        { x: ballX - 110 * dir, y: cy + 75 },             // DEF 右
        { x: ballX - 50 * dir, y: cy - 45 },              // MID 左
        { x: ballX - 50 * dir, y: cy + 45 },              // MID 右
        { x: ballX, y: cy + jitter1 },                    // FWD1（带球者）
        { x: ballX - 35 * dir, y: cy + 55 + jitter2 },    // FWD2
      ];
    } else {
      // 防守阵型：球员收缩，靠近球门
      const ballSide = isHome ? ZONE_X[zone] : (PITCH.W - ZONE_X[zone]);
      const shift = (ballSide - goalX) * 0.35; // 向球方向移动35%
      return [
        { x: goalX, y: cy },                              // GK
        { x: goalX + (55 + shift) * dir, y: cy - 65 },    // DEF
        { x: goalX + (55 + shift) * dir, y: cy + 65 },    // DEF
        { x: goalX + (95 + shift) * dir, y: cy - 35 },    // MID
        { x: goalX + (95 + shift) * dir, y: cy + 35 },    // MID
        { x: goalX + (130 + shift) * dir, y: cy - 55 },   // FWD
        { x: goalX + (130 + shift) * dir, y: cy + 55 },   // FWD
      ];
    }
  }

  /** 带球者索引：进攻方前锋 */
  private calcCarrierIndex(): number {
    return this.currentPossession === 'home' ? 5 : 12;
  }

  // ==================== 事件动画 ====================

  /** 根据事件类型播放动画，完成后回调 */
  animateEvent(event: MatchEvent, onComplete: () => void): void {
    this.isAnimating = true;

    // carrierIndex 保护：如果无效则静默重置（-1 是合法的"无人控球"状态）
    if (this.carrierIndex < 0 || this.carrierIndex >= this.players.length || !this.players[this.carrierIndex]) {
      this.carrierIndex = this.calcCarrierIndex();
    }

    // 安全回调包装器：确保回调只被调用一次
    let called = false;
    const safeCallback = () => {
      if (called) return;
      called = true;
      this.isAnimating = false;
      try {
        onComplete();
      } catch (e) {
        console.error('[EntityManager] onComplete 异常:', e);
      }
    };

    switch (event.actionType) {
      case 'short_pass':
      case 'long_pass':
      case 'cross':
        this.animatePass(event, safeCallback);
        break;
      case 'through_ball':
        this.animateThroughBall(event, safeCallback);
        break;
      case 'shot':
      case 'long_shot':
      case 'header':
      case 'volley':
        this.animateShot(event, safeCallback);
        break;
      case 'dribble':
      case 'breakthrough':
        this.animateDribble(event, safeCallback);
        break;
      case 'tackle':
      case 'interception':
      case 'block':
      case 'clearance':
        this.animateDefense(event, safeCallback);
        break;
      case 'keeper_save':
      case 'keeper_rush':
        this.animateSave(event, safeCallback);
        break;
      case 'scramble':
        this.animateScramble(event, safeCallback);
        break;
      default:
        this.animateGeneric(event, safeCallback);
    }
  }

  /** 传球动画：球员踢球 → 球弧线飞向队友 → 接球 */
  private animatePass(event: MatchEvent, onComplete: () => void): void {
    const isHome = event.possession === 'home';
    const carrier = this.players[this.carrierIndex];
    // 目标队友（中场或另一个前锋）
    const targetIdx = isHome
      ? (this.rng.chance(0.5) ? 3 : 6)
      : (this.rng.chance(0.5) ? 10 : 13);
    const target = this.players[targetIdx];
    const toX = target.x;
    const toY = target.y;
    const startX = carrier.x;
    const startY = carrier.y;
    const kickDir = isHome ? 1 : -1;

    // 阶段1：球员踢球动作（短暂前冲）
    this.scene.tweens.add({
      targets: carrier,
      x: startX + 10 * kickDir,
      duration: 100,
      ease: 'Quad.easeOut',
      yoyo: true,
      onComplete: () => {
        // 球离开球员
        this.ball.setPosition(startX + 8 * kickDir, startY);

        // 阶段2：球弧线飞向目标（抛物线轨迹）
        const flightDuration = 400;
        const ballStartX = this.ball.x;
        const ballStartY = this.ball.y;
        const arcHeight = 25;

        this.scene.tweens.add({
          targets: this.ball,
          duration: flightDuration,
          ease: 'Sine.easeInOut',
          onUpdate: (tween) => {
            const progress = tween.progress;
            const curX = ballStartX + (toX - ballStartX) * progress;
            const baseY = ballStartY + (toY - ballStartY) * progress;
            const arcOffset = Math.sin(progress * Math.PI) * arcHeight;
            this.ball.setPosition(curX, baseY - arcOffset);
          },
          onComplete: () => {
            if (event.outcome === 'intercepted' || event.outcome === 'turnover') {
              // 被拦截 → 防守方拿球
              this.carrierIndex = isHome ? 8 : 1;
              const def = this.players[this.carrierIndex];
              this.ball.setPosition(def.x + 8, def.y + 6);
            } else {
              // 成功 → 目标队友接球
              this.carrierIndex = targetIdx;
            }
            this.isAnimating = false;
            onComplete();
          },
        });
      },
    });
  }

  /** 直塞球动画：球员传球到前锋前方的空当，前锋跑动接球 */
  private animateThroughBall(event: MatchEvent, onComplete: () => void): void {
    const isHome = event.possession === 'home';
    const carrier = this.players[this.carrierIndex];
    const dir = isHome ? 1 : -1;

    // 前锋队友（跑位接球）
    const fwdIdx = isHome ? 6 : 13;
    const fwd = this.players[fwdIdx];

    // 直塞目标：前锋前方 80px 的空当
    const targetX = Phaser.Math.Clamp(fwd.x + 80 * dir, 50, PITCH.W - 50);
    const targetY = Phaser.Math.Clamp(fwd.y + (this.rng.nextFloat() - 0.5) * 60, PITCH.TOP + 20, PITCH.BOTTOM - 20);

    const startX = carrier.x;
    const startY = carrier.y;
    const kickDir = dir;

    // 阶段1：球员踢球动作
    this.scene.tweens.add({
      targets: carrier,
      x: startX + 10 * kickDir,
      duration: 100,
      ease: 'Quad.easeOut',
      yoyo: true,
      onComplete: () => {
        // 球离开球员
        this.ball.setPosition(startX + 8 * kickDir, startY);

        // 阶段2：球快速直线飞向空当（直塞球速度快、轨迹平）
        const ballStartX = this.ball.x;
        const ballStartY = this.ball.y;
        const flightDuration = 350;

        this.scene.tweens.add({
          targets: this.ball,
          duration: flightDuration,
          ease: 'Quad.easeOut',
          onUpdate: (tween) => {
            const progress = tween.progress;
            const curX = ballStartX + (targetX - ballStartX) * progress;
            const curY = ballStartY + (targetY - ballStartY) * progress;
            this.ball.setPosition(curX, curY);
          },
          onComplete: () => {
            // 阶段3：前锋跑向落点接球
            this.scene.tweens.add({
              targets: fwd,
              x: targetX,
              y: targetY,
              duration: 300,
              ease: 'Sine.easeOut',
              onUpdate: () => {
                this.ball.setPosition(fwd.x + 8 * dir, fwd.y + 6);
              },
              onComplete: () => {
                if (event.outcome === 'intercepted' || event.outcome === 'turnover') {
                  // 被拦截
                  this.carrierIndex = isHome ? 8 : 1;
                  const def = this.players[this.carrierIndex];
                  this.ball.setPosition(def.x + 8, def.y + 6);
                } else {
                  // 成功接球
                  this.carrierIndex = fwdIdx;
                }
                this.isAnimating = false;
                onComplete();
              },
            });
          },
        });
      },
    });
  }

  /** 射门动画：球员踢球 → 球弧线飞向球门 → 结果判定 */
  private animateShot(event: MatchEvent, onComplete: () => void): void {
    const isHome = event.possession === 'home';
    const carrier = this.players[this.carrierIndex];
    const goalX = isHome ? PITCH.GOAL_AWAY : PITCH.GOAL_HOME;
    const goalY = PITCH.CY + (this.rng.nextFloat() - 0.5) * 90;
    const startX = carrier.x;
    const startY = carrier.y;

    // 阶段1：球员踢球动作（前冲 150ms → 回弹 100ms）
    const kickDir = isHome ? 1 : -1;
    this.scene.tweens.add({
      targets: carrier,
      x: startX + 15 * kickDir,
      duration: 150,
      ease: 'Quad.easeOut',
      yoyo: true,
      onComplete: () => {
        // 球离开球员
        this.ball.setPosition(startX + 10 * kickDir, startY);

        // 阶段2：球弧线飞向球门（600ms，带抛物线）
        const flightDuration = 600;
        const startX2 = this.ball.x;
        const startY2 = this.ball.y;
        const arcHeight = 40; // 抛物线最高点偏移

        // 使用 onUpdate 计算弧线轨迹
        const tween = this.scene.tweens.add({
          targets: this.ball,
          duration: flightDuration,
          ease: 'Quad.easeIn',
          onUpdate: (tween) => {
            const progress = tween.progress;
            // 线性插值 X
            const curX = startX2 + (goalX - startX2) * progress;
            // 抛物线 Y：start → peak → goal
            const baseY = startY2 + (goalY - startY2) * progress;
            const arcOffset = Math.sin(progress * Math.PI) * arcHeight;
            this.ball.setPosition(curX, baseY - arcOffset);
          },
          onComplete: () => {
            // 阶段3：根据结果显示不同结果
            if (event.outcome === 'goal') {
              // 进球 → 球进网，网晃效果，然后回到中场
              this.carrierIndex = -1;
              this.scene.cameras.main.shake(200, 0.01);
              this.scene.tweens.add({
                targets: this.ball,
                x: goalX + 10 * kickDir,
                y: goalY,
                duration: 200,
                ease: 'Bounce.easeOut',
                onComplete: () => {
                  this.scene.tweens.add({
                    targets: this.ball,
                    x: PITCH.W / 2, y: PITCH.CY,
                    duration: 400,
                    delay: 400,
                    ease: 'Power2',
                    onComplete: () => {
                      this.isAnimating = false;
                      onComplete();
                    },
                  });
                },
              });
            } else if (event.outcome === 'saved' || event.outcome === 'blocked') {
              // 被扑出 → 球弹向门将
              const keeperIdx = isHome ? 7 : 0;
              const keeper = this.players[keeperIdx];
              this.carrierIndex = keeperIdx;
              this.scene.tweens.add({
                targets: this.ball,
                x: keeper.x + 8, y: keeper.y + 6,
                duration: 300,
                ease: 'Bounce.easeOut',
                onComplete: () => {
                  this.isAnimating = false;
                  onComplete();
                },
              });
            } else if (event.outcome === 'post') {
              // 中柱 → 球弹开 + 震动
              this.carrierIndex = -1;
              this.scene.cameras.main.shake(150, 0.008);
              const bounceY = this.rng.chance(0.5) ? 60 : -60;
              this.scene.tweens.add({
                targets: this.ball,
                x: goalX - 50 * kickDir,
                y: goalY + bounceY,
                duration: 300,
                ease: 'Bounce.easeOut',
                onComplete: () => {
                  this.isAnimating = false;
                  onComplete();
                },
              });
            } else {
              // 打偏 → 球飞向场外
              this.carrierIndex = -1;
              const missY = this.rng.chance(0.5) ? 120 : -120;
              this.scene.tweens.add({
                targets: this.ball,
                x: goalX + 20 * kickDir,
                y: goalY + missY,
                duration: 350,
                ease: 'Sine.easeOut',
                onComplete: () => {
                  this.isAnimating = false;
                  onComplete();
                },
              });
            }
          },
        });
      },
    });
  }

  /** 盘带动画：带球者带球向前推进（大幅移动） */
  private animateDribble(event: MatchEvent, onComplete: () => void): void {
    const carrier = this.players[this.carrierIndex];
    const isHome = event.possession === 'home';
    const dir = isHome ? 1 : -1;
    // 大幅推进 90 像素，让动作明显可见
    const newX = Phaser.Math.Clamp(carrier.x + 90 * dir, 40, PITCH.W - 40);
    const newY = Phaser.Math.Clamp(
      carrier.y + (this.rng.nextFloat() - 0.5) * 50,
      PITCH.TOP + 20, PITCH.BOTTOM - 20,
    );

    // 阶段1：球员带球移动
    this.scene.tweens.add({
      targets: carrier,
      x: newX, y: newY,
      duration: 500,
      ease: 'Sine.easeOut',
      onUpdate: () => {
        // 球跟着球员脚下
        this.ball.setPosition(carrier.x + 8 * dir, carrier.y + 6);
      },
      onComplete: () => {
        if (event.outcome === 'turnover' || event.outcome === 'intercepted') {
          // 被抢断 → 防守方拿球
          this.carrierIndex = isHome ? 8 : 1;
          const def = this.players[this.carrierIndex];
          this.ball.setPosition(def.x + 8, def.y + 6);
        }
        this.isAnimating = false;
        onComplete();
      },
    });
  }

  /** 防守动画：防守球员冲向球，抢断后带球移动 */
  private animateDefense(event: MatchEvent, onComplete: () => void): void {
    const isHome = event.possession === 'home';
    // 防守方最近的防守球员
    const defIdx = isHome ? 8 : 1;
    const defender = this.players[defIdx];
    const ballX = this.ball.x;
    const ballY = this.ball.y;

    // 阶段1：防守球员冲向球（快速冲刺）
    this.scene.tweens.add({
      targets: defender,
      x: ballX, y: ballY,
      duration: 250,
      ease: 'Quad.easeIn',
      onComplete: () => {
        if (event.outcome === 'success' || event.outcome === 'intercepted') {
          // 防守成功 → 防守球员拿球，向后带一步
          this.carrierIndex = defIdx;
          const dir = isHome ? -1 : 1;
          const retreatX = Phaser.Math.Clamp(defender.x + 40 * dir, 40, PITCH.W - 40);
          this.scene.tweens.add({
            targets: defender,
            x: retreatX,
            duration: 250,
            ease: 'Sine.easeOut',
            onUpdate: () => {
              this.ball.setPosition(defender.x + 8, defender.y + 6);
            },
            onComplete: () => {
              this.isAnimating = false;
              onComplete();
            },
          });
        } else {
          // 防守失败 → 球员回到原位
          this.isAnimating = false;
          onComplete();
        }
      },
    });
  }

  /** 扑救动画：门将冲向球再回门 */
  private animateSave(event: MatchEvent, onComplete: () => void): void {
    const isHome = event.possession === 'home';
    const keeperIdx = isHome ? 7 : 0;
    const keeper = this.players[keeperIdx];
    const ballX = this.ball.x;
    const ballY = this.ball.y;
    const goalX = isHome ? PITCH.GOAL_AWAY : PITCH.GOAL_HOME;

    // 门将扑向球
    this.scene.tweens.add({
      targets: keeper,
      x: ballX, y: ballY,
      duration: 200,
      ease: 'Sine.easeOut',
      onComplete: () => {
        // 门将回到球门
        this.scene.tweens.add({
          targets: keeper,
          x: goalX, y: PITCH.CY,
          duration: 250,
          delay: 100,
          ease: 'Sine.easeInOut',
          onComplete: () => {
            if (event.outcome === 'saved' || event.outcome === 'success') {
              this.carrierIndex = keeperIdx;
            }
            this.isAnimating = false;
            onComplete();
          },
        });
      },
    });
  }

  /** 争抢动画：双方球员冲向球，胜方拿球 */
  private animateScramble(event: MatchEvent, onComplete: () => void): void {
    const isHome = event.possession === 'home';
    const ballX = this.ball.x;
    const ballY = this.ball.y;

    // 争抢双方：最近的 home 和 away 球员
    let homeIdx = 0, awayIdx = 8;
    let homeDist = Infinity, awayDist = Infinity;
    this.players.forEach((p, i) => {
      const d = Math.hypot(p.x - ballX, p.y - ballY);
      if (i < 8 && d < homeDist) { homeDist = d; homeIdx = i; }
      if (i >= 8 && d < awayDist) { awayDist = d; awayIdx = i; }
    });

    const homePlayer = this.players[homeIdx];
    const awayPlayer = this.players[awayIdx];

    // 阶段1：双方同时冲向球
    this.scene.tweens.add({
      targets: homePlayer,
      x: ballX, y: ballY,
      duration: 300,
      ease: 'Quad.easeIn',
    });
    this.scene.tweens.add({
      targets: awayPlayer,
      x: ballX, y: ballY,
      duration: 300,
      ease: 'Quad.easeIn',
      onComplete: () => {
        if (event.outcome === 'goal') {
          // 凌空抽射进球 → 胜方射门动画
          const shooter = isHome ? homePlayer : awayPlayer;
          this.carrierIndex = isHome ? homeIdx : awayIdx;
          const goalX = isHome ? PITCH.GOAL_AWAY : PITCH.GOAL_HOME;
          this.scene.cameras.main.shake(200, 0.01);
          this.scene.tweens.add({
            targets: this.ball,
            x: goalX, y: PITCH.CY,
            duration: 400,
            ease: 'Quad.easeIn',
            onComplete: () => {
              this.carrierIndex = -1;
              this.isAnimating = false;
              onComplete();
            },
          });
        } else if (event.outcome === 'out' || event.outcome === 'foul') {
          // 出界/犯规 → 球弹开
          this.carrierIndex = -1;
          this.scene.tweens.add({
            targets: this.ball,
            x: ballX + (this.rng.nextFloat() - 0.5) * 100,
            y: ballY + (this.rng.nextFloat() - 0.5) * 100,
            duration: 250,
            ease: 'Sine.easeOut',
            onComplete: () => { this.isAnimating = false; onComplete(); },
          });
        } else {
          // 争抢成功 → 胜方拿球
          this.carrierIndex = isHome ? homeIdx : awayIdx;
          const winner = isHome ? homePlayer : awayPlayer;
          this.ball.setPosition(winner.x + 8, winner.y + 6);
          this.isAnimating = false;
          onComplete();
        }
      },
    });
  }

  /** 通用动画：短暂等待 */
  private animateGeneric(event: MatchEvent, onComplete: () => void): void {
    window.setTimeout(() => {
      if (event.outcome === 'turnover' || event.outcome === 'intercepted') {
        const isHome = event.possession === 'home';
        this.carrierIndex = isHome ? 8 : 1;
      }
      onComplete();
    }, 200);
  }

  // ==================== 工具方法 ====================

  getCarrierIndex(): number {
    return this.carrierIndex;
  }

  isBusy(): boolean {
    return this.isAnimating;
  }

  reset(zone: PitchZone, possession: Possession): void {
    this.currentZone = zone;
    this.currentPossession = possession;
    this.carrierIndex = this.calcCarrierIndex();
    this.isAnimating = false;
    this.updateFormation(true);
  }
}
