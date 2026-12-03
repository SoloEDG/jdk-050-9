import { BIN_COUNT } from '../model/types';
import type {
  BoundsResult,
  HypothesisId,
  ScenarioConfig,
  SpectrumSettings,
  WorkspaceData,
} from '../model/types';
import { EXAMPLE_SCENARIO } from '../model/scenario';
import { buildResearch, buildResponse, resampleResponse } from './response';
import {
  averageFits,
  binWiseEfficiencyDivision,
  fitSingle,
  jointDeviance,
  jointPoissonEM,
  poissonDeviance,
  predictWith,
} from './invert';
import { fingerprintValues, hashParts, poisson, seeded } from './random';

/** 由可记录的设置构造完整场景（种子/样本数/迭代数覆盖示例默认）。 */
export function scenarioFromSettings(settings: SpectrumSettings): ScenarioConfig {
  return {
    ...EXAMPLE_SCENARIO,
    seed: settings.seed,
    calibPerBin: settings.calibPerBin,
    bootstrapCount: settings.bootstrapCount,
    iterationCount: settings.iterationCount,
  };
}

const NEUTRAL_INIT = (): number[] => new Array<number>(BIN_COUNT).fill(80);

/** 构建工作区核心数据：标定响应 → 研究观测 → 联合恢复 → 两种朴素对照。 */
export function buildWorkspaceData(settings: SpectrumSettings): WorkspaceData {
  const scenario = scenarioFromSettings(settings);
  const response0 = buildResponse(scenario, 0);
  const response1 = buildResponse(scenario, 1);
  const responses: WorkspaceData['responses'] = [response0, response1];

  const research = buildResearch(scenario);
  const observed = research.observed;
  const R = [response0.r, response1.r];

  const jointFit = jointPoissonEM(observed, R, NEUTRAL_INIT(), scenario.iterationCount);
  const fit0 = fitSingle(observed[0], response0, scenario.iterationCount);
  const fit1 = fitSingle(observed[1], response1, scenario.iterationCount);
  const averageFit = averageFits(fit0, fit1);
  const division = binWiseEfficiencyDivision(observed[1], response1);

  const candidateStats = scenario.hypotheses.map(h => {
    const perCondition: [number, number] = [
      poissonDeviance(observed[0], predictWith(response0.r, h.spectrum)),
      poissonDeviance(observed[1], predictWith(response1.r, h.spectrum)),
    ];
    return {
      id: h.id,
      joint: perCondition[0] + perCondition[1],
      perCondition,
      pValue: null,
      feasible: h.finalist,
    };
  });

  return {
    scenario,
    responses,
    observed,
    researchEvents: research.events,
    observedTotals: research.totals,
    candidateStats,
    jointFit,
    fitByCondition: [fit0, fit1],
    averageFit,
    division,
    computedAt: Date.now(),
  };
}

function percentile(sorted: number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx];
}

/**
 * 确定性 bootstrap 误差界（一次循环同时完成三件事）：
 *  1. 从重抽样的标定列重建响应 R*（含标定不确定性）；
 *  2. 以联合恢复为均值模拟研究谱并重拟合，得到每档 95% 界与峰位频次；
 *  3. 对 A/B/C/D 四个固定候选做“标定+研究”联合可行性 p 值。
 * 随机流只由记录中的种子派生，故同一记录重演得到同一指纹。
 */
export function computeBounds(data: WorkspaceData): BoundsResult {
  const started = performance.now();
  const { scenario } = data;
  const B = scenario.bootstrapCount;
  const boundsSeed = hashParts(scenario.seed, 9137, scenario.analysisVersion);
  const rnd = seeded(boundsSeed);

  const stars: number[][] = [];
  const positionLow: Record<number, number> = {};
  const positionHigh: Record<number, number> = {};
  const pCounts: Record<HypothesisId, number> = { A: 0, B: 0, C: 0, D: 0 };
  const observedDev: Record<HypothesisId, number> = { A: 0, B: 0, C: 0, D: 0 };
  for (const stat of data.candidateStats) observedDev[stat.id] = stat.joint;

  const bootstrapIterations = Math.min(200, Math.max(80, Math.round(scenario.iterationCount * 0.75)));

  for (let b = 0; b < B; b++) {
    const Rb = [resampleResponse(data.responses[0], rnd), resampleResponse(data.responses[1], rnd)];

    // 误差带重拟合（冷启动中性初值，避免热启动锁住某次 EM 的分裂偏向）
    const Yb: number[][] = Rb.map(Rc =>
      predictWith(Rc, data.jointFit).map(mu => poisson(rnd, mu)),
    );
    const xb = jointPoissonEM(Yb, Rb, NEUTRAL_INIT(), bootstrapIterations);
    stars.push(xb);

    let lowBin = 3;
    let lowValue = -1;
    for (let k = 3; k <= 6; k++) {
      if (xb[k] > lowValue) { lowValue = xb[k]; lowBin = k; }
    }
    positionLow[lowBin] = (positionLow[lowBin] ?? 0) + 1;
    let highBin = 11;
    let highValue = -1;
    for (let k = 11; k <= 14; k++) {
      if (xb[k] > highValue) { highValue = xb[k]; highBin = k; }
    }
    positionHigh[highBin] = (positionHigh[highBin] ?? 0) + 1;

    // 候选可行性：研究 replicates 用经验响应生成，统计量用重抽样响应计算
    for (const hyp of scenario.hypotheses) {
      const Yh: number[][] = data.responses.map(resp =>
        predictWith(resp.r, hyp.spectrum).map(mu => poisson(rnd, mu)),
      );
      const t = jointDeviance(Yh, Rb, hyp.spectrum);
      if (t >= observedDev[hyp.id]) pCounts[hyp.id] += 1;
    }
  }

  const low = new Array<number>(BIN_COUNT).fill(0);
  const high = new Array<number>(BIN_COUNT).fill(0);
  const median = new Array<number>(BIN_COUNT).fill(0);
  for (let k = 0; k < BIN_COUNT; k++) {
    const col = stars.map(s => s[k]).sort((a, b) => a - b);
    low[k] = percentile(col, 0.025);
    high[k] = percentile(col, 0.975);
    median[k] = percentile(col, 0.5);
  }
  const candidateP = {
    A: pCounts.A / B,
    B: pCounts.B / B,
    C: pCounts.C / B,
    D: pCounts.D / B,
  } as Record<HypothesisId, number>;

  const fingerprint = fingerprintValues([
    ...low,
    ...high,
    ...median,
    candidateP.A, candidateP.B, candidateP.C, candidateP.D,
    B, boundsSeed,
  ]);

  return {
    bootstrapCount: B,
    boundsSeed,
    low,
    high,
    median,
    positionFrequency: { low: positionLow, high: positionHigh },
    candidateP,
    fingerprint,
    elapsedMs: Math.round(performance.now() - started),
  };
}

/** 把 BoundsResult 压缩成可存入记录的快照。 */
export function toBoundsSnapshot(bounds: BoundsResult) {
  return {
    analysisVersion: 1,
    bootstrapCount: bounds.bootstrapCount,
    boundsSeed: bounds.boundsSeed,
    low: bounds.low,
    high: bounds.high,
    median: bounds.median,
    positionFrequency: bounds.positionFrequency,
    candidateP: bounds.candidateP,
    fingerprint: bounds.fingerprint,
  };
}
