import { useEffect, useId, useRef, useState } from 'react';
import { checkFile, externalUrl, mediaRules } from '../media/mediaRules';
import { AssetImage } from './AssetPreview';
import { isDemo } from 'shared/api/client';
import { uploadMedia } from '../media/signedUpload';

const sourceOptions = [['cdn', 'CDN URL'], ['local', 'Local device'], ['cloud', 'Cloud upload']];

export function AssetField({ label, detail, category, value, onChange, compact = false, onTransfer }) {
  const id = useId();
  const [mode, setMode] = useState(value?.kind === 'local' ? 'local' : 'cdn');
  const [link, setLink] = useState(value?.url?.startsWith('https://') ? value.url : '');
  const [format, setFormat] = useState(value?.format || 'auto');
  const [cloudFile, setCloudFile] = useState(null);
  const [provider, setProvider] = useState('signed');
  const [uploadUrl, setUploadUrl] = useState('');
  const [readUrl, setReadUrl] = useState('');
  const [contentType, setContentType] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(null);
  const [dragging, setDragging] = useState(false);
  const transfer = useRef(null);

  useEffect(() => () => transfer.current?.abort(), []);

  function choose(file) {
    if (!file || progress !== null) return;
    const issue = checkFile(file, category);
    setError(issue);
    if (issue) return;
    if (mode === 'cloud') {
      setCloudFile(file);
      setContentType(file.type || '');
    } else {
      onChange({ kind: 'local', id: crypto.randomUUID(), name: file.name, size: file.size, file });
    }
  }

  function linkAsset() {
    const url = externalUrl(link);
    if (!url) {
      setError('Enter a direct HTTPS file or stream URL.');
      return;
    }
    setError('');
    onChange({ kind: 'url', url, ...(category === 'video' && { format }) });
  }

  async function sendToCloud() {
    if (transfer.current) return;
    const endpoint = externalUrl(uploadUrl, true);
    const url = externalUrl(readUrl);
    if (!endpoint || !url || !cloudFile) {
      setError('Choose a file and enter both the signed HTTPS upload URL and playback or asset URL.');
      return;
    }
    if (endpoint === url) {
      setError('Use a separate read URL. The signed PUT URL is only for the transfer.');
      return;
    }
    const controller = new AbortController();
    transfer.current = controller;
    onTransfer?.(1);
    setProgress(0);
    setError('');
    try {
      await uploadMedia({ endpoint, file: cloudFile, azure: provider === 'azure', contentType: contentType.trim(), signal: controller.signal, onProgress: setProgress });
      onChange({ kind: 'url', url, name: cloudFile.name, origin: 'cloud', ...(category === 'video' && { format: 'file' }) });
      setMode('cdn');
      setLink(url);
      setFormat('file');
      setCloudFile(null);
      setUploadUrl('');
    } catch (issue) {
      if (!controller.signal.aborted || transfer.current === controller) setError(issue.message);
    } finally {
      onTransfer?.(-1);
      if (transfer.current === controller) {
        transfer.current = null;
        setProgress(null);
      }
    }
  }

  function remove() {
    onChange(null);
    setLink('');
    setError('');
  }

  const source = value?.kind === 'local' ? 'Local device' : value?.origin === 'cloud' ? 'Cloud' : 'CDN';
  return <section className={`asset-field${compact ? ' compact-asset' : ''}`} aria-labelledby={`${id}-label`}>
    <div className="asset-heading">
      <div><h3 id={`${id}-label`}>{label}</h3><p>{detail}</p></div>
      {value && <button className="text-button" type="button" onClick={remove} disabled={progress !== null}>Remove<span className="sr-only"> {label}</span></button>}
    </div>
    {category === 'image' && value && <AssetImage asset={value} alt={`Current ${label}`} className="asset-image" />}
    {value && <div className="asset-attached"><span>{source}</span><span title={value.url || value.name}>{value.name || value.url}</span></div>}
    <div className="source-tabs" role="group" aria-label={`${label} source`}>
      {sourceOptions.map(([key, text]) => <button key={key} type="button" aria-pressed={mode === key}
        disabled={progress !== null} onClick={() => { setMode(key); setError(''); }}>{text}</button>)}
    </div>
    {mode === 'cdn' && <div className="link-asset">
      <label className="upload-control"><span>{label} URL</span>
        <input type="text" inputMode="url" spellCheck="false" placeholder="https://cdn.example.com/…" value={link} onChange={event => setLink(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); linkAsset(); } }} />
      </label>
      {category === 'video' && <label className="upload-control"><span>Format</span><select value={format} onChange={event => setFormat(event.target.value)}>
        <option value="auto">Auto detect</option><option value="file">MP4 / WebM</option><option value="hls">HLS stream</option>
      </select></label>}
      <button className="button secondary" type="button" onClick={linkAsset}>Attach link</button>
    </div>}
    {mode !== 'cdn' && <>
      <label className={`dropzone${dragging ? ' dragging' : ''}`} htmlFor={`${id}-file`}
        onDragOver={event => { event.preventDefault(); if (progress === null) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files[0]); }}>
        <strong>{mode === 'cloud' && cloudFile ? cloudFile.name : 'Choose a file or drag it here'}</strong>
        <small>{mediaRules[category].hint}</small>
        <input id={`${id}-file`} aria-label={`${label} file`} type="file" accept={mediaRules[category].accept} disabled={progress !== null}
          onChange={event => { choose(event.target.files[0]); event.target.value = ''; }} />
      </label>
      {mode === 'local' ? <p className="asset-help">{isDemo ? 'Saved in this browser when you save the title.' : 'Uploaded to the media endpoint when you save the title.'}</p> :
        <div className="cloud-fields">
          <p className="asset-help">Use a signed PUT URL from S3, Cloud Storage, Azure Blob, R2, or a compatible storage provider. Allow this admin origin in bucket CORS.</p>
          <label className="upload-control"><span>Upload protocol</span><select value={provider} disabled={progress !== null} onChange={event => setProvider(event.target.value)}>
            <option value="signed">Signed PUT (S3, GCS, R2, other)</option><option value="azure">Azure Blob SAS (BlockBlob)</option>
          </select></label>
          <label className="upload-control"><span>Signed upload URL</span><input type="password" autoComplete="off" spellCheck="false" value={uploadUrl} disabled={progress !== null} onChange={event => setUploadUrl(event.target.value)} /></label>
          <label className="upload-control"><span>Playback or asset URL</span><input inputMode="url" value={readUrl} disabled={progress !== null} onChange={event => setReadUrl(event.target.value)} /></label>
          <label className="upload-control"><span>Content-Type header</span><input placeholder="Match the signed request" value={contentType} disabled={progress !== null} onChange={event => setContentType(event.target.value)} /></label>
          {progress === null ? <button className="button secondary" type="button" onClick={sendToCloud}>Upload to cloud</button> :
            <div className="upload-progress"><progress value={progress} max="100" aria-label={`${label} upload progress`} />
              <span>{progress}%</span><button type="button" className="text-button" onClick={() => transfer.current?.abort()}>Cancel upload</button></div>}
        </div>}
    </>}
    {error && <p className="upload-error" role="alert">{error}</p>}
  </section>;
}
