import { useState, useEffect } from 'react';
import {
  getRecords,
  createRecord,
  updateRecord,
  deleteRecord,
} from '../api/airQualityApi';
import AirQualityForm from '../components/AirQualityForm';
import AirQualityTable from '../components/AirQualityTable';

export default function JournalPage() {
  const [records, setRecords] = useState([]);
  const [editingRecord, setEditingRecord] = useState(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchRecords = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await getRecords();
      setRecords(Array.isArray(data) ? data : data.data || []);
    } catch (err) {
      setError('Не вдалося завантажити дані. Перевірте, чи запущений сервер та увімкнений CORS.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, []);

  const handleSave = async (formData) => {
    try {
      setError('');
      if (editingRecord) {
        await updateRecord(editingRecord._id, formData);
        setEditingRecord(null);
      } else {
        await createRecord(formData);
      }
      await fetchRecords();
    } catch (err) {
      setError('Помилка під час збереження запису. Перевірте коректність полів.');
      console.error(err);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Видалити цей замір?')) return;
    try {
      setError('');
      await deleteRecord(id);
      if (editingRecord?._id === id) setEditingRecord(null);
      await fetchRecords();
    } catch (err) {
      setError('Не вдалося видалити запис.');
      console.error(err);
    }
  };

  const filteredRecords = records.filter((item) =>
    item.location?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="container">
      <header className="header">
        <h1>Моніторинг якості повітря</h1>
        <p>Система обліку та контролю показників PM2.5, PM10 та температури</p>
      </header>

      {error && <div className="error-banner">{error}</div>}

      <AirQualityForm
        onSubmit={handleSave}
        editingRecord={editingRecord}
        onCancelEdit={() => setEditingRecord(null)}
      />

      <div className="toolbar">
        <h2>Журнал вимірювань ({filteredRecords.length})</h2>
        <input
          type="text"
          className="search-input"
          placeholder="Пошук за локацією..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <p className="loading">Завантаження даних...</p>
      ) : (
        <AirQualityTable
          records={filteredRecords}
          onEdit={(record) => setEditingRecord(record)}
          onDelete={handleDelete}
        />
      )}
    </div>
  );
}
