import { describe, it, expect, vi, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import {
  calculateVariant3,
  calcExcessMassTons,
  calcAi,
  calcKzi,
} from '../eco/variant3/damage277.js';
import Station from '../models/Station.js';
import variant3Router from '../routes/variant3.js';

const app = express();
app.use(express.json());
app.use('/api/eco', variant3Router);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Варіант 3 — Наказ № 277 (модульні тести)', () => {
  it('збігається з ручним розрахунком для NO2 (з точністю до 0,01 грн і 3 значущих цифр)', () => {
    const result = calculateVariant3({
      station: {
        station_id: 'KYIV-01',
        population: 2952000,
        settlement_type: 'industrial',
      },
      items: [
        {
          pollutant: 'NO2',
          measured_mg_m3: 180,
          gdv_mg_m3: 125,
          flow_rate_m3_s: 10,
          duration_hours: 240,
          o2_measured: 9,
          o2_regulated: 6,
          annual_mean_mg_m3: 0.048,
        },
      ],
    });

    const item = result.data.items[0];
    expect(item.c_normalized_mg_m3).toBeCloseTo(225, 3);
    expect(item.m_excess_t).toBeCloseTo(0.864, 3);
    expect(item.A).toBe(25);
    expect(item.Kzi).toBeCloseTo(1.2, 3);
    expect(result.passport.coefficients.Kt).toBeCloseTo(2.25, 3);
    expect(item.damage_uah).toBe('554722.34');
    expect(result.data.total_damage_uah).toBe('554722.34');
  });

  it('граничний випадок: якщо перевищення ГДВ немає, маса дорівнює 0', () => {
    const m = calcExcessMassTons({
      normalizedMgM3: 100,
      gdvMgM3: 125,
      flowRateM3s: 10,
      durationHours: 240,
    });
    expect(m.toNumber()).toBe(0);
  });

  it('граничний випадок: для речовини без ГДК/ОБРВ приймає Ai = 500, а для CO застосовує множник 10', () => {
    expect(calcAi({ no_gdk: true, gdk_sd_mg_m3: null }).toNumber()).toBe(500);
    expect(calcAi({ no_gdk: false, gdk_sd_mg_m3: 3.0, multiplier_10: true }).toNumber()).toBeCloseTo(3.333, 3);
  });

  it('граничний випадок: якщо річна середня не перевищує ГДКсд, Kзі = 1', () => {
    expect(calcKzi(0.03, 0.04).toNumber()).toBe(1);
  });
});

describe('POST /api/eco/damage-277 (Supertest)', () => {
  it('повертає 422 зі списком полів при невалідних даних', async () => {
    const res = await request(app)
      .post('/api/eco/damage-277')
      .send({
        station_id: 'KYIV-01',
        items: [
          {
            pollutant: 'UNKNOWN_XYZ',
            measured_mg_m3: -15,
            gdv_mg_m3: 100,
            flow_rate_m3_s: 0,
            duration_hours: 10,
          },
        ],
      });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.errors)).toBe(true);
    expect(res.body.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('повертає 200, розрахунок і паспорт при коректному запиті', async () => {
    vi.spyOn(Station, 'findOne').mockReturnValue({
      lean: async () => ({
        station_id: 'KYIV-01',
        population: 2952000,
        settlement_type: 'industrial',
      }),
    });

    const res = await request(app)
      .post('/api/eco/damage-277')
      .send({
        station_id: 'KYIV-01',
        items: [
          {
            pollutant: 'NO2',
            measured_mg_m3: 180,
            gdv_mg_m3: 125,
            flow_rate_m3_s: 10,
            duration_hours: 240,
            o2_measured: 9,
            o2_regulated: 6,
            annual_mean_mg_m3: 0.048,
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.total_damage_uah).toBe('554722.34');
    expect(res.body.passport.method).toContain('277');
  });
});