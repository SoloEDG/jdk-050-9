import { ENERGY_CENTERS } from './types';
import type { Hypothesis, HypothesisId, ScenarioConfig } from './types';

// 示例场景（参数已经过数值核验，固定种子 20261203 下的行为：
//  - 条件①的响应在两对相邻档上是同一条宽迁移响应（重复列），甲/乙给出同一直方图；
//  - 条件②阈值 1.70 MeV，低能双峰（1.125/1.375 MeV）几乎全部漏检，
//    但锐响应把高能峰定位到 3.375 MeV，从而排除高能位置在 3.125 MeV 的丙/丁；
//  - 合并两份证据后，甲与乙（低能峰位置不同）仍同时落在 95% 误差界内。）

const MASS_LOW = 1000;
const MASS_HIGH = 750;
const MASS_REF = 420;
const CONTINUUM = 5;

function spectrum(lowBin: number, highBin: number): number[] {
  const x = new Array<number>(ENERGY_CENTERS.length).fill(CONTINUUM);
  x[lowBin] += MASS_LOW;
  x[highBin] += MASS_HIGH;
  x[16] += MASS_REF; // 两方案共有、且两条件都能清晰重建的参考峰 4.125 MeV
  return x;
}

const hypotheses: Hypothesis[] = [
  {
    id: 'A',
    title: '方案甲',
    subtitle: '低能峰 1.125 MeV · 高能峰 3.375 MeV',
    description: '低能线位于第 4 档（1.125 MeV），高能线位于第 13 档（3.375 MeV），另有 4.125 MeV 参考线。',
    spectrum: spectrum(4, 13),
    peaks: [
      { group: 'low', bin: 4, energy: ENERGY_CENTERS[4], mass: MASS_LOW, label: '低能峰 L₁' },
      { group: 'high', bin: 13, energy: ENERGY_CENTERS[13], mass: MASS_HIGH, label: '高能峰 H₂' },
      { group: 'ref', bin: 16, energy: ENERGY_CENTERS[16], mass: MASS_REF, label: '参考峰 R' },
    ],
    finalist: true,
    role: '示例采集台账所用的生成谱（事件核查可见），但反演只使用两份直方图与响应。',
  },
  {
    id: 'B',
    title: '方案乙',
    subtitle: '低能峰 1.375 MeV · 高能峰 3.375 MeV',
    description: '与甲仅相差低能线向右移动一档（第 5 档，1.375 MeV）；条件①把这两档映射为同一条响应。',
    spectrum: spectrum(5, 13),
    peaks: [
      { group: 'low', bin: 5, energy: ENERGY_CENTERS[5], mass: MASS_LOW, label: '低能峰 L₂' },
      { group: 'high', bin: 13, energy: ENERGY_CENTERS[13], mass: MASS_HIGH, label: '高能峰 H₂' },
      { group: 'ref', bin: 16, energy: ENERGY_CENTERS[16], mass: MASS_REF, label: '参考峰 R' },
    ],
    finalist: true,
    role: '与甲互斥的另一种低能峰位；合并证据后仍可行。',
  },
  {
    id: 'C',
    title: '方案丙',
    subtitle: '低能峰 1.125 MeV · 高能峰 3.125 MeV',
    description: '高能线放在第 12 档（3.125 MeV）。条件②的锐迁移响应与该位置显著不符。',
    spectrum: spectrum(4, 12),
    peaks: [
      { group: 'low', bin: 4, energy: ENERGY_CENTERS[4], mass: MASS_LOW, label: '低能峰 L₁' },
      { group: 'high', bin: 12, energy: ENERGY_CENTERS[12], mass: MASS_HIGH, label: '高能峰 H₁' },
      { group: 'ref', bin: 16, energy: ENERGY_CENTERS[16], mass: MASS_REF, label: '参考峰 R' },
    ],
    finalist: false,
    role: '被条件②排除的组合之一。',
  },
  {
    id: 'D',
    title: '方案丁',
    subtitle: '低能峰 1.375 MeV · 高能峰 3.125 MeV',
    description: '低能线在第 5 档、高能线在第 12 档；同样被条件②排除。',
    spectrum: spectrum(5, 12),
    peaks: [
      { group: 'low', bin: 5, energy: ENERGY_CENTERS[5], mass: MASS_LOW, label: '低能峰 L₂' },
      { group: 'high', bin: 12, energy: ENERGY_CENTERS[12], mass: MASS_HIGH, label: '高能峰 H₁' },
      { group: 'ref', bin: 16, energy: ENERGY_CENTERS[16], mass: MASS_REF, label: '参考峰 R' },
    ],
    finalist: false,
    role: '被条件②排除的组合之一。',
  },
];

export const EXAMPLE_SCENARIO: ScenarioConfig = {
  id: 'dual-response-ambiguity-v1',
  title: '双响应峰位歧义示例',
  description:
    '同一混合源在两组磁场与探测阈值下各采一份能谱。条件①的宽迁移读出使相邻档峰位不可区分；条件②的高阈值漏检低能峰、锐响应定位高能峰，只排除歧义的一部分。',
  seed: 20261203,
  calibPerBin: 2000,
  bootstrapCount: 120,
  iterationCount: 260,
  exposure: [1, 0.9],
  conditions: [
    {
      id: 'c1',
      index: 0,
      tag: '条件 ①',
      name: '低场 · 低阈值 · 宽迁移',
      fieldTesla: 0.7,
      thresholdMeV: 0.2,
      signalSigma: 0.08,
      efficiency: 0.96,
      shiftMeV: 0.05,
      migrationSigma: 0.4,
      tailFraction: 0.1,
      tailSigma: 1.25,
      color: '#2f6f8f',
      darkColor: '#1d4a63',
      summary: '0.7 T 磁场、阈值 0.20 MeV；迁移展宽约 0.4–0.58 MeV，1.125/1.375 与 3.125/3.375 两对相邻档得到同一条响应。',
    },
    {
      id: 'c2',
      index: 1,
      tag: '条件 ②',
      name: '高场 · 高阈值 · 锐响应',
      fieldTesla: 1.5,
      thresholdMeV: 1.7,
      signalSigma: 0.1,
      efficiency: 0.95,
      shiftMeV: -0.42,
      migrationSigma: 0.22,
      tailFraction: 0.14,
      tailSigma: 0.9,
      color: '#c07a2d',
      darkColor: '#8a531b',
      summary: '1.5 T 磁场、阈值 1.70 MeV；低能双峰几乎全部漏检，重建能量带 −0.42 MeV 场偏置与重尾迁移，高能峰定位锐利。',
    },
  ],
  hypotheses,
  truthId: 'A',
  analysisVersion: 1,
};

export const HYPOTHESIS_COLORS: Record<Hypothesis['id'], string> = {
  A: '#275e4e',
  B: '#b3477a',
  C: '#8a978f',
  D: '#8a978f',
};

export function getHypothesis(scenario: ScenarioConfig, id: HypothesisId): Hypothesis {
  const found = scenario.hypotheses.find(h => h.id === id);
  if (!found) throw new Error(`未知源谱方案 ${id}`);
  return found;
}
