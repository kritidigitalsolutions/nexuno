import './Reporting.css';
import { useCallback, useState } from 'react';
import { useBackendRecords } from 'features/management/components/BackendAccess';
import Icon from 'shared/ui/Icon';
import AnalyticsDashboard from './AnalyticsDashboard';
import { OverviewQueue } from './OverviewWorkspace';
import { Metrics, Performance, PeriodPicker, Pipeline, ReportState } from './ReportingWidgets';
import { loadReport } from './reportingRepository';

export default function ReportingPage({ page, titles, onUpload, onBrowse, onNavigate, children }) {
  const [period, setPeriod] = useState('Month');
  const load = useCallback(signal => loadReport(period, signal), [period]);
  const report = useBackendRecords(load, null);

  if (page === 'Analytics') return <AnalyticsDashboard period={period} setPeriod={setPeriod} titles={titles} report={report} />;
  return <>
    <div className="page-heading studio-overview-heading">
      <div><h1>Overview</h1></div>
      <div className="heading-actions">
        <PeriodPicker period={period} setPeriod={setPeriod} />
        <button className="button primary" onClick={onUpload}><Icon name="plus" /> Upload content</button>
      </div>
    </div>
    {report.ready && <Metrics titles={titles} report={report.data} />}
    <OverviewQueue titles={titles} onBrowse={onBrowse} onNavigate={onNavigate} />
    <div className="studio-overview-section studio-overview-performance">
      <div className="overview-grid">
        {report.ready ? <Performance report={report.data} period={period} /> : <ReportState report={report} />}
        <Pipeline titles={titles} onFilter={onBrowse} />
      </div>
    </div>
    {children}
  </>;
}
