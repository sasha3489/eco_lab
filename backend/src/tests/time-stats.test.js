import { describe, it, expect } from 'vitest';
import { kyivDateKey, hoursInKyivDay, hoursInKyivYear, kyivMidnightUtc, HOUR_MS } from '../eco/tz.js';
import {
  dailyMean, minHoursForDay, buildSeries, dailyStats, rolling8hMax,
  annualMean, percentile, median, countExceeding, describe as describeSeries,
} from '../eco/stats.js';

describe('місцевий час Europe/Kyiv', () => {
  it('межі доби визначаються за Києвом, а не за UTC', () => {
    expect(kyivDateKey(Date.parse('2025-01-15T22:30:00Z'))).toBe('2025-01-16'); // UTC+2
    expect(kyivDateKey(Date.parse('2025-06-14T21:30:00Z'))).toBe('2025-06-15'); // UTC+3
  });
  it('у дні переходу на літній/зимовий час доба має 23 або 25 годин', () => {
    expect(hoursInKyivDay('2025-03-30')).toBe(23);
    expect(hoursInKyivDay('2025-10-26')).toBe(25);
    expect(hoursInKyivDay('2025-06-15')).toBe(24);
  });
  it('рік 2025 має 8760 годин, 2024 (високосний) — 8784', () => {
    expect(hoursInKyivYear(2025)).toBe(8760);
    expect(hoursInKyivYear(2024)).toBe(8784);
  });
});

describe('повнота й добові середні', () => {
  it('повна доба: 24 значення 1..24 → середнє 12,5', () => {
    const r = dailyMean(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(r.value).toBe(12.5);
    expect(r.complete).toBe(true);
  });
  it('17 з 24 годин — доба неповна, значення null', () => {
    const r = dailyMean(Array(17).fill(10));
    expect(r.value).toBeNull();
    expect(r.complete).toBe(false);
  });
  it('рівно 18 з 24 (75 %) — доба повна', () => {
    expect(dailyMean(Array(18).fill(10)).complete).toBe(true);
  });
  it('поріг повноти для 23- і 25-годинної доби', () => {
    expect(minHoursForDay(24)).toBe(18);
    expect(minHoursForDay(23)).toBe(18);
    expect(minHoursForDay(25)).toBe(19);
  });
  it('NaN і null не враховуються', () => {
    const vals = [...Array(18).fill(10), NaN, null];
    expect(dailyMean(vals).n).toBe(18);
  });
});

function seriesFromLocalMidnight(dateKey, values) {
  const start = kyivMidnightUtc(dateKey);
  return values.map((value, i) => ({ t: start + i * HOUR_MS, value }));
}

describe('добові агрегати за місцевою добою', () => {
  it('24 години однієї місцевої доби → одна повна доба', () => {
    const s = seriesFromLocalMidnight('2025-06-15', Array(24).fill(10));
    const d = dailyStats(s);
    expect(d).toHaveLength(1);
    expect(d[0].day).toBe('2025-06-15');
    expect(d[0].mean).toBe(10);
    expect(d[0].complete).toBe(true);
  });
  it('година 23:00 за Києвом належить своїй добі, а 00:00 — наступній', () => {
    const s = seriesFromLocalMidnight('2025-06-15', Array(25).fill(5));
    const d = dailyStats(s);
    expect(d.map((x) => x.day)).toEqual(['2025-06-15', '2025-06-16']);
    expect(d[0].hours).toBe(24);
    expect(d[1].hours).toBe(1);
    expect(d[1].complete).toBe(false);
  });
  it('невалідні значення в агрегат не потрапляють', () => {
    const recs = [
      { measurement_time: '2025-06-15T00:00:00Z', pollutants: [{ pollutant: 'NO2', value: 20, quality: 'valid' }] },
      { measurement_time: '2025-06-15T01:00:00Z', pollutants: [{ pollutant: 'NO2', value: -999, quality: 'invalid' }] },
    ];
    expect(buildSeries(recs, 'NO2')).toHaveLength(1);
  });
});

describe('максимальне ковзне 8-годинне середнє', () => {
  it('значення 0..47 за дві доби: середнє вікна дорівнює t − 3,5, максимум доби 1 — 19,5', () => {
    const s = seriesFromLocalMidnight('2025-06-15', Array.from({ length: 48 }, (_, i) => i));
    const r = rolling8hMax(s);
    expect(r[0].day).toBe('2025-06-15');
    expect(r[0].windows).toBe(19); // вікна, що закінчуються о 05:00–23:00
    expect(r[0].complete).toBe(true);
    expect(r[0].value).toBeCloseTo(19.5, 6);
    expect(r[1].value).toBeCloseTo(43.5, 6);
  });
  it('якщо у вікні менше 6 значень з 8, воно не рахується', () => {
    const s = seriesFromLocalMidnight('2025-06-15', [1, 1, 1, 1, 1]);
    expect(rolling8hMax(s)).toHaveLength(0);
  });
});

describe('річні показники й описова статистика', () => {
  it('90 з 100 очікуваних годин — повний ряд', () => {
    const s = Array.from({ length: 90 }, (_, i) => ({ t: i, value: 10 }));
    const a = annualMean(s, 100);
    expect(a.complete).toBe(true);
    expect(a.value).toBe(10);
  });
  it('89 з 100 — неповний: значення null, орієнтовне середнє збережено', () => {
    const s = Array.from({ length: 89 }, (_, i) => ({ t: i, value: 10 }));
    const a = annualMean(s, 100);
    expect(a.complete).toBe(false);
    expect(a.value).toBeNull();
    expect(a.indicative).toBe(10);
  });
  it('P90.4 для 365 добових значень — 36-те найбільше (330-те за зростанням)', () => {
    const values = Array.from({ length: 365 }, (_, i) => i + 1);
    expect(percentile(values, 90.4)).toBe(330);
    expect(percentile(values, 98)).toBe(358);
  });
  it('перцентиль без похибок плаваючої коми', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(values, 7)).toBe(7);
    expect(percentile(values, 50)).toBe(50);
  });
  it('медіана парної та непарної кількості', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
  it('перевищення — строго більше нормативу', () => {
    expect(countExceeding([49, 50, 51, 80], 50)).toBe(2);
    expect(countExceeding([1, 2], null)).toBeNull();
  });
  it('describe на порожньому ряді', () => {
    expect(describeSeries([]).n).toBe(0);
    expect(describeSeries([2, 4]).mean).toBe(3);
  });
});
