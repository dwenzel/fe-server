# Design

## Context

`DocumentRenderer.page()` and `.item()` return the complete HTML string of a document rendered with the set. The pages router sends that string; JSON responses do not pass through it. The manifest is checked entry by entry in `checkManifest` (`src/services/templates/template-set.js`). The server has no HTML parser among its runtime dependencies.

## Goals / Non-Goals

**Goals:**
- Links in any template and in rich text are protected, without changes to templates or to the frontend bundle.
- Output compatible with TYPO3's `data-mailto-token` and `data-mailto-vector`, so the existing decryption script works.

**Non-Goals:**
- Protecting addresses that appear as plain text outside links. TYPO3 protects them only through the link text replacement as well.
- Providing the decryption script in the server: it belongs to the set, as all frontend scripts do.
- Pug or engine-rendered documents outside a set.

## Decisions

### 1. Rewrite the finished document, in the DocumentRenderer

The rewrite runs once on the string `DocumentRenderer` returns, when the manifest switches it on.
- Templates, helpers and data stay as they are.
- Rich text, which reaches the document as raw HTML, is covered too.

Alternative: a helper that templates call. Rejected: it needs changes to the frontend's components, and it misses rich text.

### 2. A start-tag scanner, not a full HTML parser

The module walks the document for `<a` start tags, outside comments, `<script>` and `<style>`, and reads their attributes:
- double-quoted, single-quoted and unquoted values;
- entities decoded in `href`.

For an `href` starting with `mailto:` (case-insensitive), it rebuilds the start tag:
- `href="#"` in place of the original;
- the other attributes in their order;
- then the two data attributes.

The link text up to the matching `</a>` is replaced only when, with whitespace trimmed, it equals the address.

Alternative: a parser dependency such as parse5. Rejected: it re-serialises the whole document, with a risk of changing markup the templates produced, and it adds a dependency for one tag. Documents come from the set's own templates and from published rich text, so a strict tag scanner covers them.

### 3. TYPO3's character shift

The `mailto:` URL, including any query such as `?subject=`, is encrypted as a whole.
- The shift is applied forward in the three ranges.
- `data-mailto-vector` carries the shift, and the script reverses it.
- The values match TYPO3's for the same shift, as a fixture of a contact template shows (`nbjmup+lfjAa.v.h/psh`, vector 1).

### 4. Manifest entry

`emailProtection: { shift?: 1..9, at?: string, lastDot?: string }`:
- An empty object switches protection on with shift 1 and no replacements.
- `at` replaces `@`, and `lastDot` replaces the last dot of the domain, in visible addresses.

## Risks / Trade-offs

- **[Unusual markup is missed]** A `mailto:` link built in a way the scanner does not recognise stays unprotected. → Tests cover the quoting variants and entities; the failure mode is an unprotected but working link.
- **[Cost per document]** One linear pass over the HTML. → Measured with the rendering benchmark; small against rendering itself.
- **[Weak protection]** A character shift stops only simple harvesters, as in TYPO3 today. → Accepted by the user; it can be replaced later without a change to content.
