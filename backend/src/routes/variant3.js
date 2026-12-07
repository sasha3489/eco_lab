import { readFileSync } from 'node:fs';
import express from 'express';
import { z } from 'zod';
import Station from '../models/Station.js';
import { calculateVariant3 } from '../eco/variant3/damage277.js';

const norms = JSON.parse(
  readFileSync(new URL('../eco/norms/damage277.json', import.meta.url), 'utf8')
);

const router = express.Router();

const itemSchema = z.object({
  pollutant: z.string().refine((val) => val in norms.pollutants, {
    message: 'Речовина відсутня у довіднику damage277.json',
  }),
  measured_mg_m3: z.number().nonnegative('Концентрація не може бути відʼємною'),
  gdv_mg_m3: z.number().nonnegative('Норматив ГДВ не може бути відʼємним'),
  flow_rate_m3_s: z.number().positive('Обʼємна витрата газів має бути більшою за 0'),
  duration_hours: z.number().positive('Тривалість порушення має бути більшою за 0'),
  o2_measured: z.number().min(0).max(20.9).optional(),
  o2_regulated: z.number().min(0).max(20.9).optional(),
  annual_mean_mg_m3: z.number().nonnegative().optional(),
});

const requestSchema = z.object({
  station_id: z.string().min(1, 'Вкажіть station_id'),
  items: z.array(itemSchema).min(1, 'Потрібна хоча б одна речовина'),
});

router.post('/damage-277', async (req, res) => {
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({
      success: false,
      errors: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  try {
    const station = await Station.findOne({ station_id: parsed.data.station_id }).lean();
    if (!station) {
      return res.status(404).json({ success: false, error: 'Станцію не знайдено' });
    }

    const result = calculateVariant3({
      station,
      items: parsed.data.items,
    });

    return res.json({
      success: true,
      data: result.data,
      passport: result.passport,
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

export default router;