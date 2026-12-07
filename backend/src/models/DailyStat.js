import mongoose from 'mongoose';

const dailyStatSchema = new mongoose.Schema({
  station_id: { type: String, required: true },
  day: { type: String, required: true }, // місцева доба Europe/Kyiv, 'yyyy-mm-dd'
  pollutant: { type: String, required: true },
  unit: String,
  mean: { type: Number, default: null }, // null, якщо доба неповна
  max: Number,
  hours: Number, // кількість дійсних годин
  hours_in_day: Number, // 23, 24 або 25
  complete: Boolean,
  max8h: { type: Number, default: null }, // максимальне ковзне 8-годинне (лише CO, O3)
});

dailyStatSchema.index({ station_id: 1, pollutant: 1, day: 1 }, { unique: true });

export default mongoose.models.DailyStat || mongoose.model('DailyStat', dailyStatSchema, 'daily_stats');
