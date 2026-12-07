import { describe, it, expect } from 'vitest';
import { generateYear } from '../eco/generate.js';
import { summarizeCleaning } from '../eco/clean.js';
import { buildYearReport } from '../eco/report.js';
import { loadNorms } from '../eco/norms/index.js';

const norms = loadNorms();
const gen = generateYear({ stationId: 'KYIV-01', year: 2025, seed: 2025 });

describe('генератор річного ряду', () => {
  it('рік 2025 — 8760 годинних слотів, пропуски 5–15 %', () => {
    expect(gen.meta.hours_in_year).toBe(8760);
    expect(gen.meta.missing_share).toBeGreaterThanOrEqual(0.05);
    expect(gen.meta.missing_share).toBeLessThanOrEqual(0.15);
    expect(gen.records).toHaveLength(8760 - gen.meta.missing_hours);
  });
  it('3–5 епізодів і 6–10 некоректних значень', () => {
    expect(gen.meta.episodes.length).toBeGreaterThanOrEqual(3);
    expect(gen.meta.episodes.length).toBeLessThanOrEqual(5);
    expect(gen.meta.injected_invalid.length).toBeGreaterThanOrEqual(6);
    expect(gen.meta.injected_invalid.length).toBeLessThanOrEqual(10);
  });
  it('шість речовин у кожному записі; результат детермінований за seed', () => {
    expect(gen.records[0].pollutants.map((p) => p.pollutant)).toEqual(['PM2.5', 'PM10', 'NO2', 'SO2', 'O3', 'CO']);
    const again = generateYear({ stationId: 'KYIV-01', year: 2025, seed: 2025 });
    expect(again.records[100]).toEqual(gen.records[100]);
    const other = generateYear({ stationId: 'KYIV-01', year: 2025, seed: 7 });
    expect(other.meta.missing_hours === gen.meta.missing_hours && other.records[100].pollutants[0].value === gen.records[100].pollutants[0].value).toBe(false);
  });
  it('очищення знаходить усі підкинуті некоректні значення', () => {
    const distinct = new Set(gen.meta.injected_invalid.map((x) => `${x.at}|${x.pollutant}`)).size;
    const summary = summarizeCleaning(gen.records);
    const invalid = Object.values(summary).reduce((s, x) => s + x.invalid, 0);
    expect(invalid).toBe(distinct);
  });
  it('високосний рік має 8784 слоти', () => {
    expect(generateYear({ year: 2024 }).meta.hours_in_year).toBe(8784);
  });
});

describe('річний звіт станції', () => {
  const report = buildYearReport(gen.records, { stationId: 'KYIV-01', year: 2025, norms });
  it('для кожної речовини є покриття, доби й описова статистика', () => {
    for (const p of ['PM2.5', 'PM10', 'NO2', 'SO2', 'O3', 'CO']) {
      const i = report.indicators[p];
      expect(i.coverage).toBeGreaterThan(0.8);
      expect(i.daily.complete_days).toBeGreaterThan(300);
      expect(i.daily.stats.p90_4).toBeGreaterThanOrEqual(i.daily.stats.median);
    }
  });
  it('добовий норматив PM10 — 50 мкг/м³ (Порядок № 827), NO₂ — 40 мкг/м³ (ГДК с.д.)', () => {
    expect(report.indicators.PM10.daily.norm.value).toBe(50);
    expect(report.indicators.NO2.daily.norm.value).toBeCloseTo(40, 9);
    expect(report.indicators['PM2.5'].daily.norm).toBeNull();
  });
  it('CO і O₃ мають максимальне 8-годинне середнє', () => {
    expect(report.indicators.CO.max8h.days).toBeGreaterThan(300);
    expect(report.indicators.PM10.max8h).toBeNull();
  });
  it('ІЗА, індекс і перевищення розраховані', () => {
    expect(report.iza.value).toBeGreaterThan(0);
    expect(report.aqi.hours_with_index).toBeGreaterThan(7000);
    expect(report.compliance.some((c) => c.pollutant === 'PM10' && c.averaging === '24h')).toBe(true);
    expect(Array.isArray(report.alerts)).toBe(true);
  });
});
