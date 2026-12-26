import { useState } from 'react';
import { MediaPreview } from './AssetPreview';

/** Every video of a title as [id, label, asset]: the episodes of a series, or the main video, then the trailer. */
export function titleVideos(title) {
  const episodes = title.type === 'Series' ? title.episodes || [] : [];
  return [
    ...episodes.map(episode => [episode.id, `S${episode.season} E${episode.number} · ${episode.name || 'Episode'}`, episode.video]),
    ['main', 'Main video', title.assets?.main],
    ['trailer', 'Trailer', title.assets?.trailer],
  ].filter(([, , asset]) => asset);
}

/** Plays the videos of a title, with a choice when there are several. */
export default function TitlePlayer({ title }) {
  const [source, setSource] = useState('');
  const videos = titleVideos(title);
  const active = videos.find(([id]) => id === source) || videos[0];
  return <>
    {videos.length > 1 && <div className="preview-tabs" role="group" aria-label="Video sources">
      {videos.map(([id, label]) => <button key={id} type="button" className="choice-button" aria-pressed={active[0] === id} onClick={() => setSource(id)}>{label}</button>)}
    </div>}
    <MediaPreview asset={active?.[2]} tracks={title.subtitles || []} title={`${title.name} preview`} />
  </>;
}
