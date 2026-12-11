import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const KEY_PATTERN = /^[a-z0-9-]+(\/[a-z0-9-]+)*\.[a-z0-9]+$/i;

function resolveKey(rootDir, key) {
  if (!KEY_PATTERN.test(String(key))) throw new Error(`Invalid storage key: ${key}`);
  const file = path.resolve(rootDir, key);
  if (!file.startsWith(path.resolve(rootDir) + path.sep)) throw new Error(`Invalid storage key: ${key}`);
  return file;
}

/**
 * Uploaded files on this server's disk (default backend/uploads). Swap for a third-party storage
 * (S3, Bunny, Cloudinary …) later by passing another object with the same three methods.
 *
 * Keys look like `avatars/<id>.png`.
 */
export function createLocalFileStorage({ rootDir }) {
  return {
    kind: 'local',

    async save(key, data) {
      const file = resolveKey(rootDir, key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, data);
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

    async remove(key) {
      await rm(resolveKey(rootDir, key), { force: true });
    },
  };
}
