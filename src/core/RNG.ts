// ============================================================
// RNG - 可复现的随机数服务
// 严禁直接使用 Math.random()，所有随机必须通过此服务
// 同一 seed + 同一调用序列 = 相同结果
// ============================================================

export class RNG {
  private state: number;
  readonly seed: number;

  constructor(seed?: number) {
    this.seed = seed ?? Math.floor(Math.random() * 0xffffffff);
    this.state = this.seed >>> 0;
  }

  /** xmur3 hash 辅助 */
  private next(): number {
    // 使用 mulberry32 算法，保证可复现
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** 返回 [0, 1) 的浮点数 */
  nextFloat(): number {
    return this.next();
  }

  /** 返回 [min, max) 的浮点数 */
  rangeFloat(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** 返回 [min, max] 的整数（闭区间） */
  rangeInt(min: number, max: number): number {
    return Math.floor(this.rangeFloat(min, max + 1));
  }

  /** 有 probability 概率返回 true (0-1) */
  chance(probability: number): boolean {
    return this.next() < probability;
  }

  /** 从数组中随机取一个 */
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** 加权抽取：items 每项有 weight 字段，按权重抽取一个 */
  weightedPick<T extends { weight: number }>(items: readonly T[]): T {
    let total = 0;
    for (const item of items) {
      total += Math.max(0, item.weight);
    }
    if (total <= 0) {
      // 全部权重为0时均匀随机
      return this.pick(items);
    }
    let roll = this.next() * total;
    for (const item of items) {
      roll -= Math.max(0, item.weight);
      if (roll <= 0) return item;
    }
    return items[items.length - 1];
  }

  /** 打乱数组（Fisher-Yates），返回新数组 */
  shuffle<T>(arr: readonly T[]): T[] {
    const result = [...arr];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  /** 取当前状态快照（用于 debug） */
  getDebugInfo(): { seed: number; state: number } {
    return { seed: this.seed, state: this.state };
  }
}
