import { describe, it, expect } from 'vitest';
import { loadNorms, pickByDate } from '../eco/norms/index.js';
import { kratnist, normInStorageUnit, evaluateNorms } from '../eco/compare.js';
import { aqiUA, iza, categoryIndex } from '../eco/indices.js';
import { convert, ppbToUgM3, ppbToStorageUnit } from '../eco/units.js';
import { classifyValue, cleanMeasurement } from '../eco/clean.js';

const norms = loadNorms();

describe('одиниці', () => {
  it('мг/м³ ↔ мкг/м³', () => {
    expect(convert(0.2, 'mg/m3', 'ug/m3')).toBeCloseTo(200, 9);
    expect(convert(500, 'ug/m3', 'mg/m3')).toBeCloseTo(0.5, 9);
  });
  it('ppb → мкг/м³: 10 ppb NO₂ = 10·46,01/24,45 ≈ 18,818', () => {
    expect(ppbToUgM3(10, 46.01)).toBeCloseTo(18.818, 3);
  });
  it('CO зберігається в мг/м³: 1000 ppb ≈ 1,1456 мг/м³', () => {
    expect(ppbToStorageUnit(1000, 'CO')).toBeCloseTo(1.1456, 4);
  });
});

describe('очищення', () => {
  it('від’ємне, надто велике і нечислове значення — invalid', () => {
    expect(classifyValue('NO2', -3).quality).toBe('invalid');
    expect(classifyValue('NO2', -3).reason).toBe('negative');
    expect(classifyValue('PM2.5', 5000).reason).toBe('above_physical_limit');
    expect(classifyValue('CO', NaN).quality).toBe('invalid');
    expect(classifyValue('CO', 0).quality).toBe('valid');
  });
  it('PM2.5 > PM10 у ту саму годину — suspect', () => {
    const { doc } = cleanMeasurement({ pollutants: [{ pollutant: 'PM2.5', value: 30 }, { pollutant: 'PM10', value: 20 }] });
    expect(doc.pollutants[0].quality).toBe('suspect');
    expect(doc.quality).toBe('suspect');
  });
});

describe('довідники', () => {
  it('вибирається запис, чинний на дату', () => {
    const recs = [
      { pollutant: 'X', valid_from: '2020-01-01', v: 1 },
      { pollutant: 'X', valid_from: '2025-01-01', v: 2 },
    ];
    expect(pickByDate(recs, '2024-12-31').v).toBe(1);
    expect(pickByDate(recs, '2025-06-01').v).toBe(2);
    expect(pickByDate(recs, '2019-01-01')).toBeNull();
  });
  it('кожен запис має source і valid_from', () => {
    for (const r of [...norms.pollutants, ...norms.limits827]) {
      expect(Boolean(r.source)).toBe(true);
      expect(Boolean(r.valid_from)).toBe(true);
    }
  });
});

describe('порівняння з нормативами', () => {
  it('K = C / ГДК', () => {
    expect(kratnist(0.3, 0.2)).toBeCloseTo(1.5, 12);
    expect(kratnist(1, 0)).toBeNull();
  });
  it('ГДК NO₂ 0,2 мг/м³ → 200 мкг/м³; CO 5 мг/м³ лишається 5', () => {
    expect(normInStorageUnit(0.2, 'mg/m3', 'NO2')).toBeCloseTo(200, 9);
    expect(normInStorageUnit(5, 'mg/m3', 'CO')).toBeCloseTo(5, 9);
    expect(normInStorageUnit(null, 'mg/m3', 'NO2')).toBeNull();
  });
  it('годинні NO₂ порівнюються з ГДК м.р.: 150, 200, 210, 400 → два перевищення (K = 1,05 і 2)', () => {
    const hourly = { NO2: [150, 200, 210, 400].map((value, i) => ({ t: Date.UTC(2025, 0, 1, i), value })) };
    const { alerts } = evaluateNorms({ stationId: 'T', asOf: '2025-12-31', hourly, daily: {}, rolling: {}, annual: {}, norms });
    const mr = alerts.filter((a) => a.kind === 'gdk_mr');
    expect(mr).toHaveLength(2);
    expect(mr[0].K).toBeCloseTo(1.05, 9);
    expect(mr[1].K).toBeCloseTo(2, 9);
    expect(mr[0].period).toBe('1h');
    expect(mr[0].norm_source.includes('№ 52')).toBe(true);
  });
  it('добові середні порівнюються з ГДК с.д., а неповні доби — ні', () => {
    const daily = { NO2: [
      { day: '2025-01-01', mean: 50, complete: true },
      { day: '2025-01-02', mean: 90, complete: false },
      { day: '2025-01-03', mean: 30, complete: true },
    ] };
    const { alerts } = evaluateNorms({ stationId: 'T', asOf: '2025-12-31', hourly: {}, daily, rolling: {}, annual: {}, norms });
    const sd = alerts.filter((a) => a.kind === 'gdk_sd');
    expect(sd).toHaveLength(1);
    expect(sd[0].at).toBe('2025-01-01');
    expect(sd[0].K).toBeCloseTo(50 / 40, 9);
  });
  it('PM10: 36 діб понад 50 мкг/м³ порушують норму (дозволено 35)', () => {
    const days = Array.from({ length: 36 }, (_, i) => ({ day: `2025-02-${String(i + 1).padStart(2, '0')}`, mean: 60, complete: true }));
    const { compliance } = evaluateNorms({ stationId: 'T', asOf: '2025-12-31', hourly: {}, daily: { PM10: days }, rolling: {}, annual: {}, norms });
    const c = compliance.find((x) => x.pollutant === 'PM10' && x.averaging === '24h');
    expect(c.exceedances).toBe(36);
    expect(c.allowed).toBe(35);
    expect(c.ok).toBe(false);
  });
  it('річна середня PM2.5 нижча за 25 — норма дотримана; неповний ряд — ok = null', () => {
    const run = (annual) => evaluateNorms({ stationId: 'T', asOf: '2025-12-31', hourly: {}, daily: {}, rolling: {}, annual, norms })
      .compliance.find((x) => x.pollutant === 'PM2.5');
    expect(run({ 'PM2.5': { value: 20, indicative: 20 } }).ok).toBe(true);
    expect(run({ 'PM2.5': { value: 30, indicative: 30 } }).ok).toBe(false);
    expect(run({ 'PM2.5': { value: null, indicative: 18 } }).ok).toBeNull();
  });
});

describe('індекс якості повітря (наказ № 590)', () => {
  it('межі категорій: PM2.5 = 10 → «Добрий», 11 → «Допустимий»', () => {
    const t = norms.aqiUa;
    expect(categoryIndex(t.ranges['PM2.5'], 10).index).toBe(0);
    expect(categoryIndex(t.ranges['PM2.5'], 11).index).toBe(1);
    expect(categoryIndex(t.ranges['PM2.5'], 800).index).toBe(5);
  });
  it('усі п’ять речовин на верхній межі «Добрий» → категорія 1, набір повний', () => {
    const r = aqiUA({ 'PM2.5': 10, PM10: 20, O3: 50, NO2: 40, SO2: 100 }, norms.aqiUa);
    expect(r.category).toBe(1);
    expect(r.name).toBe('Добрий');
    expect(r.complete).toBe(true);
  });
  it('загальна категорія — найгірша: PM2.5 = 30 (4), NO₂ = 100 (3) → 4, домінує PM2.5', () => {
    const r = aqiUA({ 'PM2.5': 30, PM10: 15, O3: 40, NO2: 100, SO2: 10 }, norms.aqiUa);
    expect(r.category).toBe(4);
    expect(r.name).toBe('Незадовільний');
    expect(r.dominant).toEqual(['PM2.5']);
    expect(r.sub.NO2.category).toBe(3);
    expect(r.color).toBe('#E34234');
  });
  it('якщо речовини не вимірювались — результат неповний, перелік пропущених', () => {
    const r = aqiUA({ 'PM2.5': 11 }, norms.aqiUa);
    expect(r.category).toBe(2);
    expect(r.complete).toBe(false);
    expect(r.missing).toEqual(['PM10', 'O3', 'NO2', 'SO2']);
  });
  it('значення понад останню межу — «Дуже поганий» з ознакою over_range', () => {
    const r = aqiUA({ 'PM2.5': 900 }, norms.aqiUa);
    expect(r.category).toBe(6);
    expect(r.sub['PM2.5'].over_range).toBe(true);
  });
  it('без даних індекс не визначається; від’ємні значення ігноруються', () => {
    expect(aqiUA({}, norms.aqiUa)).toBeNull();
    expect(aqiUA({ NO2: -5 }, norms.aqiUa)).toBeNull();
  });
});

describe('ІЗА', () => {
  it('ручний розрахунок: усі речовини на половині норми (NO₂ — на нормі)', () => {
    // NO₂ 40/40 = 1 → 1^1,0 = 1; SO₂ 25/50 → 0,5; CO 1,5/3 → 0,5^0,9 = 0,5359;
    // O₃ 15/30 → 0,5^1,7 = 0,3078; ТЧ10 20/40 → 0,5; ТЧ2,5 12,5/25 → 0,5
    const annual = { NO2: 40, SO2: 25, CO: 1.5, O3: 15, PM10: 20, 'PM2.5': 12.5 };
    const r = iza(annual, norms, '2025-12-31');
    expect(r.complete).toBe(true);
    expect(r.value).toBeCloseTo(3.3437, 3);
    expect(r.terms.find((t) => t.pollutant === 'O3').k).toBe(1.7);
    expect(r.terms.find((t) => t.pollutant === 'CO').k).toBe(0.9);
  });
  it('якщо річне середнє неповне (null), речовина пропускається і ІЗА позначається неповним', () => {
    const r = iza({ NO2: 40, SO2: null }, norms, '2025-12-31');
    expect(r.complete).toBe(false);
    expect(r.missing.includes('SO2')).toBe(true);
    expect(r.terms.find((t) => t.pollutant === 'NO2').term).toBeCloseTo(1, 9);
  });
});
