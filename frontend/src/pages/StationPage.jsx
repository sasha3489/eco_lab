import { useEffect, useState } from 'react';
import { errorMessage, getAnnual, getAqi, getDaily, getStations } from '../api/stationApi';
import AnnualTable from '../components/AnnualTable';
import AqiBadge from '../components/AqiBadge';
import DailyChart from '../components/DailyChart';
import Variant3Form from '../components/Variant3Form';

const POLLUTANTS = ['PM2.5', 'PM10', 'NO2', 'SO2', 'O3', 'CO'];

export default function StationPage() {
  const [stations, setStations] = useState([]);
  const [stationId, setStationId] = useState('');
  const [year, setYear] = useState(2025);
  const [pollutant, setPollutant] = useState('PM10');

  const [annual, setAnnual] = useState(null);
  const [aqi, setAqi] = useState(null);
  const [daily, setDaily] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // 1. Список станцій
  useEffect(() => {
    getStations()
      .then((list) => {
        setStations(list);
        if (list.length) setStationId(list[0].station_id);
      })
      .catch((err) => setError(`Не вдалося завантажити станції: ${errorMessage(err)}`));
  }, []);

  // 2. Річні показники та індекс — при зміні станції або року
  useEffect(() => {
    if (!stationId) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([getAnnual(stationId, year), getAqi(stationId)])
      .then(([annualData, aqiData]) => {
        if (cancelled) return;
        setAnnual(annualData);
        setAqi(aqiData);
      })
      .catch((err) => {
        if (cancelled) return;
        setAnnual(null);
        setAqi(null);
        setError(errorMessage(err));
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [stationId, year]);

  // 3. Графік добових середніх — при зміні станції, року або речовини
  useEffect(() => {
    if (!stationId) return;
    let cancelled = false;
    getDaily(stationId, year, pollutant)
      .then((d) => !cancelled && setDaily(d))
      .catch((err) => {
        if (cancelled) return;
        setDaily(null);
        setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [stationId, year, pollutant]);

  const station = stations.find((s) => s.station_id === stationId);

  return (
    <div className="container wide">
      <header className="header">
        <h1>Станція якості повітря</h1>
        <p>Річні показники, порівняння з нормативами та індекс якості повітря (наказ Міндовкілля № 590)</p>
      </header>

      {error && <div className="error-banner">{error}</div>}

      <div className="card controls">
        <label>
          Станція
          <select value={stationId} onChange={(e) => setStationId(e.target.value)}>
            {stations.map((s) => (
              <option key={s.station_id} value={s.station_id}>{s.station_id} — {s.name}</option>
            ))}
          </select>
        </label>
        <label>
          Рік
          <input type="number" min="2000" max="2100" value={year} onChange={(e) => setYear(Number(e.target.value))} />
        </label>
        {station && <span className="note">Населення: {station.population.toLocaleString('uk-UA')}</span>}
      </div>

      {stations.length === 0 && !error && <p className="empty-state">Станцій немає. Запустіть генератор: npm run seed:year</p>}
      {loading && <p className="loading">Завантаження даних...</p>}

      {annual && !loading && (
        <>
          <div className="card">
            <h2>Якість повітря зараз</h2>
            <AqiBadge aqi={aqi} />
          </div>

          <div className="card">
            <h2>Річні показники, {annual.year}</h2>
            <AnnualTable annual={annual} />
          </div>

          <div className="card">
            <div className="toolbar">
              <h2>Добові середні</h2>
              <select value={pollutant} onChange={(e) => setPollutant(e.target.value)}>
                {POLLUTANTS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            {daily ? <DailyChart daily={daily} /> : <p className="loading">Завантаження графіка...</p>}
          </div>
          <Variant3Form station={station} annual={annual} />
        </>
      )}
    </div>
  );
}
