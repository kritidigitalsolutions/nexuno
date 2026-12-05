import './Reporting.css';
import { useEffect, useState } from 'react';
import { isDemo } from 'shared/api/client';
import Icon from 'shared/ui/Icon';
import { getDemoAudience, getDemoReport, loadAudience, loadReport } from './reportingRepository';
import { Metrics, Performance, PeriodPicker, Pipeline } from './ReportingWidgets';

export const reportingDescriptions = {
  Overview: 'Manage your streaming catalog and track how it’s performing.',
  Audience: 'See who is watching and which languages they prefer.',
  Analytics: 'Track viewing activity and subscription performance.',
};

export default function ReportingPage({ page, period, setPeriod, titles, onUpload, onBrowse, children }) {
  const [resource, setResource] = useState(null);
  const [revision, setRevision] = useState(0);
  const key = page === 'Audience' ? page : period;

  useEffect(() => {
    if (isDemo) return undefined;
    const controller = new AbortController();
    const query = page === 'Audience' ? loadAudience(controller.signal) : loadReport(period, controller.signal);
    query.then(data => {
      if (controller.signal.aborted) return;
      const valid = page === 'Audience' ? Array.isArray(data) :
        Array.isArray(data?.labels) && Array.isArray(data?.values) && data.labels.length === data.values.length;
      if (!valid) throw new Error('The backend returned an unexpected reporting response.');
      setResource({ key, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResource({ key, error });
    });
    return () => controller.abort();
  }, [key, page, period, revision]);

  const audience = isDemo ? getDemoAudience() : resource?.key === key ? resource.data : null;
  const report = isDemo ? getDemoReport(period) : resource?.key === key ? resource.data : null;
  const error = resource?.key === key && resource.error;

  return <>
    <div className="page-heading"><div><h1>{page}</h1><p>{reportingDescriptions[page]}</p></div><div className="heading-actions">
      {page !== 'Audience' && <PeriodPicker period={period} setPeriod={setPeriod} />}
      {page === 'Overview' && <button className="button primary" onClick={onUpload}><Icon name="plus" /> Upload content</button>}
    </div></div>
    {page === 'Overview' && <section className="hero" aria-labelledby="hero-heading">
      <div><div className="hero-kicker"><Icon name="play" size={13} /> BHIYU UNIVERSUM</div><h2 id="hero-heading">Content<br />Studio</h2>
        <button className="button hero-button" onClick={() => onBrowse()}><Icon name="film" size={17} /> Browse catalog</button></div>
    </section>}
    {error ? <div className="editor-feedback" role="alert">{error.message} <button className="button secondary" onClick={() => { setResource(null); setRevision(value => value + 1); }}>Retry</button></div>
      : !(page === 'Audience' ? audience : report) && <p className="panel empty" role="status">Loading report…</p>}
    {page === 'Overview' && report && <>
      <Metrics titles={titles} report={report} />
      <div className="overview-grid"><Performance report={report} period={period} /><Pipeline titles={titles} onFilter={onBrowse} /></div>
    </>}
    {page === 'Analytics' && report && <><Metrics titles={titles} report={report} /><Performance report={report} period={period} /></>}
    {page === 'Audience' && audience && <section className="panel audience"><div className="section-header">
      <div><h2>Viewing by language</h2><p>Share of watch hours {isDemo ? 'in the demo audience' : 'by language'}</p></div><span className="metric-icon"><Icon name="people" /></span></div>
      {audience.map(([language, percent]) => <div className="audience-row" key={language}><span>{language}</span><progress aria-label={language} value={percent} max="100" /><strong>{percent}%</strong></div>)}
    </section>}
    {children}
  </>;
}
