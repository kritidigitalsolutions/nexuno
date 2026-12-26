import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Icon from 'shared/ui/Icon';
import { money } from 'shared/lib/formatters';
import { reportingRanges } from './reportingRepository';

const integer = new Intl.NumberFormat('en-IN');
const compactMoney = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
const currencyValue = value => money.format(value);
const currencyTick = value => compactMoney.format(value);
const integerValue = value => integer.format(value);

function StatHeader({ id, title, detail, icon }) {
  return <div className="analytics-card-heading">
    <div><h3 id={id}>{title}</h3><p>{detail}</p></div>
    <span className="metric-icon"><Icon name={icon} size={16} /></span>
  </div>;
}

function SeriesCard({ id, title, detail, summary, icon, series, tone, empty, currency = false }) {
  const format = currency ? currencyValue : integerValue;
  return <section className={'panel analytics-mini-card analytics-business-card tone-' + tone} aria-labelledby={id}>
    <StatHeader id={id} title={title} detail={detail} icon={icon} />
    {series.total ? <>
      <div className="analytics-business-total"><strong>{format(series.total)}</strong><span>{summary}</span></div>
      <div className="analytics-business-plot">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={series.points} accessibilityLayer title={title} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--gridline)" />
            <XAxis dataKey="label" minTickGap={15} interval="preserveStartEnd" tickLine={false} axisLine={false}
              tick={{ fill: 'var(--muted)', fontSize: 10 }} tickMargin={7} />
            <YAxis width={currency ? 48 : 31} tickCount={4} allowDecimals={currency} axisLine={false} tickLine={false}
              tick={{ fill: 'var(--muted)', fontSize: 10 }} tickFormatter={currency ? currencyTick : integerValue} />
            <Tooltip contentStyle={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)', borderRadius: 8 }}
              itemStyle={{ color: 'var(--text)' }} formatter={value => [format(value), title]} cursor={{ fill: 'var(--hover)' }} />
            <Bar dataKey="value" maxBarSize={28} radius={[4, 4, 0, 0]} fill="var(--analytics-tone)" isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="analytics-chart-values">
        <summary>View values</summary>
        <dl>{series.points.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{format(value)}</dd></div>)}</dl>
      </details>
    </> : <p className="analytics-business-empty">{empty}</p>}
  </section>;
}

export default function BusinessCharts({ report, period }) {
  return <section className="analytics-section" aria-labelledby="analytics-business">
    <div className="analytics-section-heading">
      <h2 id="analytics-business">Users &amp; revenue</h2>
      <span>{reportingRanges[period].description}</span>
    </div>
    <div className="analytics-business-grid">
      <SeriesCard id="analytics-user-signups" title="New user sign-ups" detail={reportingRanges[period].description}
        summary="Accounts created" icon="people" series={report.signups} tone="violet" empty="No new accounts recorded for this period." />
      <SeriesCard id="analytics-paid-revenue" title="Paid revenue" detail="Razorpay payments including tax; before fees or refunds"
        summary="Recorded in this period" icon="trend" series={report.revenue} tone="teal" currency empty="No paid amounts recorded for this period." />
    </div>
  </section>;
}
