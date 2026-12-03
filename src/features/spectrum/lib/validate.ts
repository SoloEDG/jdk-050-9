import type { SpectrumRecord } from '../model/types';

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function short(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}
function integerBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Number.isFinite(value) && value >= min && value <= max;
}
function numberArray(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length &&
    value.every(v => typeof v === 'number' && Number.isFinite(v));
}

export function validateSpectrumRecord(raw: unknown): raw is SpectrumRecord {
  if (!object(raw) || raw.kind !== 'spectrum-inversion-workspace' || raw.version !== 1 ||
      !short(raw.id, 100) || !short(raw.title, 80) || !short(raw.created, 80) ||
      !Number.isFinite(Date.parse(raw.created)) ||
      (raw.selected !== 'A' && raw.selected !== 'B' && raw.selected !== 'C' && raw.selected !== 'D')) {
    return false;
  }
  const settings = raw.settings;
  if (!object(settings) ||
      !integerBetween(settings.seed, 0, 4294967295) ||
      !integerBetween(settings.calibPerBin, 100, 4000) ||
      !integerBetween(settings.bootstrapCount, 20, 400) ||
      !integerBetween(settings.iterationCount, 50, 800)) {
    return false;
  }
  if (raw.bounds !== null && raw.bounds !== undefined) {
    const b = raw.bounds;
    if (!object(b) || !short(b.fingerprint, 20) ||
        !numberArray(b.low, 20) || !numberArray(b.high, 20) || !numberArray(b.median, 20) ||
        !object(b.candidateP) || !object(b.positionFrequency)) {
      return false;
    }
  }
  if (raw.summary !== null && raw.summary !== undefined) {
    const s = raw.summary;
    if (!object(s) || !numberArray(s.jointFit, 20) || !Array.isArray(s.rows) || !object(s.candidateP)) {
      return false;
    }
  }
  return true;
}
