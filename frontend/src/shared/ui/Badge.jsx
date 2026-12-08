import './Badge.css';

const successStates = new Set(['Active', 'Visible', 'Published', 'Paid', 'Resolved', 'Live']);
const warningStates = new Set(['Open', 'Pending', 'In progress', 'Scheduled', 'Encoding']);
const dangerStates = new Set(['Suspended', 'Failed', 'Expired', 'Canceled', 'Inactive', 'Offline']);

export function Badge({ children, tone = 'neutral', className = '' }) {
  return <span className={`studio-badge badge-${tone} ${className}`.trim()}>{children}</span>;
}

export function StatusBadge({ status, className = '' }) {
  const tone = successStates.has(status) ? 'active' : warningStates.has(status) ? 'warning' : dangerStates.has(status) ? 'inactive' : 'neutral';
  const showMark = tone !== 'neutral';
  return <Badge tone={tone} className={className}>
    {showMark && <span className="studio-badge-mark" aria-hidden="true" />}{status}
  </Badge>;
}

const genreTones = new Map([
  ['sci-fi', 'mint'], ['science fiction', 'mint'], ['sports', 'mint'], ['nature', 'mint'],
  ['romance', 'rose'], ['drama', 'rose'], ['anime', 'violet'], ['animation', 'violet'], ['fantasy', 'violet'],
  ['thriller', 'warning'], ['mystery', 'warning'], ['news', 'warning'], ['action', 'orange'], ['adventure', 'orange'],
  ['music', 'sky'], ['documentary', 'sky'],
]);
const planTones = new Map([['basic', 'sky'], ['premium', 'violet'], ['family', 'orange'], ['series 10 pass', 'violet'], ['series 4 pass', 'orange']]);
export function GenreBadge({ label }) {
  return <Badge tone={genreTones.get(label.trim().toLowerCase())} className="genre-badge">{label}</Badge>;
}
export function PlanBadge({ label }) {
  return <Badge tone={planTones.get(label.trim().toLowerCase())}>{label}</Badge>;
}
