import Icon from 'shared/ui/Icon';
import { reportingPeriods } from './reportingRepository';

export function PeriodPicker({ period, setPeriod }) {
  return <label className="select period"><Icon name="calendar" /><select aria-label="Reporting period" value={period} onChange={event => setPeriod(event.target.value)}>
    {reportingPeriods.map(option => <option key={option}>{option}</option>)}
  </select><Icon name="chevron" size={14} /></label>;
}

export function Metrics({ titles, report }) {
  const metrics = [
    ['Active subscribers', report.subscribers, 'people', 'Current active plans'],
    ['Watch hours', report.hours, 'clock', 'Across all titles'],
    ['Published titles', titles.filter(title => title.status === 'Published').length, 'film', 'In the catalog'],
    ['Subscription revenue', report.revenue, 'trend', 'Selected reporting period'],
  ];
  return <div className="metrics">{metrics.map(([label, value, icon, detail]) =>
    <article className="metric panel" key={label}>
      <div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon name={icon} /></span></div>
      <strong>{value}</strong><small>{detail}</small>
    </article>
  )}</div>;
}

export function Performance({ report, period }) {
  if (!report.values.length) return <section className="panel chart"><p>No viewing activity for this period.</p></section>;
  const step = Math.max(10, Math.ceil(Math.max(...report.values) / 30) * 10);
  const max = step * 3;
  const points = report.values.map((value, index) => [index * 600 / Math.max(1, report.values.length - 1), 150 - value * 150 / max]);
  const line = points.map(([x, y], index) => {
    if (!index) return `M${x} ${y}`;
    const previous = points[index - 1];
    const midpoint = (x + previous[0]) / 2;
    return `C${midpoint} ${previous[1]} ${midpoint} ${y} ${x} ${y}`;
  }).join(' ');
  return <section className="panel chart" aria-labelledby="performance-heading">
    <div className="section-header"><div><h2 id="performance-heading">Viewing activity</h2><p>Watch hours on sampled dates</p></div><span className="legend"><i /> Watch hours</span></div>
    <div className="chart-grid" role="img" aria-label={`Watch hours for ${period.toLowerCase()}. ${report.labels.map((label, i) => `${label}, ${report.values[i]} thousand hours`).join('; ')}`}>
      <div className="chart-axis">{[`${max}K`, `${step * 2}K`, `${step}K`, '0'].map(label => <span key={label}>{label}</span>)}</div>
      <div className="chart-body">
        <svg viewBox="0 0 600 150" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="chart-fill" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="var(--blue-light)" stopOpacity=".25" /><stop offset="100%" stopColor="var(--blue-light)" stopOpacity="0" /></linearGradient></defs>
          {[0, 50, 100, 150].map(y => <line key={y} x2="600" y1={y} y2={y} className="gridline" />)}
          <path d={`${line} L600 150 H0 Z`} fill="url(#chart-fill)" />
          <path d={line} fill="none" stroke="var(--blue-light)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="chart-labels" aria-hidden="true">{report.labels.map(label => <span key={label}>{label}</span>)}</div>
      </div>
    </div>
  </section>;
}

export function Pipeline({ titles, onFilter }) {
  return <section className="panel pipeline" aria-labelledby="pipeline-heading">
    <div className="section-header"><div><h2 id="pipeline-heading">Publishing pipeline</h2><p>Titles by status</p></div><span className="metric-icon"><Icon name="film" /></span></div>
    {['Published', 'Scheduled', 'Draft'].map(status => <button className="pipeline-row" type="button" key={status} onClick={() => onFilter(status)}>
      <span className={`dot ${status.toLowerCase()}`} /><span>{status}</span>
      <strong>{titles.filter(title => title.status === status).length}</strong>
    </button>)}
  </section>;
}
