// ============================================================
// BootScene - 资源预加载
// MVP 使用程序生成像素纹理，不依赖外部资源
// ============================================================

import Phaser from 'phaser';
import { AudioManager } from '../audio/AudioManager';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload(): void {
    // 生成所有需要的像素纹理
    this.createPixelTextures();
  }

  create(): void {
    // 初始化音频系统（AudioContext 会处于 suspended 状态，等待用户交互后 resume）
    AudioManager.getInstance().init();

    // 跳转到开始页
    this.scene.start('StartScene');
  }

  /** 程序生成像素纹理 */
  private createPixelTextures(): void {
    // 球员纹理 - 详细版（24x28）
    this.createDetailedPlayerTexture('player_home', '#00D4FF', '#0A2540', '#FFCCA8', '10');
    this.createDetailedPlayerTexture('player_away', '#FF3333', '#1A0A0A', '#FFCCA8', '7');
    this.createDetailedPlayerTexture('player_home_carrier', '#00D4FF', '#0A2540', '#FFCCA8', '10', true);
    this.createDetailedPlayerTexture('player_away_carrier', '#FF3333', '#1A0A0A', '#FFCCA8', '7', true);
    // 高亮纹理（用于裁判或特殊标记）
    this.createDetailedPlayerTexture('player_highlight', '#FFDD00', '#FF8800', '#FFCCA8', '★');

    // 足球纹理
    this.createBallTexture('ball');

    // 球场草地纹理
    this.createGrassTexture('grass');

    // 粒子纹理
    this.createParticleTexture('particle');

    // 按钮纹理
    this.createButtonTexture('btn_a', '#ff6b35', '#cc4411');
    this.createButtonTexture('btn_b', '#00d9ff', '#0066aa');
    this.createButtonTexture('btn_a_pressed', '#ff8855', '#ff4411');
    this.createButtonTexture('btn_b_pressed', '#33eeff', '#0088cc');
  }

  private createPlayerTexture(key: string, color: string, colorDark: string): void {
    const g = this.make.graphics({ x: 0, y: 0 });
    const size = 16;

    // 身体
    g.fillStyle(Phaser.Display.Color.HexStringToColor(color).color);
    g.fillRect(4, 6, 8, 6);
    // 头
    g.fillRect(5, 2, 6, 4);
    // 腿
    g.fillStyle(Phaser.Display.Color.HexStringToColor(colorDark).color);
    g.fillRect(4, 12, 3, 4);
    g.fillRect(9, 12, 3, 4);
    // 阴影
    g.fillStyle(0x000000, 0.2);
    g.fillRect(4, 5, 8, 1);

    g.generateTexture(key, size, size);
    g.destroy();
  }

  /**
   * 详细球员纹理（重绘版）
   * 24x28 像素，比例更自然的人物造型
   * 绘制顺序：头发 → 头部 → 球衣+号码 → 短裤 → 双腿 → 球鞋
   * 去掉了方向箭头，头部更大更清晰
   */
  private createDetailedPlayerTexture(
    key: string,
    jerseyColor: string,
    shortsColor: string,
    skinColor: string,
    number: string,
    isCarrier: boolean = false
  ): void {
    const w = 24;
    const h = 28;

    const g = this.make.graphics({ x: 0, y: 0 });

    // 颜色转换
    const jersey = Phaser.Display.Color.HexStringToColor(jerseyColor).color;
    const shorts = Phaser.Display.Color.HexStringToColor(shortsColor).color;
    const skin = Phaser.Display.Color.HexStringToColor(skinColor).color;
    const hair = 0x2a1a0a;
    const shoe = 0x1a1a1a;
    const white = 0xffffff;

    // 持球者版本：球衣颜色加亮（混入 20% 白色）
    let finalJersey = jersey;
    if (isCarrier) {
      const c = Phaser.Display.Color.IntegerToColor(jersey);
      const r = Math.min(255, Math.round(c.red * 0.8 + 255 * 0.2));
      const gC = Math.min(255, Math.round(c.green * 0.8 + 255 * 0.2));
      const b = Math.min(255, Math.round(c.blue * 0.8 + 255 * 0.2));
      finalJersey = Phaser.Display.Color.GetColor(r, gC, b);
    }

    // 辅助函数：绘制矩形
    const fillRect = (x: number, y: number, rw: number, rh: number) => {
      g.fillRect(x, y, rw, rh);
    };

    // 1. 头发（深色，8x2，覆盖头顶全宽）
    g.fillStyle(hair);
    fillRect(8, 0, 8, 2);

    // 2. 头部（skinColor，8x6，y=2）
    g.fillStyle(skin);
    fillRect(8, 2, 8, 6);

    // 3. 球衣（jerseyColor，12x8，y=8）+ 球衣号码
    g.fillStyle(finalJersey);
    fillRect(6, 8, 12, 8);

    // 球衣号码（白色像素字）
    g.fillStyle(white);
    const numY = 9;
    if (number === '7') {
      // '7' 单数字 3x5，居中（球衣 x=6..18 宽 12；3 宽 → x=9）
      const numX = 9;
      fillRect(numX, numY, 3, 1);       // 顶横
      fillRect(numX + 2, numY + 1, 1, 1);
      fillRect(numX + 1, numY + 2, 1, 1);
      fillRect(numX + 1, numY + 3, 1, 1);
      fillRect(numX + 1, numY + 4, 1, 1);
    } else if (number === '10') {
      // '1' + '0' 共约 5 宽，居中（球衣 x=6..18 → 起始 x=8）
      const numX = 8;
      // '1'（1 宽竖线）
      fillRect(numX, numY, 1, 5);
      // '0'（3x5 方框，起始 numX+2）
      const zeroX = numX + 2;
      fillRect(zeroX, numY, 3, 1);       // 顶
      fillRect(zeroX, numY + 4, 3, 1);   // 底
      fillRect(zeroX, numY, 1, 5);       // 左
      fillRect(zeroX + 2, numY, 1, 5);   // 右
    }

    // 4. 短裤（shortsColor，12x3，y=16）
    g.fillStyle(shorts);
    fillRect(6, 16, 12, 3);

    // 5. 袜子（shortsColor，8x4，y=19）— 和短裤同色，视觉上腿和身体连为一体
    g.fillStyle(shorts);
    fillRect(8, 19, 4, 4);   // 左袜 (x=8-11)
    fillRect(12, 19, 4, 4);  // 右袜 (x=12-15)

    // 6. 球鞋（深色，4x2，y=23）
    g.fillStyle(shoe);
    fillRect(8, 23, 4, 2);   // 左鞋 (x=8-11)
    fillRect(12, 23, 4, 2);  // 右鞋 (x=12-15)

    // 7. 球衣边缘高光（持球者加亮效果更明显）
    if (isCarrier) {
      g.fillStyle(white, 0.3);
      fillRect(6, 8, 12, 1);  // 球衣顶部高光
    }

    g.generateTexture(key, w, h);
    g.destroy();
  }

  private createBallTexture(key: string): void {
    const g = this.make.graphics({ x: 0, y: 0 });
    g.fillStyle(0xffffff);
    g.fillCircle(4, 4, 4);
    g.fillStyle(0x000000);
    g.fillRect(3, 2, 2, 2);
    g.fillRect(5, 4, 2, 2);
    g.fillRect(2, 5, 2, 2);
    g.generateTexture(key, 8, 8);
    g.destroy();
  }

  private createGrassTexture(key: string): void {
    const g = this.make.graphics({ x: 0, y: 0 });
    // 深绿底色
    g.fillStyle(0x1a5d1a);
    g.fillRect(0, 0, 32, 32);
    // 浅绿条纹
    g.fillStyle(0x227722);
    g.fillRect(0, 0, 32, 16);
    // 草点
    g.fillStyle(0x2a8a2a);
    for (let i = 0; i < 8; i++) {
      g.fillRect(Math.random() * 32, Math.random() * 32, 1, 1);
    }
    g.generateTexture(key, 32, 32);
    g.destroy();
  }

  private createParticleTexture(key: string): void {
    const g = this.make.graphics({ x: 0, y: 0 });
    g.fillStyle(0xffffff);
    g.fillCircle(2, 2, 2);
    g.generateTexture(key, 4, 4);
    g.destroy();
  }

  private createButtonTexture(key: string, color: string, colorDark: string): void {
    const g = this.make.graphics({ x: 0, y: 0 });
    const w = 80;
    const h = 80;

    // 主体
    g.fillStyle(Phaser.Display.Color.HexStringToColor(colorDark).color);
    g.fillRoundedRect(0, 4, w, h - 4, 6);
    g.fillStyle(Phaser.Display.Color.HexStringToColor(color).color);
    g.fillRoundedRect(0, 0, w, h - 4, 6);
    // 高光
    g.fillStyle(0xffffff, 0.3);
    g.fillRoundedRect(8, 4, w - 16, 8, 4);

    g.generateTexture(key, w, h);
    g.destroy();
  }
}
