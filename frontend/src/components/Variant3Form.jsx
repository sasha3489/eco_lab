import { useEffect, useState } from 'react';
import axios from 'axios';

const POLLUTANT_OPTIONS = [
  { code: 'NO2', label: 'NO₂ — Діоксид азоту' },
  { code: 'SO2', label: 'SO₂ — Діоксид сірки' },
  { code: 'CO', label: 'CO — Оксид вуглецю' },
  { code: 'PM2.5', label: 'PM2.5 — Тверді частинки' },
  { code: 'PM10', label: 'PM10 — Тверді частинки' },
  { code: 'UNKNOWN_SUBSTANCE', label: 'Речовина без ГДК/ОБРВ (Ai = 500)' },
];

function extractAnnualMeanMgM3(annual, pollutant) {
  if (!annual) return '';
  let rawMean = null;

  if (Array.isArray(annual.pollutants)) {
    const found = annual.pollutants.find(
      (p) => (p.pollutant || p.code || p.name) === pollutant
    );
    rawMean = found?.mean ?? found?.avg ?? found?.annual_mean ?? null;
  } else if (annual.pollutants && typeof annual.pollutants === 'object') {
    const found = annual.pollutants[pollutant];
    rawMean = typeof found === 'number' ? found : (found?.mean ?? found?.avg ?? null);
  } else if (Array.isArray(annual.stats)) {
    const found = annual.stats.find((p) => p.pollutant === pollutant);
    rawMean = found?.mean ?? found?.avg ?? null;
  }

  if (rawMean == null || !Number.isFinite(Number(rawMean))) return '';
  // У Частині А концентрації (крім CO) зберігаються у мкг/м³, а в Наказі № 277 — у мг/м³
  const inMgM3 = pollutant === 'CO' ? Number(rawMean) : Number(rawMean) / 1000;
  return Number(inMgM3.toFixed(6));
}

export default function Variant3Form({ station, annual }) {
  const [pollutant, setPollutant] = useState('NO2');
  const [measuredMgM3, setMeasuredMgM3] = useState('180');
  const [gdvMgM3, setGdvMgM3] = useState('125');
  const [flowRateM3s, setFlowRateM3s] = useState('10');
  const [durationHours, setDurationHours] = useState('240');
  const [useO2, setUseO2] = useState(true);
  const [o2Measured, setO2Measured] = useState('9');
  const [o2Regulated, setO2Regulated] = useState('6');
  const [annualMeanMgM3, setAnnualMeanMgM3] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  // Автоматична підстановка середньорічної концентрації з Частини А
  useEffect(() => {
    const autoMean = extractAnnualMeanMgM3(annual, pollutant);
    setAnnualMeanMgM3(autoMean !== '' ? String(autoMean) : '');
  }, [annual, pollutant]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!station?.station_id) {
      setError('Спочатку оберіть станцію у блоці вище.');
      return;
    }

    setLoading(true);
    setError('');
    setResult(null);

    const item = {
      pollutant,
      measured_mg_m3: Number(measuredMgM3),
      gdv_mg_m3: Number(gdvMgM3),
      flow_rate_m3_s: Number(flowRateM3s),
      duration_hours: Number(durationHours),
    };

    if (useO2) {
      item.o2_measured = Number(o2Measured);
      item.o2_regulated = Number(o2Regulated);
    }

    if (annualMeanMgM3 !== '') {
      item.annual_mean_mg_m3 = Number(annualMeanMgM3);
    }

    try {
      const baseUrl = import.meta.env.VITE_API_URL || '';
      const response = await axios.post(`${baseUrl}/api/eco/damage-277`, {
        station_id: station.station_id,
        items: [item],
      });
      setResult(response.data);
    } catch (err) {
      const apiErrors = err.response?.data?.errors;
      if (Array.isArray(apiErrors) && apiErrors.length > 0) {
        setError(apiErrors.map((eItem) => `${eItem.field}: ${eItem.message}`).join('; '));
      } else {
        setError(err.response?.data?.error || err.message || 'Помилка розрахунку');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card">
      <h2>Варіант 3. Розрахунок збитків від наднормативних викидів (Наказ № 277)</h2>
      <p className="note">
        Дані станції підставляються з Частини А: <strong>{station?.station_id}</strong>{' '}
        (населення: {station?.population?.toLocaleString('uk-UA') ?? '—'}, тип:{' '}
        {station?.settlement_type ?? '—'})
      </p>

      <form onSubmit={handleSubmit}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <label>
            Забруднююча речовина
            <select value={pollutant} onChange={(e) => setPollutant(e.target.value)}>
              {POLLUTANT_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            Виміряна концентрація Cвим (мг/м³)
            <input
              type="number"
              step="any"
              required
              value={measuredMgM3}
              onChange={(e) => setMeasuredMgM3(e.target.value)}
            />
          </label>

          <label>
            Норматив викиду ГДВ (мг/м³)
            <input
              type="number"
              step="any"
              required
              value={gdvMgM3}
              onChange={(e) => setGdvMgM3(e.target.value)}
            />
          </label>

          <label>
            Об&apos;ємна витрата газів qv (м³/с)
            <input
              type="number"
              step="any"
              required
              value={flowRateM3s}
              onChange={(e) => setFlowRateM3s(e.target.value)}
            />
          </label>

          <label>
            Тривалість порушення T (год)
            <input
              type="number"
              step="any"
              required
              value={durationHours}
              onChange={(e) => setDurationHours(e.target.value)}
            />
          </label>

          <label>
            Річна середня з Частини А (мг/м³)
            <input
              type="number"
              step="any"
              placeholder="Авто з Частини А"
              value={annualMeanMgM3}
              onChange={(e) => setAnnualMeanMgM3(e.target.value)}
            />
          </label>
        </div>

        <div style={{ marginBottom: '0.75rem' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <input
              type="checkbox"
              checked={useO2}
              onChange={(e) => setUseO2(e.target.checked)}
            />
            Приводити концентрацію до регламентованого вмісту O₂
          </label>
        </div>

        {useO2 && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '0.75rem',
              marginBottom: '1rem',
            }}
          >
            <label>
              Виміряний вміст O₂ (%)
              <input
                type="number"
                step="any"
                required
                value={o2Measured}
                onChange={(e) => setO2Measured(e.target.value)}
              />
            </label>

            <label>
              Регламентований вміст O₂ (%)
              <input
                type="number"
                step="any"
                required
                value={o2Regulated}
                onChange={(e) => setO2Regulated(e.target.value)}
              />
            </label>
          </div>
        )}

        <button type="submit" disabled={loading}>
          {loading ? 'Виконується розрахунок...' : 'Розрахувати збитки'}
        </button>
      </form>

      {loading && <p className="loading">Обчислення на сервері...</p>}

      {error && (
        <div className="error-banner" style={{ marginTop: '1rem' }}>
          <strong>Помилка валідації / розрахунку:</strong> {error}
        </div>
      )}

      {result && result.success && (
        <div
          style={{
            marginTop: '1.25rem',
            padding: '1rem',
            border: '1px solid #cbd5e1',
            borderRadius: '8px',
            backgroundColor: '#f8fafc',
          }}
        >
          <h3>
            Результат: сума збитків —{' '}
            <span style={{ color: '#b91c1c' }}>{result.data.total_damage_uah} грн</span>
          </h3>

          {result.data.items.map((row) => (
            <ul key={row.pollutant} style={{ marginBottom: '0.75rem' }}>
              <li>
                Речовина: <strong>{row.pollutant}</strong>
              </li>
              <li>
                Приведена концентрація Cприв: <strong>{row.c_normalized_mg_m3} мг/м³</strong>
              </li>
              <li>
                Маса наднормативного викиду mi: <strong>{row.m_excess_t} т</strong>
              </li>
              <li>
                Показник відносної небезпечності Ai: <strong>{row.A}</strong>
              </li>
              <li>
                Коефіцієнт забруднення атмосфери Kзі: <strong>{row.Kzi}</strong>
              </li>
              <li>
                Збитки за речовиною: <strong>{row.damage_uah} грн</strong>
              </li>
            </ul>
          ))}

          <h4>Паспорт розрахунку</h4>
          <pre
            style={{
              background: '#0f172a',
              color: '#e2e8f0',
              padding: '0.75rem',
              borderRadius: '6px',
              overflowX: 'auto',
              fontSize: '0.85rem',
            }}
          >
            {JSON.stringify(result.passport, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}