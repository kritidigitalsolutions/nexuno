import { useEffect, useRef, useState } from 'react';
import Icon from 'shared/ui/Icon';

import { AssetField } from './components/AssetField';
import { MediaPreview } from './components/AssetPreview';
import { isDemo } from 'shared/api/client';
import { initialContent, languages, releaseIssues, statuses, types, validateContent } from './catalogModel';
import './ContentEditor.css';

const sections = ['Details', 'Video & audio', 'Artwork', 'Distribution'];
const requiredAssets = new Set(['main', 'poster', 'thumbnail']);
const assetSpecs = {
  main: ['Main video', 'Feature or short-form video shown to viewers.', 'video'],
  trailer: ['Trailer', 'Promotional video attached to the title.', 'video'],
  poster: ['Poster', 'Portrait artwork · recommended 2:3, 1000 × 1500.', 'image'],
  thumbnail: ['Thumbnail', 'Catalog and player artwork · recommended 16:9, 1280 × 720.', 'image'],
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
  const [feedback, setFeedback] = useState('');
  const [dirty, setDirty] = useState(false);

  const [saving, setSaving] = useState(false);
  const errorNotice = useRef(null);
  const heading = useRef(null);
  const sectionHeading = useRef(null);
  const focusStep = useRef(false);
  const savingRef = useRef(false);

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (focusStep.current && sectionHeading.current) {
      focusStep.current = false;
      sectionHeading.current.focus();
    }
  }, [section]);
  useEffect(() => {
    editorState.current = { dirty, busy: saving };
  }, [dirty, editorState, saving]);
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

  function goTo(name) {
    if (name === section) return;
    focusStep.current = true;
    setSection(name);
    setFeedback('');
  }

  function update(recipe) {
    setDirty(true);
    setFeedback('');
    setContent(recipe);
  }

  const field = (key, label, props) => <Field label={label} value={content[key]} onChange={value => update(current => ({ ...current, [key]: value }))} {...props} />;
  const setAsset = (slot, value) => update(current => ({ ...current, assets: { ...current.assets, [slot]: value } }));

  const asset = slot => {
    const [label, detail, category] = assetSpecs[slot];
    return <AssetField key={slot} label={label} detail={detail} category={category} value={content.assets[slot]} requiredForRelease={requiredAssets.has(slot)}
      onChange={value => setAsset(slot, value)} />;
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

  function requestClose() {
    if (!dirty || window.confirm('Leave the editor and discard unsaved changes?')) onClose();
  }

  async function save(status) {
    if (savingRef.current) return;
    const issue = validateContent(content, status);
    if (issue) {
      setSection(issue[0]);
      if (feedback === issue[1]) errorNotice.current?.focus();
      setFeedback(issue[1]);
      return;
    }
    savingRef.current = true;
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
      savingRef.current = false;
      setSaving(false);
    }
  }

  const previewChoices = [
    ...(content.type === 'Series'
      ? content.episodes.map(episode => [episode.id, `S${episode.season} E${episode.number} · ${episode.name || 'Untitled episode'}`, episode.video])
      : [['main', 'Main video', content.assets.main]]),
    ['trailer', 'Trailer', content.assets.trailer],
  ];
  const selected = previewChoices.find(([id]) => id === preview) || previewChoices.find(([, , item]) => item) || previewChoices[0];
  const assetCount = Object.keys(assetSpecs).filter(slot => content.assets[slot]).length;
  const issues = releaseIssues(content, content.status === 'Scheduled' ? 'Scheduled' : 'Published');
  const readyCount = sections.filter(name => !issues[name]).length;
  const busy = saving;
  const sectionIndex = sections.indexOf(section);

  return <>
    <div className="page-heading editor-heading">
      <div>
        <button className="text-button back-to-catalog" type="button" onClick={requestClose} disabled={busy}><Icon name="arrowLeft" size={14} /> Content Library</button>
        <h1 ref={heading} tabIndex={-1}>{title ? 'Edit title' : 'Upload content'}</h1>
        <p>{title ? title.name : 'Add a title, attach media, and prepare it for release.'}</p>
      </div>
      <div className="heading-actions">
        <button className="button primary" type="button" onClick={() => save('Draft')} disabled={saving}>{saving ? 'Saving…' : 'Save draft'}</button>
      </div>
    </div>
    {feedback && <p className="editor-feedback" role="alert" tabIndex={-1} ref={errorNotice}>{feedback}</p>}
    {busy && <div className="editor-busy" role="status"><progress aria-label="Saving title" />
      <span>Saving title… Keep this page open.</span>
    </div>}
    <div className="editor-grid">
      <div className="panel editor-main">
        <nav className="editor-sections" aria-label="Upload sections">
          {sections.map((name, index) => <button key={name} type="button" aria-current={section === name ? 'step' : undefined}
            disabled={busy} onClick={() => goTo(name)}>
            <span className={`step-badge${issues[name] ? '' : ' ready'}`} aria-hidden="true">
              {issues[name] ? index + 1 : <Icon name="check" size={12} />}
            </span>
            {name}
          </button>)}
        </nav>
        <section className="editor-pane" aria-label={section}>
          <h2 ref={sectionHeading} tabIndex={-1}>{section}</h2>
          <fieldset key={section} className="editor-fields" disabled={saving} aria-label={section + ' fields'}>
          {section === 'Details' && <>
            <p className="editor-intro">A display title is enough for a draft. Complete the title details before release.</p>
            <section className="editor-form-group" aria-labelledby="studio-basics">
              <h3 id="studio-basics">Title information</h3>
              <div className="upload-fields">
              {field('name', 'Display title', { maxLength: 120 })}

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
              </div>
            </section>
            <section className="editor-form-group" aria-labelledby="studio-extra">
              <h3 id="studio-extra">Credits and discovery</h3>
              <div className="upload-fields">
                {field('originalTitle', 'Original title', { maxLength: 120 })}
                {field('director', 'Director', { maxLength: 180 })}
              {field('producer', 'Producer / Studio', { maxLength: 180 })}
              {field('cast', 'Cast', { wide: true, placeholder: 'Separate names with commas', maxLength: 500 })}
              {field('tags', 'Catalog tags', { wide: true, placeholder: 'Separate tags with commas', maxLength: 300 })}
              </div>
            </section>
          </>}
          {section === 'Video & audio' && <>
            <p className="editor-intro">Add the main video or episodes first. Trailers and subtitles are optional.</p>
            {content.type === 'Series' ? <div className="episode-section">
              <div className="section-header"><h3>Episodes</h3><button className="button secondary" type="button" onClick={addEpisode} disabled={saving}>Add episode</button></div>
              {content.episodes.map(episode => {
                const change = (key, value) => updateItem('episodes', episode.id, key, value);
                return <section className="episode" key={episode.id} aria-label={`Season ${episode.season}, episode ${episode.number}`}>
                  <div className="section-header"><h4>Season {episode.season} · Episode {episode.number}</h4>
                    <button className="text-button" disabled={saving} type="button" onClick={() => removeItem('episodes', episode.id)}>Remove episode</button></div>
                  <div className="upload-fields">
                    <Field label="Season number" type="number" min="1" value={episode.season} onChange={value => change('season', value)} />
                    <Field label="Episode number" type="number" min="1" value={episode.number} onChange={value => change('number', value)} />
                    <Field label="Episode title" maxLength={120} value={episode.name} onChange={value => change('name', value)} />
                    <Field label="Episode runtime (minutes)" type="number" min="1" value={episode.runtime} onChange={value => change('runtime', value)} />
                    <Field label="Episode synopsis" type="textarea" wide maxLength={2000} value={episode.synopsis} onChange={value => change('synopsis', value)} />
                  </div>
                  <AssetField label="Episode video" detail="Full-length playback for this episode." category="video" requiredForRelease
                    value={episode.video} onChange={value => change('video', value)} compact />
                  <AssetField label="Episode thumbnail" detail="Optional landscape artwork for the episode." category="image"
                    value={episode.thumbnail} onChange={value => change('thumbnail', value)} compact />
                </section>;
              })}
            </div> : asset('main')}
            {asset('trailer')}
            <div className="captions-section">
              <div className="section-header"><h3>Subtitle tracks</h3><button className="button secondary" type="button" disabled={saving}
                onClick={() => update(current => ({ ...current, subtitles: [...current.subtitles, { id: crypto.randomUUID(), language: 'en', label: '' }] }))}>Add subtitles</button></div>
              <p className="asset-help">Title-level WebVTT tracks are available in the preview player.</p>
              {content.subtitles.map(track => <section className="episode" key={track.id} aria-label="Subtitle track">
                <div className="upload-fields">
                  <Field label="Subtitle language" options={Object.entries(captionLanguages)} value={track.language} onChange={value => updateItem('subtitles', track.id, 'language', value)} />
                  <Field label="Track label" value={track.label} placeholder={captionLanguages[track.language]} maxLength={60} onChange={value => updateItem('subtitles', track.id, 'label', value)} />
                </div>
                <AssetField label="Subtitle file" detail="WebVTT captions for the player." category="captions" value={track.file}
                  onChange={value => updateItem('subtitles', track.id, 'file', value)} compact />
                <button className="text-button" disabled={saving} type="button" onClick={() => removeItem('subtitles', track.id)}>Remove track</button>
              </section>)}
            </div>
          </>}
          {section === 'Artwork' && <>
            <p className="editor-intro">Add a poster and thumbnail for release.</p>
            {['poster', 'thumbnail'].map(asset)}
          </>}
          {section === 'Distribution' && <>
            <p className="editor-intro">Set the access tier and publishing status.</p>
            <div className="upload-fields">
              {field('status', 'Publishing status', { options: statuses })}
              {field('access', 'Access tier', { options: ['Subscription', 'Free', 'Rental'] })}
              {content.status === 'Scheduled' && field('publishAt', 'Scheduled date and time', { type: 'datetime-local', wide: true, hint: 'Uses this device’s local time zone.' })}
              <label className="upload-check wide-field"><input type="checkbox" checked={content.featured} onChange={event => update(current => ({ ...current, featured: event.target.checked }))} /> Feature in the catalog</label>
            </div>
            {isDemo && <p className="editor-note">Publishing status, access rules, and scheduling are stored as demo catalog metadata.</p>}
          </>}
          </fieldset>
          <div className="editor-actions">
            <button className="button secondary" type="button" onClick={requestClose} disabled={saving}>Cancel</button>
            <div className="editor-step-buttons">
              {sectionIndex > 0 && <button className="button secondary" type="button" disabled={saving} onClick={() => goTo(sections[sectionIndex - 1])}>
                Back to {sections[sectionIndex - 1].toLowerCase()}
              </button>}
              {section === 'Distribution' ?
                <button className="button primary" type="button" disabled={saving} onClick={() => save(content.status)}>
                  {saving ? 'Saving…' : content.status === 'Published' ? 'Publish title' : content.status === 'Scheduled' ? 'Schedule title' : 'Save title'}
                </button> :
                <button className="button primary" type="button" disabled={saving} onClick={() => goTo(sections[sectionIndex + 1])}>
                  Continue to {sections[sectionIndex + 1].toLowerCase()}
                </button>}
            </div>
          </div>
        </section>
      </div>
      <aside className="editor-sidebar" aria-label="Upload summary">
        <section className="panel editor-release" aria-labelledby="editor-release-title">
          <div className="editor-release-head">
            <h2 id="editor-release-title">Release checklist</h2><span>{readyCount} of {sections.length} ready</span>
          </div>
          <p>A draft only needs a display title.</p>
          <progress aria-label="Release readiness" value={readyCount} max={sections.length} />
          <ul>{sections.map(name => <li key={name}>
            <button type="button" aria-label={'Review ' + name + (issues[name] ? ', needs attention' : ', ready')}
              disabled={busy} onClick={() => goTo(name)}>
              <Icon name={issues[name] ? 'clock' : 'check'} size={14} />
              <span>{name}</span><small>{issues[name] ? 'Needs attention' : 'Ready'}</small>
            </button>
          </li>)}</ul>
        </section>
        {section === 'Video & audio' && <section className="panel editor-preview" aria-label="Playback preview">
          <div className="section-header"><div><h2>Playback preview</h2><p>Check the attached video before saving.</p></div></div>
          <label className="upload-control"><span>Preview source</span>
            <select value={selected[0]} onChange={event => setPreview(event.target.value)}>{previewChoices.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
          </label>
          <MediaPreview asset={selected[2]} tracks={content.subtitles} title={selected[1] + ' player'} />
          <div className="preview-summary"><span>Attached title assets</span><strong>{assetCount}</strong></div>
          {content.type === 'Series' && <div className="preview-summary"><span>Episodes</span><strong>{content.episodes.length}</strong></div>}
        </section>}
      </aside>
    </div>
  </>;
}

export default ContentEditor;
