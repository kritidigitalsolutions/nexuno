import Select from 'shared/ui/Select';
import { useEffect, useId, useState } from 'react';
import Icon from 'shared/ui/Icon';
import { checkFile, externalUrl, mediaRules } from '../media/mediaRules';
import { AssetImage } from './AssetPreview';
import { catalogFromBackend } from '../catalogRepository';

const sourceOptions = [['local', 'Upload file', 'plus'], ['cdn', 'Use link', 'arrowRight']];

export function AssetField({ label, detail, category, value, onChange, compact = false, requiredForRelease = false }) {
  const id = useId();
  const [mode, setMode] = useState(value?.kind === 'url' ? 'cdn' : 'local');
  const [link, setLink] = useState(value?.url || '');
  const [format, setFormat] = useState(value?.format || 'auto');
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (value?.url) setLink(value.url);
    if (value?.format) setFormat(value.format);
  }, [value?.url, value?.format]);

  function choose(file) {
    if (!file) return;
    const issue = checkFile(file, category);
    setError(issue);
    if (issue) return;
    onChange({ kind: 'local', id: crypto.randomUUID(), name: file.name, size: file.size, file });
  }

  function linkAsset() {
    const url = externalUrl(link);
    if (!url) { setError('Enter a direct HTTPS file or stream URL.'); return; }
    setError('');
    onChange({ kind: 'url', url, ...(category === 'video' && { format }) });
  }

  function remove() {
    onChange(null);
    setLink('');
    setError('');
  }

  return <section className={'asset-field' + (compact ? ' compact-asset' : '')} aria-labelledby={id + '-label'}>
    <div className="asset-heading">
      <div><div className="asset-title">
        <h3 id={id + '-label'}>{label}</h3>
        <span className={'asset-need' + (requiredForRelease ? ' required' : '')}>{requiredForRelease ? 'Required for release' : 'Optional'}</span>
      </div><p>{detail}</p></div>
      {value && <button className="text-button" type="button" onClick={remove}>Remove<span className="sr-only"> {label}</span></button>}
    </div>
    {category === 'image' && value && <AssetImage asset={value} alt={'Current ' + label} className="asset-image" />}
    {value && <div className="asset-attached" role="status">
      <span>{value.kind === 'local' ? 'File attached' : 'Link attached'}</span><span title={value.name || value.url}>{value.name || value.url}</span>
    </div>}
    <div className="source-tabs" role="group" aria-label={label + ' source'}>
      {sourceOptions.map(([key, text, icon]) => <button key={key} type="button" className="choice-button" aria-pressed={mode === key}
        onClick={() => { setMode(key); setDragging(false); setError(''); }}><Icon name={icon} size={13} />{text}</button>)}
    </div>
    {mode === 'cdn' ? <>
      <div className="link-asset">
        <label className="upload-control"><span>{label} URL</span>
          <input type="text" inputMode="url" spellCheck="false" placeholder="https://example.com/media" value={link} aria-invalid={Boolean(error)}
            onChange={event => { setLink(event.target.value); setError(''); }}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); linkAsset(); } }} />
        </label>
        {category === 'video' && <label className="upload-control"><span>Format</span><Select value={format} onChange={event => setFormat(event.target.value)}>
          <option value="auto">Auto detect</option><option value="file">MP4 / WebM</option><option value="hls">HLS stream</option>
        </Select></label>}
        <button className="button secondary" type="button" onClick={linkAsset}>Attach link</button>
      </div>
    </> : <>
      <label className={'dropzone' + (dragging ? ' dragging' : '')} htmlFor={id + '-file'}
        onDragOver={event => { event.preventDefault(); if (!event.currentTarget.closest('fieldset')?.disabled) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => { event.preventDefault(); setDragging(false); if (!event.currentTarget.closest('fieldset')?.disabled) choose(event.dataTransfer.files[0]); }}>
        <strong>{value ? 'Choose a replacement or drop it here' : 'Choose a file or drop it here'}</strong>
        <small>{mediaRules[category].hint}</small>
        <input id={id + '-file'} aria-label={label + ' file'} type="file" accept={mediaRules[category].accept} aria-invalid={Boolean(error)}
          onChange={event => { choose(event.target.files[0]); event.target.value = ''; }} />
      </label>
      <p className="asset-help">{catalogFromBackend ? 'Files are uploaded to the backend when you save the title.' : 'Files are stored in this browser when you save.'}</p>
    </>}
    {error && <p className="upload-error" role="alert">{error}</p>}
  </section>;
}
