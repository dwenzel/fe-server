# Tasks

## 1. Language of language entries

- [x] 1.1 Add `language` to `LANGUAGE_ENTRY_FIELDS` and compute it in `languageEntries` from the effective locale (part before the first `-` or `_`, lower case; left out without a locale), placed after `locale`. Verify with unit tests in `tests/unit/services/templates/menus.test.js`: `de-DE` gives `de`, `pt_BR` gives `pt`, `de` gives `de`, an entry without locale has no `language`.
- [x] 1.2 Unit tests for the shape checks: `fields: { language: twoLetterIsoCode }` is accepted; `entryData: { language: … }` and renaming another field to `language` in a language menu are refused with the menu's name. Verify with `npm run test:unit`.

## 2. Least number of entries

- [x] 2.1 Add the option `minEntries` (all kinds, integer of at least 1) to `OPTIONS` and apply it in `buildMenus` after the entries are built and before wrapping. Verify with unit tests: a wrapped languages menu with `minEntries: 2` is `null` with one entry and wrapped with two; an unwrapped tree menu with `minEntries: 3` and two entries is `[]`; a list menu counts after `maxEntries`.
- [x] 2.2 Unit tests for the check: 0, -1, 1.5 and text are refused, each problem naming the menu and `minEntries`. Verify with `npm run test:unit`.

## 3. Fixed values of a wrapped menu

- [x] 3.1 Add the option `values` (all kinds) to `OPTIONS` with its checks (an object; values text, numbers or booleans; only with `entries`; no name equal to `entries`) and add the values to the wrapping object in `buildMenus`; a menu without entries stays `null`. Verify with unit tests: values present next to the entries, absent when the menu is `null`, and each refused declaration names the menu and the option or the value's name.

## 4. Rendering

- [x] 4.1 Rendering test with the Handlebars set renderer in `tests/unit/services/templates/menus.test.js` (the functional server runs only the example set, which keeps its simple switch): a page renders `{{render '@header' header merge=true}}` with shared data `header` and the menus; the header reads `languageSwitch.available` and loops over `languageSwitch.languages` with `link`, `hreflang`, `active` and `twoLetterIsoCode`. A translated page draws all languages with the current one marked, and an untranslated page draws no switch. Verify with jest on that file.
- [x] 4.2 Run the whole suite and the linter (`npm test`, `npm run lint`) in the node container; both pass without new warnings.

## 5. Documentation

- [x] 5.1 `documentation/templates/menus.md`: rows for `minEntries` and `values` in the options table, `language` in the entries table, and in "Language menus" an example of a switch in another shape (the manifest above and the template that reads it). Verify by building the documentation site (`npm run docs:build` if present, else checking the links by hand).
- [x] 5.2 `CHANGELOG.md` (Unreleased): the field and both options under Added; the `language` name clash under Breaking changes, with the fix. Verify by reading the section against the specs.
- [x] 5.3 Validate the change: `npx @fission-ai/openspec validate menu-language-switch-options --strict` passes.

## Workflow follow-up

- After merge of the implementation: archive the change on main and sync the specs.
- A release that contains it; then the project set that needs the switch pins it and declares the menu.
