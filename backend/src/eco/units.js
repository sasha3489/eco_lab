// Одиниці вимірювання: усі концентрації зберігаються в мкг/м³, CO — у мг/м³.
export const MEASUREMENT_UNITS = {
  'PM2.5': 'ug/m3',
  PM10: 'ug/m3',
  NO2: 'ug/m3',
  SO2: 'ug/m3',
  O3: 'ug/m3',
  CO: 'mg/m3',
};

export const POLLUTANTS = Object.keys(MEASUREMENT_UNITS);

// Молярні маси, г/моль (для перерахунку з ppb)
export const MOLAR_MASS = { NO2: 46.01, SO2: 64.07, O3: 48.0, CO: 28.01 };

const TO_UG_M3 = { ug_m3: 1, mg_m3: 1000, g_m3: 1e6 };
const norm = (unit) => String(unit).toLowerCase().replace('/', '_').replace('μ', 'u').replace('µ', 'u').replace('мкг', 'ug').replace('мг', 'mg');

// Переведення між мкг/м³, мг/м³ і г/м³
export function convert(value, from, to) {
  const f = TO_UG_M3[norm(from)];
  const t = TO_UG_M3[norm(to)];
  if (f === undefined || t === undefined) throw new Error(`Невідома одиниця: ${from} або ${to}`);
  return (value * f) / t;
}

// C(мкг/м³) = C(ppb) · M / 24,45 (за 25 °C)
export function ppbToUgM3(ppb, molarMass) {
  return (ppb * molarMass) / 24.45;
}

// ppb → одиниця збереження речовини (для CO це мг/м³)
export function ppbToStorageUnit(ppb, pollutant) {
  const M = MOLAR_MASS[pollutant];
  if (!M) throw new Error(`Немає молярної маси для ${pollutant}`);
  return convert(ppbToUgM3(ppb, M), 'ug/m3', MEASUREMENT_UNITS[pollutant]);
}
