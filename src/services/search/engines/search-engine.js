/**
 * The interface of a search engine adapter. The server is the engine's only client: it sends the
 * documents the builder makes (see document-builder.js) and the queries the search route accepts.
 *
 * A query:
 *   { text, locale?, types?: string[], section?, filters?: { name: value }, filterNames: string[],
 *     page: 1.., size }
 * Its answer:
 *   { total, hits: [{ kind, id, type, address, title, snippet, summary?, date?, image?, fields,
 *     referrers? }], counts: { type: { value: n }, <filter>: { value: n } } }
 * A snippet is HTML: text escaped, the found words in <mark>.
 */

/** Marks around found words in snippets, from the private use area; replaced by <mark> after escaping. */
export const MARK_START = '\ue000';
export const MARK_END = '\ue001';

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** A snippet with marks as HTML: white space collapsed, the text escaped, the marked words in <mark>. */
export function snippetHtml(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[&<>"']/g, character => HTML_ESCAPES[character])
    .replaceAll(MARK_START, '<mark>')
    .replaceAll(MARK_END, '</mark>');
}

/** Thrown by an adapter when the engine cannot answer; the message stays in the server's log. */
export class SearchUnavailable extends Error {
  constructor(message) {
    super(message);
    this.name = 'SearchUnavailable';
  }
}

const notImplemented = name => new Error(`${name} is not implemented by this search engine`);

export class SearchEngine {
  /** What the engine offers: { stemming, extraction, facets, highlighting }. */
  features() { throw notImplemented('features'); }

  /** Whether the engine answers: { ok: true } or { ok: false, problem }. */
  async health() { throw notImplemented('health'); }

  /** Adds or replaces documents by key. */
  async upsert(documents) { throw notImplemented('upsert', documents); }

  /** Removes documents by key; unknown keys are ignored. */
  async remove(keys) { throw notImplemented('remove', keys); }

  /** Removes every document whose key is not in the list (after a rebuild). */
  async removeAllExcept(keys) { throw notImplemented('removeAllExcept', keys); }

  /** Sends a file for text extraction as part of its document; only when features().extraction. */
  async extract(file, document) { throw notImplemented('extract', file, document); }

  /** Runs a query; throws SearchUnavailable when the engine cannot answer. */
  async query(request) { throw notImplemented('query', request); }
}

export default SearchEngine;
