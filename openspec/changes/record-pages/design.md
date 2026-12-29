# Design

## Context

- Path resolution (`slugResolver`) matches segments against child slugs with `repository.resolveNearest(segments)`. For an unmatched address it already returns the nearest stored page (`req.nearestPage`), which error answers use as context.
- Pages of a Handlebars set render through `documents.page(page, { shared })`. Results pages already show how request-dependent data reaches the templates: `pagesRouter` adds `search` to the shared data, and the set's manifest names the results page type (`search.results`). `search` is reserved as a shared data name in `template-set.js`.
- The endpoint proxy (`EndpointProxy.answer(name, rawQuery, headers)`) keeps answers per endpoint and query string with `fetchedAt`, and returns `HIT`, `STALE` or `MISS`. It does not return the age of the answer.
- The page cache keys pages by format and path (`PageCache.key`), so each record address gets its own entry without a change to the key. `markPageResponse(res, lifetime)` already carries a lifetime per entry (client caching, 0.13.0), and the dependency tracking of a render applies to whatever the render reads.

## Goals / Non-Goals

**Goals:**
- One generic mechanism, declared by the set, that needs no code in the set and nothing from the content source.
- No source request for an address that cannot name a record.
- The application on the page and the record page share one kept endpoint answer.

**Non-Goals:**
- Records from anything but a configured endpoint; records in the search index or in menus.
- Redirecting to a canonical record address when the name part differs. Templates can write a canonical link from the record's fields.
- Pug and Mustache sets: they receive `record` through the same shared data if the engine path supports it, but the change is tested with Handlebars only.

## Decisions

**Declared in the manifest, keyed by page type.** Like the results type of the search section. The page type is the set's vocabulary, and a project maps its detail page to that type. Alternatives: a property on the page published by the source (the source would have to know the server's endpoint names, and a page could claim any endpoint), or a declaration in the type definition file (type definitions describe the content's schema; the manifest already holds request-time behaviour such as search, views and error templates).

**Key extraction without regular expressions.** `match: whole | last | first` with a separator covers `<name>-<key>`, `<key>-<name>` and `<key>`. A pattern in the set would be code-like and open to expensive patterns. If a site needs another form, a further `match` value can be added.

**Lookup through the endpoint proxy.** A new method of `EndpointProxy` returns the answer together with its age (or the time it expires), so the record lookup uses the same keep, refresh, fallback and request sharing as `/endpoints/<name>`. Only `Accept: application/json` and the visitor's `Accept-Language` are passed; the kept answer's key (endpoint and query) does not include headers, as today.

**Parsed answers are reused.** The proxy keeps the raw body. The record service keeps, per kept body, an index from key (as text) to record, in a `WeakMap` keyed by the body buffer, so an answer is parsed once and not on every record request. When the proxy replaces the body, the old index goes with it.

**Resolution in the slug resolver.** When `resolveNearest` stops below the root, the resolver checks whether the nearest page's type is declared and the rest of the segments has the declared form (segment, one record part within the limits, a key). Only then does it look the record up, and it sets `req.resolvedPage` and `req.record`. Unknown records, a missing endpoint and wrong forms leave `req.nearestPage`, so the existing 404 answer with the page as context applies. A source failure sets an error status that the router answers with 502/504 through `sendErrorPage`.

**Templates receive `record` as shared data.** As `search`: `{ ...shared, record: { ...fields, key } }`. JSON delivery adds `record` to the page JSON. If a record has a field `key`, the key from the address replaces it; the docs say so.

**Cache lifetime.** The router passes `min(page lifetime, endpoint lifetime − age)` to `markPageResponse`. An answer from a `STALE` endpoint answer is marked not cacheable (lifetime 0, which `markPageResponse` and the page cache treat as "do not keep"; to be confirmed against the page cache's handling of 0, else a separate flag). The browser lifetime follows the same value through the client cache middleware.

**Endpoint not configured.** A warning at activation and 404 for record addresses, not a refusal: sets are validated without knowing every server's settings (a development server often has no `ENDPOINTS`), and refusing would block a set that is otherwise fine.

## Risks / Trade-offs

- [Many addresses with known keys and different names fill the page cache] → Each entry expires with the endpoint answer, the memory backend has a size limit with least-recently-used eviction, and only known keys are rendered and kept.
- [A large endpoint answer parsed for the index] → Bounded by `ENDPOINT_MAX_SIZE`; parsed once per kept answer.
- [A record removed at the source stays visible until the answer expires] → The same holds for the application's list today; the endpoint lifetime bounds it.
- [Soft duplicates: the same record under several names] → Templates can write a canonical link built from the record's fields; a redirect can be added later without changing the declaration.

## Migration Plan

Additive. Sets without `records` behave as before. A project adds a page type for its detail page, declares it under `records`, maps the detail page to it and writes record links in the form it declared. Rollback: remove the declaration; record addresses answer 404 again.

## Open Questions

- Whether `markPageResponse` with lifetime 0 already means "do not keep" in the page cache, or needs its own flag; to be settled in implementation, the behaviour in the spec stays the same. Settled: a page lifetime of 0 means "browsers revalidate", and the page cache keeps such pages, so `markPageResponse` takes a separate `keepFor` limit (seconds). It bounds the page cache entry and `max-age`/`s-maxage`; 0 keeps nothing.
