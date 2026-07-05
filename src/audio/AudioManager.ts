// ============================================================
// AudioManager - 音效系统核心（单例）
// 职责：
//   1. 初始化 Synth + BGMPlayer
//   2. 加载音效预设配置
//   3. 按预设 ID 播放 SFX
//   4. 管理 BGM 播放
//   5. 控制音效开关和音量
// ============================================================

import { Synth, WaveType, LayerWaveType } from './Synth';
import { BGMPlayer, BgmTrackName } from './BGMPlayer';
import soundPresetsJson from '../../data/sound-presets.json';

/** 音效预设类型 */
type PresetType = 'wave' | 'sweep' | 'noise' | 'arpeggio' | 'composite';

/** 音效预设 */
interface SoundPreset {
  id: string;
  type: PresetType;
  wave?: WaveType;
  freq?: number;
  freqEnd?: number;
  duration?: number;
  volume?: number;
  filterFreq?: number;
  notes?: number[];        // arpeggio 用
  noteDuration?: number;   // arpeggio 用
  layers?: SoundLayer[];
}

/** 音效层 */
interface SoundLayer {
  wave: LayerWaveType;
  freq: number;
  freqEnd?: number;
  duration: number;
  volume: number;
  delay?: number;
  filterFreq?: number;
}

export class AudioManager {
  private static instance: AudioManager | null = null;

  private synth: Synth;
  private bgm: BGMPlayer;
  private presets: Map<string, SoundPreset> = new Map();
  private enabled = true;
  private bgmEnabled = true;
  private volume = 0.7;

  private constructor() {
    this.synth = new Synth();
    this.bgm = new BGMPlayer(this.synth);
    this.loadPresets();
  }

  /** 获取单例 */
  static getInstance(): AudioManager {
    if (!this.instance) {
      this.instance = new AudioManager();
    }
    return this.instance;
  }

  /** 初始化音频系统（必须在用户交互后调用） */
  init(): void {
    this.synth.init();
    this.synth.setVolume(this.volume);
  }

  /** 恢复 AudioContext（浏览器自动暂停后） */
  resume(): void {
    this.synth.resume();
  }

  // ==================== SFX 播放 ====================

  /**
   * 按预设 ID 播放音效
   * @param presetId 音效预设 ID
   */
  playSfx(presetId: string): void {
    if (!this.enabled) return;

    const preset = this.presets.get(presetId);
    if (!preset) {
      // 静默忽略未知预设（不报错，避免刷屏）
      return;
    }

    this.playPreset(preset);
  }

  /**
   * 播放点击反馈
   * @param key A 或 B
   */
  playClick(key: 'A' | 'B'): void {
    this.playSfx(key === 'A' ? 'fx_click_a' : 'fx_click_b');
  }

  /**
   * 根据事件信息播放音效
   * 优先使用 soundPreset，回退到 fxPreset
   */
  playEventSound(soundPreset?: string, fxPreset?: string): void {
    const presetId = soundPreset ?? fxPreset;
    if (presetId) {
      this.playSfx(presetId);
    }
  }

  // ==================== BGM 控制 ====================

  /** 播放 BGM */
  playBGM(track: BgmTrackName, fadeDuration: number = 0.5): void {
    if (!this.enabled || !this.bgmEnabled) return;
    this.bgm.play(track, fadeDuration);
  }

  /** 停止 BGM */
  stopBGM(fadeDuration: number = 0.3): void {
    this.bgm.stop(fadeDuration);
  }

  /** 暂停 BGM */
  pauseBGM(): void {
    this.bgm.pause();
  }

  /** 恢复 BGM */
  resumeBGM(): void {
    if (!this.enabled || !this.bgmEnabled) return;
    this.bgm.resume();
  }

  /** 获取当前 BGM 轨道 */
  getCurrentBGM(): BgmTrackName | null {
    return this.bgm.getCurrentTrack();
  }

  // ==================== 开关与音量 ====================

  /** 设置音效开关 */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.bgm.stop(0.3);
    }
  }

  /** 是否启用 */
  isEnabled(): boolean {
    return this.enabled;
  }

  /** 设置 BGM 开关 */
  setBGMEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    if (!enabled) {
      this.bgm.stop(0.3);
    }
  }

  /** 设置主音量 */
  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.synth.setVolume(this.volume);
  }

  /** 设置 BGM 音量 */
  setBGMVolume(vol: number): void {
    this.synth.setBGMVolume(vol);
  }

  /** 设置 SFX 音量 */
  setSFXVolume(vol: number): void {
    this.synth.setSFXVolume(vol);
  }

  /** 获取主音量 */
  getVolume(): number {
    return this.volume;
  }

  // ==================== 内部方法 ====================

  /** 加载音效预设 */
  private loadPresets(): void {
    const data = soundPresetsJson as { soundPresets: SoundPreset[] };
    if (!data || !data.soundPresets) return;

    data.soundPresets.forEach((preset) => {
      this.presets.set(preset.id, preset);
    });
  }

  /** 播放一个预设 */
  private playPreset(preset: SoundPreset): void {
    switch (preset.type) {
      case 'wave':
        this.playWavePreset(preset);
        break;
      case 'sweep':
        this.playSweepPreset(preset);
        break;
      case 'noise':
        this.playNoisePreset(preset);
        break;
      case 'arpeggio':
        this.playArpeggioPreset(preset);
        break;
      case 'composite':
        this.playCompositePreset(preset);
        break;
    }
  }

  /** 播放波形音效 */
  private playWavePreset(preset: SoundPreset): void {
    this.synth.playWave(
      preset.wave ?? 'square',
      preset.freq ?? 440,
      preset.duration ?? 0.1,
      this.synth.quickEnvelope(preset.duration ?? 0.1),
      preset.volume ?? 0.3
    );
  }

  /** 播放滑音效 */
  private playSweepPreset(preset: SoundPreset): void {
    this.synth.playSweep(
      preset.freq ?? 440,
      preset.freqEnd ?? 880,
      preset.duration ?? 0.15,
      preset.wave ?? 'square',
      preset.volume ?? 0.3
    );
  }

  /** 播放噪声音效 */
  private playNoisePreset(preset: SoundPreset): void {
    this.synth.playNoise(
      preset.duration ?? 0.1,
      preset.filterFreq ?? 0,
      preset.volume ?? 0.2
    );
  }

  /** 播放琶音效 */
  private playArpeggioPreset(preset: SoundPreset): void {
    this.synth.playArpeggio(
      preset.notes ?? [523, 659, 784, 1047],
      preset.noteDuration ?? 0.08,
      preset.wave ?? 'square',
      preset.volume ?? 0.3
    );
  }

  /** 播放组合音效 */
  private playCompositePreset(preset: SoundPreset): void {
    if (!preset.layers || preset.layers.length === 0) return;

    const layers = preset.layers.map((layer) => {
      const env = layer.wave === 'noise'
        ? this.synth.percussiveEnvelope(layer.duration)
        : this.synth.quickEnvelope(layer.duration);

      return {
        wave: layer.wave,
        freq: layer.freq,
        freqEnd: layer.freqEnd,
        duration: layer.duration,
        volume: layer.volume,
        envelope: env,
        filterFreq: layer.filterFreq,
        delay: layer.delay ?? 0,
      };
    });

    this.synth.playComposite(layers);
  }

  /** 销毁 */
  destroy(): void {
    this.bgm.stop(0);
    this.synth.destroy();
    AudioManager.instance = null;
  }
}
