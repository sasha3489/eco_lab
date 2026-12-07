// Чисті функції статистики: без звернень до БД, Express чи Mongoose.
import { HOUR_MS, kyivDateKey, hoursInKyivDay } from './tz.js';

// Середнє за добу з перевіркою повноти (мінімум minHours дійсних годин)
export function dailyMean(hourly, { minHours = 18 } = {}) {
  const valid = hourly.filter((v) => Number.isFinite(v));
  if (valid.length < minHours) {
    return { value: null, n: valid.length, complete: false };
  }
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return { value: sum / valid.length, n: valid.length, complete: true };
}

// 75 % годин доби: 24 -> 18, 23 -> 18, 25 -> 19
export function minHoursForDay(hoursInDay, share = 0.75) {
  return Math.ceil(share * hoursInDay - 1e-9);
}

// Годинний ряд речовини з очищених записів: [{ t (мс UTC), value }], без invalid, за часом.
export function buildSeries(records, pollutant) {
  const out = [];
  for (const rec of records) {
    const t = +new Date(rec.measurement_time);
    for (const r of rec.pollutants) {
      if (r.pollutant === pollutant && r.quality !== 'invalid' && Number.isFinite(r.value)) {
        out.push({ t, value: r.value });
      }
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

// Добові агрегати за місцевою добою Europe/Kyiv
export function dailyStats(series, { share = 0.75 } = {}) {
  const byDay = new Map();
  for (const { t, value } of series) {
    const key = kyivDateKey(t);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(value);
  }
  return [...byDay.keys()].sort().map((day) => {
    const values = byDay.get(day);
    const hoursInDay = hoursInKyivDay(day);
    const mean = dailyMean(values, { minHours: minHoursForDay(hoursInDay, share) });
    return {
      day,
      mean: mean.value,
      max: Math.max(...values),
      hours: mean.n,
      hours_in_day: hoursInDay,
      complete: mean.complete,
    };
  });
}

// Максимальне ковзне 8-годинне середнє за добу (CO, O3).
// Вікно [t-7h, t] відносимо до години t і до доби, у якій воно закінчується; вікно рахується, якщо є >= 6 з 8 значень.
export function rolling8hMax(series, { share = 0.75 } = {}) {
  const byTime = new Map(series.map((p) => [p.t, p.value]));
  const windows = new Map(); // day -> [avg]
  for (const { t } of series) {
    let sum = 0;
    let n = 0;
    for (let k = 0; k < 8; k++) {
      const v = byTime.get(t - k * HOUR_MS);
      if (Number.isFinite(v)) {
        sum += v;
        n += 1;
      }
    }
    if (n >= 6) {
      const day = kyivDateKey(t);
      if (!windows.has(day)) windows.set(day, []);
      windows.get(day).push(sum / n);
    }
  }
  return [...windows.keys()].sort().map((day) => {
    const avgs = windows.get(day);
    const complete = avgs.length >= minHoursForDay(hoursInKyivDay(day), share);
    const max = Math.max(...avgs);
    return { day, value: complete ? max : null, indicative: max, windows: avgs.length, complete };
  });
}

// Річне (або за довільний період) середнє: повним вважається при >= minShare (за замовчуванням 90 %) очікуваних годин
export function annualMean(series, expectedHours, { minShare = 0.9 } = {}) {
  const n = series.length;
  const coverage = expectedHours > 0 ? n / expectedHours : 0;
  const indicative = n > 0 ? series.reduce((a, p) => a + p.value, 0) / n : null;
  const complete = coverage >= minShare - 1e-12;
  return { value: complete ? indicative : null, indicative, n, expected: expectedHours, coverage, complete };
}

// Перцентиль за методом найближчого рангу: ранг = ceil(p · N / 100), значення — ранг-те за зростанням.
// Для 365 добових значень P90.4 = 330-те за зростанням = 36-те найбільше.
export function percentile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((p * sorted.length) / 100 - 1e-9)));
  return sorted[rank - 1];
}

export function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return null;
  return n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

// Кількість значень, що перевищують норматив (строго більше)
export function countExceeding(values, threshold) {
  if (threshold === null || threshold === undefined) return null;
  return values.filter((v) => Number.isFinite(v) && v > threshold).length;
}

// Описова статистика ряду
export function describe(values) {
  const v = values.filter(Number.isFinite);
  if (v.length === 0) return { n: 0, mean: null, median: null, min: null, max: null, p90_4: null, p98: null };
  return {
    n: v.length,
    mean: v.reduce((a, x) => a + x, 0) / v.length,
    median: median(v),
    min: Math.min(...v),
    max: Math.max(...v),
    p90_4: percentile(v, 90.4),
    p98: percentile(v, 98),
  };
}
