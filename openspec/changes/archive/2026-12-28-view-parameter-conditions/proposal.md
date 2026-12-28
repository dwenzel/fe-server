## Why

Views (change `query-views`) serve browser applications from the server's own content. A first real application, a media library that loaded its list and filters from the source system, needs two things views cannot express yet:

- **Conditions relative to the day.** The application asks for current entries (no parameter) or archived ones (`archive=1`). An entry is current while its archive date is today or later, archived once it has passed. A parameter can only add an `equals` or `in` filter, and nothing applies when it is absent. A published flag "archived" would go stale the day the date passes.
- **Shared parts chosen by a parameter.** The answer carries settings (for example fallback images per entry type) and filter labels that differ per site the application names with a parameter (`siteId`), and fall back to general ones when it names none. Today a shared part has one fixed path per view, so one shared document per locale cannot serve several sites.

## What Changes

- A parameter bound to a filter may map its values to **conditions**: an object with `equals`, `in`, or a range with `from` and/or `to`, where a bound may be relative to the day of delivery (`{ today: <days> }`), as in selections. Plain values keep their meaning (`equals`).
- A parameter bound to a filter may declare **`absent`**: the condition (or plain value) applied when the request does not give the parameter. Without `absent`, nothing applies, as before.
- A shared part of the answer may be given as an object `{ path, fallback }`. `path` may contain **placeholders** `{<parameter>}` that take the raw value of a declared parameter of the request. When a placeholder's parameter is absent, or the document or path does not exist, the part is read from `fallback` (a path without placeholders); if that does not exist either, the key is left out. A value that is not a plain name (letters, digits, `-`, `_`) is answered with 400 naming the parameter.
- A parameter may be declared for placeholders only: `{ to: path }`. It changes nothing in the selection.
- Checks at activation cover the new forms and name the view and the option: conditions only for filters, no `list` together with condition values, `absent` only for filters, placeholders only for declared parameters, a fallback without placeholders and in a shared document of the set.
- Documentation (templates/views.md), example set and CHANGELOG.

Not changed: answers stay in the page cache per normalised query string and, like every entry, expire at the latest at midnight, so day-relative conditions are evaluated again on the new day. The order of a view stays fixed; applications that need another order for some requests use a second view.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `query-views`: "Query parameters of the application" gains parameters bound to `path`; new requirements "Conditions chosen by a parameter" and "Shared parts chosen by a parameter".
- `template-deployment`: new requirement "Conditions and shared paths of views are checked".

## Impact

- `src/services/views/views.js` (checks, request building, shared parts), its unit tests, functional tests in `tests/functional/views.test.js`.
- `examples/example-set/template-set.yaml`: the example view `news` gets an archive parameter, `news-filters` a site-chosen shared part.
- Documentation: `documentation/templates/views.md`; CHANGELOG.
- No change to the content API, the page cache or the settings.
