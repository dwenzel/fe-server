/**
 * The worker that keeps the search engine in line with the content: it takes due entries of the
 * search queue in batches, builds their documents from the current content and sends them.
 *
 * - `page:<id>` and `item:<id>` with upsert: the document is built and sent, or removed when the
 *   content is gone or not indexed. The files it lists now and listed when last sent are queued.
 *   With delete: the document is removed, and the files it listed are queued.
 * - `file:<digest>`: the file's document is built; an engine that extracts text receives the file
 *   with it, any other the document alone (name and title). No document: it is removed.
 * - `all` (a rebuild): every page, independent item and listed file is built and sent in batches,
 *   then every other document is removed from the engine.
 * - A failure leaves the entry in the queue for a later attempt (see search-queue.js); the worker
 *   goes on with the next batch.
 *
 * The loop runs while the server runs: after a full batch it goes on at once, otherwise it waits.
 */

export class SearchWorker {
  /**
   * @param {Object} options
   * @param {Object} options.queue - see search-queue.js
   * @param {import('./engines/search-engine.js').SearchEngine} options.engine
   * @param {function(): (import('./document-builder.js').DocumentBuilder|null)} options.builder - of the active
   *   set; null while search is off
   * @param {Object} options.repository - listPages(), listItems({ independentOnly })
   * @param {Object} [options.files] - get(digest) (see FileStore)
   * @param {number} options.batchSize
   * @param {number} [options.interval] - milliseconds between rounds when the queue was not full
   * @param {Object} [options.logger]
   */
  constructor({ queue, engine, builder, repository, files = null, batchSize, interval = 1000, logger = null }) {
    this.queue = queue;
    this.engine = engine;
    this.builder = builder;
    this.repository = repository;
    this.files = files;
    this.batchSize = batchSize;
    this.interval = interval;
    this.logger = logger;
    this.timer = null;
    this.running = null;
    this.stopped = true;
    this.lastRun = null;
  }

  log(level, message) {
    if (this.logger) {
      this.logger[level](`Search: ${message}`);
    }
  }

  /** Starts the loop. */
  start() {
    if (!this.stopped) {
      return;
    }
    this.stopped = false;
    this.schedule(0);
  }

  schedule(delay) {
    if (this.stopped) {
      return;
    }
    this.timer = setTimeout(async () => {
      this.timer = null;
      let processed = 0;
      this.running = this.runOnce();
      try {
        processed = await this.running;
      } catch (error) {
        this.log('error', `the worker failed: ${error.message}`);
      } finally {
        this.running = null;
      }
      this.schedule(processed >= this.batchSize ? 0 : this.interval);
    }, delay);
    this.timer.unref?.();
  }

  /** Stops the loop and waits for a round in progress. */
  async stop() {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.running) {
      await this.running.catch(() => {});
    }
  }

  /**
   * Handles one batch of due entries.
   * @returns {Promise<number>} the number of entries taken
   */
  async runOnce() {
    const builder = this.builder();
    if (!builder) {
      return 0;
    }
    const entries = this.queue.due(this.batchSize);
    if (!entries.length) {
      return 0;
    }
    this.lastRun = new Date();
    const rebuild = entries.find(entry => entry.key === 'all');
    if (rebuild) {
      await this.attempt([rebuild], () => this.rebuild(builder));
      return entries.length;
    }
    const content = entries.filter(entry => entry.key.startsWith('page:') || entry.key.startsWith('item:'));
    const files = entries.filter(entry => entry.key.startsWith('file:'));
    const unknown = entries.filter(entry => !content.includes(entry) && !files.includes(entry));
    unknown.forEach(entry => {
      this.log('warn', `unknown queue entry ${entry.key} dropped`);
      this.queue.done(entry);
    });
    await this.sendContent(builder, content);
    for (const entry of files) {
      await this.attempt([entry], () => this.sendFile(builder, entry.key.slice('file:'.length)));
    }
    return entries.length;
  }

  /** Runs work for entries: done when it succeeds, failed (and logged) when it throws. */
  async attempt(entries, work) {
    try {
      await work();
      entries.forEach(entry => this.queue.done(entry));
      return true;
    } catch (error) {
      this.log('warn', `sending ${entries.map(entry => entry.key).join(', ')} failed: ${error.message}`);
      entries.forEach(entry => this.queue.failed(entry, error));
      return false;
    }
  }

  /** Builds the documents of content entries and sends them in one upsert and one removal. */
  async sendContent(builder, entries) {
    const upserts = [];
    const removals = [];
    for (const entry of entries) {
      let document = null;
      if (entry.operation === 'upsert') {
        try {
          const [kind, id] = splitKey(entry.key);
          document = kind === 'page' ? await builder.pageDocument(id) : await builder.itemDocument(id);
        } catch (error) {
          this.log('warn', `building ${entry.key} failed: ${error.message}`);
          this.queue.failed(entry, error);
          continue;
        }
      }
      (document ? upserts : removals).push({ entry, document });
    }
    const sent = [];
    if (upserts.length && await this.attempt(upserts.map(({ entry }) => entry), () => this.engine.upsert(upserts.map(({ document }) => document)))) {
      sent.push(...upserts);
    }
    if (removals.length && await this.attempt(removals.map(({ entry }) => entry), () => this.engine.remove(removals.map(({ entry }) => entry.key)))) {
      sent.push(...removals);
    }
    for (const { entry, document } of sent) {
      const now = document ? document.files.map(file => file.digest) : [];
      for (const digest of new Set([...this.queue.listed(entry.key), ...now])) {
        this.queue.enqueue(`file:${digest}`, 'upsert');
      }
      this.queue.setListed(entry.key, now);
    }
  }

  /**
   * Builds and sends the document of a file, or removes it.
   * @returns {Promise<boolean>} whether the file has a document
   */
  async sendFile(builder, digest) {
    const document = await builder.fileDocument(digest);
    if (!document) {
      await this.engine.remove([`file:${digest}`]);
      return false;
    }
    const stored = this.files ? this.files.get(digest) : null;
    if (stored && this.engine.features().extraction) {
      await this.engine.extract(stored, document);
    } else {
      await this.engine.upsert([document]);
    }
    return true;
  }

  /** Sends every document of the current content, then removes all others from the engine. */
  async rebuild(builder) {
    const keys = [];
    const listed = new Map();
    let batch = [];
    const flush = async () => {
      if (batch.length) {
        await this.engine.upsert(batch);
        batch = [];
      }
    };
    const add = async document => {
      if (!document) {
        return;
      }
      keys.push(document.key);
      listed.set(document.key, document.files.map(file => file.digest));
      batch.push(document);
      if (batch.length >= this.batchSize) {
        await flush();
      }
    };
    for (const page of await this.repository.listPages()) {
      await add(await builder.pageDocument(page.id));
    }
    for (const item of await this.repository.listItems({ independentOnly: true })) {
      await add(await builder.itemDocument(item.id));
    }
    await flush();
    const digests = new Set([...listed.values()].flat());
    for (const digest of digests) {
      if (await this.sendFile(builder, digest)) {
        keys.push(`file:${digest}`);
      }
    }
    await this.engine.removeAllExcept(keys);
    this.queue.resetListed();
    for (const [key, list] of listed) {
      this.queue.setListed(key, list);
    }
    this.log('info', `rebuilt the index: ${keys.length} documents`);
  }
}

function splitKey(key) {
  const separator = key.indexOf(':');
  return [key.slice(0, separator), key.slice(separator + 1)];
}

export default SearchWorker;
