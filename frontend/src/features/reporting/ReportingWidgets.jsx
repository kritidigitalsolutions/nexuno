import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Icon from 'shared/ui/Icon';
import { reportingPeriods, reportingRanges } from './reportingRepository';

const audienceColors = ['#d97945', '#71869e', '#96a7ba', '#abb5a1', '#c2b6aa'];

export function PeriodPicker({ period, setPeriod, label = 'Reporting period' }) {
  return <label className="select period"><Icon name="calendar" /><select aria-label={label} value={period} onChange={event => setPeriod(event.target.value)}>
    {reportingPeriods.map(option => <option key={option}>{option}</option>)}
  </select><Icon name="chevron" size={14} /></label>;
}

export function Metrics({ titles, report, analytics = false }) {
  const published = titles.filter(title => title.status === 'Published');
  const films = published.filter(title => title.type === 'Film').length;
  const series = published.filter(title => title.type === 'Series').length;
  const publishedDetail = published.length ? `${films} films · ${series} series` : 'In the catalog';
  const metrics = [
    ['Active subscribers', report.subscribers, 'people', 'Current active plans', 'blue'],
    ['Watch hours', report.hours, 'clock', analytics ? 'Selected reporting period' : 'Across all titles', 'cyan'],
    ['Published titles', published.length, 'film', analytics ? 'Current catalog' : publishedDetail, 'amber'],
    ['Subscription revenue', report.revenue, 'trend', 'Selected reporting period', 'green'],
  ];
  return <div className="metrics">{metrics.map(([label, value, icon, detail, tone]) =>
    <article className={`metric panel metric-${tone}`} key={label}>
      <div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon name={icon} /></span></div>
      <strong>{value}</strong><small>{detail}</small>
    </article>
  )}</div>;
}

function ViewingTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const value = Number(payload[0].value);
  const change = payload[0].payload.change;
  return <div className="chart-tooltip">
    <span>{label}</span>
    <strong>{value.toLocaleString()}K <em>hours</em></strong>
    {change !== null && <small>{change >= 0 ? '+' : ''}{change}% from previous sample</small>}
  </div>;
}

export function Performance({ report, period, compact = false, setPeriod }) {
  const range = reportingRanges[period];
  const [activeIndex, setActiveIndex] = useState(Math.max(0, report.values.length - 1));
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
    setActiveIndex(Math.max(0, report.values.length - 1));
  }, [report]);

  if (!report.values.length) return compact
    ? <section className="panel analytics-state" aria-labelledby="performance-heading">
        <Icon name="chart" size={22} /><div><strong id="performance-heading">Viewing activity</strong><p>No samples for {range.description.toLowerCase()}.</p></div>
      </section>
    : <section className="panel chart"><p>No viewing activity for this period.</p></section>;

  const safeIndex = Math.min(activeIndex, report.values.length - 1);
  const chartData = report.labels.map((label, index) => ({ label, value: report.values[index], change: index > 0 && report.values[index - 1] > 0 ? Math.round((report.values[index] / report.values[index - 1] - 1) * 100) : null }));
  const peak = Math.max(...report.values);
  const average = report.values.reduce((sum, value) => sum + value, 0) / report.values.length;
  const rawStep = peak > 0 ? peak / 5 : 1;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalizedStep = rawStep / magnitude;
  const step = magnitude * (normalizedStep <= 1 ? 1 : normalizedStep <= 2 ? 2 : normalizedStep <= 2.5 ? 2.5 : normalizedStep <= 5 ? 5 : 10);
  const max = Math.max(step, Math.ceil(peak / step) * step);
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, index) => step * index);
  const formatTick = tick => tick === 0 ? '0' : `${tick.toLocaleString(undefined, { maximumFractionDigits: 2 })}K`;
  const first = report.values[0];
  const last = report.values[report.values.length - 1];
  const delta = report.values.length > 1 && first > 0 ? Math.round(((last - first) / first) * 100) : null;
  const updateActivePoint = state => {
    if (compact) return;
    const index = Number(state?.activeTooltipIndex);
    if (state?.isTooltipActive && Number.isInteger(index) && index >= 0 && index < report.values.length) {
      setActiveIndex(current => current === index ? current : index);
    }
  };

  const sharedChartParts = <>
    <CartesianGrid vertical={false} stroke="var(--gridline)" />
    <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={10} minTickGap={22} interval="preserveStartEnd" tick={{ fill: 'var(--muted)', fontSize: 11 }} />
    <YAxis width={46} domain={[0, max]} ticks={ticks} tickFormatter={formatTick} axisLine={false} tickLine={false} tickMargin={9} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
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
          <button type="button" className={chartType === 'columns' ? 'chart-type-button active' : 'chart-type-button'} aria-pressed={chartType === 'columns'} onClick={() => setChartType('columns')}>Columns</button>
          <button type="button" className={chartType === 'line' ? 'chart-type-button active' : 'chart-type-button'} aria-pressed={chartType === 'line'} onClick={() => setChartType('line')}>Line</button>
        </div>
      </div>
    </div>
    <div className="activity-overview">
      <div className="activity-total"><span>Total watch hours</span><strong>{report.hours}</strong><small>{range.description}</small></div>
      <div className="activity-stat"><span>Peak sample</span><strong>{peak}K</strong><small>{report.labels[report.values.indexOf(peak)]}</small></div>
      <div className="activity-stat"><span>Sample growth</span><strong>{delta === null ? '?' : `${delta >= 0 ? '+' : ''}${delta}%`}</strong><small>First to latest</small></div>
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
    <div className="activity-caption"><span><i /> Watch hours <small>in thousands</small></span><span className="activity-average">Sample average <strong>{average.toLocaleString(undefined, { maximumFractionDigits: 1 })}K</strong></span></div>
    {!compact && <div className="activity-selection" aria-live="polite">
      <span>Inspecting <strong>{report.labels[safeIndex]}</strong></span><strong>{report.values[safeIndex]}K hours</strong>
    </div>}
  </section>;
}

export function Pipeline({ titles, onFilter }) {
  const total = Math.max(1, titles.length);
  return <section className="panel pipeline" aria-labelledby="pipeline-heading">
    <div className="section-header"><div><h2 id="pipeline-heading">Publishing pipeline</h2><p>Titles by status</p></div><span className="metric-icon"><Icon name="film" /></span></div>
    {['Published', 'Scheduled', 'Draft'].map(status => {
      const count = titles.filter(title => title.status === status).length;
      const pct = Math.round((count / total) * 100);
      return <button className="pipeline-row" type="button" key={status} onClick={() => onFilter(status)}>
        <span className={`dot ${status.toLowerCase()}`} />
        <span className="pipeline-info"><span>{status}</span><small>{pct}% of catalog</small></span>
        <strong>{count}</strong>
      </button>;
    })}
  </section>;
}

export function AudienceBreakdown({ audience, titles, isDemo }) {
  const sorted = [...audience].sort((a, b) => b[1] - a[1]);
  const [topLanguage, topShare] = sorted[0] || ['—', 0];
  const matchedTitles = titles.filter(title => sorted.some(([lang]) => lang === title.language)).length;

  return <>
    <div className="audience-stats">
      <article className="panel op-stat"><span>Top viewing language</span><strong>{topLanguage} · {topShare}%</strong></article>
      <article className="panel op-stat"><span>Languages tracked</span><strong>{sorted.length}</strong></article>
      <article className="panel op-stat"><span>Catalog language match</span><strong>{matchedTitles} of {titles.length} titles</strong></article>
    </div>
    <section className="panel audience">
      <div className="section-header">
        <div><h2>Viewing by language</h2><p>Share of watch hours {isDemo ? 'in the demo audience' : 'by language'}</p></div>
        <span className="metric-icon"><Icon name="people" /></span>
      </div>
      <div className="audience-stacked" aria-hidden="true">
        {sorted.map(([language, percent], index) => (
          <span key={language} style={{ width: `${percent}%`, background: audienceColors[index % audienceColors.length] }} title={`${language}: ${percent}%`} />
        ))}
      </div>
      {sorted.map(([language, percent], index) => {
        const count = titles.filter(title => title.language === language).length;
        return <div className="audience-row" key={language}>
          <span className="audience-lang">
            <i className="audience-swatch" style={{ background: audienceColors[index % audienceColors.length] }} aria-hidden="true" />
            <span><strong>{language}</strong><small>{count} {count === 1 ? 'title' : 'titles'} in catalog</small></span>
          </span>
          <progress aria-label={language} value={percent} max="100" />
          <strong className="audience-pct">{percent}%</strong>
        </div>;
      })}
    </section>
  </>;
}
