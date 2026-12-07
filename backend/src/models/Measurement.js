import mongoose from 'mongoose';
import { POLLUTANTS } from '../eco/units.js';

const readingSchema = new mongoose.Schema(
  {
    pollutant: { type: String, required: true, enum: POLLUTANTS },
    value: { type: Number, required: true },
    unit: { type: String, enum: ['ug/m3', 'mg/m3'] },
    // invalid-значення не видаляються з бази, а лише не потрапляють в агрегати
    quality: { type: String, enum: ['valid', 'suspect', 'invalid'], default: 'valid' },
  },
  { _id: false }
);

const measurementSchema = new mongoose.Schema({
  station_id: { type: String, required: true },
  measurement_time: { type: Date, required: true }, // UTC
  pollutants: { type: [readingSchema], default: [] },
  // valid — усі значення valid; invalid — усі invalid; suspect — змішаний випадок
  quality: { type: String, enum: ['valid', 'suspect', 'invalid'], default: 'valid' },
});

measurementSchema.index({ station_id: 1, measurement_time: 1 }, { unique: true });

export default mongoose.models.Measurement || mongoose.model('Measurement', measurementSchema);
