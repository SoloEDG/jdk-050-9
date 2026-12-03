import type { SpectrumRecord, SpectrumSettings } from '../model/types';
import { EXAMPLE_SCENARIO } from '../model/scenario';
import { validateSpectrumRecord } from '../lib/validate';

const KEY = 'spectrum-workspace-jdk-020:v1';
const MAX_RECORDS = 12;

export const DEFAULT_SETTINGS: SpectrumSettings = {
  seed: EXAMPLE_SCENARIO.seed,
  calibPerBin: EXAMPLE_SCENARIO.calibPerBin,
  bootstrapCount: EXAMPLE_SCENARIO.bootstrapCount,
  iterationCount: EXAMPLE_SCENARIO.iterationCount,
};

export function makeSpectrumRecord(
  title: string,
  settings: SpectrumSettings,
  selected: SpectrumRecord['selected'],
  bounds: SpectrumRecord['bounds'],
  summary: SpectrumRecord['summary'],
): SpectrumRecord {
  return {
    kind: 'spectrum-inversion-workspace',
    version: 1,
    id: crypto.randomUUID(),
    title: title.trim() || `能谱反演 ${new Date().toLocaleString('zh-CN')}`,
    created: new Date().toISOString(),
    settings: { ...settings },
    selected,
    bounds: bounds ? structuredClone(bounds) : null,
    summary: summary ? structuredClone(summary) : null,
  };
}

export function readSpectrumRecords(): { records: SpectrumRecord[]; message: string } {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(data)) return { records: [], message: '本地能谱记录格式无效' };
    const records = data.filter(validateSpectrumRecord).slice(0, MAX_RECORDS);
    return { records, message: records.length === data.length ? '' : '部分能谱记录无法读取' };
  } catch {
    return { records: [], message: '无法读取本地能谱记录' };
  }
}

export function writeSpectrumRecords(records: SpectrumRecord[]): void {
  localStorage.setItem(KEY, JSON.stringify(records.slice(0, MAX_RECORDS)));
}

export function upsertSpectrumRecord(record: SpectrumRecord, current: SpectrumRecord[]): SpectrumRecord[] {
  return [record, ...current.filter(item => item.id !== record.id)].slice(0, MAX_RECORDS);
}
