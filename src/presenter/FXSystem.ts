// ============================================================
// FXSystem - 特效系统（增强版）
// 职责：粒子、屏幕震动、闪光、镜头缩放、定格、大字横幅
//       扫描线、像素故障、冲击波、金色光芒、进球全屏冲击
// 只消费已生成的 MatchEvent，不改变事件结果
// ============================================================

import Phaser from 'phaser';
import type { FxPreset, FeedbackLevel } from '../types';
import { ConfigLoader } from '../core/ConfigLoader';

export class FXSystem {
  private scene: Phaser.Scene;
  private fxIntensity: number;
  private shakeIntensity: number;
  private bannerText?: Phaser.GameObjects.Text;
  private flashRect?: Phaser.GameObjects.Rectangle;
  private scanlineImage?: Phaser.GameObjects.Image;
  private glitchBars: Phaser.GameObjects.Rectangle[] = [];
  private shockwaveRings: Phaser.GameObjects.Arc[] = [];
  private goldenRays: Phaser.GameObjects.Graphics[] = [];
  private isFrozen: boolean = false;

  constructor(scene: Phaser.Scene, fxIntensity: number = 0.8, shakeIntensity: number = 0.7) {
    this.scene = scene;
    this.fxIntensity = fxIntensity;
    this.shakeIntensity = shakeIntensity;
  }

  /** 播放 FX 预设 */
  play(presetId: string): void {
    const preset = ConfigLoader.getFxPreset(presetId);
    if (!preset) return;

    if (preset.flashAlpha > 0) {
      this.flash(preset.flashColor, preset.flashAlpha * this.fxIntensity);
    }
    if (preset.shakeIntensity > 0) {
      this.shake(preset.shakeIntensity * this.shakeIntensity);
    }
    if (preset.particleCount > 0) {
      this.burstParticles(preset.particleCount, preset.particleColor, preset.level);
    }
    if (preset.zoomScale > 1.0) {
      this.zoomPunch(preset.zoomScale);
    }
    if (preset.freezeMs > 0) {
      this.freeze(preset.freezeMs);
    }
    if (preset.bannerText) {
      this.showBanner(preset.bannerText, preset.bannerColor ?? '#ffffff');
    }
  }

  // ==================== 基础特效 ====================

  /** 闪光效果 */
  flash(color: string, alpha: number): void {
    if (this.flashRect) this.flashRect.destroy();
    const colorNum = Phaser.Display.Color.HexStringToColor(color).color;
    this.flashRect = this.scene.add.rectangle(
      this.scene.scale.width / 2,
      this.scene.scale.height / 2,
      this.scene.scale.width,
      this.scene.scale.height,
      colorNum, alpha,
    );
    this.flashRect.setDepth(9000);
    this.scene.tweens.add({
      targets: this.flashRect,
      alpha: 0,
      duration: 300,
      ease: 'Cubic.easeOut',
      onComplete: () => { this.flashRect?.destroy(); this.flashRect = undefined; },
    });
  }

  /** 屏幕震动 */
  shake(intensity: number): void {
    this.scene.cameras.main.shake(200, intensity * 0.01);
  }

  /** 镜头缩放冲击 */
  zoomPunch(scale: number): void {
    const cam = this.scene.cameras.main;
    const originalZoom = cam.zoom;
    this.scene.tweens.add({
      targets: cam,
      zoom: scale,
      duration: 80,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => { cam.zoom = originalZoom; },
    });
  }

  /** 定格效果 */
  freeze(ms: number): void {
    this.isFrozen = true;
    this.scene.time.delayedCall(ms, () => { this.isFrozen = false; });
  }

  /** 粒子爆发（增强版：带拖尾和发光） */
  burstParticles(count: number, color: string, level: FeedbackLevel): void {
    const colorNum = Phaser.Display.Color.HexStringToColor(color).color;
    const cx = this.scene.scale.width / 2;
    const cy = this.scene.scale.height / 2;

    for (let i = 0; i < count; i++) {
      const size = 2 + Math.random() * (3 + level);
      const particle = this.scene.add.circle(cx, cy, size, colorNum, 1);
      particle.setDepth(8000);
      particle.setBlendMode(Phaser.BlendModes.ADD);

      const angle = Math.random() * Math.PI * 2;
      const speed = 80 + Math.random() * 250 * (level / 3);
      const dx = Math.cos(angle) * speed;
      const dy = Math.sin(angle) * speed;

      this.scene.tweens.add({
        targets: particle,
        x: cx + dx,
        y: cy + dy,
        alpha: 0,
        scale: 0.1,
        duration: 400 + Math.random() * 400,
        ease: 'Cubic.easeOut',
        onComplete: () => { particle.destroy(); },
      });
    }
  }

  // ==================== 高级特效 ====================

  /** 扫描线效果（CRT 风格） */
  scanlines(duration: number = 400): void {
    if (this.scanlineImage) this.scanlineImage.destroy();
    const g = this.scene.add.graphics();
    const w = this.scene.scale.width;
    const h = this.scene.scale.height;
    g.fillStyle(0x000000, 0.15);
    for (let y = 0; y < h; y += 3) {
      g.fillRect(0, y, w, 1);
    }
    g.generateTexture('scanline-overlay', w, h);
    g.destroy();

    this.scanlineImage = this.scene.add.image(0, 0, 'scanline-overlay').setOrigin(0, 0);
    this.scanlineImage.setDepth(9100);
    this.scanlineImage.setAlpha(0);
    this.scene.tweens.add({
      targets: this.scanlineImage,
      alpha: 0.6,
      duration: 100,
      yoyo: true,
      hold: duration - 200,
      onComplete: () => { this.scanlineImage?.destroy(); this.scanlineImage = undefined; },
    });
  }

  /** 像素故障效果（RGB 分离闪烁） */
  glitch(duration: number = 300): void {
    const w = this.scene.scale.width;
    const h = this.scene.scale.height;
    const colors = [0xff00ff, 0x00ffff, 0xff0000];

    for (let i = 0; i < 6; i++) {
      const bar = this.scene.add.rectangle(
        Math.random() * w,
        Math.random() * h,
        50 + Math.random() * 200,
        2 + Math.random() * 8,
        colors[i % 3],
        0.6,
      );
      bar.setDepth(9200);
      bar.setBlendMode(Phaser.BlendModes.ADD);
      this.glitchBars.push(bar);

      this.scene.tweens.add({
        targets: bar,
        x: Math.random() * w,
        alpha: 0,
        duration: 50 + Math.random() * 80,
        onComplete: () => { bar.destroy(); },
      });
    }

    // 整体抖动
    this.scene.time.delayedCall(duration, () => {
      this.glitchBars.forEach(b => b.destroy());
      this.glitchBars = [];
    });
  }

  /** 冲击波环（从中心向外扩散） */
  shockwave(color: number = 0xffffff, maxRadius: number = 400): void {
    const cx = this.scene.scale.width / 2;
    const cy = this.scene.scale.height / 2;
    const ring = this.scene.add.circle(cx, cy, 10, 0x000000, 0);
    ring.setDepth(8500);
    ring.setStrokeStyle(4, color, 1);
    ring.setBlendMode(Phaser.BlendModes.ADD);
    this.shockwaveRings.push(ring);

    this.scene.tweens.add({
      targets: ring,
      radius: maxRadius,
      alpha: 0,
      duration: 500,
      ease: 'Cubic.easeOut',
      onComplete: () => { ring.destroy(); },
    });

    // 第二层环（延迟）
    this.scene.time.delayedCall(100, () => {
      const ring2 = this.scene.add.circle(cx, cy, 10, 0x000000, 0);
      ring2.setDepth(8500);
      ring2.setStrokeStyle(2, color, 0.6);
      ring2.setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: ring2,
        radius: maxRadius * 1.3,
        alpha: 0,
        duration: 600,
        ease: 'Cubic.easeOut',
        onComplete: () => { ring2.destroy(); },
      });
    });
  }

  /** 金色光芒放射（稀有事件专用） */
  goldenRaysEffect(duration: number = 800): void {
    const cx = this.scene.scale.width / 2;
    const cy = this.scene.scale.height / 2;
    const rayCount = 12;
    const g = this.scene.add.graphics();
    g.setDepth(8800);
    g.setBlendMode(Phaser.BlendModes.ADD);

    const drawRays = (progress: number) => {
      g.clear();
      const angleStep = (Math.PI * 2) / rayCount;
      const baseLength = 200 + progress * 300;
      for (let i = 0; i < rayCount; i++) {
        const angle = i * angleStep + progress * 0.5;
        const len = baseLength * (0.7 + Math.random() * 0.3);
        g.fillStyle(0xffd700, 0.3 * (1 - progress));
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(angle - 0.05) * len, cy + Math.sin(angle - 0.05) * len);
        g.lineTo(cx + Math.cos(angle + 0.05) * len, cy + Math.sin(angle + 0.05) * len);
        g.closePath();
        g.fillPath();
      }
    };

    // 用 tween 模拟进度
    const progressObj = { v: 0 };
    this.scene.tweens.add({
      targets: progressObj,
      v: 1,
      duration,
      ease: 'Cubic.easeOut',
      onUpdate: () => drawRays(progressObj.v),
      onComplete: () => { g.destroy(); },
    });
    this.goldenRays.push(g);
  }

  // ==================== 组合演出 ====================

  /** 进球全屏冲击演出 - 1秒强爽感庆典（30秒赛制） */
  goalCinematic(): void {
    // ===== 阶段1 (0-150ms): 瞬间冲击 =====
    this.flash('#ffffff', 1.0);
    this.shake(1.5);
    this.freeze(100);
    this.zoomPunch(1.12);
    this.shockwave(0xffffff, 600);
    this.scanlines(200);

    // ===== 阶段2 (100-400ms): 金色爆发 =====
    this.scene.time.delayedCall(100, () => {
      this.burstParticles(40, '#ffd700', 5);
      this.shockwave(0xffd700, 500);
      this.glitch(150);
      this.flash('#ffd700', 0.5);
    });

    this.scene.time.delayedCall(200, () => {
      this.burstParticles(25, '#00d4ff', 4);
      this.shockwave(0x00d4ff, 450);
    });

    // ===== 阶段3 (350-700ms): 庆典横幅 =====
    this.scene.time.delayedCall(350, () => {
      this.goldenRaysEffect(500);
      this.showBanner('GOAL!!!', '#ffd700');
      this.burstParticles(30, '#ff9f43', 4);
      this.shake(0.6);
    });

    // ===== 阶段4 (600-900ms): 二次爆发 =====
    this.scene.time.delayedCall(600, () => {
      this.burstParticles(20, '#ff00ff', 4);
      this.burstParticles(20, '#00ff88', 4);
      this.flash('#ffffff', 0.3);
      this.shockwave(0xff00ff, 350);
    });

    // ===== 阶段5 (800-1000ms): 收尾 =====
    this.scene.time.delayedCall(800, () => {
      this.burstParticles(15, '#ffd700', 3);
      this.shake(0.4);
    });
  }

  /** 稀有事件特写演出 */
  rareEventCinematic(rarity: string): void {
    const isLegendary = rarity === 'legendary';
    const isEpic = rarity === 'epic';

    if (isLegendary) {
      this.flash('#ffd700', 0.7);
      this.shake(1.0);
      this.goldenRaysEffect(1000);
      this.scanlines(600);
      this.burstParticles(25, '#ffd700', 5);
      this.scene.time.delayedCall(150, () => this.shockwave(0xffd700, 450));
      this.zoomPunch(1.06);
      this.freeze(120);
    } else if (isEpic) {
      this.flash('#ff9f43', 0.5);
      this.shake(0.8);
      this.burstParticles(18, '#ff9f43', 4);
      this.scanlines(400);
      this.zoomPunch(1.04);
    } else {
      this.flash('#a55eea', 0.4);
      this.shake(0.6);
      this.burstParticles(12, '#a55eea', 3);
      this.zoomPunch(1.03);
    }
  }

  /** 关键机会演出（直塞、单刀等） - 增强版 */
  keyChanceCinematic(): void {
    // 1. 青色闪光（更亮）
    this.flash('#00d4ff', 0.4);
    // 2. 中等震动
    this.shake(0.5);
    // 3. 镜头冲击
    this.zoomPunch(1.05);
    // 4. 定格（150ms，能明显感觉到）
    this.freeze(150);
    // 5. 冲击波
    this.shockwave(0x00d4ff, 350);
    // 6. 青色粒子
    this.burstParticles(20, '#00d4ff', 3);
  }

  // ==================== 大字横幅（增强版） ====================

  /** 显示大字横幅（带像素演出） */
  showBanner(text: string, color: string): void {
    if (this.bannerText) this.bannerText.destroy();

    this.bannerText = this.scene.add.text(
      this.scene.scale.width / 2,
      this.scene.scale.height / 2 - 60,
      text,
      {
        fontFamily: "'Press Start 2P', 'Microsoft YaHei', 'SimHei', sans-serif",
        fontSize: '56px',
        color: color,
        stroke: '#000000',
        strokeThickness: 8,
        align: 'center',
        shadow: {
          offsetX: 0, offsetY: 0,
          color: color, blur: 20, stroke: true, fill: true,
        },
      },
    );
    this.bannerText.setOrigin(0.5);
    this.bannerText.setDepth(9500);
    this.bannerText.setScale(0);
    this.bannerText.setAlpha(0);

    // 用局部变量缓存引用，防止中途被销毁导致 undefined
    const banner = this.bannerText;

    // 安全检查辅助函数
    const isAlive = () => banner && banner.scene && banner.active;

    // 入场：Back.easeOut 弹出
    this.scene.tweens.add({
      targets: banner,
      scale: 1.3,
      alpha: 1,
      duration: 200,
      ease: 'Back.easeOut',
      onComplete: () => {
        if (!isAlive()) return;
        // 像素抖动
        this.glitch(150);
        // 收缩
        this.scene.tweens.add({
          targets: banner,
          scale: 1,
          duration: 100,
          yoyo: true,
          hold: 700,
          onComplete: () => {
            if (!isAlive()) return;
            // 退场：上飘淡出
            const fadeY = banner.y - 40;
            this.scene.tweens.add({
              targets: banner,
              alpha: 0,
              y: fadeY,
              scale: 0.8,
              duration: 250,
              onComplete: () => {
                banner?.destroy();
                if (this.bannerText === banner) this.bannerText = undefined;
              },
            });
          },
        });
      },
    });
  }

  /** 是否正在定格 */
  getIsFrozen(): boolean { return this.isFrozen; }

  /** 设置特效强度 */
  setIntensity(fx: number, shake: number): void {
    this.fxIntensity = fx;
    this.shakeIntensity = shake;
  }

  /** 清理 */
  destroy(): void {
    this.bannerText?.destroy();
    this.flashRect?.destroy();
    this.scanlineImage?.destroy();
    this.glitchBars.forEach(b => b.destroy());
    this.shockwaveRings.forEach(r => r.destroy());
    this.goldenRays.forEach(g => g.destroy());
    this.glitchBars = [];
    this.shockwaveRings = [];
    this.goldenRays = [];
  }
}
