import { useState } from 'react';
import JournalPage from './pages/JournalPage';
import StationPage from './pages/StationPage';
import './station.css';

// Дві сторінки без бібліотеки маршрутизації: журнал вимірювань (ЛР 2) і станція (ЛР 3)
export default function App() {
  const [tab, setTab] = useState('station');

  return (
    <>
      <nav className="tabs">
        <button className={tab === 'station' ? 'tab tab-active' : 'tab'} onClick={() => setTab('station')}>
          Станція
        </button>
        <button className={tab === 'journal' ? 'tab tab-active' : 'tab'} onClick={() => setTab('journal')}>
          Журнал вимірювань 
        </button>
      </nav>
      {tab === 'station' ? <StationPage /> : <JournalPage />}
    </>
  );
}
