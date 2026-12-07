// Завантаження довідників нормативів з JSON. Без залежностей від Express і MongoDB.
import { readFileSync } from 'node:fs';

const read = (name) => JSON.parse(readFileSync(new URL(`./${name}`, import.meta.url), 'utf8'));

export function loadNorms() {
  return {
    pollutants: read('pollutants.json'),
    limits827: read('limits827.json'),
    aqiUa: read('aqi-ua.json'),
  };
}

// Запис довідника, чинний на дату (ISO yyyy-mm-dd): найпізніший valid_from <= дати.
// Так розрахунок за минулий період відтворюється, навіть якщо пізніше додали нову редакцію норми.
export function pickByDate(records, isoDate, match = () => true) {
  const candidates = records
    .filter((r) => match(r) && r.valid_from <= isoDate)
    .sort((a, b) => (a.valid_from < b.valid_from ? 1 : -1));
  return candidates[0] ?? null;
}
