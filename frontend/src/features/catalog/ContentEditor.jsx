import { useEffect, useRef, useState } from 'react';
import { AssetField } from './components/AssetField';
import { MediaPreview } from './components/AssetPreview';
import { isDemo } from 'shared/api/client';
import { initialContent, languages, statuses, types, validateContent } from './catalogModel';
import { demoContent } from './data/contentFixtures';
import './ContentEditor.css';

const sections = ['Details', 'Video & audio', 'Artwork', 'Distribution'];
const assetSpecs = {
  main: ['Main video', 'Feature or short-form video shown to viewers.', 'video'],
  trailer: ['Trailer', 'Promotional video attached to the title.', 'video'],
  preview: ['Preview clip', 'Optional short playback sample.', 'video'],
  poster: ['Poster', 'Portrait artwork · recommended 2:3, 1000 × 1500.', 'image'],
  banner: ['Hero banner', 'Wide artwork · recommended 16:9, 1920 × 1080.', 'image'],
  thumbnail: ['Thumbnail', 'Catalog and player artwork · recommended 16:9, 1280 × 720.', 'image'],
  logo: ['Title logo', 'Optional transparent PNG or WebP.', 'image'],
};
const captionLanguages = { en: 'English', hi: 'Hindi', bn: 'Bengali', mr: 'Marathi', ta: 'Tamil', te: 'Telugu', ml: 'Malayalam', kn: 'Kannada', gu: 'Gujarati', pa: 'Punjabi', ur: 'Urdu', es: 'Spanish', fr: 'French', ar: 'Arabic' };

function Field({ label, value, onChange, options, type = 'text', wide, hint, ...props }) {
  return <label className={`upload-control${wide ? ' wide-field' : ''}`}>
    <span>{label}</span>
    {options ? <select value={value} onChange={event => onChange(event.target.value)} {...props}>
      {options.map(option => {
        const [key, text] = Array.isArray(option) ? option : [option, option];
        return <option key={key} value={key}>{text}</option>;
      })}
    </select> : type === 'textarea' ? <textarea value={value} onChange={event => onChange(event.target.value)} rows={4} {...props} />
      : <input type={type} value={value} onChange={event => onChange(event.target.value)} {...props} />}
    {hint && <small>{hint}</small>}
  </label>;
}

function localDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
}

function ContentEditor({ title, initialSection = sections[0], onSave, onClose, editorState, categories }) {
  const [content, setContent] = useState(() => initialContent({ ...title, publishAt: localDateTime(title?.publishAt) }));
  const [section, setSection] = useState(initialSection);
  const [preview, setPreview] = useState('');
  const [version, setVersion] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [dirty, setDirty] = useState(false);
  const [transfers, setTransfers] = useState(0);
  const [saving, setSaving] = useState(false);
  const errorNotice = useRef(null);
  const heading = useRef(null);

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    editorState.current = { dirty, busy: saving || transfers > 0 };
  }, [dirty, editorState, saving, transfers]);
  useEffect(() => {
    if (feedback) errorNotice.current?.focus();
  }, [feedback]);

  useEffect(() => {
    if (!dirty) return undefined;
    const preventDiscard = event => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', preventDiscard);
    return () => window.removeEventListener('beforeunload', preventDiscard);
  }, [dirty]);

  function update(recipe) {
    setDirty(true);
    setFeedback('');
    setContent(recipe);
  }

  const field = (key, label, props) => <Field label={label} value={content[key]} onChange={value => update(current => ({ ...current, [key]: value }))} {...props} />;
  const setAsset = (slot, value) => update(current => ({ ...current, assets: { ...current.assets, [slot]: value } }));
  const transferCount = delta => setTransfers(count => count + delta);
  const asset = slot => {
    const [label, detail, category] = assetSpecs[slot];
    return <AssetField key={`${version}:${slot}`} label={label} detail={detail} category={category} value={content.assets[slot]}
      onChange={value => setAsset(slot, value)} onTransfer={transferCount} />;
  };

  function updateItem(key, id, fieldName, value) {
    update(current => ({ ...current, [key]: current[key].map(item => item.id === id ? { ...item, [fieldName]: value } : item) }));
  }

  function removeItem(key, id) {
    update(current => ({ ...current, [key]: current[key].filter(item => item.id !== id) }));
  }

  function addEpisode() {
    const numbers = content.episodes.filter(episode => Number(episode.season) === 1).map(episode => Number(episode.number) || 0);
    update(current => ({ ...current, episodes: [...current.episodes, { id: crypto.randomUUID(), season: 1, number: Math.max(0, ...numbers) + 1, name: '', runtime: '', synopsis: '' }] }));
  }

  function loadDemo() {
    if (dirty && !window.confirm('Replace the unsaved fields with demo content?')) return;
    setContent(demoContent());
    setVersion(value => value + 1);
    setPreview('');
    setSection('Video & audio');
    setFeedback('');
    setDirty(true);
  }

  function requestClose() {
    if (!dirty || window.confirm('Leave the editor and discard unsaved changes?')) onClose();
  }

  async function save(status) {
    if (saving || transfers) return;
    const issue = validateContent(content, status);
    if (issue) {
      setSection(issue[0]);
      if (feedback === issue[1]) errorNotice.current?.focus();
      setFeedback(issue[1]);
      return;
    }
    setSaving(true);
    setFeedback('');
    try {
      const scheduled = new Date(content.publishAt);
      await onSave({
        ...content, status, name: content.name.trim(), genre: content.genre.trim(), synopsis: content.synopsis.trim(),
        publishAt: Number.isFinite(scheduled.getTime()) ? scheduled.toISOString() : '',
        id: title?.id || crypto.randomUUID(), date: new Date().toISOString().slice(0, 10),
      });
    } catch (error) {
      setFeedback(error.code === 'CONTENT_CONFLICT' || !isDemo ? error.message : 'The title could not be saved. Check available browser storage and try again.');
      setSaving(false);
    }
  }

  const previewChoices = [
    ...(content.type === 'Series'
      ? content.episodes.map(episode => [episode.id, `S${episode.season} E${episode.number} · ${episode.name || 'Untitled episode'}`, episode.video])
      : [['main', 'Main video', content.assets.main]]),
    ['trailer', 'Trailer', content.assets.trailer], ['preview', 'Preview clip', content.assets.preview],
  ];
  const selected = previewChoices.find(([id]) => id === preview) || previewChoices.find(([, , item]) => item) || previewChoices[0];
  const assetCount = Object.values(content.assets).filter(Boolean).length;
  return <>
    <div className="page-heading editor-heading">
      <div>
        <button className="text-button back-to-catalog" type="button" onClick={requestClose} disabled={saving || transfers > 0}>Content Library</button>
        <h1 ref={heading} tabIndex={-1}>{title ? 'Edit title' : 'Upload content'}</h1>
        <p>{title ? title.name : 'Add a title, attach media, and prepare it for release.'}</p>
      </div>
      <div className="heading-actions">
        {isDemo && !title && <button className="button secondary" type="button" onClick={loadDemo} disabled={saving || transfers > 0}>Load demo title</button>}
        <button className="button primary" type="button" onClick={() => save('Draft')} disabled={saving || transfers > 0}>{saving ? 'Saving…' : 'Save draft'}</button>
      </div>
    </div>
    {feedback && <p className="editor-feedback" role="alert" tabIndex={-1} ref={errorNotice}>{feedback}</p>}
    <div className="editor-grid">
      <div className="panel editor-main">
        <nav className="editor-sections" aria-label="Upload sections">
          {sections.map(name => <button key={name} type="button" aria-current={section === name ? 'step' : undefined}
            disabled={saving || transfers > 0} onClick={() => { setSection(name); setFeedback(''); }}>{name}</button>)}
        </nav>
        <section className="editor-pane" aria-label={section}>
          <h2>{section}</h2>
          {section === 'Details' && <>
            <p className="editor-intro">A display title is enough for a draft. Complete the title details before release.</p>
            <div className="upload-fields">
              {field('name', 'Display title', { maxLength: 120 })}
              {field('originalTitle', 'Original title', { maxLength: 120 })}
              {field('type', 'Content type', { options: types })}
              {field('genre', 'Genre', { placeholder: 'Drama, Thriller…', maxLength: 100 })}
              {field('categoryId', 'Browse category', { options: [['', 'Uncategorized'], ...categories
                .filter(category => category.state === 'Visible' || category.id === content.categoryId)
                .sort((first, second) => first.order - second.order)
                .map(category => [category.id, category.state === 'Hidden' ? `${category.name} (hidden)` : category.name])] })}
              {field('language', 'Primary language', { options: languages })}
              {field('rating', 'Age rating', { options: [['', 'Choose a rating'], 'U', 'U/A 7+', 'U/A 13+', 'U/A 16+', 'A'] })}
              {field('releaseDate', 'Original release date', { type: 'date' })}
              {content.type !== 'Series' && field('runtime', 'Runtime (minutes)', { type: 'number', min: 1, max: 10000, step: 1 })}
              {field('synopsis', 'Synopsis', { type: 'textarea', wide: true, maxLength: 2000 })}
              {field('director', 'Director', { maxLength: 180 })}
              {field('producer', 'Producer / Studio', { maxLength: 180 })}
              {field('cast', 'Cast', { wide: true, placeholder: 'Separate names with commas', maxLength: 500 })}
              {field('tags', 'Catalog tags', { wide: true, placeholder: 'Separate tags with commas', maxLength: 300 })}
            </div>
          </>}
          {section === 'Video & audio' && <>
            <p className="editor-intro">Attach full-length media, trailer and preview clips. CDN videos can use MP4, WebM, or HLS.</p>
            {content.type === 'Series' ? <div className="episode-section">
              <div className="section-header"><h3>Episodes</h3><button className="button secondary" type="button" onClick={addEpisode} disabled={transfers > 0}>Add episode</button></div>
              {content.episodes.map(episode => {
                const change = (key, value) => updateItem('episodes', episode.id, key, value);
                return <section className="episode" key={episode.id} aria-label={`Season ${episode.season}, episode ${episode.number}`}>
                  <div className="section-header"><h4>Season {episode.season} · Episode {episode.number}</h4>
                    <button className="text-button" disabled={transfers > 0} type="button" onClick={() => removeItem('episodes', episode.id)}>Remove episode</button></div>
                  <div className="upload-fields">
                    <Field label="Season number" type="number" min="1" value={episode.season} onChange={value => change('season', value)} />
                    <Field label="Episode number" type="number" min="1" value={episode.number} onChange={value => change('number', value)} />
                    <Field label="Episode title" maxLength={120} value={episode.name} onChange={value => change('name', value)} />
                    <Field label="Episode runtime (minutes)" type="number" min="1" value={episode.runtime} onChange={value => change('runtime', value)} />
                    <Field label="Episode synopsis" type="textarea" wide maxLength={2000} value={episode.synopsis} onChange={value => change('synopsis', value)} />
                  </div>
                  <AssetField label="Episode video" detail="Full-length playback for this episode." category="video"
                    value={episode.video} onChange={value => change('video', value)} onTransfer={transferCount} compact />
                  <AssetField label="Episode thumbnail" detail="Optional landscape artwork for the episode." category="image"
                    value={episode.thumbnail} onChange={value => change('thumbnail', value)} onTransfer={transferCount} compact />
                </section>;
              })}
            </div> : asset('main')}
            {asset('trailer')}
            {asset('preview')}
            <div className="captions-section">
              <div className="section-header"><h3>Subtitle tracks</h3><button className="button secondary" type="button" disabled={transfers > 0}
                onClick={() => update(current => ({ ...current, subtitles: [...current.subtitles, { id: crypto.randomUUID(), language: 'en', label: '' }] }))}>Add subtitles</button></div>
              <p className="asset-help">Title-level WebVTT tracks are available in the preview player.</p>
              {content.subtitles.map(track => <section className="episode" key={track.id} aria-label="Subtitle track">
                <div className="upload-fields">
                  <Field label="Subtitle language" options={Object.entries(captionLanguages)} value={track.language} onChange={value => updateItem('subtitles', track.id, 'language', value)} />
                  <Field label="Track label" value={track.label} placeholder={captionLanguages[track.language]} maxLength={60} onChange={value => updateItem('subtitles', track.id, 'label', value)} />
                </div>
                <AssetField label="Subtitle file" detail="WebVTT captions for the player." category="captions" value={track.file}
                  onChange={value => updateItem('subtitles', track.id, 'file', value)} onTransfer={transferCount} compact />
                <button className="text-button" disabled={transfers > 0} type="button" onClick={() => removeItem('subtitles', track.id)}>Remove track</button>
              </section>)}
            </div>
          </>}
          {section === 'Artwork' && <>
            <p className="editor-intro">Add a poster, banner, and thumbnail for release. Each image can use a CDN link, local file, or cloud upload.</p>
            {['poster', 'banner', 'thumbnail', 'logo'].map(asset)}
          </>}
          {section === 'Distribution' && <>
            <p className="editor-intro">Set access, availability, and status for this catalog record.</p>
            <div className="upload-fields">
              {field('status', 'Publishing status', { options: statuses })}
              {field('access', 'Access tier', { options: ['Subscription', 'Free', 'Rental'] })}
              {field('territories', 'Territories', { wide: true, maxLength: 300, placeholder: 'Worldwide or country codes such as IN, GB', hint: 'Leave blank for worldwide availability.' })}
              {content.status === 'Scheduled' && field('publishAt', 'Scheduled date and time', { type: 'datetime-local', wide: true, hint: 'Uses this device’s local time zone.' })}
              <label className="upload-check wide-field"><input type="checkbox" checked={content.featured} onChange={event => update(current => ({ ...current, featured: event.target.checked }))} /> Feature in the catalog</label>
            </div>
            {isDemo && <p className="editor-note">Publishing status, access rules, and scheduling are stored as demo catalog metadata.</p>}
          </>}
          <div className="editor-actions">
            <button className="button secondary" type="button" onClick={requestClose} disabled={saving || transfers > 0}>Cancel</button>
            {section === 'Distribution' ?
              <button className="button primary" type="button" disabled={saving || transfers > 0} onClick={() => save(content.status)}>
                {saving ? 'Saving…' : content.status === 'Published' ? 'Publish title' : content.status === 'Scheduled' ? 'Schedule title' : 'Save title'}
              </button> :
              <button className="button primary" type="button" disabled={saving || transfers > 0} onClick={() => setSection(sections[sections.indexOf(section) + 1])}>
                Continue to {sections[sections.indexOf(section) + 1].toLowerCase()}
              </button>}
          </div>
        </section>
      </div>
      <aside className="panel editor-preview" aria-label="Playback preview">
        <div className="section-header"><div><h2>Playback preview</h2><p>Check the attached video before saving.</p></div></div>
        <label className="upload-control"><span>Preview source</span>
          <select value={selected[0]} onChange={event => setPreview(event.target.value)}>{previewChoices.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        </label>
        <MediaPreview asset={selected[2]} tracks={content.subtitles} title={`${selected[1]} player`} />
        <div className="preview-summary"><span>Attached title assets</span><strong>{assetCount}</strong></div>
        {content.type === 'Series' && <div className="preview-summary"><span>Episodes</span><strong>{content.episodes.length}</strong></div>}
      </aside>
    </div>
  </>;
}

export default ContentEditor;
