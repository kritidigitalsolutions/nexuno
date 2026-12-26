import { initialContent, validateContent } from './catalogModel';
import { checkFile, externalUrl } from './media/mediaRules';
import { uploadMedia } from './media/signedUpload';

const link = url => ({ kind: 'url', url });
/** A film with everything a release needs. */
const film = () => initialContent({
  name: 'River Song', genre: 'Drama', synopsis: 'A short synopsis.', releaseDate: '2026-11-28', rating: 'U', runtime: 10,
  assets: { main: link('https://cdn.test/river.mp4'), poster: link('https://cdn.test/poster.webp'), thumbnail: link('https://cdn.test/thumbnail.webp') },
});

test('validates a release, slot requirements, and future scheduling', () => {
  expect(validateContent(initialContent({ name: 'Draft title' }), 'Draft')).toBeNull();
  const content = film();
  expect(validateContent(content, 'Published')).toBeNull();
  for (const slot of ['poster', 'thumbnail']) {
    expect(validateContent({ ...content, assets: { ...content.assets, [slot]: null } }, 'Published')[0]).toBe('Artwork');
  }
  expect(validateContent(content, 'Scheduled')[0]).toBe('Distribution');
  expect(validateContent({ ...content, publishAt: '2030-01-01T10:00:00Z' }, 'Scheduled', Date.parse('2029-01-01'))).toBeNull();
});

test('requires complete and unique season and episode numbers', () => {
  const content = { ...film(), type: 'Series' };
  const episode = { name: 'Pilot', season: 1, number: 1, runtime: 20, video: content.assets.main };
  expect(validateContent(content, 'Published')[0]).toBe('Video & audio');
  expect(validateContent({ ...content, episodes: [episode] }, 'Published')).toBeNull();
  expect(validateContent({ ...content, episodes: [episode, { ...episode, number: '01' }] }, 'Published')[1]).toMatch(/unique/);
});

test('rejects unsupported uploads and unsafe URLs', () => {
  expect(checkFile(new File(['sample'], 'movie.mp4', { type: 'video/mp4' }), 'video')).toBe('');
  expect(checkFile(new File(['sample'], 'movie.mp4', { type: 'text/html' }), 'video')).toMatch(/Unsupported/);
  expect(checkFile(new File([], 'poster.png'), 'image')).toMatch(/contains data/);
  expect(externalUrl('javascript:alert(1)')).toBe('');
  expect(externalUrl('https://someone:hunter@example.test/video.mp4')).toBe('');
  expect(externalUrl('http://example.test/movie.mp4', true)).toBe('');
});

test('sends the file using signed PUT, reports progress, and supplies Azure headers', async () => {
  const original = window.XMLHttpRequest;
  const onProgress = jest.fn();
  const file = new File(['sample'], 'movie.mp4', { type: 'video/mp4' });
  const endpoint = 'https://storage.example.test/movie.mp4?sig=test';
  let request;
  window.XMLHttpRequest = jest.fn(() => {
    request = { upload: {}, open: jest.fn(), setRequestHeader: jest.fn(), send: jest.fn(), status: 201 };
    return request;
  });
  try {
    const sent = uploadMedia({ endpoint, file, azure: true, contentType: file.type, signal: new AbortController().signal, onProgress });
    expect(request.open).toHaveBeenCalledWith('PUT', endpoint);
    expect(request.setRequestHeader).toHaveBeenCalledWith('x-ms-blob-type', 'BlockBlob');
    expect(request.setRequestHeader).toHaveBeenCalledWith('Content-Type', 'video/mp4');
    expect(request.send).toHaveBeenCalledWith(file);
    request.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
    expect(onProgress).toHaveBeenCalledWith(50);
    request.onload();
    request.onloadend();
    await expect(sent).resolves.toBeUndefined();
  } finally {
    window.XMLHttpRequest = original;
  }
});
