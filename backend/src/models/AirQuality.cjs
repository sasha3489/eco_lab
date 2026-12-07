const mongoose = require('mongoose');

const airQualitySchema = new mongoose.Schema(
  {
    location: {
      type: String,
      required: true,
      trim: true,
    },
    pm25: {
      type: Number,
      required: true,
    },
    pm10: {
      type: Number,
      required: true,
    },
    temperature: {
      type: Number,
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AirQuality', airQualitySchema);
