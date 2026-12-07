// Генератор річного ряду для станції:
//   npm run seed:year -- --station KYIV-01 --year 2025
// Необов’язково: --seed 2025 --city Київ --name "Київ, станція 1" --population 2900000 --type capital
import 'dotenv/config';
import mongoose from 'mongoose';
import Station from '../models/Station.js';
import Measurement from '../models/Measurement.js';
import { generateYear } from '../eco/generate.js';
import { kyivYearBounds } from '../eco/tz.js';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--')) throw new Error(`Очікувався параметр --name, отримано ${argv[i]}`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const stationId = args.station ?? 'KYIV-01';
const year = Number(args.year ?? 2025);
const seed = Number(args.seed ?? 2025);
if (!Number.isInteger(year)) throw new Error('--year має бути цілим числом');
if (!process.env.MONGO_URI) throw new Error('Не задано MONGO_URI у backend/.env');

const { records, meta } = generateYear({ stationId, year, seed });

await mongoose.connect(process.env.MONGO_URI);

await Station.findOneAndUpdate(
  { station_id: stationId },
  {
    station_id: stationId,
    name: args.name ?? `${args.city ?? 'Київ'}, станція ${stationId}`,
    city: args.city ?? 'Київ',
    // УВАГА: чисельність за замовчуванням умовна — заміни на дані Держстату для свого міста
    population: Number(args.population ?? 2900000),
    settlement_type: args.type ?? 'capital',
  },
  { upsert: true, setDefaultsOnInsert: true }
);

const { from, to } = kyivYearBounds(year);
const removed = await Measurement.deleteMany({ station_id: stationId, measurement_time: { $gte: new Date(from), $lt: new Date(to) } });
for (let i = 0; i < records.length; i += 2000) {
  await Measurement.insertMany(records.slice(i, i + 2000), { ordered: false });
}

console.log(`Станція ${stationId}, ${year} рік (seed ${seed})`);
console.log(`  замінено старих записів: ${removed.deletedCount}`);
console.log(`  записано годин: ${meta.hours_with_data} з ${meta.hours_in_year} (пропусків ${meta.missing_hours}, ${(meta.missing_share * 100).toFixed(1)} %)`);
console.log(`  пікових епізодів: ${meta.episodes.length}`);
console.log(`  підкинуто некоректних значень: ${meta.injected_invalid.length}`);
await mongoose.disconnect();
