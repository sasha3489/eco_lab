function getAirStatus(pm25) {
  if (pm25 <= 15) return { label: 'Добре', className: 'status-good' };
  if (pm25 <= 35) return { label: 'Помірно', className: 'status-moderate' };
  return { label: 'Високе забруднення', className: 'status-high' };
}

export default function AirQualityTable({ records = [], onEdit, onDelete }) {
  if (!records.length) {
    return (
      <div className="pastel-card" style={{ textAlign: 'center', padding: '2rem' }}>
        <p style={{ margin: 0 }}>
          Записів у журналі поки немає. Додайте перший замір у формі вище.
        </p>
      </div>
    );
  }

  return (
    <div className="pastel-card" style={{ overflowX: 'auto' }}>
      <table>
        <thead>
          <tr>
            <th>Локація</th>
            <th>PM2.5 (мкг/м³)</th>
            <th>PM10 (мкг/м³)</th>
            <th>Температура (°C)</th>
            <th>Статус</th>
            <th>Дата запису</th>
            <th>Дії</th>
          </tr>
        </thead>
        <tbody>
          {records.map((item) => {
            const status = getAirStatus(item.pm25);
            return (
              <tr key={item._id}>
                <td>
                  <strong>{item.location}</strong>
                </td>
                <td>{item.pm25}</td>
                <td>{item.pm10}</td>
                <td>{item.temperature > 0 ? `+${item.temperature}` : item.temperature}</td>
                <td>
                  <span className={`badge ${status.className}`}>{status.label}</span>
                </td>
                <td>
                  {item.createdAt
                    ? new Date(item.createdAt).toLocaleString('uk-UA')
                    : '—'}
                </td>
                <td className="actions-cell">
                  {onEdit && (
                    <button className="btn-edit" onClick={() => onEdit(item)}>
                      Змінити
                    </button>
                  )}
                  {onDelete && (
                    <button className="btn-delete" onClick={() => onDelete(item._id)}>
                      Видалити
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}