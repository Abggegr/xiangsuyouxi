// ============================================================
// Synth - 底层音频合成器
// 职责：使用 Web Audio API 程序生成 8-bit 芯片音效
// 不依赖任何外部音频文件，所有声音实时合成
// ============================================================

/** 波形类型 */
export type WaveType = 'square' | 'triangle' | 'sawtooth' | 'sine';

/** ADSR 包络参数 */
export interface Envelope {
  attack: number;    // 起音时间（秒）
  decay: number;     // 衰减时间（秒）
  sustain: number;   // 保持电平（0-1）
  release: number;   // 释放时间（秒）
}

/** 音效层波形类型（含噪声） */
export type LayerWaveType = WaveType | 'noise';

/** 音效层（用于组合音效） */
export interface SynthLayer {
  wave: LayerWaveType;
  freq: number;          // 起始频率 Hz
  freqEnd?: number;      // 结束频率 Hz（用于滑音）
  duration: number;      // 持续时间（秒）
  volume: number;        // 音量 0-1
  envelope: Envelope;
  filterType?: BiquadFilterType;
  filterFreq?: number;   // 滤波器截止频率
  delay?: number;        // 延迟开始时间（秒）
}

export class Synth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;   // SFX 通道
  private bgmGain: GainNode | null = null;   // BGM 通道
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.7;
  private bgmVolume = 0.4;
  private sfxVolume = 0.7;

  /** 初始化 AudioContext（必须在用户交互后调用） */
  init(): void {
    if (this.ctx) return;

    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) {
      console.warn('[Synth] Web Audio API 不支持');
      return;
    }

    this.ctx = new AC();

    // 音频路由：sfxGain → masterGain → destination
    //           bgmGain → masterGain → destination
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume;
    this.masterGain.connect(this.ctx.destination);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVolume;
    this.sfxGain.connect(this.masterGain);

    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = this.bgmVolume;
    this.bgmGain.connect(this.masterGain);

    // 预生成噪声缓冲区（1秒白噪声）
    this.noiseBuffer = this.createNoiseBuffer(1.0);
  }

  /** 获取 AudioContext（BGMPlayer 用） */
  getContext(): AudioContext | null {
    return this.ctx;
  }

  /** 获取 BGM 通道 GainNode（BGMPlayer 用） */
  getBgmGain(): GainNode | null {
    return this.bgmGain;
  }

  /** 设置 BGM 音量 */
  setBGMVolume(vol: number): void {
    this.bgmVolume = Math.max(0, Math.min(1, vol));
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(this.bgmVolume, this.ctx.currentTime, 0.05);
    }
  }

  /** 设置 SFX 音量 */
  setSFXVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.02);
    }
  }

  /** 恢复 AudioContext（浏览器自动暂停后恢复） */
  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  /** 设置主音量 */
  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain) {
      this.masterGain.gain.value = this.volume;
    }
  }

  /** 获取主音量 */
  getVolume(): number {
    return this.volume;
  }

  /** 是否已初始化 */
  isReady(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  // ==================== 基础波形 ====================

  /**
   * 播放一个基础波形音
   * @param wave 波形类型
   * @param freq 频率 Hz
   * @param duration 持续时间（秒）
   * @param envelope ADSR 包络
   * @param volume 音量 0-1
   * @param delay 延迟开始（秒）
   */
  playWave(
    wave: WaveType,
    freq: number,
    duration: number,
    envelope: Envelope,
    volume: number = 0.5,
    delay: number = 0
  ): void {
    if (!this.ctx || !this.sfxGain) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);

    // 应用 ADSR 包络
    this.applyEnvelope(gain.gain, now, duration, envelope, volume);

    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + duration + envelope.release + 0.05);
  }

  /**
   * 播放滑音（频率从一个值滑到另一个值）
   * 用于射门、长传等
   */
  playSweep(
    freqStart: number,
    freqEnd: number,
    duration: number,
    wave: WaveType = 'square',
    volume: number = 0.5,
    envelope?: Envelope,
    delay: number = 0
  ): void {
    if (!this.ctx || !this.sfxGain) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(1, freqEnd),
      now + duration
    );

    const env = envelope ?? this.quickEnvelope(duration);
    this.applyEnvelope(gain.gain, now, duration, env, volume);

    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + duration + env.release + 0.05);
  }

  /**
   * 播放噪声（用于鼓、观众、拦截等）
   * @param duration 持续时间（秒）
   * @param filterFreq 低通滤波器截止频率（0 = 无滤波）
   * @param volume 音量
   * @param envelope 包络
   */
  playNoise(
    duration: number,
    filterFreq: number = 0,
    volume: number = 0.3,
    envelope?: Envelope,
    delay: number = 0
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();

    source.buffer = this.noiseBuffer;
    source.loop = true;

    let lastNode: AudioNode = source;

    // 应用低通滤波器
    if (filterFreq > 0) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, now);
      filter.Q.value = 1;
      source.connect(filter);
      lastNode = filter;
    }

    const env = envelope ?? this.percussiveEnvelope(duration);
    this.applyEnvelope(gain.gain, now, duration, env, volume);

    lastNode.connect(gain);
    gain.connect(this.sfxGain);

    source.start(now);
    source.stop(now + duration + 0.05);
  }

  /**
   * 播放琶音（一系列音符快速播放）
   * 用于稀有事件、进球音效
   * @param notes 频率数组
   * @param noteDuration 每个音符持续时间
   * @param wave 波形
   * @param volume 音量
   */
  playArpeggio(
    notes: number[],
    noteDuration: number = 0.08,
    wave: WaveType = 'square',
    volume: number = 0.4,
    delay: number = 0
  ): void {
    notes.forEach((freq, i) => {
      this.playWave(
        wave,
        freq,
        noteDuration,
        { attack: 0.005, decay: 0.02, sustain: 0.6, release: 0.03 },
        volume,
        delay + i * noteDuration
      );
    });
  }

  /**
   * 播放组合音效（多层叠加）
   * 用于复杂音效如进球、稀有事件
   */
  playComposite(layers: SynthLayer[]): void {
    layers.forEach((layer) => {
      if (layer.wave === 'noise') {
        // 噪声层（特殊处理）
        this.playNoise(
          layer.duration,
          layer.filterFreq ?? 0,
          layer.volume,
          layer.envelope,
          layer.delay ?? 0
        );
      } else if (layer.freqEnd !== undefined && layer.freqEnd !== layer.freq) {
        // 滑音层
        this.playSweep(
          layer.freq,
          layer.freqEnd,
          layer.duration,
          layer.wave,
          layer.volume,
          layer.envelope,
          layer.delay ?? 0
        );
      } else {
        // 普通波形层
        this.playWave(
          layer.wave,
          layer.freq,
          layer.duration,
          layer.envelope,
          layer.volume,
          layer.delay ?? 0
        );
      }
    });
  }

  // ==================== 工具方法 ====================

  /** 频率转音名（辅助） */
  static noteToFreq(note: string): number {
    const notes: Record<string, number> = {
      'C2': 65.41, 'D2': 73.42, 'E2': 82.41, 'F2': 87.31, 'G2': 98.00, 'A2': 110.00, 'B2': 123.47,
      'C3': 130.81, 'D3': 146.83, 'E3': 164.81, 'F3': 174.61, 'G3': 196.00, 'A3': 220.00, 'B3': 246.94,
      'C4': 261.63, 'D4': 293.66, 'E4': 329.63, 'F4': 349.23, 'G4': 392.00, 'A4': 440.00, 'B4': 493.88,
      'C5': 523.25, 'D5': 587.33, 'E5': 659.25, 'F5': 698.46, 'G5': 783.99, 'A5': 880.00, 'B5': 987.77,
      'C6': 1046.50, 'D6': 1174.66, 'E6': 1318.51,
    };
    return notes[note] ?? 440;
  }

  /** 快速包络（短促音效用） */
  quickEnvelope(duration: number): Envelope {
    return {
      attack: 0.005,
      decay: duration * 0.3,
      sustain: 0.5,
      release: duration * 0.3,
    };
  }

  /** 打击包络（鼓、碰撞用） */
  percussiveEnvelope(duration: number): Envelope {
    return {
      attack: 0.001,
      decay: duration * 0.5,
      sustain: 0.1,
      release: duration * 0.3,
    };
  }

  /** 平稳包络（持续音用） */
  steadyEnvelope(duration: number): Envelope {
    return {
      attack: 0.02,
      decay: 0.05,
      sustain: 0.8,
      release: Math.min(0.2, duration * 0.3),
    };
  }

  // ==================== 内部方法 ====================

  /** 应用 ADSR 包络到 GainNode */
  private applyEnvelope(
    param: AudioParam,
    startTime: number,
    duration: number,
    env: Envelope,
    peakVolume: number
  ): void {
    const attackEnd = startTime + env.attack;
    const decayEnd = attackEnd + env.decay;
    const sustainLevel = peakVolume * env.sustain;
    const releaseStart = startTime + duration;
    const releaseEnd = releaseStart + env.release;

    param.setValueAtTime(0, startTime);
    param.linearRampToValueAtTime(peakVolume, attackEnd);
    param.linearRampToValueAtTime(sustainLevel, decayEnd);
    param.setValueAtTime(sustainLevel, releaseStart);
    param.linearRampToValueAtTime(0, releaseEnd);
  }

  /** 生成白噪声缓冲区 */
  private createNoiseBuffer(duration: number): AudioBuffer {
    if (!this.ctx) return new AudioBuffer({ length: 1, numberOfChannels: 1, sampleRate: 44100 });

    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    return buffer;
  }

  /** 销毁 */
  destroy(): void {
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.noiseBuffer = null;
  }
}
