// ============================================================
// BGMPlayer - 背景音乐播放器
// 职责：使用合成器循环播放 8-bit BGM
// 4 段 BGM：菜单(轻松) / 比赛(激昂) / 紧张(末段) / 进球爆发(一次性)
// 使用 look-ahead 调度器确保精确时序
// ============================================================

import { Synth, WaveType } from './Synth';

/** BGM 轨道名称 */
export type BgmTrackName = 'menu' | 'match' | 'tense' | 'goalBurst';

/** BGM 音符 */
interface BgmNote {
  time: number;       // 从轨道起点开始的时间（秒）
  freq: number;       // 频率 Hz
  duration: number;   // 持续时间（秒）
  wave: WaveType;
  volume: number;
}

/** BGM 轨道定义 */
interface BgmTrack {
  name: BgmTrackName;
  loop: boolean;          // true = 循环播放
  loopLength: number;     // 循环长度（秒）
  notes: BgmNote[];
}

export class BGMPlayer {
  private synth: Synth;
  private currentTrack: BgmTrack | null = null;
  private currentTrackName: BgmTrackName | null = null;
  private trackStartTime = 0;       // 当前轨道开始时间
  private nextNoteIndex = 0;        // 下一个要播放的音符索引
  private schedulerId: number | null = null;
  private isPlaying = false;
  private fadeVolume = 1.0;         // 淡入淡出倍率

  // 调度参数
  private readonly SCHEDULE_AHEAD = 0.15;  // 提前调度时间（秒）
  private readonly SCHEDULE_INTERVAL = 25; // 调度器间隔（毫秒）

  constructor(synth: Synth) {
    this.synth = synth;
  }

  /** 播放指定轨道 */
  play(trackName: BgmTrackName, fadeDuration: number = 0.5): void {
    const track = this.getTrack(trackName);
    if (!track) return;

    // 如果正在播放，先停止（带淡出）
    if (this.isPlaying) {
      this.stop(fadeDuration * 0.5);
      // 延迟启动新轨道
      setTimeout(() => this.startTrack(track, trackName, fadeDuration * 0.5), fadeDuration * 500);
    } else {
      this.startTrack(track, trackName, fadeDuration);
    }
  }

  /** 停止播放 */
  stop(fadeDuration: number = 0.3): void {
    if (!this.isPlaying) return;

    // 淡出
    this.fadeOut(fadeDuration);

    setTimeout(() => {
      this.stopScheduler();
      this.currentTrack = null;
      this.currentTrackName = null;
      this.isPlaying = false;
    }, fadeDuration * 1000);
  }

  /** 暂停 */
  pause(): void {
    this.stopScheduler();
    this.isPlaying = false;
  }

  /** 恢复 */
  resume(): void {
    if (this.currentTrack && !this.isPlaying) {
      this.trackStartTime = this.synth.getContext()?.currentTime ?? 0;
      this.nextNoteIndex = 0;
      this.isPlaying = true;
      this.startScheduler();
    }
  }

  /** 是否正在播放 */
  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  /** 当前轨道名 */
  getCurrentTrack(): BgmTrackName | null {
    return this.currentTrackName;
  }

  // ==================== 内部方法 ====================

  /** 启动轨道 */
  private startTrack(track: BgmTrack, name: BgmTrackName, fadeDuration: number): void {
    const ctx = this.synth.getContext();
    if (!ctx) return;

    // 恢复 AudioContext
    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    this.currentTrack = track;
    this.currentTrackName = name;
    this.trackStartTime = ctx.currentTime;
    this.nextNoteIndex = 0;
    this.isPlaying = true;

    // 淡入
    this.fadeIn(fadeDuration);

    // 启动调度器
    this.startScheduler();
  }

  /** 启动调度器 */
  private startScheduler(): void {
    if (this.schedulerId !== null) return;
    this.schedulerId = window.setInterval(() => this.schedule(), this.SCHEDULE_INTERVAL);
  }

  /** 停止调度器 */
  private stopScheduler(): void {
    if (this.schedulerId !== null) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  /** 调度音符（look-ahead 调度） */
  private schedule(): void {
    const ctx = this.synth.getContext();
    if (!ctx || !this.currentTrack || !this.isPlaying) return;

    const elapsed = ctx.currentTime - this.trackStartTime;

    // 调度所有在 ahead 时间窗口内的音符
    while (this.nextNoteIndex < this.currentTrack.notes.length) {
      const note = this.currentTrack.notes[this.nextNoteIndex];
      const noteTime = note.time;

      // 如果音符在调度窗口内
      if (noteTime < elapsed + this.SCHEDULE_AHEAD) {
        const delay = Math.max(0, noteTime - elapsed);
        // 通过 Synth 播放 BGM 音符（走 BGM 通道）
        this.playBgmNote(note, delay);
        this.nextNoteIndex++;
      } else {
        break;
      }
    }

    // 循环检查
    if (this.nextNoteIndex >= this.currentTrack.notes.length && this.currentTrack.loop) {
      this.trackStartTime += this.currentTrack.loopLength;
      this.nextNoteIndex = 0;
    } else if (this.nextNoteIndex >= this.currentTrack.notes.length && !this.currentTrack.loop) {
      // 非循环轨道播放完毕
      this.stopScheduler();
      this.isPlaying = false;
      this.currentTrack = null;
      this.currentTrackName = null;
    }
  }

  /** 播放单个 BGM 音符（通过 BGM 通道） */
  private playBgmNote(note: BgmNote, delay: number): void {
    const ctx = this.synth.getContext();
    const bgmGain = this.synth.getBgmGain();
    if (!ctx || !bgmGain) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = note.wave;
    osc.frequency.setValueAtTime(note.freq, now);

    // 应用包络（BGM 用较柔和的包络）
    const vol = note.volume * this.fadeVolume;
    const attackEnd = now + 0.01;
    const releaseStart = now + note.duration * 0.8;
    const releaseEnd = now + note.duration;

    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(vol, attackEnd);
    gain.gain.setValueAtTime(vol, releaseStart);
    gain.gain.linearRampToValueAtTime(0, releaseEnd);

    osc.connect(gain);
    gain.connect(bgmGain);

    osc.start(now);
    osc.stop(releaseEnd + 0.02);
  }

  /** 淡入 */
  private fadeIn(duration: number): void {
    const ctx = this.synth.getContext();
    const bgmGain = this.synth.getBgmGain();
    if (!ctx || !bgmGain) return;

    this.fadeVolume = 0;
    const now = ctx.currentTime;
    bgmGain.gain.setValueAtTime(0, now);
    bgmGain.gain.linearRampToValueAtTime(0.4, now + duration);

    // 恢复 fadeVolume 到 1（用于后续音符调度）
    setTimeout(() => {
      this.fadeVolume = 1.0;
    }, duration * 1000);
  }

  /** 淡出 */
  private fadeOut(duration: number): void {
    const ctx = this.synth.getContext();
    const bgmGain = this.synth.getBgmGain();
    if (!ctx || !bgmGain) return;

    const now = ctx.currentTime;
    const currentVol = bgmGain.gain.value;
    bgmGain.gain.setValueAtTime(currentVol, now);
    bgmGain.gain.linearRampToValueAtTime(0, now + duration);
  }

  // ==================== 轨道定义 ====================

  /** 获取轨道数据 */
  private getTrack(name: BgmTrackName): BgmTrack | null {
    switch (name) {
      case 'menu': return this.createMenuTrack();
      case 'match': return this.createMatchTrack();
      case 'tense': return this.createTenseTrack();
      case 'goalBurst': return this.createGoalBurstTrack();
      default: return null;
    }
  }

  /**
   * 菜单 BGM - C大调，100 BPM，轻松欢快
   * 和弦进行：I - V - vi - IV (C - G - Am - F)
   * 循环长度：8 拍 = 4.8 秒
   */
  private createMenuTrack(): BgmTrack {
    const bpm = 100;
    const spb = 60 / bpm; // 0.6 秒/拍
    const loopBeats = 8;
    const loopLength = spb * loopBeats; // 4.8 秒
    const notes: BgmNote[] = [];

    // 贝斯线（三角波，低音）
    const bassPattern = [
      { freq: Synth.noteToFreq('C2'), beat: 0 },
      { freq: Synth.noteToFreq('G2'), beat: 2 },
      { freq: Synth.noteToFreq('A2'), beat: 4 },
      { freq: Synth.noteToFreq('F2'), beat: 6 },
    ];
    bassPattern.forEach(({ freq, beat }) => {
      notes.push({
        time: beat * spb,
        freq,
        duration: spb * 1.8,
        wave: 'triangle',
        volume: 0.25,
      });
    });

    // 旋律线（方波，中高音）
    const melodyPattern = [
      { freq: Synth.noteToFreq('C5'), beat: 0 },
      { freq: Synth.noteToFreq('E5'), beat: 1 },
      { freq: Synth.noteToFreq('G5'), beat: 2 },
      { freq: Synth.noteToFreq('E5'), beat: 3 },
      { freq: Synth.noteToFreq('A5'), beat: 4 },
      { freq: Synth.noteToFreq('G5'), beat: 5 },
      { freq: Synth.noteToFreq('E5'), beat: 6 },
      { freq: Synth.noteToFreq('D5'), beat: 7 },
    ];
    melodyPattern.forEach(({ freq, beat }) => {
      notes.push({
        time: beat * spb,
        freq,
        duration: spb * 0.9,
        wave: 'square',
        volume: 0.12,
      });
    });

    return { name: 'menu', loop: true, loopLength, notes };
  }

  /**
   * 比赛 BGM - E小调，120 BPM，激昂驱动
   * 和弦进行：i - v - VI - III (Em - Bm - C - G)
   * 循环长度：8 拍 = 4.0 秒
   */
  private createMatchTrack(): BgmTrack {
    const bpm = 120;
    const spb = 60 / bpm; // 0.5 秒/拍
    const loopBeats = 8;
    const loopLength = spb * loopBeats; // 4.0 秒
    const notes: BgmNote[] = [];

    // 贝斯线（锯齿波，更有力量）
    const bassPattern = [
      { freq: Synth.noteToFreq('E2'), beat: 0 },
      { freq: Synth.noteToFreq('E2'), beat: 1 },
      { freq: Synth.noteToFreq('B2'), beat: 2 },
      { freq: Synth.noteToFreq('B2'), beat: 3 },
      { freq: Synth.noteToFreq('C3'), beat: 4 },
      { freq: Synth.noteToFreq('C3'), beat: 5 },
      { freq: Synth.noteToFreq('G2'), beat: 6 },
      { freq: Synth.noteToFreq('G2'), beat: 7 },
    ];
    bassPattern.forEach(({ freq, beat }) => {
      notes.push({
        time: beat * spb,
        freq,
        duration: spb * 0.9,
        wave: 'sawtooth',
        volume: 0.2,
      });
    });

    // 旋律线（方波，更高音，更有活力）
    const melodyPattern = [
      { freq: Synth.noteToFreq('E4'), beat: 0 },
      { freq: Synth.noteToFreq('G4'), beat: 0.5 },
      { freq: Synth.noteToFreq('B4'), beat: 1 },
      { freq: Synth.noteToFreq('D5'), beat: 1.5 },
      { freq: Synth.noteToFreq('E5'), beat: 2 },
      { freq: Synth.noteToFreq('D5'), beat: 2.5 },
      { freq: Synth.noteToFreq('B4'), beat: 3 },
      { freq: Synth.noteToFreq('G4'), beat: 3.5 },
      { freq: Synth.noteToFreq('C5'), beat: 4 },
      { freq: Synth.noteToFreq('E5'), beat: 4.5 },
      { freq: Synth.noteToFreq('G5'), beat: 5 },
      { freq: Synth.noteToFreq('E5'), beat: 5.5 },
      { freq: Synth.noteToFreq('D5'), beat: 6 },
      { freq: Synth.noteToFreq('B4'), beat: 6.5 },
      { freq: Synth.noteToFreq('G4'), beat: 7 },
      { freq: Synth.noteToFreq('E4'), beat: 7.5 },
    ];
    melodyPattern.forEach(({ freq, beat }) => {
      notes.push({
        time: beat * spb,
        freq,
        duration: spb * 0.4,
        wave: 'square',
        volume: 0.1,
      });
    });

    return { name: 'match', loop: true, loopLength, notes };
  }

  /**
   * 紧张 BGM - 140 BPM，末段紧张感
   * 使用半音阶交替制造紧迫感
   * 循环长度：8 拍 ≈ 3.43 秒
   */
  private createTenseTrack(): BgmTrack {
    const bpm = 140;
    const spb = 60 / bpm; // ≈0.428 秒/拍
    const loopBeats = 8;
    const loopLength = spb * loopBeats;
    const notes: BgmNote[] = [];

    // 贝斯线（更密集，半拍一个）
    const bassFreqs = [
      Synth.noteToFreq('E2'), Synth.noteToFreq('E2'),
      Synth.noteToFreq('F2'), Synth.noteToFreq('F2'),
      Synth.noteToFreq('E2'), Synth.noteToFreq('E2'),
      Synth.noteToFreq('D2'), Synth.noteToFreq('D2'),
      Synth.noteToFreq('E2'), Synth.noteToFreq('E2'),
      Synth.noteToFreq('F2'), Synth.noteToFreq('F2'),
      Synth.noteToFreq('G2'), Synth.noteToFreq('F2'),
      Synth.noteToFreq('E2'), Synth.noteToFreq('D2'),
    ];
    bassFreqs.forEach((freq, i) => {
      notes.push({
        time: (i * 0.5) * spb,
        freq,
        duration: spb * 0.4,
        wave: 'sawtooth',
        volume: 0.22,
      });
    });

    // 旋律线（高音，急促）
    const melodyFreqs = [
      Synth.noteToFreq('E5'), Synth.noteToFreq('F5'),
      Synth.noteToFreq('E5'), Synth.noteToFreq('F5'),
      Synth.noteToFreq('E5'), Synth.noteToFreq('F5'),
      Synth.noteToFreq('E5'), Synth.noteToFreq('F5'),
      Synth.noteToFreq('G5'), Synth.noteToFreq('A5'),
      Synth.noteToFreq('G5'), Synth.noteToFreq('F5'),
      Synth.noteToFreq('E5'), Synth.noteToFreq('D5'),
      Synth.noteToFreq('E5'), Synth.noteToFreq('F5'),
    ];
    melodyFreqs.forEach((freq, i) => {
      notes.push({
        time: (i * 0.5) * spb,
        freq,
        duration: spb * 0.35,
        wave: 'square',
        volume: 0.1,
      });
    });

    return { name: 'tense', loop: true, loopLength, notes };
  }

  /**
   * 进球爆发 BGM - 一次性 3 秒号角
   * 大调上行琶音 + 持续高音
   */
  private createGoalBurstTrack(): BgmTrack {
    const notes: BgmNote[] = [];

    // 上行琶音号角
    const fanfare = [
      { freq: Synth.noteToFreq('C5'), time: 0 },
      { freq: Synth.noteToFreq('E5'), time: 0.1 },
      { freq: Synth.noteToFreq('G5'), time: 0.2 },
      { freq: Synth.noteToFreq('C6'), time: 0.3 },
      { freq: Synth.noteToFreq('E6'), time: 0.4 },
    ];
    fanfare.forEach(({ freq, time }) => {
      notes.push({
        time,
        freq,
        duration: 0.3,
        wave: 'square',
        volume: 0.2,
      });
      // 叠加锯齿波增加厚度
      notes.push({
        time,
        freq,
        duration: 0.3,
        wave: 'sawtooth',
        volume: 0.1,
      });
    });

    // 持续高音和弦（C大调）
    notes.push({
      time: 0.6,
      freq: Synth.noteToFreq('C5'),
      duration: 1.2,
      wave: 'triangle',
      volume: 0.15,
    });
    notes.push({
      time: 0.6,
      freq: Synth.noteToFreq('E5'),
      duration: 1.2,
      wave: 'triangle',
      volume: 0.12,
    });
    notes.push({
      time: 0.6,
      freq: Synth.noteToFreq('G5'),
      duration: 1.2,
      wave: 'triangle',
      volume: 0.12,
    });

    // 最后一个高音
    notes.push({
      time: 1.8,
      freq: Synth.noteToFreq('C6'),
      duration: 0.8,
      wave: 'square',
      volume: 0.18,
    });

    return { name: 'goalBurst', loop: false, loopLength: 2.8, notes };
  }
}
