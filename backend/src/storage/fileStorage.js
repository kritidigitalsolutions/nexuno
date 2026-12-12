import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const KEY_PATTERN = /^[a-z0-9-]+(\/[a-z0-9-]+)*\.[a-z0-9]+$/i;
const HEAD_BYTES = 64;

function resolveKey(rootDir, key) {
  if (!KEY_PATTERN.test(String(key))) throw new Error(`Invalid storage key: ${key}`);
  const file = path.resolve(rootDir, key);
  if (!file.startsWith(path.resolve(rootDir) + path.sep)) throw new Error(`Invalid storage key: ${key}`);
  return file;
}

/** Raised by saveStream when the upload passes `maxBytes`. */
export class UploadTooLargeError extends Error {
  constructor(maxBytes) {
    super(`The file is larger than ${maxBytes} bytes.`);
    this.name = 'UploadTooLargeError';
    this.maxBytes = maxBytes;
  }
}

/**
 * Uploaded files on this server's disk (default backend/uploads). Swap for a third-party storage
 * (S3, Bunny, Cloudinary …) later by passing another object with the same methods.
 *
 * Keys look like `avatars/<id>.png` or `content/videos/<uuid>.mp4`.
 */
export function createLocalFileStorage({ rootDir }) {
  return {
    kind: 'local',

    async save(key, data) {
      const file = resolveKey(rootDir, key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, data);
    },

    /**
     * Streams `source` to `key` without holding it in memory. `accept(head, size)` sees the first
     * bytes and throws to refuse the file, or returns another key to store it under (for an
     * extension that depends on the content). Nothing is left behind when the upload fails.
     */
    async saveStream(key, source, { maxBytes, accept }) {
      const file = resolveKey(rootDir, key);
      const partial = `${file}.part`;
      await mkdir(path.dirname(file), { recursive: true });
      let size = 0;
      let head = Buffer.alloc(0);
      // Past the limit the rest is read and dropped (not written), so the request ends cleanly and
      // the client gets a 413 instead of a reset connection.
      const guard = new Transform({
        transform(chunk, _encoding, done) {
          size += chunk.length;
          if (size > maxBytes) return done();
          if (head.length < HEAD_BYTES) head = Buffer.concat([head, chunk.subarray(0, HEAD_BYTES - head.length)]);
          return done(null, chunk);
        },
      });
      try {
        await pipeline(source, guard, createWriteStream(partial));
        if (size > maxBytes) throw new UploadTooLargeError(maxBytes);
        const target = accept?.(head, size) || key;
        const finalFile = resolveKey(rootDir, target);
        await mkdir(path.dirname(finalFile), { recursive: true });
        await rename(partial, finalFile);
        return { key: target, size, head };
      } catch (error) {
        await rm(partial, { force: true });
        throw error;
      }
    },

    /** The file, or null when it is missing. */
    async read(key) {
      try {
        return await readFile(resolveKey(rootDir, key));
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },

    /** `{ size, stream({ start, end }) }` for range requests, or null when the file is missing. */
    async open(key) {
      const file = resolveKey(rootDir, key);
      try {
        const info = await stat(file);
        if (!info.isFile()) return null;
        return { size: info.size, stream: range => createReadStream(file, range) };
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },

    async remove(key) {
      await rm(resolveKey(rootDir, key), { force: true });
    },
  };
}
