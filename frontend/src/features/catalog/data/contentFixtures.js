import { initialContent } from '../catalogModel';

const bunnyStream = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const shortClip = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
const previewClip = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.webm';
const artwork = '/studio-hero.webp';

const remote = (url, format) => ({ kind: 'url', url, ...(format && { format }) });
export function demoContent(index = 0) {
  return initialContent({
    name: index ? 'Flower · MP4 demo' : 'Big Buck Bunny · HLS demo', type: 'Short', genre: index ? 'Nature' : 'Animation',
    language: 'English', synopsis: index ? 'An MDN sample with MP4 and WebM playback sources.' : 'A Blender Foundation short streamed from the Mux HLS test CDN. Trailer and preview slots use MDN sample clips.',
    releaseDate: index ? '2026-11-28' : '2008-04-10', rating: 'U', runtime: index ? 1 : 10,
    director: index ? '' : 'Sacha Goedegebure', tags: 'Demo, Playback', access: 'Free', territories: 'Worldwide',
    assets: {
      main: index ? remote(shortClip, 'file') : remote(bunnyStream, 'hls'),
      trailer: remote(shortClip, 'file'), preview: remote(previewClip, 'file'),
      poster: remote(artwork), banner: remote(artwork), thumbnail: remote(artwork),
    },
  });
}
