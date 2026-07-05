// ============================================================
// StartScene - 开始页
// 使用 HTML overlay 加载设计稿开始页，保留戏剧强度选择
// ============================================================

import Phaser from 'phaser';
import { uiOverlay } from '../ui/UIOverlayManager';
import { AudioManager } from '../audio/AudioManager';

export class StartScene extends Phaser.Scene {
  private dramaIntensity: 'low' | 'normal' | 'high' | 'chaos' = 'high';
  private soundOn = true;
  private vibrationOn = true;
  private audio = AudioManager.getInstance();
  private audioActivated = false;  // 音频是否已激活（首次交互后）

  // 事件处理器引用（用于清理）
  private onStartClick = () => {
    // 激活音频（首次交互）
    this.activateAudio();
    // 停止菜单 BGM
    this.audio.stopBGM(0.3);

    this.cameras.main.fadeOut(300, 0, 0, 0);
    this.time.delayedCall(300, () => {
      this.scene.start('MatchScene', { dramaIntensity: this.dramaIntensity });
    });
  };

  private onSoundClick = () => {
    // 激活音频（首次交互）
    this.activateAudio();
    this.soundOn = !this.soundOn;
    this.audio.setEnabled(this.soundOn);
    uiOverlay.setStartScreenToggles(this.soundOn, this.vibrationOn);
    // 如果开启音效，播放菜单 BGM
    if (this.soundOn && this.audioActivated) {
      this.audio.playBGM('menu', 0.5);
    }
  };

  private onVibrationClick = () => {
    // 激活音频（首次交互）
    this.activateAudio();
    this.vibrationOn = !this.vibrationOn;
    uiOverlay.setStartScreenToggles(this.soundOn, this.vibrationOn);
  };

  constructor() {
    super('StartScene');
  }

  create(): void {
    // 加载开始页 HTML overlay
    uiOverlay.loadScreen('start');

    // 绑定按钮事件
    uiOverlay.on('click:btn-start-match', this.onStartClick);
    uiOverlay.on('click:toggle-sound', this.onSoundClick);
    uiOverlay.on('click:toggle-vibration', this.onVibrationClick);

    // 添加戏剧强度选择器（动态注入到 settings-row）
    this.addDramaIntensitySelector();

    // 首次点击/触摸时激活音频（浏览器自动播放策略）
    this.input.once('pointerdown', () => this.activateAudio());

    // 键盘快捷键
    this.input.keyboard?.once('keydown-SPACE', () => {
      this.activateAudio();
      this.audio.stopBGM(0.3);
      this.scene.start('MatchScene', { dramaIntensity: this.dramaIntensity });
    });
    this.input.keyboard?.once('keydown-ENTER', () => {
      this.activateAudio();
      this.audio.stopBGM(0.3);
      this.scene.start('MatchScene', { dramaIntensity: this.dramaIntensity });
    });
  }

  /** 激活音频系统（首次用户交互时调用） */
  private activateAudio(): void {
    if (this.audioActivated) return;
    this.audioActivated = true;
    this.audio.resume();
    this.audio.setEnabled(this.soundOn);
    if (this.soundOn) {
      this.audio.playBGM('menu', 1.0);
    }
  }

  /** 动态添加戏剧强度选择 pill 到 settings-row */
  private addDramaIntensitySelector(): void {
    const settingsRow = uiOverlay.getElement('toggle-sound')?.parentElement;
    if (!settingsRow) return;

    const intensities = ['low', 'normal', 'high', 'chaos'] as const;
    const labels: Record<string, string> = {
      low: '低', normal: '普通', high: '高', chaos: '混沌',
    };

    const dramaPill = document.createElement('div');
    dramaPill.className = 'settings-pill';
    dramaPill.setAttribute('data-dom-id', 'toggle-drama');
    dramaPill.innerHTML = `<span class="pill-indicator"></span><span>戏剧: ${labels[this.dramaIntensity]}</span>`;
    dramaPill.style.cursor = 'pointer';

    dramaPill.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = intensities.indexOf(this.dramaIntensity);
      this.dramaIntensity = intensities[(idx + 1) % intensities.length];
      const span = dramaPill.querySelector('span:last-child');
      if (span) span.textContent = `戏剧: ${labels[this.dramaIntensity]}`;
    });

    settingsRow.appendChild(dramaPill);
  }

  shutdown(): void {
    // 清理事件监听
    uiOverlay.off('click:btn-start-match', this.onStartClick);
    uiOverlay.off('click:toggle-sound', this.onSoundClick);
    uiOverlay.off('click:toggle-vibration', this.onVibrationClick);
  }
}
