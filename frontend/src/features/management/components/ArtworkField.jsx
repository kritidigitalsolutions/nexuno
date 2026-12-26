import { useId, useState } from 'react';
import { AssetImage } from 'features/catalog/components/AssetPreview';
import Icon from 'shared/ui/Icon';
import { checkFile, mediaRules } from 'features/catalog/media/mediaRules';

/** `shape` (wide or square) is the form of the preview. */
export default function ArtworkField({ imageUrl, artwork, onChange, shape = 'wide' }) {
  const id = useId();
  const [mode, setMode] = useState(artwork?.kind === 'local' ? 'file' : 'link');
  const [issue, setIssue] = useState('');
  function choose(file) {
    if (!file) return;
    const message = checkFile(file, 'image');
    setIssue(message);
    if (message) return;
    onChange('artwork', { kind: 'local', id: crypto.randomUUID(), name: file.name, file });
    onChange('imageUrl', '');
  }
  return <section className="draft-artwork op-wide" aria-labelledby={id + '-label'}>
    <div className="draft-artwork-heading">
      <strong id={id + '-label'}>Artwork</strong>
      <div className="draft-artwork-method" role="group" aria-label="Artwork source">
        <button type="button" className="choice-button" aria-pressed={mode === 'file'}
          onClick={() => { setMode('file'); setIssue(''); }}><Icon name="plus" size={14} /> Upload file</button>
        <button type="button" className="choice-button" aria-pressed={mode === 'link'}
          onClick={() => { setMode('link'); setIssue(''); }}><Icon name="arrowRight" size={14} /> Use link</button>
      </div>
    </div>
    {mode === 'file' ? <label key="file" className="upload-control"><span>Artwork file</span>
      <input aria-label="Artwork file" type="file" accept={mediaRules.image.accept} aria-invalid={Boolean(issue)}
        onChange={event => { choose(event.target.files[0]); event.target.value = ''; }} />
      <small>{mediaRules.image.hint}</small>
    </label> : <label key="link" className="upload-control"><span>Artwork URL</span>
      <input type="url" value={imageUrl || ''} placeholder="https://example.com/artwork.webp"
        onChange={event => { onChange('imageUrl', event.target.value); onChange('artwork', null); }} />
    </label>}
    {(artwork || imageUrl) && <AssetImage asset={artwork || { kind: 'url', url: imageUrl }} alt="Artwork preview" className={'draft-artwork-preview draft-artwork-' + shape} />}
    {artwork?.name && !issue && <p className="draft-artwork-file" role="status">Selected file: {artwork.name}</p>}
    {issue && <p className="editor-feedback" role="alert">{issue}</p>}
  </section>;
}
