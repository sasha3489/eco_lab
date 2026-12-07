// Генератор річного ряду годинних вимірювань (чиста функція, детермінована за seed).
// Добовий цикл + сезонність + шум, 6–11 % пропусків (окремі години й блоки по 1–4 доби),
// 3–5 пікових епізодів і кілька некоректних значень (від'ємні, вище фізичної межі).
import { HOUR_MS, kyivParts, kyivYearBounds } from './tz.js';
import { MEASUREMENT_UNITS, POLLUTANTS } from './units.js';
import { PHYSICAL_MAX } from './clean.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const bump = (h, mu, sigma) => {
  const d = Math.min(Math.abs(h - mu), 24 - Math.abs(h - mu)); // коло доби
  return Math.exp(-(d * d) / (2 * sigma * sigma));
};

const round = (pollutant, v) => {
  const k = pollutant === 'CO' ? 100 : 10;
  return Math.round(v * k) / k;
};

export function generateYear({ stationId = 'KYIV-01', year = 2025, seed = 2025 } = {}) {
  const rand = mulberry32(seed * 7919 + year);
  const gauss = () => {
    const u = Math.max(rand(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };

  const { from, to } = kyivYearBounds(year);
  const N = (to - from) / HOUR_MS; // 8760 (8784 у високосному році)

  // Пікові епізоди: початок, тривалість, коефіцієнт
  const episodes = [];
  const nEpisodes = 3 + Math.floor(rand() * 3);
  for (let tries = 0; episodes.length < nEpisodes && tries < 200; tries++) {
    const start = 48 + Math.floor(rand() * (N - 300));
    const length = 24 + Math.floor(rand() * 73);
    if (episodes.every((e) => start > e.start + e.length + 72 || start + length + 72 < e.start)) {
      episodes.push({ start, length, factor: 2.5 + rand() * 2.5 });
    }
  }

  // Пропуски: блоки по 1–4 доби + окремі години до цільової частки
  const missing = new Uint8Array(N);
  const targetShare = 0.06 + rand() * 0.05;
  const targetHours = Math.round(targetShare * N);
  let missingCount = 0;
  const nBlocks = 3 + Math.floor(rand() * 4);
  for (let b = 0; b < nBlocks; b++) {
    const length = 24 + Math.floor(rand() * 73);
    const start = Math.floor(rand() * (N - length));
    for (let i = start; i < start + length; i++) {
      if (!missing[i]) {
        missing[i] = 1;
        missingCount++;
      }
    }
  }
  while (missingCount < targetHours) {
    const i = Math.floor(rand() * N);
    if (!missing[i]) {
      missing[i] = 1;
      missingCount++;
    }
  }

  // Повільні (авторегресійні) складові погоди для кожної речовини
  const ar = { pm: 0, no2: 0, so2: 0, o3: 0, co: 0 };
  const step = (key) => (ar[key] = 0.97 * ar[key] + 0.12 * gauss());

  const rows = [];
  for (let i = 0; i < N; i++) {
    const t = from + i * HOUR_MS;
    const p = kyivParts(t);
    const doy = (Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(p.year, 0, 0)) / 86400000;
    const winter = 0.5 * (1 + Math.cos((2 * Math.PI * (doy - 20)) / 365)); // 1 — січень, 0 — липень
    const h = p.hour;
    const traffic = 0.25 + 0.6 * bump(h, 8, 1.6) + 0.8 * bump(h, 18.5, 2.0);

    const pm = step('pm'), n2 = step('no2'), s2 = step('so2'), o3n = step('o3'), con = step('co');
    let pm25 = (8 + 17 * winter) * (0.75 + 0.55 * traffic) * Math.exp(0.55 * pm + 0.12 * gauss());
    let pm10 = pm25 * (1.3 + 0.35 * rand()) + 4 + 5 * (1 - winter) * rand();
    let no2 = (18 + 12 * winter) * (0.6 + 0.9 * traffic) * Math.exp(0.4 * n2 + 0.15 * gauss());
    let so2 = (3 + 6 * winter) * Math.exp(0.5 * s2 + 0.2 * gauss());
    let o3 = (30 + 45 * (1 - winter)) * (0.35 + 1.1 * bump(h, 15, 3.5)) * Math.exp(0.3 * o3n + 0.1 * gauss());
    let co = (0.25 + 0.35 * winter) * (0.75 + 0.6 * traffic) * Math.exp(0.4 * con + 0.1 * gauss());

    for (const e of episodes) {
      if (i >= e.start && i < e.start + e.length) {
        const w = Math.sin((Math.PI * (i - e.start)) / e.length) ** 2;
        pm25 *= 1 + (e.factor - 1) * w;
        pm10 *= 1 + (e.factor * 0.8 - 1) * w;
        co *= 1 + 0.3 * (e.factor - 1) * w;
        no2 *= 1 + 0.4 * w;
      }
    }
    if (missing[i]) continue;
    const values = { 'PM2.5': pm25, PM10: Math.max(pm10, pm25), NO2: no2, SO2: so2, O3: o3, CO: co };
    rows.push({
      station_id: stationId,
      measurement_time: new Date(t),
      pollutants: POLLUTANTS.map((name) => ({ pollutant: name, value: round(name, values[name]), unit: MEASUREMENT_UNITS[name] })),
    });
  }

  // Некоректні значення: від'ємні та вище фізичної межі
  const injected = [];
  const nInvalid = 6 + Math.floor(rand() * 5);
  for (let k = 0; k < nInvalid; k++) {
    const row = rows[Math.floor(rand() * rows.length)];
    const reading = row.pollutants[Math.floor(rand() * row.pollutants.length)];
    const kind = Math.floor(rand() * 3);
    let value;
    if (kind === 0) value = -round(reading.pollutant, 0.5 + rand() * 20);
    else if (kind === 1) value = -999;
    else value = round(reading.pollutant, PHYSICAL_MAX[reading.pollutant] * (1.2 + rand()));
    reading.value = value;
    injected.push({ at: row.measurement_time.toISOString(), pollutant: reading.pollutant, value });
  }

  return {
    records: rows,
    meta: {
      station_id: stationId,
      year,
      hours_in_year: N,
      hours_with_data: rows.length,
      missing_hours: N - rows.length,
      missing_share: (N - rows.length) / N,
      episodes: episodes.map((e) => ({ start: new Date(from + e.start * HOUR_MS).toISOString(), hours: e.length, factor: Number(e.factor.toFixed(2)) })),
      injected_invalid: injected,
    },
  };
}
