/**
 * Sends the Content Security Policy of the active set with HTML documents (see
 * services/content-security-policy.js), in the header the mode chooses:
 * Content-Security-Policy-Report-Only for report-only, Content-Security-Policy for enforce.
 *
 * The policy of a page is computed once, when the page is rendered. The page cache keeps it with
 * the page (without the report target), and a cached page is sent with it (see
 * middleware/pageCache.js), so cached pages and their compressed copies are not read again. The
 * mode and the report target are applied when the answer is sent: changing them needs no
 * clearing of the cache.
 */
import { pagePolicyOf } from '../services/content-security-policy.js';

export const POLICY_HEADERS = {
  'report-only': 'Content-Security-Policy-Report-Only',
  enforce: 'Content-Security-Policy'
};

const isHtml = (res, body) => {
  const type = res.get('Content-Type');
  return type ? /^text\/html\b/i.test(type) : typeof body === 'string';
};

/**
 * @param {{ mode: string, reportUri: string|null }} settings - from config/content-security-policy.js
 * @param {() => Object<string, string[]>|undefined} declaredPolicy - the manifest entry of the active set
 * @returns {{ middleware: import('express').RequestHandler, policyFor: (body: string|Buffer) => string|null,
 *   apply: (res: import('express').Response, policy: string|null) => void }}
 */
export function createContentSecurityPolicy(settings, declaredPolicy) {
  const header = POLICY_HEADERS[settings.mode] || null;

  /** The policy of a rendered document, without report target; null if the set declares none. */
  const policyFor = (body) => {
    const declared = declaredPolicy();
    return declared ? pagePolicyOf(declared, Buffer.isBuffer(body) ? body.toString('utf8') : String(body)) : null;
  };

  /** Sets the header of the mode, with the report target; nothing with mode off or without policy. */
  const apply = (res, policy) => {
    if (header && policy) {
      res.setHeader(header, settings.reportUri ? `${policy}; report-uri ${settings.reportUri}` : policy);
    }
  };

  const middleware = (req, res, next) => {
    if (!header) {
      return next();
    }
    const send = res.send.bind(res);
    res.send = (body) => {
      res.send = send;
      // A route that sets a policy of its own (managed files) or a cached page keeps it
      if ((typeof body === 'string' || Buffer.isBuffer(body)) && isHtml(res, body)
        && !res.get(POLICY_HEADERS.enforce) && !res.get(POLICY_HEADERS['report-only'])) {
        apply(res, Object.hasOwn(res.locals, 'pagePolicy') ? res.locals.pagePolicy : policyFor(body));
      }
      return send(body);
    };
    return next();
  };

  return { middleware, policyFor, apply };
}
