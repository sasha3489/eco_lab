import { readFileSync } from 'node:fs';
import Decimal from 'decimal.js';

const norms = JSON.parse(
  readFileSync(new URL('../norms/damage277.json', import.meta.url), 'utf8')
);

export function normalizeConcentrationO2({ measuredMgM3, o2Measured, o2Regulated }) {
  if (o2Measured == null || o2Regulated == null) {
    return new Decimal(measuredMgM3);
  }
  const denom = new Decimal(21).minus(o2Measured);
  if (denom.lte(0)) {
    throw new Error('Виміряний вміст O2 має бути меншим за 21%');
  }
  return new Decimal(measuredMgM3)
    .mul(new Decimal(21).minus(o2Regulated))
    .div(denom);
}

export function calcExcessMassTons({ normalizedMgM3, gdvMgM3, flowRateM3s, durationHours }) {
  const cNorm = new Decimal(normalizedMgM3);
  const cLimit = new Decimal(gdvMgM3);
  if (cNorm.lte(cLimit)) {
    return new Decimal(0);
  }
  return new Decimal('3.6e-6')
    .mul(cNorm.minus(cLimit))
    .mul(flowRateM3s)
    .mul(durationHours);
}

export function calcAi(pollutantRule) {
  if (pollutantRule.no_gdk || !pollutantRule.gdk_sd_mg_m3) {
    return new Decimal(500);
  }
  const num = pollutantRule.multiplier_10 ? new Decimal(10) : new Decimal(1);
  return num.div(pollutantRule.gdk_sd_mg_m3);
}

export function calcKt(population, settlementType) {
  const tier =
    norms.k_nas.find((t) => t.max_pop === null || population <= t.max_pop) ||
    norms.k_nas[norms.k_nas.length - 1];
  const kfObj = norms.k_f[settlementType] || norms.k_f.residential;
  return {
    kNas: new Decimal(tier.value),
    kF: new Decimal(kfObj.value),
    kT: new Decimal(tier.value).mul(kfObj.value),
  };
}

export function calcKzi(annualMeanMgM3, gdkSdMgM3) {
  if (!gdkSdMgM3 || annualMeanMgM3 == null) {
    return new Decimal(1);
  }
  const ratio = new Decimal(annualMeanMgM3).div(gdkSdMgM3);
  return ratio.gt(1) ? ratio : new Decimal(1);
}

export function calculateVariant3({ station, items }) {
  const minWage = new Decimal(norms.min_wage.value);
  const baseRate = minWage.mul(norms.min_wage.multiplier);
  const { kNas, kF, kT } = calcKt(station.population, station.settlement_type);

  let totalDamage = new Decimal(0);

  const breakdown = items.map((item) => {
    const rule = norms.pollutants[item.pollutant];
    if (!rule) {
      throw new Error(`Невідома речовина у довіднику: ${item.pollutant}`);
    }

    const cNormalized = normalizeConcentrationO2({
      measuredMgM3: item.measured_mg_m3,
      o2Measured: item.o2_measured,
      o2Regulated: item.o2_regulated,
    });

    const mTons = calcExcessMassTons({
      normalizedMgM3: cNormalized,
      gdvMgM3: item.gdv_mg_m3,
      flowRateM3s: item.flow_rate_m3_s,
      durationHours: item.duration_hours,
    });

    const A = calcAi(rule);
    const Kzi = calcKzi(item.annual_mean_mg_m3, rule.gdk_sd_mg_m3);
    const damage = mTons.mul(baseRate).mul(A).mul(kT).mul(Kzi);

    totalDamage = totalDamage.plus(damage);

    return {
      pollutant: item.pollutant,
      c_normalized_mg_m3: Number(cNormalized.toSignificantDigits(4)),
      m_excess_t: Number(mTons.toSignificantDigits(4)),
      A: Number(A.toSignificantDigits(4)),
      Kzi: Number(Kzi.toSignificantDigits(4)),
      damage_uah: damage.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    };
  });

  return {
    data: {
      total_damage_uah: totalDamage.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
      items: breakdown,
    },
    passport: {
      method: 'Наказ Мінекоенерго від 28.04.2020 № 277, формула (16)',
      inputs: {
        station_id: station.station_id,
        population: station.population,
        settlement_type: station.settlement_type,
        min_wage_uah: norms.min_wage.value,
        base_rate_1_1_P_uah: baseRate.toFixed(2),
      },
      coefficients: {
        Knas: Number(kNas),
        Kf: Number(kF),
        Kt: Number(kT),
      },
      norms_version: norms.version,
    },
  };
}