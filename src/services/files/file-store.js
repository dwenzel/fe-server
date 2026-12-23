/**
 * Managed files: files a source uploads by the SHA-256 digest of their content and the server
 * delivers under /files/<digest>/<name> (see config/files.js for the settings).
 *
 * - The content lies in the files directory, under two levels named by the first characters of the
 *   digest; media type, size and times are kept in the table files of the content database, next
 *   to the index of references (file_refs) that the repository keeps current.
 * - An upload is streamed to a temporary file while its digest is computed, and moved into place
 *   only when the digest matches. A file is stored once, however often it is uploaded; uploading it
 *   again restarts its retention.
 * - A file that no document refers to is removed once its retention has passed since its upload or
 *   since a document that referred to it last changed. The database sets the latter in real time,
 *   so a clock given for tests runs from the real time.
 */
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';

export const DIGEST = /^[0-9a-f]{64}$/;

/** An upload the store refuses; status is the HTTP status to answer with. */
export class FileRejected extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'FileRejected';
    this.status = status;
  }
}

/** The media type of a Content-Type header, without parameters, in lower case. */
export function mediaTypeOf(contentType) {
  return String(contentType || '').split(';')[0].trim().toLowerCase();
}

export class FileStore {
  /**
   * @param {Object} options
   * @param {import('node:sqlite').DatabaseSync} options.db - the content database (tables files and file_refs)
   * @param {string} options.directory
   * @param {number} options.maxSize - bytes
   * @param {Set<string>} options.types - allowed media types
   * @param {number} options.retention - milliseconds
   * @param {function(): number} [options.clock] - milliseconds
   */
  constructor({ db, directory, maxSize, types, retention, clock = () => Date.now() }) {
    this.db = db;
    this.directory = directory;
    this.maxSize = maxSize;
    this.types = types;
    this.retention = retention;
    this.clock = clock;
  }

  /** The path of a stored file's content. */
  pathOf(digest) {
    return path.join(this.directory, digest.slice(0, 2), digest.slice(2, 4), digest);
  }

  /** The stored file of a digest: { digest, type, size, path }, or null. */
  get(digest) {
    if (!DIGEST.test(digest)) {
      return null;
    }
    const row = this.db.prepare('SELECT digest, type, size FROM files WHERE digest = ?').get(digest);
    return row ? { digest: row.digest, type: row.type, size: row.size, path: this.pathOf(digest) } : null;
  }

  has(digest) {
    return this.get(digest) !== null;
  }

  /**
   * The pages and items that refer to a file, from the index of references; shared documents are
   * left out.
   * @returns {Array<{ kind: 'page'|'item', id: string }>}
   */
  referrers(digest) {
    if (!DIGEST.test(digest)) {
      return [];
    }
    return this.db.prepare("SELECT DISTINCT kind, doc_key FROM file_refs WHERE digest = ? AND kind IN ('page', 'item') ORDER BY kind, doc_key")
      .all(digest)
      .map(row => ({ kind: row.kind, id: row.doc_key }));
  }

  /** The digests of a list the store does not hold, each once, in the order given. */
  missing(digests) {
    const wanted = [...new Set(digests)];
    if (!wanted.length) {
      return [];
    }
    const held = new Set();
    const lookup = this.db.prepare('SELECT digest FROM files WHERE digest = ?');
    for (const digest of wanted) {
      if (DIGEST.test(digest) && lookup.get(digest)) {
        held.add(digest);
      }
    }
    return wanted.filter(digest => !held.has(digest));
  }

  /**
   * Stores the content of a stream under its digest.
   * @param {string} digest - the SHA-256 the source states for the content
   * @param {string} contentType - its media type, parameters allowed
   * @param {AsyncIterable<Buffer>} body
   * @param {number} [declaredSize] - Content-Length, when known
   * @returns {Promise<{ created: boolean, digest: string, type: string, size: number }>}
   * @throws {FileRejected}
   */
  async put(digest, contentType, body, declaredSize) {
    if (!DIGEST.test(digest)) {
      throw new FileRejected(400, 'The digest is not a SHA-256 in 64 lowercase hexadecimal digits');
    }
    const type = mediaTypeOf(contentType);
    if (!this.types.has(type)) {
      throw new FileRejected(415, `The media type "${type || 'none'}" is not allowed`);
    }
    if (declaredSize > this.maxSize) {
      throw new FileRejected(413, `The file is larger than ${this.maxSize} bytes`);
    }
    const temporary = path.join(this.directory, 'tmp', `${randomUUID()}.part`);
    await mkdir(path.dirname(temporary), { recursive: true });
    const hash = createHash('sha256');
    let size = 0;
    const file = await open(temporary, 'w');
    try {
      for await (const chunk of body) {
        size += chunk.length;
        if (size > this.maxSize) {
          throw new FileRejected(413, `The file is larger than ${this.maxSize} bytes`);
        }
        hash.update(chunk);
        await file.write(chunk);
      }
      await file.close();
      if (hash.digest('hex') !== digest) {
        throw new FileRejected(400, 'The content does not match the digest');
      }
      const now = this.clock();
      if (this.has(digest)) {
        this.db.prepare('UPDATE files SET uploaded_at = ? WHERE digest = ?').run(now, digest);
        return { created: false, digest, type: this.get(digest).type, size };
      }
      const target = this.pathOf(digest);
      await mkdir(path.dirname(target), { recursive: true });
      await rename(temporary, target);
      this.db.prepare('INSERT INTO files (digest, type, size, uploaded_at) VALUES (?, ?, ?, ?)').run(digest, type, size, now);
      return { created: true, digest, type, size };
    } finally {
      await file.close().catch(() => {});
      await rm(temporary, { force: true });
    }
  }

  /**
   * A stream of a stored file's content, or of a part of it.
   * @param {string} digest
   * @param {{ start: number, end: number }} [range] - bytes, end inclusive
   */
  read(digest, range) {
    return createReadStream(this.pathOf(digest), range ? { start: range.start, end: range.end } : undefined);
  }

  /**
   * Removes the files no document refers to whose retention has passed.
   * @returns {Promise<string[]>} the digests removed
   */
  async sweep() {
    const before = this.clock() - this.retention;
    const removable = this.db.prepare(`
      SELECT digest FROM files f
      WHERE NOT EXISTS (SELECT 1 FROM file_refs r WHERE r.digest = f.digest)
        AND max(uploaded_at, coalesce(released_at, 0)) < ?
    `).all(before).map(row => row.digest);
    const remove = this.db.prepare('DELETE FROM files WHERE digest = ? AND NOT EXISTS (SELECT 1 FROM file_refs r WHERE r.digest = ?)');
    const removed = [];
    for (const digest of removable) {
      if (remove.run(digest, digest).changes) {
        await rm(this.pathOf(digest), { force: true });
        removed.push(digest);
      }
    }
    return removed;
  }
}
