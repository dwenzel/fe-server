# Proposal

## Why

A set whose header pattern was written for another system cannot draw its language switch from a `languages` menu today. Such patterns commonly expect a flag on the switch that is true only when the page exists in more than one language, and a two-letter language code per entry (`de` for a page in `de-DE`). The menu gives neither: it has no entry field with the language alone, it is drawn with a single entry when a page is not translated, and its wrapping object carries nothing but the entries. A set cannot add these values without changing the pattern, which it takes unchanged from the frontend build.

## What Changes

- Entries of a `languages` menu gain the field `language`: the primary language subtag of the entry's locale, in lower case (`de` from `de-DE`, `pt` from `pt_BR`). Like the other fields, it can be renamed with `fields`, for example to `twoLetterIsoCode`.
- New menu option `minEntries` for every kind: a menu with fewer entries on its first level counts as a menu without entries, so it is `null` when it wraps its entries and an empty list otherwise. With `minEntries: 2`, a language switch of an untranslated page is not drawn.
- New menu option `values` for menus that wrap their entries (`entries`): fixed values that the wrapping object carries next to the entries, for example `{ available: true }`. Since a menu without entries is `null`, the values are present only when the menu is drawn.
- Validation of the manifest: `minEntries` must be a positive integer; `values` must be an object of names and values that are text, numbers or booleans, may only be given with `entries`, and must not use the name given in `entries`. A problem names the menu and the option.
- Documentation of menus (options, entries of language menus, an example of a switch in another shape) and the changelog.

Existing declarations keep their output, except that entries of language menus carry one more value; both options are absent unless declared. One rare declaration becomes invalid: a language menu that already names a further value `language` (`entryData`) or renames another field to `language` now clashes with the new field, and the set is not activated until it chooses another name. The changelog names this.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `template-rendering`: entries of language menus carry `language`; menus with fewer entries than `minEntries` count as menus without entries; wrapped menus carry the fixed `values`.
- `template-deployment`: the manifest accepts `minEntries` for every kind and `values` with `entries`, and rejects invalid values of both.

## Impact

- `src/services/templates/menus.js`: the declared options and their checks, the field `language` of language entries, `minEntries` and `values` in `buildMenus`.
- `tests/unit/services/templates/menus.test.js` (or the existing menu tests), and a functional test that renders a switch from a wrapped language menu.
- `documentation/templates/menus.md`, `CHANGELOG.md` (Unreleased).
- The page cache keeps working unchanged: menus are derived per rendering from the same page tree, and the new values depend only on the declaration and on the entries.
- No change to the API, the publisher contract or stored data.
