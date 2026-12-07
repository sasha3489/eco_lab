// Розрахунок річного звіту станції з масиву годинних записів. Чиста функція: без БД і Express.
import { POLLUTANTS, MEASUREMENT_UNITS } from './units.js';
import { cleanMeasurement, summarizeCleaning } from './clean.js';
import { buildSeries, dailyStats, rolling8hMax, annualMean, describe, countExceeding } from './stats.js';
import { evaluateNorms, normInStorageUnit } from './compare.js';
import { aqiUA, aqiDistribution, iza } from './indices.js';
import { hoursInKyivYear } from './tz.js';
import { pickByDate } from './norms/index.js';

// Добовий норматив речовини для графіка і підрахунку днів із перевищенням:
// ГДК с.д. (наказ № 52), а якщо її немає (ТЧ) — добова гранична величина Порядку № 827
export function dailyNorm(pollutant, norms, asOf) {
  const rec = pickByDate(norms.pollutants, asOf, (r) => r.pollutant === pollutant);
  if (rec && rec.gdk_sd !== null) {
    return { value: normInStorageUnit(rec.gdk_sd, rec.unit, pollutant), basis: 'ГДК с.д.', source: rec.source };
  }
  const lim = pickByDate(norms.limits827, asOf, (r) => r.pollutant === pollutant && r.averaging === '24h');
  if (lim) return { value: normInStorageUnit(lim.limit, lim.unit, pollutant), basis: 'гранична величина (24 год)', source: lim.source };
  return null;
}

export function hourlyAqiSeries(cleaned, norms) {
  const byTime = new Map();
  for (const rec of cleaned) {
    const t = +new Date(rec.measurement_time);
    const values = {};
    for (const r of rec.pollutants) {
      if (r.quality !== 'invalid' && Number.isFinite(r.value)) values[r.pollutant] = r.value;
    }
    byTime.set(t, values);
  }
  return [...byTime.keys()].sort((a, b) => a - b).map((t) => ({ t, index: aqiUA(byTime.get(t), norms.aqiUa) }));
}

export function buildYearReport(records, { stationId, year, norms }) {
  const asOf = `${year}-12-31`;
  const cleaned = records.map((r) => cleanMeasurement(r).doc);
  const expectedHours = hoursInKyivYear(year);

  const hourly = {}, daily = {}, rolling = {}, annual = {};
  for (const p of POLLUTANTS) {
    hourly[p] = buildSeries(cleaned, p);
    daily[p] = dailyStats(hourly[p]);
    if (p === 'CO' || p === 'O3') rolling[p] = rolling8hMax(hourly[p]);
    annual[p] = annualMean(hourly[p], expectedHours);
  }

  const { alerts, compliance } = evaluateNorms({ stationId, asOf, hourly, daily, rolling, annual, norms });

  const indicators = {};
  for (const p of POLLUTANTS) {
    const completeDays = daily[p].filter((d) => d.complete);
    const dn = dailyNorm(p, norms, asOf);
    indicators[p] = {
      unit: MEASUREMENT_UNITS[p],
      annual_mean: annual[p].value,
      indicative_mean: annual[p].indicative,
      hours: annual[p].n,
      coverage: annual[p].coverage,
      complete: annual[p].complete,
      daily: {
        complete_days: completeDays.length,
        incomplete_days: daily[p].length - completeDays.length,
        stats: describe(completeDays.map((d) => d.mean)),
        norm: dn,
        days_exceeding: dn ? countExceeding(completeDays.map((d) => d.mean), dn.value) : null,
      },
      max8h: rolling[p]
        ? { stats: describe(rolling[p].filter((d) => d.complete).map((d) => d.value)), days: rolling[p].filter((d) => d.complete).length }
        : null,
    };
  }

  const aqiHours = hourlyAqiSeries(cleaned, norms);
  const last = aqiHours.length ? aqiHours[aqiHours.length - 1] : null;
  const annualMeans = Object.fromEntries(POLLUTANTS.map((p) => [p, annual[p].value]));

  return {
    station_id: stationId,
    year,
    expected_hours: expectedHours,
    cleaning: summarizeCleaning(records),
    indicators,
    compliance,
    iza: iza(annualMeans, norms, asOf),
    aqi: {
      source: norms.aqiUa.source,
      hours_with_index: aqiHours.filter((h) => h.index).length,
      hours_incomplete: aqiHours.filter((h) => h.index && !h.index.complete).length,
      distribution: aqiDistribution(aqiHours.map((h) => h.index), norms.aqiUa),
      last: last ? { at: new Date(last.t).toISOString(), ...last.index } : null,
    },
    last_measurement_time: last ? new Date(last.t).toISOString() : null,
    // великі масиви для збереження в БД та графіків
    series: { daily, rolling },
    alerts,
  };
}
