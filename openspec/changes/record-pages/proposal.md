# Proposal

## Why

Browser applications on a page often show a list of records that come from another system through an endpoint, such as job ads, and link each record to an address of its own below a detail page, such as `/careers/job/job-title-48229445`. A CMS resolves such addresses itself: it looks the record up, renders the detail page with the record (its title, its canonical address) and answers 404 for unknown records. Fortlet has no page at such addresses, so the links answer 404 and the detail view is missing. Board #677; the job list itself already runs on Fortlet through the endpoint proxy.

## What Changes

- A template set can declare **record pages** in its manifest: per page type, the configured endpoint whose answer holds the records, where the list is in that answer, the field that identifies a record, how the key is taken from the last part of the address, and optionally a fixed path segment between the page and the record (e.g. `job`).
- An address below a page of such a type, in the declared form, resolves to that page together with one record. The server looks the record up in the endpoint's kept answer, with the endpoint proxy's lifetime, refresh and fallback:
  - a known record: the page renders with the record available to its templates as `record` (in the shell, the page templates and the item templates), so the set can show the record's title, pass its key to an application and write a canonical address per record;
  - an unknown key, an address part that does not have the declared form or breaks the limits (length, characters), or a deeper address: 404, with the page as the context of the error answer;
  - no usable answer from the endpoint and nothing kept: 502, or 504 on a timeout, as the endpoint proxy answers.
- The page itself, at its own address, renders as before, without `record`.
- Page cache: a record address is kept per address like a page, cleared by the same writes as its page, and expires no later than the endpoint answer it was rendered from; an answer rendered from an answer past its lifetime is not kept. Browsers get no longer lifetime than that either.
- The manifest is checked when the set is validated: an unknown page type, a missing or invalid option, a segment that is not a valid slug; each problem names the page type and the option. `record` becomes a reserved name for shared data and menus, as `search` is. An endpoint that the server does not configure is reported as a warning at activation, and its record addresses answer 404.
- JSON delivery of a record address returns the page with the record under `record`.
- Documentation (templates: record pages; operators: endpoints), CHANGELOG. Generic; nothing specific to a client.

Not part of this change: record pages in the search index, checking the name part of the address against the record (any name with a known key is accepted, as the CMS does), and records from a source other than a configured endpoint.

## Capabilities

### New Capabilities
- `record-pages`: addresses below a page that name a record of a configured endpoint; resolution, lookup, the data the templates receive, error answers, caching and limits.

### Modified Capabilities
- `page-delivery`: path resolution allows the record part below a record page instead of answering 404 for it.
- `template-deployment`: the manifest may declare record pages, which are checked before activation; `record` is reserved as a shared data name.

## Impact

- Code: `src/services/templates/template-set.js` (manifest section and checks), a new `src/services/records/` (declarations, key extraction, lookup in the endpoint answer), `src/middleware/pages/slugResolver.js` (record part after the nearest page), `src/routers/pagesRouter.js` (render with `record`, error answers), `src/services/endpoints/endpoint-proxy.js` (the age of a kept answer for the lookup), `src/middleware/pageCache.js` (lifetime per entry from the record lookup), `src/server.js` (wiring).
- Example set: an optional record page declaration if it fits without an endpoint; otherwise tests use a stub source.
- Documentation: `documentation/templates/` (new page on record pages, manifest reference), `documentation/operators/endpoints.md`, CHANGELOG.
- Downstream: a project maps its detail page to a page type declared as record page and sets the address of record links in its templates (e.g. an application's detail path and the key of the shown record).
