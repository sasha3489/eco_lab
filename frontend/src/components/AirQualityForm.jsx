import { useState, useEffect } from 'react';

export default function AirQualityForm({
  onSubmit,
  onSave,
  editingRecord,
  editRecord,
  initialData,
  onCancelEdit,
  onCancel,
}) {
  const currentRecord = editingRecord || editRecord || initialData || null;
  const submitFn = onSubmit || onSave;
  const cancelFn = onCancelEdit || onCancel;

  const [location, setLocation] = useState('');
  const [pm25, setPm25] = useState('');
  const [pm10, setPm10] = useState('');
  const [temperature, setTemperature] = useState('');

  useEffect(() => {
    if (currentRecord) {
      setLocation(currentRecord.location ?? '');
      setPm25(currentRecord.pm25 ?? '');
      setPm10(currentRecord.pm10 ?? '');
      setTemperature(currentRecord.temperature ?? '');
    } else {
      setLocation('');
      setPm25('');
      setPm10('');
      setTemperature('');
    }
  }, [currentRecord]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!submitFn) return;
    await submitFn({
      location: location.trim(),
      pm25: Number(pm25),
      pm10: Number(pm10),
      temperature: Number(temperature),
    });
    if (!currentRecord) {
      setLocation('');
      setPm25('');
      setPm10('');
      setTemperature('');
    }
  };

  return (
    <div className="pastel-card">
      <h3>{currentRecord ? 'Редагувати замір' : 'Додати новий замір'}</h3>
      <form onSubmit={handleSubmit}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: '0.85rem',
            alignItems: 'end',
          }}
        >
          <label>
            Локація / Станція
            <input
              type="text"
              required
              placeholder="Наприклад: Київ, Центр"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </label>

          <label>
            PM2.5 (мкг/м³)
            <input
              type="number"
              step="any"
              required
              placeholder="12.5"
              value={pm25}
              onChange={(e) => setPm25(e.target.value)}
            />
          </label>

          <label>
            PM10 (мкг/м³)
            <input
              type="number"
              step="any"
              required
              placeholder="24.0"
              value={pm10}
              onChange={(e) => setPm10(e.target.value)}
            />
          </label>

          <label>
            Температура (°C)
            <input
              type="number"
              step="any"
              required
              placeholder="18.5"
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
            />
          </label>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="submit" style={{ width: '100%' }}>
              {currentRecord ? 'Зберегти зміни' : 'Додати запис'}
            </button>
            {currentRecord && cancelFn && (
              <button type="button" className="btn-secondary" onClick={cancelFn}>
                Скасувати
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}