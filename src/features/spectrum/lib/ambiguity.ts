import { ENERGY_CENTERS } from '../model/types';
import type { AmbiguityRow, HypothesisId, PeakGroupId, WorkspaceData } from '../model/types';

export interface GroupMeta {
  id: PeakGroupId;
  title: string;
  /** 点击峰时核查的能量窗（档位） */
  windowBins: number[];
  /** 该组涉及的竞争档 */
  candidateBins: number[];
  energyRange: [number, number];
  hint: string;
}

export const PEAK_GROUPS: Record<PeakGroupId, GroupMeta> = {
  low: {
    id: 'low',
    title: '低能双峰区',
    windowBins: [3, 4, 5, 6],
    candidateBins: [4, 5],
    energyRange: [1.0, 1.75],
    hint: '条件①把 1.125/1.375 MeV 两档映射为同一条宽响应；条件②阈值 1.70 MeV 使该区事件几乎全部漏检。',
  },
  high: {
    id: 'high',
    title: '高能双峰区',
    windowBins: [11, 12, 13, 14],
    candidateBins: [12, 13],
    energyRange: [2.75, 3.65],
    hint: '条件①同样合并 3.125/3.375 MeV；条件②锐响应把高能峰定位到 3.375 MeV，排除 3.125 MeV 方案。',
  },
  ref: {
    id: 'ref',
    title: '参考峰',
    windowBins: [15, 16, 17],
    candidateBins: [16],
    energyRange: [3.85, 4.4],
    hint: '4.125 MeV 参考线在两种条件下均高效检出、响应锐利，两套可行谱完全一致。',
  },
};

export const GROUP_ORDER: PeakGroupId[] = ['low', 'high', 'ref'];

function devDelta(data: WorkspaceData, worse: HypothesisId, better: HypothesisId, ci: 0 | 1): number {
  const w = data.candidateStats.find(s => s.id === worse);
  const b = data.candidateStats.find(s => s.id === better);
  if (!w || !b) return 0;
  return w.perCondition[ci] - b.perCondition[ci];
}

/**
 * 合并两份证据后，逐峰给出“位置/峰高是否仍可区分”的判定。
 * 判定只依赖已计算的偏差增量；bootstrap p 值由 UI 从 BoundsResult 合并展示。
 */
export function buildAmbiguityRows(data: WorkspaceData): AmbiguityRow[] {
  const dLow1 = devDelta(data, 'B', 'A', 0); // 条件①下乙(低@5)相对甲(低@4)
  const dLow2 = devDelta(data, 'B', 'A', 1);
  const dHigh1 = devDelta(data, 'C', 'A', 0); // 条件①下丙(高@12)相对甲(高@13)
  const dHigh2 = devDelta(data, 'C', 'A', 1);

  const lowUnresolved = Math.abs(dLow1) < 15 && Math.abs(dLow2) < 30;
  const highResolved = dHigh2 > 100;

  return [
    {
      group: 'low',
      title: '低能峰位置 / 峰高',
      energyRange: PEAK_GROUPS.low.energyRange,
      positions: [
        { hyp: 'A', bin: 4, energy: ENERGY_CENTERS[4], label: '甲 · 1.125 MeV（第 4 档）' },
        { hyp: 'B', bin: 5, energy: ENERGY_CENTERS[5], label: '乙 · 1.375 MeV（第 5 档）' },
      ],
      status: lowUnresolved ? 'unresolved' : 'resolved',
      statusText: lowUnresolved ? '仍无法区分' : '证据倾向单一位置',
      deltaG: [round1(dLow1), round1(dLow2)],
      evidence: lowUnresolved
        ? `条件① ΔG²=${round1(dLow1)}（同一直方图）；条件② ΔG²=${round1(dLow2)}（低能区漏检，无判别力）。合并后甲、乙都在误差界内，峰位可在 1.125–1.375 MeV 间滑动，峰高界宽重叠。`
        : `两条件合计给出显著偏好（ΔG² ①=${round1(dLow1)}，②=${round1(dLow2)}）。`,
      peakBins: [4, 5],
    },
    {
      group: 'high',
      title: '高能峰位置',
      energyRange: PEAK_GROUPS.high.energyRange,
      positions: [
        { hyp: 'A', bin: 13, energy: ENERGY_CENTERS[13], label: '甲/乙 · 3.375 MeV（第 13 档）' },
        { hyp: 'C', bin: 12, energy: ENERGY_CENTERS[12], label: '丙/丁 · 3.125 MeV（第 12 档）' },
      ],
      status: highResolved ? 'resolved' : 'unresolved',
      statusText: highResolved ? '条件②已区分' : '仍无法区分',
      deltaG: [round1(dHigh1), round1(dHigh2)],
      evidence: highResolved
        ? `条件①对 3.125/3.375 MeV 同样退化（ΔG²=${round1(dHigh1)}）；条件②锐响应使 3.125 MeV 方案偏差骤增 ΔG²=${round1(dHigh2)}，丙/丁被排除；甲/乙共享 3.375 MeV 位置。`
        : `条件②的区分力不足（ΔG²=${round1(dHigh2)}），高能峰位仍有歧义。`,
      peakBins: [12, 13],
    },
    {
      group: 'ref',
      title: '参考峰（共有）',
      energyRange: PEAK_GROUPS.ref.energyRange,
      positions: [
        { hyp: 'A', bin: 16, energy: ENERGY_CENTERS[16], label: '全部方案 · 4.125 MeV（第 16 档）' },
      ],
      status: 'shared',
      statusText: '两响应一致支持',
      deltaG: [0, 0],
      evidence: '4.125 MeV 参考线高于两套阈值、迁移展宽小，联合恢复在第 16 档给出稳定峰，误差界窄；它验证反演管线本身工作正常。',
      peakBins: [16],
    },
  ];
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
