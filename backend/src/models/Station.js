import mongoose from 'mongoose';

const stationSchema = new mongoose.Schema(
  {
    station_id: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    location: { lat: Number, lng: Number },
    // Для частини Б (Kнас, популяційний ризик, тягар хвороб)
    population: { type: Number, required: true, min: 0 },
    settlement_type: { type: String, enum: ['capital', 'city', 'town', 'village'], default: 'city' },
  },
  { timestamps: true }
);

export default mongoose.models.Station || mongoose.model('Station', stationSchema);
