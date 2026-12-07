// Порівняння з нормативами. Норматив порівнюється лише з величиною ТОГО САМОГО періоду усереднення:
// ГДК м.р. — з годинним значенням, ГДК с.д. — з добовим середнім, граничні величини Порядку № 827 — з періодом з довідника.
import { MEASUREMENT_UNITS, convert } from './units.js';
import { pickByDate } from './norms/index.js';

// Кратність перевищення K = C / норматив
export function kratnist(concentration, norm) {
  if (!(norm > 0)) return null;
  return concentration / norm;
}

// Норматив із довідника в одиницях збереження речовини
export function normInStorageUnit(value, normUnit, pollutant) {
  if (value === null || value === undefined) return null;
  return convert(value, normUnit, MEASUREMENT_UNITS[pollutant]);
}

function makeAlert({ stationId, pollutant, kind, period, at, value, limit, record }) {
  return {
    station_id: stationId,
    pollutant,
    kind, // gdk_mr | gdk_sd | limit827 | target827
    period, // 1h | 24h | 8h_max
    at, // ISO (година) або 'yyyy-mm-dd' (доба)
    value,
    unit: MEASUREMENT_UNITS[pollutant],
    norm: limit,
    K: kratnist(value, limit),
    norm_source: record.source,
    norm_valid_from: record.valid_from,
  };
}

// Усі перевищення норм за рік. Повертає { alerts, compliance }.
// hourly:  { pollutant: [{ t, value }] }
// daily:   { pollutant: [{ day, mean, complete }] }
// rolling: { pollutant: [{ day, value, complete }] }  (CO, O3)
// annual:  { pollutant: { value (null якщо неповне), indicative } }
export function evaluateNorms({ stationId, asOf, hourly, daily, rolling, annual, norms }) {
  const alerts = [];
  const compliance = [];

  for (const pollutant of Object.keys(MEASUREMENT_UNITS)) {
    const record = pickByDate(norms.pollutants, asOf, (r) => r.pollutant === pollutant);
    if (!record) continue;

    // ГДК м.р. — з годинними значеннями
    const gdkMr = normInStorageUnit(record.gdk_mr, record.unit, pollutant);
    if (gdkMr !== null) {
      for (const { t, value } of hourly[pollutant] ?? []) {
        if (value > gdkMr) {
          alerts.push(makeAlert({ stationId, pollutant, kind: 'gdk_mr', period: '1h', at: new Date(t).toISOString(), value, limit: gdkMr, record }));
        }
      }
    }
    // ГДК с.д. — з добовими середніми (лише повні доби)
    const gdkSd = normInStorageUnit(record.gdk_sd, record.unit, pollutant);
    if (gdkSd !== null) {
      for (const d of daily[pollutant] ?? []) {
        if (d.complete && d.mean > gdkSd) {
          alerts.push(makeAlert({ stationId, pollutant, kind: 'gdk_sd', period: '24h', at: d.day, value: d.mean, limit: gdkSd, record }));
        }
      }
    }
  }

  // Граничні величини Порядку № 827
  for (const pollutant of Object.keys(MEASUREMENT_UNITS)) {
    const limits = norms.limits827.filter((r) => r.pollutant === pollutant && r.valid_from <= asOf);
    for (const record of limits) {
      const limit = normInStorageUnit(record.limit, record.unit, pollutant);
      const kind = record.kind === 'target' ? 'target827' : 'limit827';
      let events = [];
      if (record.averaging === '1h') {
        events = (hourly[pollutant] ?? []).filter((p) => p.value > limit).map((p) => ({ at: new Date(p.t).toISOString(), value: p.value }));
      } else if (record.averaging === '24h') {
        events = (daily[pollutant] ?? []).filter((d) => d.complete && d.mean > limit).map((d) => ({ at: d.day, value: d.mean }));
      } else if (record.averaging === '8h_max') {
        events = (rolling[pollutant] ?? []).filter((d) => d.complete && d.value > limit).map((d) => ({ at: d.day, value: d.value }));
      }

      if (record.averaging === 'year') {
        const a = annual[pollutant];
        const value = a?.value ?? null;
        compliance.push({
          pollutant, averaging: 'year', limit, unit: MEASUREMENT_UNITS[pollutant],
          value, indicative: a?.indicative ?? null, K: value === null ? null : kratnist(value, limit),
          exceedances: null, allowed: null,
          ok: value === null ? null : value <= limit, // null = немає повного річного середнього
          kind, source: record.source, valid_from: record.valid_from, check: Boolean(record.check),
        });
      } else {
        for (const e of events) {
          alerts.push(makeAlert({ stationId, pollutant, kind, period: record.averaging, at: e.at, value: e.value, limit, record }));
        }
        compliance.push({
          pollutant, averaging: record.averaging, limit, unit: MEASUREMENT_UNITS[pollutant],
          value: null, indicative: null, K: null,
          exceedances: events.length, allowed: record.max_exceedances,
          ok: events.length <= (record.max_exceedances ?? 0),
          kind, source: record.source, valid_from: record.valid_from, check: Boolean(record.check),
        });
      }
    }
  }
  return { alerts, compliance };
}
