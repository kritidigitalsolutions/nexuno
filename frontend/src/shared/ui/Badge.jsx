import './Badge.css';

const successStates = new Set(['Active', 'Visible', 'Published', 'Paid', 'Resolved', 'Live']);
const warningStates = new Set(['Open', 'Pending', 'In progress', 'Scheduled', 'Encoding']);
const dangerStates = new Set(['Suspended', 'Failed', 'Expired', 'Canceled', 'Draft', 'Inactive', 'Offline']);

export function Badge({ children, tone = 'neutral', className = '' }) {
  return <span className={`studio-badge badge-${tone} ${className}`.trim()}>{children}</span>;
}

export function StatusBadge({ status, className = '' }) {
  const tone = successStates.has(status) ? 'active' : warningStates.has(status) ? 'warning' : dangerStates.has(status) ? 'inactive' : 'neutral';
  const mark = tone === 'active' ? '✓' : tone === 'inactive' ? '×' : tone === 'warning' ? '◷' : '';
  return <Badge tone={tone} className={className}>
    {mark && <span className="studio-badge-mark" aria-hidden="true">{mark}</span>}{status}
  </Badge>;
}
