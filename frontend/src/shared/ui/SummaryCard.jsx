import './SummaryCard.css';
import Icon from './Icon';

const iconTones = new Map([
  ['check', 'active'], ['eye', 'active'], ['close', 'inactive'], ['ban', 'inactive'], ['calendar', 'warning'],
  ['people', 'violet'], ['member', 'violet'], ['trend', 'orange'], ['clock', 'sky'], ['film', 'sky'],
  ['layers', 'sky'], ['bell', 'violet'], ['tag', 'neutral'], ['edit', 'neutral'],
]);

export function SummaryGrid({ label, columns = 4, children }) {
  return <div className="summary-grid-wrap" role={label ? 'group' : undefined} aria-label={label}>
    <div className={'summary-grid' + (columns === 3 ? ' summary-grid-three' : '')}>{children}</div>
  </div>;
}

export function SummaryCard({ label, value, icon, detail, pressed, onClick, accessibleLabel, tone }) {
  const Tag = onClick ? 'button' : 'article';
  const action = onClick ? { type: 'button', onClick, 'aria-pressed': pressed, 'aria-label': accessibleLabel } : {};
  return <Tag className="summary-card" data-tone={tone ?? iconTones.get(icon) ?? 'sky'} {...action}>
    <span className="summary-card-heading">
      <span>{label}</span>
      {icon && <span className="summary-card-icon" aria-hidden="true"><Icon name={icon} size={16} /></span>}
    </span>
    <strong className="summary-card-value">{value}</strong>
    {detail && <small className="summary-card-detail">{detail}</small>}
  </Tag>;
}
