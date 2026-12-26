/**
 * The Content Security Policy of rendered pages: the directives a set declares in its manifest
 * (`contentSecurityPolicy`), plus the SHA-256 hashes of the inline scripts of each page, so the
 * scripts the set wrote run and injected ones do not.
 *
 * Inline scripts are found with a small scanner instead of an HTML parser: a `<script` start tag
 * without a `src` attribute, and its content up to the first `</script`, which is where the HTML
 * parser ends script data in the cases sets use. The hash is taken over the UTF-8 bytes of exactly
 * that content, as browsers compute it.
 */
import crypto from 'crypto';

/** Directives of CSP Level 3 a set may declare; reporting is the operator's setting. */
export const CSP_DIRECTIVES = [
  'default-src', 'child-src', 'connect-src', 'fenced-frame-src', 'font-src', 'frame-src', 'img-src',
  'manifest-src', 'media-src', 'object-src', 'script-src', 'script-src-attr', 'script-src-elem',
  'style-src', 'style-src-attr', 'style-src-elem', 'worker-src',
  'base-uri', 'sandbox', 'form-action', 'frame-ancestors',
  'upgrade-insecure-requests', 'block-all-mixed-content', 'require-trusted-types-for', 'trusted-types'
];

/** Directives that may be declared without sources. */
const WITHOUT_SOURCES = ['sandbox', 'upgrade-insecure-requests', 'block-all-mixed-content', 'trusted-types'];

/** The directives that receive the hashes of inline scripts, when the set declares them. */
const SCRIPT_DIRECTIVES = ['script-src', 'script-src-elem'];

/**
 * Checks the manifest entry `contentSecurityPolicy`.
 * @param {*} policy
 * @returns {string[]} problems, each naming the directive
 */
export function checkContentSecurityPolicy(policy) {
  const prefix = 'manifest entry "contentSecurityPolicy"';
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    return [`${prefix} must be an object of directives and lists of sources`];
  }
  const problems = [];
  for (const [directive, sources] of Object.entries(policy)) {
    if (directive === 'report-uri' || directive === 'report-to') {
      problems.push(`${prefix}: ${directive} is set by the operator (CSP_REPORT_URI), not by the set`);
    } else if (!CSP_DIRECTIVES.includes(directive)) {
      problems.push(`${prefix} has the unknown directive "${directive}"`);
    } else if (!Array.isArray(sources) || sources.some(source => typeof source !== 'string' || source.trim() === '')
      || (sources.length === 0 && !WITHOUT_SOURCES.includes(directive))) {
      problems.push(`${prefix}: ${directive} must be a list of sources (non-empty texts)`);
    } else if (sources.some(source => /[;,\r\n]/.test(source))) {
      problems.push(`${prefix}: a source of ${directive} contains a semicolon, comma or line break`);
    }
  }
  return problems;
}

// The next script start tag or comment; a comment cannot hold elements, so its scripts are skipped
const SCRIPT_OR_COMMENT = /<script(?=[\s/>])|<!--/gi;
const SCRIPT_END = /<\/script/i;
const SRC_ATTRIBUTE = /^src$/i;

/**
 * The attributes of a start tag from just after its name; the index after its `>`.
 * @returns {{ names: string[], end: number }}
 */
function readStartTag(html, from) {
  const names = [];
  let i = from;
  while (i < html.length) {
    const char = html[i];
    if (char === '>') {
      return { names, end: i + 1 };
    }
    if (/[\s/]/.test(char)) {
      i += 1;
      continue;
    }
    const name = /^[^\s/>=]+/.exec(html.slice(i, i + 256));
    const attribute = name ? name[0] : char;
    names.push(attribute);
    i += attribute.length;
    while (/\s/.test(html[i] || '')) {
      i += 1;
    }
    if (html[i] === '=') {
      i += 1;
      while (/\s/.test(html[i] || '')) {
        i += 1;
      }
      const quote = html[i];
      if (quote === '"' || quote === '\'') {
        const close = html.indexOf(quote, i + 1);
        i = close === -1 ? html.length : close + 1;
      } else {
        while (i < html.length && !/[\s>]/.test(html[i])) {
          i += 1;
        }
      }
    }
  }
  return { names, end: html.length };
}

/**
 * The contents of the inline scripts of an HTML document, in order.
 * @param {string} html
 * @returns {string[]}
 */
export function inlineScriptsOf(html) {
  const scripts = [];
  const scan = new RegExp(SCRIPT_OR_COMMENT.source, 'gi');
  let match;
  while ((match = scan.exec(html)) !== null) {
    if (match[0] === '<!--') {
      const end = html.indexOf('-->', match.index + 4);
      scan.lastIndex = end === -1 ? html.length : end + 3;
      continue;
    }
    const tag = readStartTag(html, match.index + match[0].length);
    const rest = html.slice(tag.end);
    const close = SCRIPT_END.exec(rest);
    const content = close ? rest.slice(0, close.index) : rest;
    if (!tag.names.some(name => SRC_ATTRIBUTE.test(name))) {
      scripts.push(content);
    }
    scan.lastIndex = tag.end + content.length;
  }
  return scripts;
}

/** The CSP source of a script's content: 'sha256-<base64>'. */
export function hashSourceOf(script) {
  return `'sha256-${crypto.createHash('sha256').update(script, 'utf8').digest('base64')}'`;
}

/**
 * The policy of one page: the declared directives, with the hashes of its inline scripts in
 * script-src (made from default-src when not declared) and script-src-elem, and the report target.
 * @param {Object<string, string[]>} declared - the manifest entry
 * @param {string} html - the rendered page
 * @param {string|null} [reportUri]
 * @returns {string} the header value
 */
export function pagePolicyOf(declared, html, reportUri = null) {
  const directives = Object.entries(declared).map(([name, sources]) => [name, [...sources]]);
  const hashes = [...new Set(inlineScriptsOf(html).map(hashSourceOf))];
  if (hashes.length) {
    const named = new Map(directives);
    if (!named.has('script-src') && named.has('default-src')) {
      const scriptSrc = [...named.get('default-src')];
      directives.push(['script-src', scriptSrc]);
      named.set('script-src', scriptSrc);
    }
    for (const name of SCRIPT_DIRECTIVES) {
      const sources = named.get(name);
      if (sources) {
        sources.push(...hashes.filter(hash => !sources.includes(hash)));
      }
    }
  }
  if (reportUri) {
    directives.push(['report-uri', [reportUri]]);
  }
  return directives.map(([name, sources]) => [name, ...sources].join(' ')).join('; ');
}
