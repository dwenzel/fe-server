# Changelog

## 0.1.0 – 2026-12-23

First release. Fortlet has been tried with a real website of about 1,700 pages (see [Evaluation](https://dwenzel.github.io/fe-server/evaluation/)). The interface may still change before 1.0.

### Content

- Pages and items, with items held in named slots; items embedded in a page or published on their own and used in many places.
- Type definitions in JSON Schema: every page and item is checked against its type on receipt.
- Selections: lists of pages or items by type, filter and order, or picked by id, resolved on delivery.
- Shared data, such as contacts or settings used on many pages.
- Batches: many pages and items in one request, applied together.
- Targets and publishing status.
- Files: upload by content digest, delivery with byte ranges; file redirects as a provisional bridge to the source.
- Locales and time zone per site.

### Templates

- Template sets built from an existing frontend: Handlebars templates, layouts, partials and helpers, deployed to the server without the CMS.
- Menus, email protection, formatting helpers.

### Delivery

- Endpoints: data of other systems, proxied and cached.
- Page cache in memory.
- Compression of responses (brotli, gzip), with compressed copies of cached pages; can be switched off behind a reverse proxy.

### Known limitations

- One process; the page cache is not shared and is cleared completely on every publish.
- The server does not exit on SIGTERM; stop it with SIGKILL.
- Not published to npm yet.
