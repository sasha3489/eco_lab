// Плашка індексу якості повітря за наказом № 590: колір і назва категорії приходять з довідника на сервері
const textOn = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#0f172a' : '#ffffff';
};

export default function AqiBadge({ aqi }) {
  if (!aqi) return null;
  const { index, at, source } = aqi;
  if (!index) return <p className="note">Для цієї години немає даних для індексу.</p>;

  return (
    <div className="aqi-block">
      <div className="aqi-plate" style={{ background: index.color, color: textOn(index.color) }}>
        <span className="aqi-label">Індекс якості повітря</span>
        <strong className="aqi-name">{index.name}</strong>
        <span className="aqi-time">{new Date(at).toLocaleString('uk-UA')}</span>
      </div>
      <div className="aqi-chips">
        {Object.entries(index.sub).map(([pollutant, s]) => (
          <span key={pollutant} className="chip" style={{ borderColor: s.color }} title={`${s.value} мкг/м³`}>
            <i className="chip-dot" style={{ background: s.color }} />
            {pollutant}: {s.name}
          </span>
        ))}
      </div>
      {!index.complete && (
        <p className="note">Індекс неповний: немає даних для {index.missing.join(', ')}.</p>
      )}
      <p className="note small">{source}</p>
    </div>
  );
}
