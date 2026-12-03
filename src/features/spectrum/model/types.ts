// 真实能谱反演工作区：领域类型与能量网格。
// 源谱与两份观测共用同一套能量档（0–5 MeV，档宽 0.25 MeV，共 20 档）；
// 每种条件的响应矩阵 R[c][j][k] 表示“真实能量档 k 的样本被测量到观测档 j”的概率，
// 列和即该档的探测效率（列和不足 1 的部分对应漏检）。

export const ENERGY_MIN = 0;
export const ENERGY_MAX = 5;
export const BIN_WIDTH = 0.25;
export const BIN_COUNT = 20;

export const ENERGY_EDGES: number[] = Array.from(
  { length: BIN_COUNT + 1 },
  (_, i) => ENERGY_MIN + BIN_WIDTH * i,
);
export const ENERGY_CENTERS: number[] = Array.from(
  { length: BIN_COUNT },
  (_, k) => (ENERGY_EDGES[k] + ENERGY_EDGES[k + 1]) / 2,
);

export type ConditionId = 'c1' | 'c2';
export type HypothesisId = 'A' | 'B' | 'C' | 'D';
export type PeakGroupId = 'low' | 'high' | 'ref';

export interface ConditionConfig {
  id: ConditionId;
  index: 0 | 1;
  /** 条件编号标题，如“条件 ①” */
  tag: string;
  name: string;
  fieldTesla: number;
  thresholdMeV: number;
  /** 触发信号的能量分辨率（高斯 σ，MeV） */
  signalSigma: number;
  /** 触发后本征探测效率 */
  efficiency: number;
  /** 磁场标定偏差导致的重建能量平移（MeV） */
  shiftMeV: number;
  /** 核心迁移高斯 σ（MeV） */
  migrationSigma: number;
  /** 大角度迁移尾事件占比 */
  tailFraction: number;
  /** 迁移尾高斯 σ（MeV） */
  tailSigma: number;
  color: string;
  darkColor: string;
  /** 一句话物理说明 */
  summary: string;
}

export interface PeakSpec {
  group: PeakGroupId;
  bin: number;
  energy: number;
  mass: number;
  label: string;
}

export interface Hypothesis {
  id: HypothesisId;
  title: string;
  subtitle: string;
  description: string;
  /** 期望源发射计数（每档），长度 BIN_COUNT */
  spectrum: number[];
  peaks: PeakSpec[];
  /** A/B 是合并证据后仍可行、可在图上切换的两套源谱；C/D 被条件②排除 */
  finalist: boolean;
  /** 该方案在歧义故事中的角色 */
  role: string;
}

export interface ScenarioConfig {
  id: string;
  title: string;
  description: string;
  seed: number;
  calibPerBin: number;
  bootstrapCount: number;
  iterationCount: number;
  /** 两份研究采集相对于源期望计数的曝光系数 */
  exposure: [number, number];
  conditions: [ConditionConfig, ConditionConfig];
  hypotheses: Hypothesis[];
  /** 生成研究事件台账所用的“示例真值”（仅用于事件核查，不参与反演） */
  truthId: HypothesisId;
  analysisVersion: number;
}

export interface Outcome {
  detected: boolean;
  bin: number | null;
  energy: number | null;
  reason: string;
  tail?: boolean;
}

export interface CalibrationEvent {
  id: string;
  condition: ConditionId;
  trueBin: number;
  trueEnergy: number;
  measuredEnergy: number | null;
  measuredBin: number | null;
  detected: boolean;
  reason: string;
}

export interface ResearchEvent {
  id: number;
  condition: ConditionId;
  trueBin: number;
  trueEnergy: number;
  detected: boolean;
  bin: number | null;
  measuredEnergy: number | null;
  reason: string;
  tail?: boolean;
}

/** 单个真实能量档的标定汇总（响应列） */
export interface ResponseColumn {
  k: number;
  energy: number;
  total: number;
  detected: number;
  missed: number;
  /** counts[j]：落入观测档 j 的已知样本数 */
  counts: number[];
  missByReason: Record<string, number>;
  /** 经验探测效率 = 检出 / 样本数 */
  efficiency: number;
  /** 效率的 Wilson 95% 置信区间 */
  efficiencyCi: [number, number];
}

export interface ResponseData {
  condition: ConditionConfig;
  /** r[j][k]：经验响应矩阵 */
  r: number[][];
  columns: ResponseColumn[];
  nCal: number;
  totalEvents: number;
  totalDetected: number;
}

export interface CandidateStat {
  id: HypothesisId;
  /** 联合泊松偏差 */
  joint: number;
  /** 每个条件下的偏差 */
  perCondition: [number, number];
  /** 标定+研究联合 bootstrap 可行性 p 值 */
  pValue: number | null;
  feasible: boolean;
}

export interface DivisionResult {
  /** 逐档除效率结果；null 表示零响应档上的 ∞ 假峰 */
  values: (number | null)[];
  /** 制造假峰的档位：效率为 0 但观测计数非 0 */
  fakeBins: { k: number; observed: number; efficiency: number }[];
  /** 极小效率导致的极端放大档 */
  blownBins: { k: number; observed: number; efficiency: number; corrected: number }[];
}

export interface BoundsResult {
  bootstrapCount: number;
  boundsSeed: number;
  /** 每档 2.5% / 97.5% 分位 */
  low: number[];
  high: number[];
  median: number[];
  /** bootstrap 重拟合中低能窗（档 3–6）与高能窗（档 11–14）的 argmax 档位频次 */
  positionFrequency: { low: Record<number, number>; high: Record<number, number> };
  candidateP: Record<HypothesisId, number>;
  fingerprint: string;
  elapsedMs: number;
}

export interface WorkspaceData {
  scenario: ScenarioConfig;
  responses: [ResponseData, ResponseData];
  observed: [number[], number[]];
  researchEvents: [ResearchEvent[], ResearchEvent[]];
  observedTotals: [number, number];
  candidateStats: CandidateStat[];
  jointFit: number[];
  fitByCondition: [number[], number[]];
  averageFit: number[];
  division: DivisionResult;
  /** 反演是否使用了堆叠响应的联合 EM */
  computedAt: number;
}

export interface AmbiguityRow {
  group: PeakGroupId;
  title: string;
  energyRange: [number, number];
  /** 两个竞争峰位（能量/档位） */
  positions: { hyp: HypothesisId; bin: number; energy: number; label: string }[];
  status: 'unresolved' | 'resolved' | 'shared';
  statusText: string;
  /** 条件①/②下相对首选方案的偏差增量 ΔG² */
  deltaG: [number, number];
  evidence: string;
  peakBins: number[];
}

export interface SpectrumRecord {
  kind: 'spectrum-inversion-workspace';
  version: 1;
  id: string;
  title: string;
  created: string;
  settings: SpectrumSettings;
  selected: HypothesisId;
  bounds: BoundsSnapshot | null;
  summary: {
    jointFit: number[];
    rows: AmbiguityRow[];
    candidateP: Record<HypothesisId, number>;
  } | null;
}

export interface SpectrumSettings {
  seed: number;
  calibPerBin: number;
  bootstrapCount: number;
  iterationCount: number;
}

/** 写入记录的误差界快照（足以在相同代码下重演同一指纹） */
export interface BoundsSnapshot {
  analysisVersion: number;
  bootstrapCount: number;
  boundsSeed: number;
  low: number[];
  high: number[];
  median: number[];
  positionFrequency: BoundsResult['positionFrequency'];
  candidateP: Record<HypothesisId, number>;
  fingerprint: string;
}
