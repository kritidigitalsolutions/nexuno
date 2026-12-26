import { useBackendRecords } from 'features/management/components/BackendAccess';
import Icon from 'shared/ui/Icon';
import { loadWaitingWork } from './reportingRepository';

export function OverviewQueue({ titles, onBrowse, onNavigate }) {
  const waiting = useBackendRecords(loadWaitingWork, {});
  const queue = [
    { name: 'Draft titles', value: titles.filter(row => row.status === 'Draft').length, icon: 'film', action: () => onBrowse('Draft') },
    { name: 'Open support tickets', value: waiting.data.openTickets, icon: 'help', action: () => onNavigate('Help & Support') },
    { name: 'Draft app pages', value: waiting.data.draftPages, icon: 'document', action: () => onNavigate('Legal Policies') },
  ];
  return <section className="studio-overview-section" aria-labelledby="overview-queue">
    <div className="studio-overview-section-head"><div><h2 id="overview-queue">Needs attention</h2><p>Pick up where your team left off.</p></div></div>
    <div className="studio-overview-queue">
      {queue.map(item => <button type="button" key={item.name} className="panel studio-overview-task" onClick={item.action}>
        <span className="studio-overview-icon"><Icon name={item.icon} size={17} /></span>
        <span className="studio-overview-task-copy"><span>{item.name}</span>
          <strong>{item.value?.toLocaleString() ?? (waiting.mode === 'loading' ? 'Loading…' : 'Not available')}</strong></span>
        <Icon name="arrowRight" size={15} />
      </button>)}
    </div>
  </section>;
}
