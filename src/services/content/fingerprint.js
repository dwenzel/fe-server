/**
 * Fingerprint of a published document: a hash of its canonical form, in which object keys are
 * sorted at every depth. Identical content gives the same fingerprint, whatever the key order.
 */
import { createHash } from 'node:crypto';

function canonical(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter(key => value[key] !== undefined)
      .map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** @returns {string} e.g. sha256:3f2a… */
export function fingerprintOf(document) {
  return `sha256:${createHash('sha256').update(canonical(document)).digest('hex')}`;
}

/** The publication record of a document published now. */
export function publicationOf(document, now = new Date()) {
  return { publishedAt: now.toISOString(), fingerprint: fingerprintOf(document) };
}
