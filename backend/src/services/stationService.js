// Шар між БД і чистими функціями eco/. Тут — запити до MongoDB, формули — у src/eco.
import Station from '../models/Station.js';
import Measurement from '../models/Measurement.js';
import DailyStat from '../models/DailyStat.js';
import Alert from '../models/Alert.js';
import { loadNorms } from '../eco/norms/index.js';
import { buildYearReport, dailyNorm } from '../eco/report.js';
import { cleanMeasurement, summarizeCleaning } from '../eco/clean.js';
import { kyivYearBounds, HOUR_MS } from '../eco/tz.js';
import { aqiUA } from '../eco/indices.js';
import { POLLUTANTS, MEASUREMENT_UNITS } from '../eco/units.js';
import { buildSeries, dailyStats, rolling8hMax, annualMean, describe } from '../eco/stats.js';

const norms = loadNorms();

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function getStation(stationId) {
  const station = await Station.findOne({ station_id: stationId }).lean();
  if (!station) throw new HttpError(404, `Станцію ${stationId} не знайдено`);
  return station;
}

export const listStations = () => Station.find().sort({ station_id: 1 }).lean();

async function loadRecords(stationId, fromMs, toMs) {
  return Measurement.find({ station_id: stationId, measurement_time: { $gte: new Date(fromMs), $lt: new Date(toMs) } })
    .sort({ measurement_time: 1 })
    .lean();
}

async function loadYear(stationId, year) {
  const { from, to } = kyivYearBounds(year);
  const records = await loadRecords(stationId, from, to);
  if (records.length === 0) throw new HttpError(404, `Немає вимірювань станції ${stationId} за ${year} рік. Запустіть npm run seed:year`);
  return records;
}

// Очищення в БД: проставляє quality в кожному значенні (нічого не видаляє)
export async function cleanInDb(stationId, year) {
  await getStation(stationId);
  const records = await loadYear(stationId, year);
  const ops = [];
  for (const rec of records) {
    const { doc } = cleanMeasurement(rec);
    const changed = doc.quality !== rec.quality || doc.pollutants.some((p, i) => p.quality !== rec.pollutants[i].quality);
    if (changed) {
      ops.push({ updateOne: { filter: { _id: rec._id }, update: { $set: { pollutants: doc.pollutants, quality: doc.quality } } } });
    }
  }
  for (let i = 0; i < ops.length; i += 1000) {
    await Measurement.bulkWrite(ops.slice(i, i + 1000), { ordered: false });
  }
  return { station_id: stationId, year, records: records.length, updated: ops.length, summary: summarizeCleaning(records) };
}

export async function computeReport(stationId, year) {
  const station = await getStation(stationId);
  const records = await loadYear(stationId, year);
  const report = buildYearReport(records, { stationId, year, norms });
  return { station, report };
}

// Добові агрегати → колекція daily_stats, перевищення → alerts (перерахунок ідемпотентний)
export async function recalculate(stationId, year) {
  const { report } = await computeReport(stationId, year);
  const rows = [];
  for (const pollutant of POLLUTANTS) {
    const rolling = new Map((report.series.rolling[pollutant] ?? []).map((r) => [r.day, r.value]));
    for (const d of report.series.daily[pollutant]) {
      rows.push({
        station_id: stationId, day: d.day, pollutant, unit: MEASUREMENT_UNITS[pollutant],
        mean: d.mean, max: d.max, hours: d.hours, hours_in_day: d.hours_in_day, complete: d.complete,
        max8h: rolling.get(d.day) ?? null,
      });
    }
  }
  const range = { $gte: `${year}-01-01`, $lte: `${year}-12-31` };
  await DailyStat.deleteMany({ station_id: stationId, day: range });
  if (rows.length) await DailyStat.insertMany(rows, { ordered: false });
  await Alert.deleteMany({ station_id: stationId, year });
  if (report.alerts.length) await Alert.insertMany(report.alerts.map((a) => ({ ...a, year })), { ordered: false });
  return { station_id: stationId, year, daily_stats: rows.length, alerts: report.alerts.length };
}

export async function getAnnual(stationId, year) {
  const { station, report } = await computeReport(stationId, year);
  const { series, alerts, ...rest } = report; // eslint-disable-line no-unused-vars
  return {
    station: { station_id: station.station_id, name: station.name, city: station.city, population: station.population, settlement_type: station.settlement_type },
    ...rest,
    alerts_count: alerts.length,
  };
}

export async function getDaily(stationId, year, pollutant) {
  await getStation(stationId);
  const range = { $gte: `${year}-01-01`, $lte: `${year}-12-31` };
  if ((await DailyStat.countDocuments({ station_id: stationId, day: range })) === 0) await recalculate(stationId, year);
  const data = await DailyStat.find({ station_id: stationId, pollutant, day: range }).sort({ day: 1 }).lean();
  return {
    station_id: stationId, year, pollutant, unit: MEASUREMENT_UNITS[pollutant],
    norm: dailyNorm(pollutant, norms, `${year}-12-31`),
    data: data.map((d) => ({ day: d.day, mean: d.mean, max: d.max, hours: d.hours, complete: d.complete, max8h: d.max8h })),
  };
}

// Індекс за наказом № 590 на момент часу (за замовчуванням — остання година з даними)
export async function getAqi(stationId, at) {
  await getStation(stationId);
  let doc;
  if (at) {
    const hour = Math.floor(+at / HOUR_MS) * HOUR_MS;
    doc = await Measurement.findOne({ station_id: stationId, measurement_time: new Date(hour) }).lean();
    if (!doc) throw new HttpError(404, 'Для цієї години вимірювань немає');
  } else {
    doc = await Measurement.findOne({ station_id: stationId }).sort({ measurement_time: -1 }).lean();
    if (!doc) throw new HttpError(404, 'У станції немає вимірювань');
  }
  const { doc: cleaned } = cleanMeasurement(doc);
  const values = {};
  for (const r of cleaned.pollutants) if (r.quality !== 'invalid') values[r.pollutant] = r.value;
  return {
    station_id: stationId,
    at: new Date(doc.measurement_time).toISOString(),
    index: aqiUA(values, norms.aqiUa),
    source: norms.aqiUa.source,
  };
}

// Статистика за період: hour — годинні значення, day — добові агрегати, year — одна зведена величина за весь період
export async function getStats(stationId, { from, to, resolution, pollutant }) {
  await getStation(stationId);
  if (!(from < to)) throw new HttpError(400, 'Параметр from має бути раніше за to');
  const hours = (to - from) / HOUR_MS;
  if (resolution === 'hour' && hours > 24 * 31) throw new HttpError(400, 'Для годинної роздільності період не більше 31 доби');

  const records = (await loadRecords(stationId, from, to)).map((r) => cleanMeasurement(r).doc);
  const list = pollutant ? [pollutant] : POLLUTANTS;

  if (resolution === 'hour') {
    const data = records.map((r) => ({
      at: new Date(r.measurement_time).toISOString(),
      values: Object.fromEntries(r.pollutants.filter((p) => list.includes(p.pollutant) && p.quality !== 'invalid').map((p) => [p.pollutant, p.value])),
    }));
    return { station_id: stationId, resolution, from: new Date(from).toISOString(), to: new Date(to).toISOString(), data };
  }

  const data = {};
  for (const p of list) {
    const series = buildSeries(records, p);
    if (resolution === 'day') {
      const rolling = new Map((p === 'CO' || p === 'O3' ? rolling8hMax(series) : []).map((r) => [r.day, r.value]));
      data[p] = dailyStats(series).map((d) => ({ ...d, max8h: rolling.get(d.day) ?? null }));
    } else {
      const daily = dailyStats(series).filter((d) => d.complete).map((d) => d.mean);
      data[p] = { unit: MEASUREMENT_UNITS[p], ...annualMean(series, hours), daily: describe(daily) };
    }
  }
  return { station_id: stationId, resolution, from: new Date(from).toISOString(), to: new Date(to).toISOString(), data };
}

export async function getAlerts(stationId, { year, kind, pollutant, limit }) {
  await getStation(stationId);
  const filter = { station_id: stationId, year };
  if (kind) filter.kind = kind;
  if (pollutant) filter.pollutant = pollutant;
  const [data, total] = await Promise.all([
    Alert.find(filter).sort({ at: 1 }).limit(limit).lean(),
    Alert.countDocuments(filter),
  ]);
  return { total, returned: data.length, data };
}

// Варіант добових середніх через агрегацію MongoDB ($dateTrunc з часовою зоною).
// Для порівняння з JS-розрахунком; у добу переходу на літній/зимовий час поріг повноти тут фіксований (18).
export async function dailyMeansViaMongo(stationId, year, pollutant) {
  await getStation(stationId);
  const { from, to } = kyivYearBounds(year);
  return Measurement.aggregate([
    { $match: { station_id: stationId, measurement_time: { $gte: new Date(from), $lt: new Date(to) } } },
    { $unwind: '$pollutants' },
    { $match: { 'pollutants.pollutant': pollutant, 'pollutants.quality': { $ne: 'invalid' } } },
    {
      $group: {
        _id: { day: { $dateTrunc: { date: '$measurement_time', unit: 'day', timezone: 'Europe/Kyiv' } }, pollutant: '$pollutants.pollutant' },
        mean: { $avg: '$pollutants.value' },
        max: { $max: '$pollutants.value' },
        hours: { $sum: 1 },
      },
    },
    { $addFields: { complete: { $gte: ['$hours', 18] } } },
    { $sort: { '_id.day': 1 } },
  ]);
}
