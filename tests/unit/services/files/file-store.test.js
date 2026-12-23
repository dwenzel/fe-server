/**
 * Unit tests for the store of managed files and the reference index the repository keeps
 */
import { createHash } from 'node:crypto';
import { mkdtemp, rm, readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { FileStore, FileRejected, mediaTypeOf } from '../../../../src/services/files/file-store.js';
import { SqliteRepository } from '../../../../src/services/storage/sqlite-repository.js';

const DAY = 24 * 60 * 60 * 1000;
const digestOf = content => createHash('sha256').update(content).digest('hex');
const bodyOf = (...chunks) => Readable.from(chunks.map(chunk => Buffer.from(chunk)));
const addressOf = (digest, name = 'photo.jpg') => `/files/${digest}/${name}`;

describe('File store', () => {
  let directory;
  let repository;
  let store;
  let offset;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'files-'));
    repository = new SqliteRepository();
    offset = 0;
    store = new FileStore({
      db: repository.db,
      directory,
      maxSize: 1024,
      types: new Set(['image/jpeg', 'application/pdf']),
      retention: 7 * DAY,
      clock: () => Date.now() + offset
    });
  });

  afterEach(async () => {
    repository.close();
    await rm(directory, { recursive: true, force: true });
  });

  const upload = (content, type = 'image/jpeg') => store.put(digestOf(content), type, bodyOf(content));
  const page = (id, data) => ({ id, slug: id, type: 'default', data });

  describe('upload', () => {
    test('stores a new file under its digest, with media type and size', async () => {
      const result = await upload('jpeg bytes', 'Image/JPEG; quality=high');

      expect(result).toEqual({ created: true, digest: digestOf('jpeg bytes'), type: 'image/jpeg', size: 10 });
      expect(store.get(result.digest)).toEqual({ digest: result.digest, type: 'image/jpeg', size: 10, path: store.pathOf(result.digest) });
      expect(await readFile(store.pathOf(result.digest), 'utf8')).toBe('jpeg bytes');
      expect(store.pathOf(result.digest)).toBe(path.join(directory, result.digest.slice(0, 2), result.digest.slice(2, 4), result.digest));
    });

    test('a repeated upload stores nothing new', async () => {
      await upload('same');

      expect(await upload('same')).toEqual({ created: false, digest: digestOf('same'), type: 'image/jpeg', size: 4 });
      expect(repository.db.prepare('SELECT count(*) AS n FROM files').get().n).toBe(1);
    });

    test('content that does not match the digest is refused and leaves nothing behind', async () => {
      await expect(store.put(digestOf('expected'), 'image/jpeg', bodyOf('other'))).rejects.toEqual(new FileRejected(400, 'The content does not match the digest'));
      expect(store.has(digestOf('expected'))).toBe(false);
      expect(await readdir(path.join(directory, 'tmp'))).toEqual([]);
    });

    test('a malformed digest, a disallowed type and a file above the limit are refused', async () => {
      await expect(store.put('ABC', 'image/jpeg', bodyOf('x'))).rejects.toMatchObject({ status: 400 });
      await expect(upload('x', 'text/html')).rejects.toMatchObject({ status: 415 });
      await expect(store.put(digestOf('x'), undefined, bodyOf('x'))).rejects.toMatchObject({ status: 415 });
      await expect(store.put(digestOf('x'), 'image/jpeg', bodyOf('x'), 2048)).rejects.toMatchObject({ status: 413 });
      const large = 'y'.repeat(600);
      await expect(store.put(digestOf(large + large), 'image/jpeg', bodyOf(large, large))).rejects.toMatchObject({ status: 413 });
      expect(repository.db.prepare('SELECT count(*) AS n FROM files').get().n).toBe(0);
      expect(await readdir(path.join(directory, 'tmp'))).toEqual([]);
    });

    test('media types without parameters, in lower case', () => {
      expect(mediaTypeOf('Image/JPEG; charset=x')).toBe('image/jpeg');
      expect(mediaTypeOf(undefined)).toBe('');
    });
  });

  describe('missing files', () => {
    test('names the digests the store does not hold, each once', async () => {
      await upload('held');
      const absent = digestOf('absent');

      expect(store.missing([digestOf('held'), absent, absent, 'not-a-digest'])).toEqual([absent, 'not-a-digest']);
      expect(store.missing([])).toEqual([]);
      expect(store.get('not-a-digest')).toBeNull();
    });
  });

  describe('references and removal', () => {
    const referenced = () => repository.db.prepare('SELECT kind, doc_key AS key, digest FROM file_refs ORDER BY kind, doc_key').all().map(row => ({ ...row }));

    test('the repository indexes references in pages, items and shared documents', async () => {
      const a = (await upload('a')).digest;
      const b = (await upload('b')).digest;
      await repository.replacePage(page('p1', { teaser: { picture: { src: addressOf(a), list: [addressOf(b, 'x.pdf'), addressOf(a)] } } }), null);
      await repository.replaceIndependentItem({ item: { id: 'i1', type: 'text', data: { href: addressOf(b) } }, slots: {}, embedded: [] });
      await repository.putShared('footer', 'de-DE', { logo: addressOf(a) });
      await repository.replacePage(page('p2', { text: `https://cdn.example.org${addressOf(a)}`, other: '/files/short/x.jpg' }), null);
      await repository.replacePage(page('p3', { body: `<p><a href="${addressOf(b, 'report.pdf')}">Report</a></p>` }), null);

      expect(referenced()).toEqual([
        { kind: 'item', key: 'i1', digest: b },
        { kind: 'page', key: 'p1', digest: a },
        { kind: 'page', key: 'p1', digest: b },
        { kind: 'page', key: 'p3', digest: b },
        { kind: 'shared', key: 'footer|de-DE', digest: a }
      ]);
      expect(store.referrers(a)).toEqual([{ kind: 'page', id: 'p1' }]);
      expect(store.referrers(b)).toEqual([{ kind: 'item', id: 'i1' }, { kind: 'page', id: 'p1' }, { kind: 'page', id: 'p3' }]);
      expect(store.referrers('0'.repeat(64))).toEqual([]);
      expect(store.referrers('not a digest')).toEqual([]);
    });

    test('a file uploaded ahead of publication is kept for the retention period', async () => {
      const digest = (await upload('ahead')).digest;

      offset = 7 * DAY - 60000;
      expect(await store.sweep()).toEqual([]);
      offset = 7 * DAY + 60000;
      expect(await store.sweep()).toEqual([digest]);
      expect(store.has(digest)).toBe(false);
      await expect(readFile(store.pathOf(digest))).rejects.toThrow();
    });

    test('a file linked only from rich text is kept', async () => {
      const digest = (await upload('linked')).digest;
      await repository.replacePage(page('p1', { body: `<a href="${addressOf(digest, 'linked.pdf')}">linked</a>` }), null);

      offset = 30 * DAY;
      expect(await store.sweep()).toEqual([]);
    });

    test('a referenced file is kept however old it is', async () => {
      const digest = (await upload('kept')).digest;
      await repository.replacePage(page('p1', { src: addressOf(digest) }), null);

      offset = 30 * DAY;
      expect(await store.sweep()).toEqual([]);
      expect(store.has(digest)).toBe(true);
    });

    test('a replaced reference is removed once the retention has passed since the change', async () => {
      const digest = (await upload('old picture')).digest;
      offset = 30 * DAY;
      await repository.replacePage(page('p1', { src: addressOf(digest) }), null);
      offset = 0;

      await repository.replacePage(page('p1', { src: 'https://elsewhere.example.org/new.jpg' }), null);

      offset = 7 * DAY - 60000;
      expect(await store.sweep()).toEqual([]);
      offset = 7 * DAY + 60000;
      expect(await store.sweep()).toEqual([digest]);
    });

    test('removing the document releases its files', async () => {
      const digest = (await upload('on a removed page')).digest;
      await repository.replacePage(page('p1', { src: addressOf(digest) }), null);

      await repository.removePage('p1');

      expect(referenced()).toEqual([]);
      offset = 7 * DAY + 60000;
      expect(await store.sweep()).toEqual([digest]);
    });

    test('opening a database with documents but no index fills it', async () => {
      const digest = (await upload('earlier')).digest;
      await repository.replacePage(page('p1', { src: addressOf(digest) }), null);
      repository.db.exec('DROP TABLE file_refs');

      repository.addFileTables();

      expect(referenced()).toEqual([{ kind: 'page', key: 'p1', digest }]);
    });
  });
});
