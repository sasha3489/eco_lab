import mongoose from 'mongoose';

const alertSchema = new mongoose.Schema({
  station_id: { type: String, required: true },
  year: { type: Number, required: true },
  pollutant: { type: String, required: true },
  kind: { type: String, enum: ['gdk_mr', 'gdk_sd', 'limit827', 'target827'], required: true },
  period: { type: String, enum: ['1h', '24h', '8h_max'], required: true },
  at: { type: String, required: true }, // ISO (година) або 'yyyy-mm-dd' (доба)
  value: { type: Number, required: true },
  unit: String,
  norm: { type: Number, required: true }, // значення нормативу з довідника
  K: Number, // кратність перевищення
  norm_source: String,
  norm_valid_from: String,
});

alertSchema.index({ station_id: 1, year: 1, kind: 1, pollutant: 1 });

export default mongoose.models.Alert || mongoose.model('Alert', alertSchema, 'alerts');
