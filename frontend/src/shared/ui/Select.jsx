import Icon from './Icon';

export default function Select({ children, className, icon, ...props }) {
  return <span className={className ? 'select-control ' + className : 'select-control'}>
    {icon && <Icon name={icon} size={16} />}
    <select {...props}>{children}</select>
    <Icon name="chevron" size={14} />
  </span>;
}
