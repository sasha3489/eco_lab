const fmt = (v, digits = 1) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('uk-UA', { maximumFractionDigits: digits }));

const UNITS = { 'ug/m3': 'мкг/м³', 'mg/m3': 'мг/м³' };
const AVERAGING = { '1h': '1 година', '24h': '24 години', '8h_max': 'макс. 8-год. за добу', year: 'рік' };

export default function AnnualTable({ annual }) {
  const { indicators, compliance, iza } = annual;
  return (
    <>
      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Речовина</th>
              <th>Середньорічна</th>
              <th>Покриття</th>
              <th>Медіана доби</th>
              <th>Мін.</th>
              <th>Макс.</th>
              <th>P90.4</th>
              <th>P98</th>
              <th>Діб понад норматив</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(indicators).map(([pollutant, i]) => {
              const s = i.daily.stats;
              const unit = UNITS[i.unit];
              return (
                <tr key={pollutant}>
                  <td><strong>{pollutant}</strong> <span className="unit">{unit}</span></td>
                  <td>
                    {i.complete ? fmt(i.annual_mean, 2) : <span title="Покриття нижче 90 % — норматив не застосовується">{fmt(i.indicative_mean, 2)}*</span>}
                  </td>
                  <td>{fmt(i.coverage * 100, 1)} %</td>
                  <td>{fmt(s.median)}</td>
                  <td>{fmt(s.min)}</td>
                  <td>{fmt(s.max)}</td>
                  <td>{fmt(s.p90_4)}</td>
                  <td>{fmt(s.p98)}</td>
                  <td>
                    {i.daily.norm
                      ? <span title={i.daily.norm.basis}>{i.daily.days_exceeding} (&gt; {fmt(i.daily.norm.value, 2)})</span>
                      : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="note small">
        Статистика рахується за повними добами (не менше 75 % годин). * — річне середнє за неповного ряду (покриття &lt; 90 %), лише орієнтовне.
      </p>

      <h3 className="subhead">Індекс забруднення атмосфери (ІЗА) за рік: {iza.complete ? fmt(iza.value, 2) : `${fmt(iza.value, 2)} (неповний набір)`}</h3>

      <h3 className="subhead">Граничні величини (Порядок № 827)</h3>
      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr><th>Речовина</th><th>Період</th><th>Норматив</th><th>Фактично</th><th>Висновок</th></tr>
          </thead>
          <tbody>
            {compliance.map((c, idx) => (
              <tr key={idx}>
                <td>{c.pollutant}</td>
                <td>{AVERAGING[c.averaging]}</td>
                <td>{fmt(c.limit, 2)} {UNITS[c.unit]}{c.allowed ? ` (не більше ${c.allowed} разів)` : ''}{c.kind === 'target' ? ' — цільове' : ''}</td>
                <td>{c.exceedances === null ? fmt(c.value ?? c.indicative, 2) : `${c.exceedances} перевищень`}</td>
                <td>
                  {c.ok === null ? <span className="badge">немає повного ряду</span>
                    : c.ok ? <span className="badge badge-good">дотримано</span>
                    : <span className="badge badge-bad">порушено</span>}
                  {c.check && <span className="unit" title="Значення нормативу варто звірити з текстом документа"> ⚠</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
