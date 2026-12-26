## Context

See proposal.md for the motivation. The security headers of 0.7.0 are set by one middleware for every response (`src/middleware/securityHeaders.js`, settings in `src/config/security-headers.js`). Rendered pages are kept by the page cache as body, media type and compressed copies (`src/services/cache/page-cache.js`); a cached page is delivered without rendering. Sets of real projects contain inline scripts in templates (newsletter forms, consent tools, configuration objects for frontend apps), style attributes, and embeds of other hosts.

## Goals / Non-Goals

**Goals:**
- A policy that blocks scripts the set did not write and content the set does not expect, without forbidding the inline scripts sets need.
- No work per request for cached pages; compressed copies stay valid.
- A safe introduction: report-only by default, so a project sees violations before anything is blocked.

**Non-Goals:**
- Collecting violation reports in the server. `CSP_REPORT_URI` points to any collector; a report endpoint of the server can follow later.
- Inline event handler attributes (`onclick=`) and `javascript:` addresses. They cannot be allowed by script hashes without `'unsafe-hashes'`; sets should not use them, and the documentation says so.
- A policy for JSON answers or the backend API: they are not documents a browser renders.

## Decisions

**Policy from the manifest, hashes from the rendered page.** The set lists its sources; the server adds `'sha256-…'` sources for the inline scripts it finds in the HTML it rendered. Alternatives: a nonce per response, rejected because cached pages and their compressed copies would have to be rewritten per request (asked and decided by the user); `'unsafe-inline'`, rejected because it allows any injected inline script.

**Finding inline scripts with a small scanner, no new dependency.** The scanner walks the rendered HTML for `<script` start tags without a `src` attribute and takes the content up to the first `</script` (case-insensitive), which is where the HTML parser ends script data in the common case. The hash is SHA-256 over the UTF-8 bytes of exactly that content, as browsers compute it. Alternative: an HTML parser package (parse5); rejected to keep the runtime dependencies small (the server dropped cheerio for the same reason), and because only one element kind is needed. The scanner is tested against the hashes a browser reports for typical scripts (with and without leading newlines, with `<!--`, with non-ASCII text, `type="application/ld+json"`).

**Hashes kept with the cache entry.** The page cache entry gets a `policy` (the finished header value, without the mode); compressed copies share it. The mode is applied when the answer is sent, so changing `CONTENT_SECURITY_POLICY` does not require clearing the cache. Activating another set already clears the page cache, so a changed manifest policy reaches all pages.

**Header names by mode, one header.** `report-only` sends `Content-Security-Policy-Report-Only`, `enforce` sends `Content-Security-Policy`. Both at once (enforce a strict part, report a stricter one) is not offered; a project moves from report-only to enforce when the reports are clean.

**Default `report-only`.** Sending an enforced policy by default could break pages of sets that declare an incomplete policy. Report-only shows the problems in the browser console and, with `CSP_REPORT_URI`, at a collector, without breaking anything. The CHANGELOG and the documentation recommend switching to `enforce` after a test period.

**Validation of the manifest policy.** Directive names from the CSP Level 3 list (fetch, document, navigation and reporting directives); `report-uri` and `report-to` are not accepted in the manifest, since reporting is the operator's setting. Sources are not checked in detail (hosts, schemes, keywords), only for characters that would end a directive or the header (`;`, `,`, line breaks). Directives that take no sources (`sandbox`, `upgrade-insecure-requests`, `block-all-mixed-content`, `trusted-types`) may have an empty list; all others need at least one source.

**Hashes also in `script-src-elem`.** Browsers use `script-src-elem` instead of `script-src` for script elements when it is declared, so a declared `script-src-elem` receives the hashes too.

**Fixed policies for managed files.** SVG files keep the policy they have carried since 0.7.0, `default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox`, enforced in every mode: an SVG can hold scripts, and its protection must not become report-only by default (decided by the user). `img-src data:` keeps images embedded in SVGs. Other managed files get `default-src 'none'; style-src 'unsafe-inline'; sandbox` in the chosen mode, so a file of another type opened directly cannot run script or reach anything once the mode is `enforce`.

## Risks / Trade-offs

- [A template writes a request value (such as a search query) into an inline script: the hash then allows that script, including an injected part] → Handlebars escapes values for HTML, not for script context; the documentation states that request values must not be written into inline scripts, and the search results template of the example set does not. Pages with a query are not kept in the page cache, so such a hash is never reused for another request.
- [Inline scripts that come with published content (rich text with an embed code) are hashed too] → Published content is trusted input from the content source; the policy protects against injection through requests and third-party script sources, not against the editors of the site.
- [The scanner disagrees with the browser on unusual markup, and the browser blocks a script] → Report-only by default shows it; the tests cover the cases sets use.
- [Style attributes need `style-src 'unsafe-inline'`] → The set declares it if it needs it; style injection is a smaller risk than script injection.

## Migration Plan

Additive. Without a manifest policy, pages carry no policy; managed files carry the file policy as report-only. A project adds `contentSecurityPolicy` to its set, watches reports, then sets `CONTENT_SECURITY_POLICY=enforce`. Rollback: `CONTENT_SECURITY_POLICY=off`.
