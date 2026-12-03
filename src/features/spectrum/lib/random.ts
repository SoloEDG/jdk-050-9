// 确定性随机工具：所有标定样本、研究采集与 bootstrap 都由记录中的种子派生，
// 因此同一份记录可以逐位重演同一套误差界。

export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** 把若干整数混合成一个 32 位流种子（FNV 风格）。 */
export function hashParts(...parts: number[]): number {
  let h = 0x811c9dc5 >>> 0;
  for (const part of parts) {
    h = Math.imul(h ^ (part >>> 0), 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function gaussian(rnd: () => number): number {
  const u = Math.max(rnd(), 1e-12);
  const v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** 泊松抽样：小均值用 Knuth，大均值用正态近似（合成数据与 bootstrap 足够且确定）。 */
export function poisson(rnd: () => number, lambda: number): number {
  if (lambda <= 0) return 0;
  if (lambda < 100) {
    const limit = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k += 1;
      p *= rnd();
    } while (p > limit);
    return k - 1;
  }
  return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * gaussian(rnd)));
}

/** 按权重做一次分类抽样，返回下标。 */
export function categorical(rnd: () => number, weights: number[]): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rnd() * total;
  for (let k = 0; k < weights.length; k++) {
    r -= weights[k];
    if (r <= 0) return k;
  }
  return weights.length - 1;
}

/** 多项分布计数（逐次分类，样本量与标定档样本数同阶）。 */
export function multinomialCounts(rnd: () => number, probs: number[], n: number): number[] {
  const counts = new Array<number>(probs.length).fill(0);
  for (let i = 0; i < n; i++) counts[categorical(rnd, probs)] += 1;
  return counts;
}

/** Wilson 95% 置信区间。 */
export function wilsonCi(successes: number, total: number): [number, number] {
  if (total === 0) return [0, 0];
  const p = successes / total;
  const z = 1.959964;
  const denom = 1 + (z * z) / total;
  const center = (p + (z * z) / (2 * total)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

/** 短指纹：对数值数组做稳定哈希，用于“误差界重演一致”校验。 */
export function fingerprintValues(values: number[]): string {
  let h = 0x811c9dc5 >>> 0;
  for (const v of values) {
    const rounded = Math.round(v * 1000) / 1000;
    const bytes = new Float64Array([rounded]);
    const view = new Uint32Array(bytes.buffer);
    for (const word of view) h = Math.imul(h ^ word, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
