import { useState } from 'react';
import { Badge, StatusBadge } from 'shared/ui/Badge';
import DetailsDrawer, { Details, DetailsImage, DetailsState, DetailsText, RecordList } from 'shared/ui/DetailsDrawer';
import { dateLabel, dateTimeLabel } from 'shared/lib/formatters';
import useRecord from 'shared/lib/useRecord';
import { loadTitle } from '../catalogRepository';
import TitlePlayer, { titleVideos } from './TitlePlayer';

const minutes = value => value ? `${value} min` : '';
const count = value => Number(value || 0).toLocaleString('en-IN');
const languageNames = new Intl.DisplayNames(['en'], { type: 'language' });
function languageName(code) {
  try { return languageNames.of(code); } catch { return code; }
}

function Overview({ title, category, record, error, onRetry }) {
  const series = title.type === 'Series';
  const seasons = new Set((title.episodes || []).map(episode => Number(episode.season))).size;
  return <>
    <div className="drawer-summary">
      <DetailsImage url={title.assets?.poster?.url} alt={title.name + ' poster'} icon="film" shape="poster" />
      <div><strong>{title.name}</strong>
        <div className="drawer-badges"><StatusBadge status={title.status} />{title.access && <Badge>{title.access}</Badge>}{title.featured && <Badge>Featured</Badge>}</div>
        <p>{[title.type, title.genre, title.language, title.rating].filter(Boolean).join(' · ')}</p>
        {title.status === 'Scheduled' && title.publishAt && <p>Goes live on {dateTimeLabel(title.publishAt)}.</p>}
      </div>
    </div>
    <DetailsText title="Synopsis" text={title.synopsis} />
    <Details title="Title information" fields={[
      ['Original title', title.originalTitle],
      ['Browse category', category || 'Uncategorized'],
      ['Release date', title.releaseDate ? dateLabel(title.releaseDate) : ''],
      ['Age rating', title.rating],
      series ? ['Episodes', `${title.episodes?.length || 0} in ${seasons} ${seasons === 1 ? 'season' : 'seasons'}`] : ['Runtime', minutes(title.runtime)],
      ['App priority', title.priority ? '#' + title.priority : 'None'],
      ['Tags', title.tags],
      ['Available in', title.territories || 'Everywhere'],
      ['Added', dateTimeLabel(title.createdAt)],
      ['Last changed', dateTimeLabel(title.updatedAt)],
    ]} />
    <Details title="Cast and crew" fields={[['Cast', title.cast], ['Director', title.director], ['Producer / Studio', title.producer]]} />
    {record ? <Details title="In the app" fields={[
      ['Views', count(record.views)], ['Viewers who started it', count(record.stats?.viewers)],
      ['Watched to the end', count(record.stats?.completed)], ['Hours watched', count(record.stats?.watchHours)],
      ['In My List of', `${count(record.stats?.watchlists)} ${record.stats?.watchlists === 1 ? 'profile' : 'profiles'}`],
    ]} /> : <DetailsState label="audience totals" error={error} onRetry={onRetry} />}
  </>;
}

function Media({ title }) {
  const videos = titleVideos(title);
  return <>
    <section aria-label="Videos">
      <h3>Videos</h3>
      {videos.length ? <div className="drawer-player"><TitlePlayer title={title} /></div> : <p className="drawer-empty">No video attached yet.</p>}
    </section>
    <section aria-label="Artwork">
      <h3>Artwork</h3>
      <div className="title-artwork">
        <figure><DetailsImage url={title.assets?.poster?.url} alt={title.name + ' poster artwork'} shape="poster" /><figcaption>Poster</figcaption></figure>
        <figure><DetailsImage url={title.assets?.thumbnail?.url} alt={title.name + ' thumbnail artwork'} /><figcaption>Thumbnail</figcaption></figure>
      </div>
    </section>
    <RecordList title="Subtitles" icon="document" empty="No subtitles added."
      records={(title.subtitles || []).map(track => ({
        id: track.id, name: track.label || languageName(track.language),
        lines: [track.label ? languageName(track.language) : '', track.file ? 'WebVTT file attached' : 'No file attached'],
      }))} />
    <Details title="File addresses" fields={[...videos, ['poster', 'Poster', title.assets?.poster], ['thumbnail', 'Thumbnail', title.assets?.thumbnail]]
      .map(([, label, asset]) => [label, asset?.url ? <a className="inline-link" href={asset.url} target="_blank" rel="noreferrer">{asset.url}</a> : ''])} />
  </>;
}

const Episodes = ({ title }) => <RecordList title="Episodes" icon="play" empty="No episodes yet."
  records={[...(title.episodes || [])].sort((a, b) => a.season - b.season || a.number - b.number).map(episode => ({
    id: episode.id, name: `S${episode.season} E${episode.number} · ${episode.name || 'Untitled episode'}`, image: episode.thumbnail?.url || '',
    lines: [minutes(episode.runtime), episode.synopsis], badge: episode.video ? undefined : <Badge>No video</Badge>,
  }))} />;

/** Everything the backend knows about a title. */
export default function TitleDetails({ title, category, onEdit, onClose }) {
  const [tab, setTab] = useState('overview');
  const { record, error, retry } = useRecord(loadTitle, title.id);
  const tabs = [['overview', 'Overview', 'document'], ['media', 'Videos and artwork', 'image', 'Media'],
    ...(title.type === 'Series' ? [['episodes', 'Episodes', 'layers']] : [])];
  return <DetailsDrawer title={title.name} description={[title.type, title.genre].filter(Boolean).join(' · ')} tabs={tabs} tab={tab} onTab={setTab} onClose={onClose}
    actions={<button type="button" className="button primary" onClick={onEdit}>Edit title</button>}>
    {tab === 'overview' && <Overview title={title} category={category} record={record} error={error} onRetry={retry} />}
    {tab === 'media' && <Media title={title} />}
    {tab === 'episodes' && <Episodes title={title} />}
  </DetailsDrawer>;
}
