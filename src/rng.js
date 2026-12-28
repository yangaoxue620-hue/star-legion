/**
 * 确定性伪随机数生成器 (Seeded PRNG)
 * 相同种子 guaranteed 产出完全一致的关卡、事件、敌人和奖励分布。
 */

export function normalizeSeed(seedInput) {
  if (seedInput === undefined || seedInput === null || String(seedInput).trim() === '') {
    return generateRandomSeedString();
  }
  return String(seedInput).trim().toUpperCase().slice(0, 24);
}

export function generateRandomSeedString() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'STAR-';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function hashSeedToUint32(seedStr) {
  const str = String(seedStr);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export class SeededRNG {
  constructor(seedInput) {
    this.seedString = String(seedInput);
    this.state = hashSeedToUint32(this.seedString) || 0x9e3779b9;
  }

  /** 返回 [0, 1) 均匀分布浮点数 */
  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** 返回 [min, max] 闭区间整数 */
  int(min, max) {
    if (max <= min) return min;
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** 返回 [min, max) 区间浮点数 */
  range(min, max) {
    return min + this.next() * (max - min);
  }

  /** 以 prob 概率返回 true */
  chance(prob) {
    return this.next() < prob;
  }

  /** 等概率随机选择数组元素 */
  pick(array) {
    return array[Math.floor(this.next() * array.length)];
  }

  /** 加权选择：items 形如 [{ weight, value }, ...] */
  weightedPick(items) {
    let total = 0;
    for (const item of items) total += item.weight;
    let r = this.next() * total;
    for (const item of items) {
      r -= item.weight;
      if (r <= 0) return item.value;
    }
    return items[items.length - 1].value;
  }
}
