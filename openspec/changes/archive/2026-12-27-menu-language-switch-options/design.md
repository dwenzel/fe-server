# Design

## Context

Menus are declared in the manifest, checked by `checkMenus` against a table of options (`OPTIONS` in `src/services/templates/menus.js`, each with the kinds it belongs to and a check) and built per rendering by `buildMenus`. They reach every template as shared values under their names, so a pattern rendered with `render` finds a menu named like the key it reads (for example a header that reads `languageSwitch`). The entries of a language menu are built by `languageEntries` with the fields in `LANGUAGE_ENTRY_FIELDS` (`title`, `path`, `locale`, `current`); `fields` renames them and `entryData` adds values, and `checkShape` refuses names that clash.

A pattern written for another system expects for its switch: a flag on the wrapping object that is true only when there is more than one language, and per entry a link, the locale as `hreflang`, a mark for the current language and the two-letter language. With the changes below, a set can declare:

```yaml
menus:
  languageSwitch:
    kind: languages
    entries: languages
    minEntries: 2
    values: { available: true }
    fields: { path: link, locale: hreflang, current: active, language: twoLetterIsoCode }
```

## Goals / Non-Goals

**Goals:**
- Three small, generic additions that combine to fit such patterns, without a menu kind or template helper for one shape.
- Validation with the same messages and naming as the existing options.

**Non-Goals:**
- Listing languages in which the page has no translation (with an `available` flag per entry, as some systems do). Not needed to draw a switch of the pages that exist; can be proposed separately.
- Computed wrapper values (a count, the current entry). Fixed values cover the flag; a template can count entries itself.
- Changing the order or the reachability rules of language menus.

## Decisions

### The language is a server field of language entries, not a helper
`language` is computed from the effective locale: the part before the first `-` or `_`, in lower case. It is added after `locale` in the entry and is left out when the entry has no locale, like `locale`. It joins `LANGUAGE_ENTRY_FIELDS`, so `fields` can rename it and `checkShape` treats it like the others.
- Alternative: a template helper (`{{language hreflang}}`). Rejected: the pattern comes unchanged from a frontend build and reads a field; a helper would require editing it.
- Alternative: let `fields` map one field to several names. Rejected: a larger change to a general mechanism for one case, and two names for the same value are not needed once `language` exists.

### `minEntries` counts the first level and applies to every kind
The check runs in `buildMenus` after the kind's entries are built (after `maxEntries`, which keeps the first n), and before wrapping: fewer entries count as none, so the existing rule (`null` when wrapped, else `[]`) applies unchanged. It is an integer of at least 1; `minEntries: 1` equals the default.
- Alternative: a languages-only option (for example `hideSingle`). Rejected: "draw this only with at least n entries" is useful for breadcrumbs (`minEntries: 2` hides a breadcrumb of the start page alone) and lists as well, and one general option is easier to document.

### `values` are fixed and live on the wrapping object
`values` is an object of names and plain values (text, numbers, booleans). In `buildMenus`, a wrapped menu with entries becomes `{ ...values, [entries]: entries }`; a menu without entries stays `null`, so the values appear only when the menu is drawn. The check refuses `values` without `entries`, a value named like `entries`, a non-object, and values that are objects, lists or null (to keep them simple and to avoid a second data channel next to `entryData`).
- Alternative: a built-in wrapper field such as `available` or `count`. Rejected: the name a pattern reads is the pattern's choice; fixed values let the set name it.
- Alternative: values per entry. Not needed here; `entryData` covers values from the page, and list menus already carry per-entry values from the source.

## Risks / Trade-offs

- [A set that already uses `language` as an `entryData` key or rename target in a language menu is refused] → Named as a breaking change in the changelog; the refusal message already names the menu and the clashing name, and the fix is a rename in the manifest.
- [Locales in another form, such as `de_DE` or a bare `de`] → The rule takes the part before `-` or `_`, so `de_DE` and `de` both give `de`. Locales are checked elsewhere; no new validation here.
- [`minEntries` hides a menu that a template expected to be a list] → Only when declared; unwrapped menus become an empty list, which `{{#each}}` handles.
- [Page cache] → Menus are built per rendering from the cached page tree; the new values depend only on the declaration and the entries, so no cache key or invalidation changes.

## Migration Plan

No migration. Sets opt in by declaring the options. After the release, a set that wants the switch pins the new version and declares the menu; rollback is removing the declaration or pinning the previous release.
