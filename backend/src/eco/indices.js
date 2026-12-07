// Індекс якості повітря за наказом Міндовкілля № 590 (годинний) та індекс забруднення атмосфери (ІЗА, річний).
import { MEASUREMENT_UNITS } from './units.js';
import { normInStorageUnit } from './compare.js';
import { pickByDate } from './norms/index.js';

// Категорія для концентрації: перша, верхня межа якої >= значення.
// Таблиця наказу цілочисельна (10 | 11), тому значення між межами (наприклад 10,4) відносимо до вищої категорії.
// Понад останню межу — «Дуже поганий» (overRange = true).
export function categoryIndex(ranges, value) {
  for (let i = 0; i < ranges.length; i++) {
    if (value <= ranges[i][1]) return { index: i, overRange: false };
  }
  return { index: ranges.length - 1, overRange: true };
}

// values: { 'PM2.5': число | null, PM10, O3, NO2, SO2 } — годинні значення в мкг/м³ (CO не входить).
// Загальна категорія = найгірша з речовин. Якщо не всі п'ять речовин є — complete = false.
export function aqiUA(values, aqiTable) {
  const sub = {};
  let worst = -1;
  const missing = [];
  for (const pollutant of aqiTable.pollutants_order) {
    const v = values[pollutant];
    if (!Number.isFinite(v) || v < 0) {
      missing.push(pollutant);
      continue;
    }
    const ranges = aqiTable.ranges[pollutant];
    const { index, overRange } = categoryIndex(ranges, v);
    const cat = aqiTable.categories[index];
    sub[pollutant] = { value: v, category: cat.id, name: cat.name, color: cat.hex, range: ranges[index], over_range: overRange };
    if (index > worst) worst = index;
  }
  if (worst < 0) return null;
  const cat = aqiTable.categories[worst];
  return {
    category: cat.id,
    name: cat.name,
    color: cat.hex,
    rgb: cat.rgb,
    sub,
    dominant: Object.keys(sub).filter((p) => sub[p].category === cat.id),
    complete: missing.length === 0,
    missing,
  };
}

// Розподіл годин за загальними категоріями: { 1: n, 2: n, ... , none: n }
export function aqiDistribution(hourlyIndexes, aqiTable) {
  const out = { none: 0 };
  for (const c of aqiTable.categories) out[c.id] = 0;
  for (const idx of hourlyIndexes) {
    if (!idx) out.none += 1;
    else out[idx.category] += 1;
  }
  return out;
}

// Коефіцієнти kᵢ за класом небезпечності 1–4
export const K_BY_CLASS = { 1: 1.7, 2: 1.3, 3: 1.0, 4: 0.9 };

// Знаменник ІЗА для речовини, в одиницях збереження:
// ГДК с.д. (наказ № 52), а для ТЧ, де ГДК немає, — річна гранична величина Порядку № 827 (припущення, див. README)
export function izaReference(pollutant, norms, asOf) {
  const rec = pickByDate(norms.pollutants, asOf, (r) => r.pollutant === pollutant);
  if (rec?.gdk_sd !== null && rec?.gdk_sd !== undefined) {
    return { value: normInStorageUnit(rec.gdk_sd, rec.unit, pollutant), basis: 'gdk_sd', hazard_class: rec.hazard_class, source: rec.source };
  }
  const lim = pickByDate(norms.limits827, asOf, (r) => r.pollutant === pollutant && r.averaging === 'year');
  if (lim) {
    return { value: normInStorageUnit(lim.limit, lim.unit, pollutant), basis: 'limit827_year', hazard_class: rec?.hazard_class ?? 3, source: lim.source };
  }
  return null;
}

// ІЗА = Σ (Cᵢ / ГДК_сд,ᵢ)^kᵢ за середньорічними концентраціями (лише повні річні середні)
export function iza(annualMeans, norms, asOf) {
  const terms = [];
  const missing = [];
  for (const pollutant of Object.keys(MEASUREMENT_UNITS)) {
    const C = annualMeans[pollutant];
    const ref = izaReference(pollutant, norms, asOf);
    if (!Number.isFinite(C) || !ref) {
      missing.push(pollutant);
      continue;
    }
    const k = K_BY_CLASS[ref.hazard_class];
    const ratio = C / ref.value;
    terms.push({ pollutant, C, reference: ref.value, unit: MEASUREMENT_UNITS[pollutant], basis: ref.basis, hazard_class: ref.hazard_class, k, ratio, term: Math.pow(ratio, k) });
  }
  return { value: terms.reduce((s, t) => s + t.term, 0), terms, missing, complete: missing.length === 0 };
}
