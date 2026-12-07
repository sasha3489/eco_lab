// Місцевий час Europe/Kyiv. Моменти вимірювань зберігаються в UTC,
// а межі доби визначаються за місцевим часом (у дні переходу на літній/зимовий час доба має 23 або 25 годин).
const TZ = 'Europe/Kyiv';
const HOUR = 3600000;

const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const pad = (n) => String(n).padStart(2, '0');

export function kyivParts(ms) {
  const parts = {};
  for (const { type, value } of formatter.formatToParts(new Date(ms))) {
    if (type !== 'literal') parts[type] = Number(value);
  }
  return parts; // { year, month, day, hour, minute, second }
}

// '2025-03-30' — місцева дата моменту ms
export function kyivDateKey(ms) {
  const p = kyivParts(ms);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function nextDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

// UTC-момент місцевої півночі (00:00 за Києвом) для дати 'yyyy-mm-dd'
export function kyivMidnightUtc(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const base = Date.UTC(y, m - 1, d);
  for (const offsetHours of [3, 2]) {
    const candidate = base - offsetHours * HOUR;
    if (kyivDateKey(candidate) === dateKey && kyivParts(candidate).hour === 0) return candidate;
  }
  throw new Error(`Не вдалося визначити північ за Києвом для ${dateKey}`);
}

// Скільки годин у місцевій добі: 24, а в дні переходу на літній/зимовий час 23 або 25
export function hoursInKyivDay(dateKey) {
  return (kyivMidnightUtc(nextDateKey(dateKey)) - kyivMidnightUtc(dateKey)) / HOUR;
}

// Межі календарного року за місцевим часом: [from, to) у мс UTC
export function kyivYearBounds(year) {
  return {
    from: kyivMidnightUtc(`${year}-01-01`),
    to: kyivMidnightUtc(`${year + 1}-01-01`),
  };
}

export function hoursInKyivYear(year) {
  const { from, to } = kyivYearBounds(year);
  return (to - from) / HOUR;
}

export const HOUR_MS = HOUR;
