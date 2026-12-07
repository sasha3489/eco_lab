// REST API станцій: статистика, індекс якості повітря, річні показники, перевищення.
// Усі відповіді: { success: true, data } або { success: false, error }.
import express from 'express';
import * as svc from '../services/stationService.js';
import { POLLUTANTS } from '../eco/units.js';

const router = express.Router();

const wrap = (handler) => async (req, res) => {
  try {
    res.json({ success: true, data: await handler(req) });
  } catch (err) {
    const status = err.status ?? 500;
    if (status === 500) console.error(err);
    res.status(status).json({ success: false, error: err.message, details: err.details });
  }
};

const bad = (message) => new svc.HttpError(400, message);

function parseYear(raw, fallback = new Date().getFullYear() - 1) {
  const year = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw bad('year має бути цілим числом від 2000 до 2100');
  return year;
}
function parsePollutant(raw, { required = false } = {}) {
  if (raw === undefined) {
    if (required) throw bad(`pollutant обов’язковий: ${POLLUTANTS.join(', ')}`);
    return undefined;
  }
  if (!POLLUTANTS.includes(raw)) throw bad(`Невідома речовина «${raw}». Допустимі: ${POLLUTANTS.join(', ')}`);
  return raw;
}
function parseDate(raw, name) {
  const ms = Date.parse(raw);
  if (!raw || Number.isNaN(ms)) throw bad(`${name} має бути датою ISO 8601 (наприклад 2025-01-31T00:00:00Z)`);
  return ms;
}

// GET /api/stations — список станцій
router.get('/', wrap(() => svc.listStations()));

// GET /api/stations/:id — одна станція
router.get('/:id', wrap((req) => svc.getStation(req.params.id)));

// POST /api/stations/:id/clean?year=2025 — проставити quality у БД, повернути звіт очищення
router.post('/:id/clean', wrap((req) => svc.cleanInDb(req.params.id, parseYear(req.query.year))));

// POST /api/stations/:id/recalculate?year=2025 — перерахувати daily_stats і alerts
router.post('/:id/recalculate', wrap((req) => svc.recalculate(req.params.id, parseYear(req.query.year))));

// GET /api/stations/:id/stats?from=&to=&resolution=hour|day|year&pollutant=
router.get('/:id/stats', wrap((req) => {
  const resolution = req.query.resolution ?? 'day';
  if (!['hour', 'day', 'year'].includes(resolution)) throw bad('resolution: hour, day або year');
  return svc.getStats(req.params.id, {
    from: parseDate(req.query.from, 'from'),
    to: parseDate(req.query.to, 'to'),
    resolution,
    pollutant: parsePollutant(req.query.pollutant),
  });
}));

// GET /api/stations/:id/aqi?at=ISO — індекс за наказом № 590 з підіндексами (без at — остання година)
router.get('/:id/aqi', wrap((req) => svc.getAqi(req.params.id, req.query.at ? parseDate(req.query.at, 'at') : undefined)));

// GET /api/stations/:id/annual?year=2025 — річні показники (основа для частини Б)
router.get('/:id/annual', wrap((req) => svc.getAnnual(req.params.id, parseYear(req.query.year))));

// GET /api/stations/:id/daily?year=2025&pollutant=PM10[&engine=mongo] — добові середні для графіка
router.get('/:id/daily', wrap((req) => {
  const year = parseYear(req.query.year);
  const pollutant = parsePollutant(req.query.pollutant, { required: true });
  return req.query.engine === 'mongo' ? svc.dailyMeansViaMongo(req.params.id, year, pollutant) : svc.getDaily(req.params.id, year, pollutant);
}));

// GET /api/stations/:id/alerts?year=2025&kind=&pollutant=&limit=100
router.get('/:id/alerts', wrap((req) => {
  const limit = req.query.limit === undefined ? 100 : Number(req.query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw bad('limit: ціле від 1 до 1000');
  const { kind } = req.query;
  if (kind !== undefined && !['gdk_mr', 'gdk_sd', 'limit827', 'target827'].includes(kind)) throw bad('kind: gdk_mr, gdk_sd, limit827 або target827');
  return svc.getAlerts(req.params.id, { year: parseYear(req.query.year), kind, pollutant: parsePollutant(req.query.pollutant), limit });
}));

export default router;
