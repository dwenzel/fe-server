# Proposal

## Why

Editors often choose the entries of a list by hand: a teaser list of pages in a fixed order, or a teaser for exactly one page. A selection today always names a type and picks by filters and an ordering; it cannot pick content an editor named, in the editor's order. A publisher would have to deliver such lists as copies of the pages' data, which go stale when a picked page changes and differ in shape from the lists that selections deliver.

Download lists show the size of each file in readable form, such as `1.23 MB`. Templates cannot format a number of bytes, and a size sent as finished text loses the number and the language of the page.

## What Changes

- **Picked entries:** a selection may list the ids of the items or pages to pick (`ids`). The entries come in the listed order, ids the server does not hold are left out, and `type` becomes optional when `ids` is given. A stated type, filters and `below` further restrict the listed entries; a stated ordering replaces the listed order; limit and offset apply. In a page, the holding page is still not picked. The locale rule does not apply to listed pages: the publisher lists the language version to show, following the site's fallback settings, for example a German page in an English list.
- **`formatFileSize`:** a Handlebars helper that formats a number of bytes with a unit, in the effective locale of the page or a locale passed to it, for example `1,23 MB` for `de-DE` and `1.23 MB` for `en-US`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `content-selections`: a selection may name the entries to pick; the requirements on the form of a selection and on what it picks change.
- `template-rendering`: a helper to format file sizes.

## Impact

- **Code:** `src/services/content/selections.js` (schema, checks, resolution), both repositories' `selectItems` and `selectPages`, `src/services/templates/handlebars-helpers.js`; unit, repository contract and functional tests; the README.
- **Public query API:** unchanged; it does not accept `ids`.
- **Publishers and sets:** additive. Existing selections deliver the same results.
- **Change `selection-speed`:** both change the SQLite translation of selections. The ids form restricts by primary key and does not use the per-type ordering of that change; whichever is implemented second rebases onto the other.
