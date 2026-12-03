import type { SpectrumRecord } from '../model/types';
import { validateSpectrumRecord } from './validate';

export async function importSpectrumRecord(file: File): Promise<SpectrumRecord> {
  if (file.size > 512 * 1024) throw new Error('能谱记录文件超过 512 KB');
  let record: unknown;
  try {
    record = JSON.parse(await file.text());
  } catch {
    throw new Error('无法读取能谱记录');
  }
  if (!validateSpectrumRecord(record)) throw new Error('能谱记录格式不受支持');
  return record;
}

export function downloadSpectrumRecord(record: SpectrumRecord): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'spectrum-inversion-' + record.id.slice(0, 8) + '.json';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
