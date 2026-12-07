import './Reporting.css';
import { useEffect, useState } from 'react';
import { isDemo } from 'shared/api/client';
import Icon from 'shared/ui/Icon';
import { getDemoReport, loadReport } from './reportingRepository';
import { Metrics, Performance, PeriodPicker, Pipeline } from './ReportingWidgets';
import AnalyticsDashboard from './AnalyticsDashboard';
import { OverviewQueue } from './OverviewWorkspace';


export default function ReportingPage({ page, period, setPeriod, titles, onUpload, onBrowse, onNavigate, data, children }) {
  const [resource, setResource] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (isDemo) return undefined;
    const controller = new AbortController();
    const query = loadReport(period, controller.signal);
    query.then(data => {
      if (controller.signal.aborted) return;
      const valid = Array.isArray(data?.labels) && Array.isArray(data?.values) && data.labels.length === data.values.length;
      if (!valid) throw new Error('The backend returned an unexpected reporting response.');
      setResource({ period, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResource({ period, error });
    });
    return () => controller.abort();
  }, [period, revision]);

  const report = isDemo ? getDemoReport(period) : resource?.period === period ? resource.data : null;
  const error = resource?.period === period && resource.error;
  function retryReport() { setResource(null); setRevision(value => value + 1); }
  if (page === 'Analytics') return <>
    <AnalyticsDashboard period={period} setPeriod={setPeriod} titles={titles}
      report={report} data={data} demo={isDemo} error={error} onRetry={retryReport} />
    {children}
  </>;
  return <>
    <div className={page === 'Overview' ? 'page-heading studio-overview-heading' : 'page-heading'}>
      <div>
        <h1>{page}</h1>
      </div><div className="heading-actions">
      <PeriodPicker period={period} setPeriod={setPeriod} />
      {page === 'Overview' && <button className="button primary" onClick={onUpload}><Icon name="plus" /> Upload content</button>}
    </div></div>
    {error ? <div className="editor-feedback" role="alert">{error.message} <button className="button secondary" onClick={retryReport}>Retry</button></div>
      : !report && <p className="panel empty" role="status">Loading report…</p>}
    {page === 'Overview' && <>
      {report && <Metrics titles={titles} report={report} />}
      <OverviewQueue titles={titles} data={data} onBrowse={onBrowse} onNavigate={onNavigate} />
      <div className="studio-overview-section studio-overview-performance">
        <div className="overview-grid">
          {report ? <Performance report={report} period={period} /> : <div className="panel empty">Viewing activity is not available for this view yet.</div>}
          <Pipeline titles={titles} onFilter={onBrowse} />
        </div>
      </div>
    </>}

    {children}
  </>;
}
