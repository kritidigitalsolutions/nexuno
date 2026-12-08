import './AnalyticsDashboard.css';
import BusinessCharts from './BusinessCharts';
import Icon from 'shared/ui/Icon';
import { Metrics, Performance, PeriodPicker, reportingStatusClass } from './ReportingWidgets';
import { reportingRanges } from './reportingRepository';

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
function tierTone(label) {
  if (label === 'Subscription') return 'tone-violet';
  if (label === 'Rental') return 'tone-rental';
  return 'tone-slate';
}
const countText = count => number.format(count);
const percent = (count, total) => total ? Math.round(count / total * 100) : 0;

function groupTitles(titles, field, preferred = [], fallback = 'Unspecified') {
  const counts = new Map(preferred.map(label => [label, 0]));
  for (const title of titles) {
    const label = String(title[field] || fallback).trim() || fallback;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function shortenGroups(groups, size) {
  if (groups.length <= size) return groups;
  return [...groups.slice(0, size - 1), {
    label: 'Other categories', count: groups.slice(size - 1).reduce((sum, group) => sum + group.count, 0),
  }];
}

function CardTitle({ id, title, description, icon }) {
  return <div className="analytics-card-heading">
    <div><h3 id={id}>{title}</h3><p>{description}</p></div>
    <span className="metric-icon"><Icon name={icon} size={16} /></span>
  </div>;
}

function BreakdownBars({ id, title, description, icon, rows, total, tone, byStatus = false }) {
  return <section className="panel analytics-mini-card" aria-labelledby={id}>
    <CardTitle id={id} title={title} description={description} icon={icon} />
    {total ? <ul className={tone ? 'analytics-bars tone-' + tone : 'analytics-bars'}>
      {rows.map(({ label, count }, index) => <li key={label + index} className={byStatus ? reportingStatusClass(label) : undefined}>
        <div><span>{label}</span><strong>{countText(count)}</strong><small>{percent(count, total)}%</small></div>
        <progress aria-label={label + ' share of catalog'} value={count} max={total} />
      </li>)}
    </ul> : <p className="analytics-empty">No catalog titles yet.</p>}
  </section>;
}

function AccessDonut({ rows, total }) {
  let offset = 0;
  const segments = total ? rows.map(row => {
    const start = offset;
    const length = row.count / total * 100;
    offset += length;
    return { ...row, start, length };
  }) : [];
  return <section className="panel analytics-mini-card analytics-access" aria-labelledby="catalog-access">
    <CardTitle id="catalog-access" title="Access tier distribution" description="Current catalog by access tier" icon="layers" />
    {total ? <>
      <div className="analytics-donut" aria-hidden="true">
        <svg viewBox="0 0 150 150" focusable="false">
          <circle className="analytics-donut-track" cx="75" cy="75" r="61" />
          {segments.map(({ label, start, length }, index) => length > 0 && <circle key={label + index}
            cx="75" cy="75" r="61" pathLength="100" transform="rotate(-90 75 75)"
            className={tierTone(label)} strokeDasharray={length + ' ' + (100 - length)} strokeDashoffset={-start} />)}
        </svg>
        <div><strong>{countText(total)}</strong><span>{total === 1 ? 'title' : 'titles'}</span></div>
      </div>
      <ul className="analytics-legend">
        {rows.map(({ label, count }, index) => <li key={label + index}>
          <i className={tierTone(label)} aria-hidden="true" /><span>{label}</span>
          <strong>{countText(count)}</strong><small>{percent(count, total)}%</small>
        </li>)}
      </ul>
    </> : <p className="analytics-empty">No catalog titles yet.</p>}
  </section>;
}

export default function AnalyticsDashboard({ period, setPeriod, titles, report, data, demo, error, onRetry }) {
  const total = titles.length;
  const genres = shortenGroups(groupTitles(titles, 'genre'), 6);
  const tiers = shortenGroups(groupTitles(titles, 'access', ['Subscription', 'Free', 'Rental'], 'Subscription'), 4);
  const publishing = shortenGroups(groupTitles(titles, 'status', ['Published', 'Scheduled', 'Draft']), 5);
  const languages = shortenGroups(groupTitles(titles, 'language'), 5);

  return <div className="studio-analytics">
    <header className="page-heading studio-overview-heading">
      <div><h1>Analytics</h1></div>
      <div className="heading-actions">
        <PeriodPicker period={period} setPeriod={setPeriod} />
      </div>
    </header>

    <section className="analytics-section" aria-labelledby="analytics-performance">
      <div className="analytics-section-heading">
        <h2 id="analytics-performance">Performance</h2>
        <span>{reportingRanges[period].description}</span>
      </div>
      {report && <Metrics titles={titles} report={report} analytics />}
      <div className="analytics-focus">
        {report ? <Performance report={report} period={period} setPeriod={setPeriod} compact /> : error
          ? <div className="panel analytics-state" role="alert"><Icon name="chart" size={20} />
              <div><strong>Could not load performance</strong><p>{error.message}</p></div>
              <button type="button" className="button secondary" onClick={onRetry}>Retry</button>
            </div>
          : <div className="panel analytics-state" role="status"><Icon name="chart" size={20} /><span>Loading viewing activity…</span></div>}
        <AccessDonut rows={tiers} total={total} />
      </div>
    </section>

    <BusinessCharts data={data} period={period} demo={demo} />

    <section className="analytics-section" aria-labelledby="analytics-catalog">
      <div className="analytics-section-heading">
        <h2 id="analytics-catalog">Catalog mix</h2>
        <span>Current catalog · {countText(total)} {total === 1 ? 'title' : 'titles'}</span>
      </div>
      <div className="analytics-catalog-cards">
        <BreakdownBars id="catalog-genre" title="Catalog by genre" description="Share of titles by genre" icon="film" rows={genres} total={total} tone="slate" />
        <BreakdownBars id="catalog-publishing" title="Publishing status" description="Published, scheduled, and draft titles" icon="calendar" rows={publishing} total={total} byStatus />
        <BreakdownBars id="catalog-language" title="Catalog languages" description="Share of titles, not viewer demographics" icon="layers" rows={languages} total={total} tone="slate" />
      </div>
    </section>
  </div>;
}
