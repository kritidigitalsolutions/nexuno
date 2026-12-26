import { useEffect, useRef, useState } from 'react';
import { isHls } from '../media/mediaRules';

/** The address of a stored asset, or of a file that was chosen but not uploaded yet. */
function useAssetUrl(asset) {
  const [local, setLocal] = useState(null);
  useEffect(() => {
    if (asset?.kind !== 'local') return undefined;
    const url = URL.createObjectURL(asset.file);
    setLocal({ id: asset.id, url });
    return () => URL.revokeObjectURL(url);
  }, [asset]);

  if (asset?.kind !== 'local') return asset?.url;
  return local?.id === asset.id ? local.url : undefined;
}

export function AssetImage({ asset, alt, className }) {
  const url = useAssetUrl(asset);
  const [failedUrl, setFailedUrl] = useState('');
  if (!url || failedUrl === url) return <span className={className} title={url ? 'Artwork could not load' : undefined} aria-label={alt || undefined} />;
  return <img alt={alt} src={url} className={className} onError={() => setFailedUrl(url)} />;
}

function Caption({ track }) {
  const url = useAssetUrl(track.file);
  return url ? <track kind="subtitles" src={url} srcLang={track.language} label={track.label || track.language} /> : null;
}

function Player({ url, format, tracks, title }) {
  const video = useRef(null);
  const [error, setError] = useState('');
  const hls = isHls(url, format);
  useEffect(() => {
    if (!hls) return undefined;
    const element = video.current;
    if (element.canPlayType('application/vnd.apple.mpegurl')) {
      element.src = url;
      return () => element.removeAttribute('src');
    }
    let active = true;
    let engine;
    import('hls.js').then(({ default: Hls }) => {
      if (!active) return;
      if (!Hls.isSupported()) {
        setError('HLS playback is unavailable in this browser.');
        return;
      }
      engine = new Hls();
      engine.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) setError('The HLS stream could not load. Check the playlist, segments, and CDN CORS configuration.');
      });
      engine.loadSource(url);
      engine.attachMedia(element);
    }).catch(() => { if (active) setError('The HLS player failed to load.'); });
    return () => {
      active = false;
      engine?.destroy();
    };
  }, [hls, url]);

  return <>
    <video ref={video} src={hls ? undefined : url} controls playsInline preload="metadata" aria-label={title}
      crossOrigin={tracks.some(track => track.file?.kind === 'url') ? 'anonymous' : undefined}
      onError={() => setError('Playback failed. Check that the link returns a supported video, or try an MP4 with H.264 video and AAC audio.')}>
      {tracks.map(track => <Caption key={track.id} track={track} />)}
    </video>
    {error && <p className="upload-error" role="alert">{error}</p>}
  </>;
}

export function MediaPreview({ asset, tracks, title }) {
  const url = useAssetUrl(asset);
  return <div className="media-preview">{url
    ? <Player key={`${url}|${asset.format || ''}`} url={url} format={asset.format} tracks={tracks} title={title} />
    : <div className="preview-empty"><span aria-hidden="true">▶</span><p>{asset ? 'Opening the file…' : 'Add a video source to preview it here.'}</p></div>}
  </div>;
}

