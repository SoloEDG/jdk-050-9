import { BIN_COUNT } from '../model/types';
import type { DivisionResult, ResponseData } from '../model/types';

/** 泊松偏差（Poisson deviance），y 为观测计数，mu 为预测均值。 */
export function poissonDeviance(y: number[], mu: number[]): number {
  let d = 0;
  for (let i = 0; i < y.length; i++) {
    const m = Math.max(mu[i], 1e-12);
    if (y[i] > 0) d += 2 * (y[i] * Math.log(y[i] / m) - (y[i] - m));
    else d += 2 * m;
  }
  return d;
}

/** μ = R · x，R 为“观测档行 × 真实档列”。 */
export function predictWith(R: number[][], x: number[]): number[] {
  return R.map(row => {
    let s = 0;
    for (let k = 0; k < x.length; k++) s += row[k] * x[k];
    return s;
  });
}

export function jointDeviance(observed: number[][], responses: number[][][], x: number[]): number {
  let total = 0;
  for (let c = 0; c < observed.length; c++) {
    total += poissonDeviance(observed[c], predictWith(responses[c], x));
  }
  return total;
}

/**
 * 联合非负泊松 EM（Richardson–Lucy 的多响应堆叠形式）。
 * 列和 η_k 是该档的总探测效率；更新式把漏检通过 1/η 校正纳入，
 * 两份响应共享同一个源谱 x ≥ 0。零响应档（η≈0）保持为 0，不制造假峰。
 */
export function jointPoissonEM(
  observed: number[][],
  responses: number[][][],
  initial: number[],
  iterations: number,
): number[] {
  const n = BIN_COUNT;
  let x = initial.slice();
  for (let iter = 0; iter < iterations; iter++) {
    const numerator = new Array<number>(n).fill(0);
    const denominator = new Array<number>(n).fill(0);
    for (let c = 0; c < observed.length; c++) {
      const y = observed[c];
      const R = responses[c];
      const mu = new Array<number>(n);
      for (let j = 0; j < n; j++) {
        let s = 0;
        const row = R[j];
        for (let k = 0; k < n; k++) s += row[k] * x[k];
        mu[j] = Math.max(s, 1e-12);
      }
      for (let k = 0; k < n; k++) {
        let eta = 0;
        let acc = 0;
        for (let j = 0; j < n; j++) {
          eta += R[j][k];
          acc += (R[j][k] * y[j]) / mu[j];
        }
        denominator[k] += eta;
        numerator[k] += acc;
      }
    }
    for (let k = 0; k < n; k++) {
      if (denominator[k] > 1e-10) x[k] = (x[k] * numerator[k]) / denominator[k];
      else x[k] = 0;
      if (!Number.isFinite(x[k])) x[k] = 0;
    }
  }
  return x;
}

/** 单响应拟合（朴素“各拟合各的”流程使用）。 */
export function fitSingle(observed: number[], response: ResponseData, iterations: number): number[] {
  return jointPoissonEM([observed], [response.r], new Array<number>(BIN_COUNT).fill(80), iterations);
}

/**
 * 朴素“逐档除效率”：错误地把响应当成对角矩阵 x[k] = y[k] / η[k]。
 * 在 η[k]=0 但迁移计数 y[k]>0 的零响应档产生 ∞ 假峰；
 * η 极小的档则被放大成极端尖峰。
 */
export function binWiseEfficiencyDivision(observed: number[], response: ResponseData): DivisionResult {
  const values: (number | null)[] = [];
  const fakeBins: DivisionResult['fakeBins'] = [];
  const blownBins: DivisionResult['blownBins'] = [];
  for (let k = 0; k < BIN_COUNT; k++) {
    const eta = response.columns[k].efficiency;
    const y = observed[k];
    if (eta <= 1e-9) {
      values.push(y > 0 ? null : 0);
      if (y > 0) fakeBins.push({ k, observed: y, efficiency: eta });
    } else {
      const corrected = y / eta;
      values.push(corrected);
      if (eta < 0.08 && corrected > 200) {
        blownBins.push({ k, observed: y, efficiency: eta, corrected });
      }
    }
  }
  return { values, fakeBins, blownBins };
}

/** 两个单响应解的算术平均（朴素“各拟合后平均”）。 */
export function averageFits(first: number[], second: number[]): number[] {
  return first.map((v, k) => (v + second[k]) / 2);
}
