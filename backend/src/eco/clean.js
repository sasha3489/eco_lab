
import { MEASUREMENT_UNITS } from './units.js';

// Фізичні межі приладів (в одиницях збереження). Значення вище — invalid.
export const PHYSICAL_MAX = {
  'PM2.5': 1000,
  PM10: 2000,
  NO2: 2000,
  SO2: 2000,
  O3: 1000,
  CO: 100,
};

// -> { quality, reason }
export function classifyValue(pollutant, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return { quality: 'invalid', reason: 'not_a_number' };
  if (value < 0) return { quality: 'invalid', reason: 'negative' };
  const max = PHYSICAL_MAX[pollutant];
  if (max !== undefined && value > max) return { quality: 'invalid', reason: 'above_physical_limit' };
  return { quality: 'valid', reason: null };
}

// Очищує один годинний запис. Повертає новий об'єкт (вхідний не змінюється) і причини для звіту.
export function cleanMeasurement(doc) {
  const reasons = [];
  const pollutants = doc.pollutants.map((r) => {
    const { quality, reason } = classifyValue(r.pollutant, r.value);
    reasons.push({ pollutant: r.pollutant, quality, reason });
    return { ...r, unit: r.unit ?? MEASUREMENT_UNITS[r.pollutant], quality };
  });

  // suspect: PM2.5 більше за PM10 у ту саму годину — фізично неможливо, але значення не від'ємне і не завелике
  const pm25 = pollutants.find((r) => r.pollutant === 'PM2.5');
  const pm10 = pollutants.find((r) => r.pollutant === 'PM10');
  if (pm25 && pm10 && pm25.quality === 'valid' && pm10.quality === 'valid' && pm25.value > pm10.value) {
    pm25.quality = 'suspect';
    const rec = reasons.find((x) => x.pollutant === 'PM2.5');
    rec.quality = 'suspect';
    rec.reason = 'pm25_greater_than_pm10';
  }

  const qualities = pollutants.map((r) => r.quality);
  let quality = 'valid';
  if (qualities.every((q) => q === 'invalid')) quality = 'invalid';
  else if (qualities.some((q) => q !== 'valid')) quality = 'suspect';

  return { doc: { ...doc, pollutants, quality }, reasons };
}

// Скільки значень відкинуто і чому — по речовинах
export function summarizeCleaning(records) {
  const out = {};
  for (const p of Object.keys(MEASUREMENT_UNITS)) {
    out[p] = { total: 0, valid: 0, suspect: 0, invalid: 0, reasons: {} };
  }
  for (const rec of records) {
    const { reasons } = cleanMeasurement(rec);
    for (const { pollutant, quality, reason } of reasons) {
      const s = out[pollutant];
      if (!s) continue;
      s.total += 1;
      s[quality] += 1;
      if (reason) s.reasons[reason] = (s.reasons[reason] ?? 0) + 1;
    }
  }
  return out;
}
