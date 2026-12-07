import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const UNITS = { 'ug/m3': 'мкг/м³', 'mg/m3': 'мг/м³' };

// Добові середні за рік і горизонтальна лінія норми. Неповні доби (mean = null) на графіку — розриви.
export default function DailyChart({ daily }) {
  const unit = UNITS[daily.unit];
  const data = daily.data.map((d) => ({ day: d.day, mean: d.mean }));
  const norm = daily.norm;

  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={data} margin={{ top: 10, right: 24, bottom: 10, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="day" tickFormatter={(d) => d.slice(5)} minTickGap={40} />
          <YAxis unit={` ${unit}`} width={90} />
          <Tooltip formatter={(v) => [`${Number(v).toFixed(2)} ${unit}`, 'Добове середнє']} labelFormatter={(l) => `Доба ${l}`} />
          <Line type="monotone" dataKey="mean" stroke="#2563eb" dot={false} strokeWidth={1.5} connectNulls={false} isAnimationActive={false} />
          {norm && (
            <ReferenceLine
              y={norm.value}
              stroke="#dc2626"
              strokeDasharray="6 4"
              label={{ value: `${norm.basis}: ${norm.value} ${unit}`, position: 'insideTopRight', fill: '#dc2626', fontSize: 12 }}
            />
          )}
        </LineChart>
      </ResponsiveContainer>
      {!norm && <p className="note small">Для цієї речовини немає добового нормативу.</p>}
    </div>
  );
}
