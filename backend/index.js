// Сервер ЛР 1 + розширення ЛР 3 (станції, індекси, річні показники).
// Рядок підключення до MongoDB береться з файлу backend/.env (змінна MONGO_URI), а не з коду.
require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const AirQuality = require('./src/models/AirQuality.cjs');

const app = express();
const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI;

app.use(cors());
app.use(express.json());

app.get('/api/airquality', async (req, res) => {
  try {
    const records = await AirQuality.find();
    res.json({ success: true, data: records });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/airquality/:id', async (req, res) => {
  try {
    const record = await AirQuality.findById(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, error: 'Запис не знайдено' });
    }
    res.json({ success: true, data: record });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/airquality', async (req, res) => {
  try {
    const record = await AirQuality.create(req.body);
    res.status(201).json({ success: true, data: record });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.put('/api/airquality/:id', async (req, res) => {
  try {
    const record = await AirQuality.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!record) {
      return res.status(404).json({ success: false, error: 'Запис не знайдено' });
    }
    res.json({ success: true, data: record });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/airquality/:id', async (req, res) => {
  try {
    const record = await AirQuality.findByIdAndDelete(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, error: 'Запис не знайдено' });
    }
    res.json({ success: true, data: record });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

async function start() {
  if (!MONGO_URI) {
    console.error(' Не задано MONGO_URI. Створіть файл backend/.env за зразком .env.example');
    process.exit(1);
  }
  try {
    await mongoose.connect(MONGO_URI);
    console.log(' Підключено до MongoDB');

    // ЛР 3: розрахунковий код написаний на ES-модулях (папка src/), тому підключається через import()
    const { default: ecoRouter } = await import('./src/routes/eco.js');
    app.use('/api/stations', ecoRouter);
    const { default: variant3Router } = await import('./src/routes/variant3.js');
    app.use('/api/eco', variant3Router);

    app.listen(PORT, () => {
      console.log(` Сервер запущено на http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error(' Помилка запуску:', err.message);
    process.exit(1);
  }
}

start();
