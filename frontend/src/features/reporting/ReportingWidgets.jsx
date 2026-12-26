import Select from 'shared/ui/Select';
import { SummaryCard, SummaryGrid } from 'shared/ui/SummaryCard';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { money } from 'shared/lib/formatters';
import Icon from 'shared/ui/Icon';
import { reportingPeriods, reportingRanges } from './reportingRepository';

const hours = value => value.toLocaleString('en-IN', { maximumFractionDigits: value < 10 ? 2 : 1 });

export function PeriodPicker({ period, setPeriod, label = 'Reporting period' }) {
  return <Select icon="calendar" aria-label={label} value={period} onChange={event => setPeriod(event.target.value)}>
    {reportingPeriods.map(option => <option key={option}>{option}</option>)}
  </Select>;
}

/** Loading and failure states of a report from useBackendRecords. */
export function ReportState({ report }) {
  return report.mode === 'offline'
    ? <div className="panel analytics-state" role="alert"><Icon name="chart" size={20} />
        <div><strong>Could not load performance</strong><p>{report.loadError}</p></div>
        <button type="button" className="button secondary" onClick={() => report.reload()}>Retry</button>
      </div>
    : <div className="panel analytics-state" role="status"><Icon name="chart" size={20} /><span>Loading viewing activity…</span></div>;
}

export function Metrics({ titles, report, analytics = false }) {
  const published = titles.filter(title => title.status === 'Published');
  const films = published.filter(title => title.type === 'Film').length;
  const series = published.filter(title => title.type === 'Series').length;
  const publishedDetail = published.length ? `${films} films · ${series} series` : 'In the catalog';
  const metrics = [
    ['Active subscribers', report.activeSubscribers.toLocaleString('en-IN'), 'people', 'Current active plans'],
    ['Watch hours', hours(report.watch.total), 'clock', 'Selected reporting period'],
    ['Published titles', published.length, 'film', analytics ? 'Current catalog' : publishedDetail],
    ['Subscription revenue', money.format(report.revenue.total), 'trend',
      report.testPayments > 0 ? `Without ${money.format(report.testPayments)} of test payments` : 'Paid through Razorpay, taxes included'],
  ];
  return <SummaryGrid label="Performance totals">
    {metrics.map(([label, value, icon, detail]) => <SummaryCard key={label}
      label={label} value={value} icon={icon} detail={detail} tone={icon === 'film' ? 'active' : undefined} />)}
  </SummaryGrid>;
}

function ViewingTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const value = Number(payload[0].value);
  const change = payload[0].payload.change;
  return <div className="chart-tooltip">
    <span>{label}</span>
    <strong>{hours(value)} <em>hours</em></strong>
    {change !== null && <small>{change >= 0 ? '+' : ''}{change}% from the previous point</small>}
  </div>;
}

export function Performance({ report, period, compact = false, setPeriod }) {
  const range = reportingRanges[period];
  const labels = report.watch.points.map(point => point.label);
  const values = report.watch.points.map(point => point.value);
  const [activeIndex, setActiveIndex] = useState(Math.max(0, values.length - 1));
  const [chartType, setChartType] = useState('columns');
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return undefined;
    const update = () => setReducedMotion(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    setActiveIndex(Math.max(0, report.watch.points.length - 1));
  }, [report]);

  if (!report.watch.total) return <section className="panel analytics-state" aria-labelledby="performance-heading">
    <Icon name="chart" size={22} />
    <div><strong id="performance-heading">Viewing activity</strong><p>Nobody has watched anything in this period ({range.description.toLowerCase()}).</p></div>
    {compact && setPeriod && <PeriodPicker period={period} setPeriod={setPeriod} label="Viewing activity period" />}
  </section>;

  const safeIndex = Math.min(activeIndex, values.length - 1);
  const chartData = labels.map((label, index) => ({ label, value: values[index], change: index > 0 && values[index - 1] > 0 ? Math.round((values[index] / values[index - 1] - 1) * 100) : null }));
  const peak = Math.max(...values);
  const average = report.watch.total / values.length;
  const rawStep = peak > 0 ? peak / 5 : 1;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalizedStep = rawStep / magnitude;
  const step = magnitude * (normalizedStep <= 1 ? 1 : normalizedStep <= 2 ? 2 : normalizedStep <= 2.5 ? 2.5 : normalizedStep <= 5 ? 5 : 10);
  const max = Math.max(step, Math.ceil(peak / step) * step);
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, index) => step * index);
  const first = values[0];
  const last = values[values.length - 1];
  const delta = values.length > 1 && first > 0 ? Math.round(((last - first) / first) * 100) : null;
  const updateActivePoint = state => {
    if (compact) return;
    const index = Number(state?.activeTooltipIndex);
    if (state?.isTooltipActive && Number.isInteger(index) && index >= 0 && index < values.length) {
      setActiveIndex(current => current === index ? current : index);
    }
  };

  const sharedChartParts = <>
    <CartesianGrid vertical={false} stroke="var(--gridline)" />
    <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={10} minTickGap={22} interval="preserveStartEnd" tick={{ fill: 'var(--muted)', fontSize: 11 }} />
    <YAxis width={46} domain={[0, max]} ticks={ticks} tickFormatter={hours} axisLine={false} tickLine={false} tickMargin={9} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
    <ReferenceLine y={average} stroke="var(--activity-accent)" strokeDasharray="4 5" strokeOpacity={0.45} />
    <Tooltip content={<ViewingTooltip />} isAnimationActive={false} cursor={chartType === 'line' ? { stroke: 'var(--activity-accent)', strokeOpacity: 0.3, strokeDasharray: '3 4' } : false} />
  </>;

  return <section className="panel chart performance-chart" aria-labelledby="performance-heading">
    <div className="section-header chart-header">
      <div>
        <h2 id="performance-heading">Viewing activity</h2>
        <p>{range.sampleLabel}</p>
      </div>
      <div className="chart-head-tools">
        {compact && setPeriod && <PeriodPicker period={period} setPeriod={setPeriod} label="Viewing activity period" />}
        <div className="chart-type-toggle" role="group" aria-label="Chart type">
          <button type="button" className="choice-button" aria-pressed={chartType === 'columns'} onClick={() => setChartType('columns')}>Columns</button>
          <button type="button" className="choice-button" aria-pressed={chartType === 'line'} onClick={() => setChartType('line')}>Line</button>
        </div>
      </div>
    </div>
    <div className="activity-overview">
      <div className="activity-total"><span>Total watch hours</span><strong>{hours(report.watch.total)}</strong><small>{range.description}</small></div>
      <div className="activity-stat"><span>Busiest point</span><strong>{hours(peak)}</strong><small>{labels[values.indexOf(peak)]}</small></div>
      <div className="activity-stat"><span>Growth</span><strong>{delta === null ? '—' : `${delta >= 0 ? '+' : ''}${delta}%`}</strong><small>First to latest</small></div>
    </div>
    <div className="chart-plot" aria-label={`Watch hours for ${range.description.toLowerCase()}`}>
      <ResponsiveContainer width="100%" height="100%">
        {chartType === 'columns'
          ? <BarChart data={chartData} title="Viewing activity by date" desc={`Watch hours during ${range.description.toLowerCase()}`} margin={{ top: 12, right: 8, bottom: 0, left: 0 }} accessibilityLayer onMouseMove={updateActivePoint} onClick={updateActivePoint}>
            {sharedChartParts}
            <Bar dataKey="value" fill="var(--activity-bar)" activeBar={{ fill: 'var(--activity-accent)' }} radius={[8, 8, 3, 3]} maxBarSize={48} isAnimationActive={!reducedMotion} animationDuration={650} animationEasing="ease-out" />
          </BarChart>
          : <LineChart data={chartData} title="Viewing activity by date" desc={`Watch hours during ${range.description.toLowerCase()}`} margin={{ top: 14, right: 10, bottom: 0, left: 0 }} accessibilityLayer onMouseMove={updateActivePoint} onClick={updateActivePoint}>
            {sharedChartParts}
            <Line dataKey="value" type="monotone" stroke="var(--activity-accent)" strokeWidth={3} dot={{ r: 3, fill: 'var(--surface)', stroke: 'var(--activity-accent)', strokeWidth: 2 }} activeDot={{ r: 5, fill: 'var(--activity-accent)', stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={!reducedMotion} animationDuration={650} animationEasing="ease-out" />
          </LineChart>}
      </ResponsiveContainer>
    </div>
    <div className="activity-caption"><span><i /> Watch hours</span><span className="activity-average">Average <strong>{hours(average)}</strong></span></div>
    {!compact && <div className="activity-selection" aria-live="polite">
      <span>Inspecting <strong>{labels[safeIndex]}</strong></span><strong>{hours(values[safeIndex])} hours</strong>
    </div>}
  </section>;
}

export function reportingStatusClass(status) {
  switch (status) {
    case 'Published': return 'report-status-published';
    case 'Scheduled': return 'report-status-scheduled';
    default: return 'report-status-draft';
  }
}

export function Pipeline({ titles, onFilter }) {
  const total = Math.max(1, titles.length);
  return <section className="panel pipeline" aria-labelledby="pipeline-heading">
    <div className="section-header"><div><h2 id="pipeline-heading">Publishing pipeline</h2><p>Titles by status</p></div><span className="metric-icon"><Icon name="film" /></span></div>
    {['Published', 'Scheduled', 'Draft'].map(status => {
      const count = titles.filter(title => title.status === status).length;
      const pct = Math.round((count / total) * 100);
      return <button className="pipeline-row" type="button" key={status} onClick={() => onFilter(status)}>
        <span className={`dot ${reportingStatusClass(status)}`} aria-hidden="true" />
        <span className="pipeline-info"><span>{status}</span><small>{pct}% of catalog</small></span>
        <strong>{count}</strong>
      </button>;
    })}
  </section>;
}
