import { IDBFactory } from 'fake-indexeddb';
import { deserialize, serialize } from 'v8';
import { initialContent, validateContent } from './catalogModel';
import { demoContent } from './data/contentFixtures';
import { checkFile, externalUrl } from './media/mediaRules';
import { commitMedia, readFile, removeUnusedMedia } from './media/localMediaStore';
import { uploadMedia } from './media/signedUpload';

test('validates a release, slot requirements, and future scheduling', () => {
  expect(validateContent(initialContent({ name: 'Draft title' }), 'Draft')).toBeNull();
  const content = demoContent();
  expect(validateContent(content, 'Published')).toBeNull();
  for (const slot of ['poster', 'thumbnail']) {
    expect(validateContent({ ...content, assets: { ...content.assets, [slot]: null } }, 'Published')[0]).toBe('Artwork');
  }
  expect(validateContent(content, 'Scheduled')[0]).toBe('Distribution');
  expect(validateContent({ ...content, publishAt: '2030-01-01T10:00:00Z' }, 'Scheduled', Date.parse('2029-01-01'))).toBeNull();
});

test('requires complete and unique season and episode numbers', () => {
  const content = { ...demoContent(), type: 'Series' };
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
  const endpoint = 'https://storage.example.test/movie.mp4?sig=demo';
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

test('writes local media separately, reads it back, and rolls back a failed catalog save', async () => {
  const oldDatabase = globalThis.indexedDB;
  const oldClone = globalThis.structuredClone;
  globalThis.indexedDB = new IDBFactory();
  globalThis.structuredClone ??= value => deserialize(serialize(value));
  try {
    const bytes = new Uint8Array([1, 2, 3]);
    const asset = { id: 'poster-file', kind: 'local', name: 'poster.webp', file: bytes };
    const content = initialContent({ name: 'A title', assets: { poster: asset } });
    const commit = jest.fn();
    await commitMedia(content, commit);
    const saved = commit.mock.calls[0][0];
    expect(saved.assets.poster.file).toBeUndefined();
    expect(Array.from(await readFile(asset.id))).toEqual([1, 2, 3]);

    const replacement = { ...content, assets: { poster: { ...asset, id: 'replacement' } } };
    await expect(commitMedia(replacement, () => { throw new Error('quota'); })).rejects.toThrow('quota');
    expect(await readFile('replacement')).toBeUndefined();
    expect(await readFile(asset.id)).toBeDefined();
    await removeUnusedMedia(saved, []);
    expect(await readFile(asset.id)).toBeUndefined();
  } finally {
    globalThis.indexedDB = oldDatabase;
    globalThis.structuredClone = oldClone;
  }
});
