/**
 * Batch API: publications and removals of pages and independent items in one request.
 *
 *   POST /api/v1/backend/batch
 *   { "entries": [
 *       { "action": "publish", "page": { ...page } },
 *       { "action": "publish", "item": { ...item } },
 *       { "action": "remove", "page": "<id>" },
 *       { "action": "remove", "item": "<id>" } ] }
 *
 * Each entry is validated and applied as the single request for it would be (POST or PUT, DELETE),
 * one entry at a time under the write lock, so a request waits at most for the entry being written.
 * A rejected entry does not stop the others. The entries are applied in an order that respects
 * their dependencies within the batch: published items before what refers to them, parent pages
 * before their children, removed child pages before their parents, and removed items last.
 * The answer reports every entry in the order it was sent.
 */
import { Router } from 'express';
import { validateApiKey } from './auth.js';

const isPlainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** A response object that records what a handler answers. */
function recorder() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
    type() { return this; }
  };
}

/** The ids of the independent items an item or page refers to with { ref }, at any depth of its slots. */
function referencedIds(content, ids = new Set()) {
  if (!content || !isPlainObject(content.slots)) {
    return ids;
  }
  for (const entries of Object.values(content.slots)) {
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (isPlainObject(entry) && typeof entry.ref === 'string') {
        ids.add(entry.ref);
      } else if (isPlainObject(entry)) {
        referencedIds(entry, ids);
      }
    }
  }
  return ids;
}

/**
 * Orders entries so that each comes after the entries it depends on; entries in a cycle keep the
 * order they were sent in, after the others.
 * @param {Array<Object>} entries
 * @param {(entry: Object) => Array<Object>} dependenciesOf - entries of the same list
 */
function ordered(entries, dependenciesOf) {
  const result = [];
  const state = new Map();
  const visit = entry => {
    if (state.get(entry) === 'done' || state.get(entry) === 'visiting') {
      return;
    }
    state.set(entry, 'visiting');
    dependenciesOf(entry).forEach(visit);
    state.set(entry, 'done');
    result.push(entry);
  };
  entries.forEach(visit);
  return result;
}

export class BatchMiddleware {
  /**
   * @param {Object} logger
   * @param {import('./pages.js').default} pagesMiddleware
   * @param {import('./items.js').default} itemsMiddleware
   */
  constructor(logger, pagesMiddleware, itemsMiddleware) {
    this.logger = logger;
    this.pages = pagesMiddleware;
    this.items = itemsMiddleware;
    this.router = Router();
    this.router.use(validateApiKey);
    this.router.post('/', this.handleBatch.bind(this));
  }

  getRouter() {
    return this.router;
  }

  async handleBatch(req, res) {
    if (!isPlainObject(req.body) || !Array.isArray(req.body.entries)) {
      return res.status(400).json({ error: 'a batch must be an object with a list of entries' });
    }
    const results = await this.apply(req.body.entries);
    const applied = results.filter(result => result.status !== 'rejected').length;
    this.logger.info(`Batch of ${results.length} entries: ${applied} applied, ${results.length - applied} rejected`);
    res.status(200).json({ applied, rejected: results.length - applied, results });
  }

  /**
   * Applies the entries of a batch.
   * @returns {Promise<Array<Object>>} one result per entry, in the order sent
   */
  async apply(rawEntries) {
    const results = new Array(rawEntries.length);
    const entries = [];
    rawEntries.forEach((raw, index) => {
      const entry = this.parse(raw, index);
      if (entry.problem) {
        results[index] = { index, status: 'rejected', statusCode: 400, error: entry.problem };
      } else {
        entries.push(entry);
      }
    });

    // A removed page goes before the removed pages above it: the deeper, the earlier
    for (const entry of entries.filter(e => e.action === 'remove' && e.kind === 'page')) {
      entry.depth = (await this.pages.ancestorsOf(entry.id)).length;
    }
    for (const entry of this.order(entries)) {
      results[entry.index] = await this.applyEntry(entry, results);
    }
    return results;
  }

  /** Reads an entry: { index, action, kind, id, content? } or { index, problem }. */
  parse(raw, index) {
    if (!isPlainObject(raw) || !['publish', 'remove'].includes(raw.action)) {
      return { index, problem: 'an entry must have the action publish or remove' };
    }
    const kinds = ['page', 'item'].filter(kind => raw[kind] !== undefined);
    if (kinds.length !== 1) {
      return { index, problem: 'an entry must name either a page or an item' };
    }
    const [kind] = kinds;
    const value = raw[kind];
    if (raw.action === 'publish') {
      if (!isPlainObject(value) || typeof value.id !== 'string') {
        return { index, problem: `a published ${kind} must be an object with an id` };
      }
      return { index, action: 'publish', kind, id: value.id, content: value };
    }
    if (typeof value !== 'string' || value === '') {
      return { index, problem: `a removal names the id of the ${kind}` };
    }
    return { index, action: 'remove', kind, id: value };
  }

  /**
   * Published items (each after the items it refers to), published pages (each after its parent),
   * removed pages (each after the pages below it), removed items.
   */
  order(entries) {
    const group = (action, kind) => entries.filter(entry => entry.action === action && entry.kind === kind);
    const publishedItems = group('publish', 'item');
    const publishedPages = group('publish', 'page');
    const itemsById = new Map(publishedItems.map(entry => [entry.id, entry]));
    const pagesById = new Map(publishedPages.map(entry => [entry.id, entry]));
    return [
      ...ordered(publishedItems, entry => [...referencedIds(entry.content)].map(id => itemsById.get(id)).filter(Boolean)),
      ...ordered(publishedPages, entry => (pagesById.has(entry.content.parent) ? [pagesById.get(entry.content.parent)] : [])),
      ...group('remove', 'page').sort((a, b) => b.depth - a.depth),
      ...group('remove', 'item')
    ];
  }

  async applyEntry(entry, results) {
    const outcome = entry.action === 'publish'
      ? await (entry.kind === 'page' ? this.publishPage(entry, results) : this.publishItem(entry))
      : await (entry.kind === 'page' ? this.removePage(entry) : this.removeItem(entry));
    const result = { index: entry.index, action: entry.action, kind: entry.kind, id: entry.id, status: outcome.status };
    if (outcome.status === 'rejected') {
      result.statusCode = outcome.statusCode;
      Object.assign(result, outcome.body);
    } else if (outcome.fingerprint) {
      result.fingerprint = outcome.fingerprint;
    }
    return result;
  }

  /** Runs a chain of route handlers as the single request would, and records the answer. */
  async run(chain, req) {
    const res = recorder();
    await chain(req, res);
    return res;
  }

  async publishPage(entry, results) {
    const parentResult = results.find(result => result && result.kind === 'page' && result.action === 'publish' && result.id === entry.content.parent);
    if (parentResult && parentResult.status === 'rejected') {
      return {
        status: 'rejected',
        statusCode: 400,
        body: { error: 'Invalid page', violations: [{ id: entry.id, location: '/parent', message: `parent page ${entry.content.parent} was rejected in this batch` }] }
      };
    }
    const exists = await this.pages.hasPage(entry.id);
    const req = { body: entry.content, params: { id: entry.id }, method: exists ? 'PUT' : 'POST' };
    const chain = this.pages.exclusive(this.pages.validatePage, exists ? this.pages.updatePage.bind(this.pages) : this.pages.createPage.bind(this.pages));
    return this.outcome(await this.run(chain, req), exists ? 'replaced' : 'created');
  }

  async publishItem(entry) {
    const exists = await this.items.contentStore.hasItem(entry.id);
    const req = { body: entry.content, params: { id: entry.id }, method: exists ? 'PUT' : 'POST' };
    const chain = this.items.exclusive(exists ? this.items.updateItem.bind(this.items) : this.items.createItem.bind(this.items));
    return this.outcome(await this.run(chain, req), exists ? 'replaced' : 'created');
  }

  async removePage(entry) {
    const req = { params: { id: entry.id }, method: 'DELETE' };
    return this.outcome(await this.run(this.pages.exclusive(this.pages.deletePage.bind(this.pages)), req), 'removed');
  }

  async removeItem(entry) {
    const req = { params: { id: entry.id }, method: 'DELETE' };
    return this.outcome(await this.run(this.items.exclusive(this.items.deleteItem.bind(this.items)), req), 'removed');
  }

  outcome(res, status) {
    if (res.statusCode < 300) {
      return { status, fingerprint: isPlainObject(res.body) ? res.body.fingerprint : undefined };
    }
    return { status: 'rejected', statusCode: res.statusCode, body: isPlainObject(res.body) ? res.body : { error: String(res.body) } };
  }
}
