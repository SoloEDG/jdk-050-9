import {
  BIN_COUNT,
  BIN_WIDTH,
  ENERGY_CENTERS,
  ENERGY_EDGES,
} from '../model/types';
import type {
  CalibrationEvent,
  Outcome,
  ResponseColumn,
  ResponseData,
  ResearchEvent,
  ScenarioConfig,
} from '../model/types';
import { EXAMPLE_SCENARIO } from '../model/scenario';
import {
  categorical,
  gaussian,
  hashParts,
  multinomialCounts,
  poisson,
  seeded,
  wilsonCi,
} from './random';

// ---- 正态 CDF（Abramowitz–Stegun 近似，与数值核验原型一致） ----
function erfApprox(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429;
  const p = 0.3275911;
  const t = 1 / (1 + p * ax);
  const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-ax * ax);
  return sign * y;
}

function normalCdf(x: number, mu: number, sigma: number): number {
  return 0.5 * (1 + erfApprox((x - mu) / (sigma * Math.SQRT2)));
}

function binProbabilities(mu: number, sigma: number): number[] {
  const p: number[] = [];
  for (let j = 0; j < BIN_COUNT; j++) {
    p.push(normalCdf(ENERGY_EDGES[j + 1], mu, sigma) - normalCdf(ENERGY_EDGES[j], mu, sigma));
  }
  return p;
}

const C1_CONFIG = EXAMPLE_SCENARIO.conditions[0];
const C2_CONFIG = EXAMPLE_SCENARIO.conditions[1];

/**
 * 条件①的设计响应：两对相邻真实档（4/5 与 12/13）共享同一条宽迁移响应，
 * 这正是“第一种响应让两个不同真谱给出同一直方图”的来源。
 * 返回 q[j]（检出且落入观测档 j 的概率）与 miss（漏检概率）。
 */
export function c1ColumnDistribution(k: number): { q: number[]; miss: number; mu: number; sigma: number } {
  let mu: number;
  let sigma: number;
  if (k === 4 || k === 5) {
    mu = 1.25;
    sigma = 0.52;
  } else if (k === 12 || k === 13) {
    mu = 3.25;
    sigma = 0.58;
  } else {
    mu = ENERGY_CENTERS[k] + C1_CONFIG.shiftMeV;
    sigma = C1_CONFIG.migrationSigma;
  }
  const p = binProbabilities(mu, sigma);
  const q = p.map(v => v * C1_CONFIG.efficiency);
  const inGrid = q.reduce((a, b) => a + b, 0);
  return { q, miss: Math.max(0, 1 - inGrid), mu, sigma };
}

/** 对单个已知能量档样本执行一次“探测 + 迁移”，返回一次观测结局。 */
export function sampleOutcome(scenario: ScenarioConfig, ci: 0 | 1, k: number, rnd: () => number): Outcome {
  if (ci === 0) {
    const dist = c1ColumnDistribution(k);
    const category = categorical(rnd, [...dist.q, dist.miss]);
    if (category === BIN_COUNT) {
      return { detected: false, bin: null, energy: null, reason: '未触发或读出损失' };
    }
    const j = category;
    const measuredEnergy = ENERGY_CENTERS[j] + (rnd() - 0.5) * BIN_WIDTH * 0.4;
    return { detected: true, bin: j, energy: measuredEnergy, reason: '宽迁移', tail: false };
  }

  const cond = scenario.conditions[1] ?? C2_CONFIG;
  const trueEnergy = ENERGY_CENTERS[k];
  const signal = trueEnergy + cond.signalSigma * gaussian(rnd);
  if (signal < cond.thresholdMeV) {
    return { detected: false, bin: null, energy: null, reason: '低于探测阈值' };
  }
  if (rnd() > cond.efficiency) {
    return { detected: false, bin: null, energy: null, reason: '探测效率损失' };
  }
  const tail = rnd() < cond.tailFraction;
  const sigma = tail ? cond.tailSigma : cond.migrationSigma;
  const measuredEnergy = trueEnergy + cond.shiftMeV + sigma * gaussian(rnd);
  const j = Math.min(BIN_COUNT - 1, Math.max(0, Math.floor(measuredEnergy / BIN_WIDTH)));
  return {
    detected: true,
    bin: j,
    energy: measuredEnergy,
    reason: tail ? '大角度迁移尾' : '能量迁移',
    tail,
  };
}

function columnStream(seed: number, ci: number, k: number): () => number {
  return seeded(hashParts(seed, 100 + ci, k));
}

/** 用每档 nCal 份已知能量样本估计一个条件的响应矩阵（经验标定）。 */
export function buildResponse(scenario: ScenarioConfig, ci: 0 | 1): ResponseData {
  const nCal = scenario.calibPerBin;
  const cond = scenario.conditions[ci];
  const r: number[][] = Array.from({ length: BIN_COUNT }, () => new Array<number>(BIN_COUNT).fill(0));
  const columns: ResponseColumn[] = [];
  let totalEvents = 0;
  let totalDetected = 0;

  for (let k = 0; k < BIN_COUNT; k++) {
    const rnd = columnStream(scenario.seed, ci, k);
    const counts = new Array<number>(BIN_COUNT).fill(0);
    const missByReason: Record<string, number> = {};
    let detected = 0;
    for (let n = 0; n < nCal; n++) {
      const outcome = sampleOutcome(scenario, ci, k, rnd);
      totalEvents += 1;
      if (outcome.detected && outcome.bin !== null) {
        counts[outcome.bin] += 1;
        detected += 1;
        totalDetected += 1;
      } else {
        missByReason[outcome.reason] = (missByReason[outcome.reason] ?? 0) + 1;
      }
    }
    for (let j = 0; j < BIN_COUNT; j++) r[j][k] = counts[j] / nCal;
    columns.push({
      k,
      energy: ENERGY_CENTERS[k],
      total: nCal,
      detected,
      missed: nCal - detected,
      counts,
      missByReason,
      efficiency: detected / nCal,
      efficiencyCi: wilsonCi(detected, nCal),
    });
  }

  return { condition: cond, r, columns, nCal, totalEvents, totalDetected };
}

/**
 * 按与 buildResponse 完全相同的确定性流重演某一档的全部标定事件，
 * 供“点选峰 → 参与计算的事件及漏检依据”核查。
 */
export function calibrationColumnEvents(scenario: ScenarioConfig, ci: 0 | 1, k: number): CalibrationEvent[] {
  const nCal = scenario.calibPerBin;
  const rnd = columnStream(scenario.seed, ci, k);
  const events: CalibrationEvent[] = [];
  for (let n = 0; n < nCal; n++) {
    const outcome = sampleOutcome(scenario, ci, k, rnd);
    events.push({
      id: `${scenario.id}-${ci}-${k}-${n}`,
      condition: ci === 0 ? 'c1' : 'c2',
      trueBin: k,
      trueEnergy: ENERGY_CENTERS[k],
      measuredEnergy: outcome.energy,
      measuredBin: outcome.bin,
      detected: outcome.detected,
      reason: outcome.reason,
    });
  }
  return events;
}

/** 生成两份研究观测直方图及其事件台账（由示例真值谱驱动，仅用于核查）。 */
export function buildResearch(scenario: ScenarioConfig): {
  observed: [number[], number[]];
  events: [ResearchEvent[], ResearchEvent[]];
  totals: [number, number];
} {
  const truth = scenario.hypotheses.find(h => h.id === scenario.truthId) ?? scenario.hypotheses[0];
  const observed: [number[], number[]] = [
    new Array<number>(BIN_COUNT).fill(0),
    new Array<number>(BIN_COUNT).fill(0),
  ];
  const events: [ResearchEvent[], ResearchEvent[]] = [[], []];
  const totals: [number, number] = [0, 0];

  for (let ci = 0 as 0 | 1; ci < 2; ci = (ci + 1) as 0 | 1) {
    const rnd = seeded(hashParts(scenario.seed, 200 + ci));
    const scaled = truth.spectrum.map(v => v * scenario.exposure[ci]);
    const expectedTotal = scaled.reduce((a, b) => a + b, 0);
    const emitCount = poisson(rnd, expectedTotal);
    for (let id = 0; id < emitCount; id++) {
      const k = categorical(rnd, scaled);
      const outcome = sampleOutcome(scenario, ci, k, rnd);
      const event: ResearchEvent = {
        id,
        condition: ci === 0 ? 'c1' : 'c2',
        trueBin: k,
        trueEnergy: ENERGY_CENTERS[k],
        detected: outcome.detected,
        bin: outcome.bin,
        measuredEnergy: outcome.energy,
        reason: outcome.reason,
        tail: outcome.tail,
      };
      events[ci].push(event);
      if (outcome.detected && outcome.bin !== null) {
        observed[ci][outcome.bin] += 1;
        totals[ci] += 1;
      }
    }
  }
  return { observed, events, totals };
}

/** 由标定列计数重抽样一个响应矩阵（bootstrap 用）。 */
export function resampleResponse(response: ResponseData, rnd: () => number): number[][] {
  const r: number[][] = Array.from({ length: BIN_COUNT }, () => new Array<number>(BIN_COUNT).fill(0));
  for (let k = 0; k < BIN_COUNT; k++) {
    const col = response.columns[k];
    const missCount = col.total - col.detected;
    const probs = [...col.counts.map(c => c / col.total), missCount / col.total];
    const draws = multinomialCounts(rnd, probs, col.total);
    for (let j = 0; j < BIN_COUNT; j++) r[j][k] = draws[j] / col.total;
  }
  return r;
}
