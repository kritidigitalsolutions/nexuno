import Icon from 'shared/ui/Icon';

const tally = (value, predicate) => Array.isArray(value) ? value.filter(predicate).length : null;
export function OverviewQueue({ titles, data = {}, onBrowse, onNavigate }) {
  const queue = [
    { name: 'Draft titles', value: tally(titles, row => row.status === 'Draft'), icon: 'film', action: () => onBrowse('Draft') },
    { name: 'Open support tickets', value: tally(data.tickets, row => row.state === 'Open' || row.state === 'In progress'), icon: 'help', action: () => onNavigate('Help & Support') },
    { name: 'Draft policies', value: tally(data.pages, row => row.id !== 'about' && !/^about(?:\s|$)/i.test(row.name) && row.state === 'Draft'), icon: 'document', action: () => onNavigate('Legal Policies') },
    { name: 'Payment exceptions', value: tally(data.transactions, row => row.state === 'Failed' || row.state === 'Pending'), icon: 'card', action: () => onNavigate('Payment Gateway') },
  ];
  return <section className="studio-overview-section" aria-labelledby="overview-queue">
    <div className="studio-overview-section-head"><div><h2 id="overview-queue">Needs attention</h2></div></div>
    <div className="studio-overview-queue">
      {queue.map(item => <button type="button" key={item.name} className="panel studio-overview-task" onClick={item.action}>
        <span className="studio-overview-icon"><Icon name={item.icon} size={17} /></span>
        <span className="studio-overview-task-copy"><span>{item.name}</span><strong>{item.value === null ? 'Not available' : item.value.toLocaleString()}</strong></span>
        <Icon name="arrowRight" size={15} />
      </button>)}
    </div>
  </section>;
}
