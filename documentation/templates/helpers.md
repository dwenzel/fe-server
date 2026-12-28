# Helpers

Handlebars templates can use the helpers below besides the built-in ones (`if`, `unless`, `each`, `with`, `lookup`) and those for [layouts and rendering](/templates/handlebars). A set cannot add helpers of its own.

## Overview

| Helper | Example | Result |
|---|---|---|
| `uppercase`, `lowercase` | `{{uppercase name}}` | the text in upper or lower case |
| `truncate` | `{{truncate text 200 "…"}}` | a shortened text |
| `eq`, `lt`, `gt` | `{{#if (eq layout "wide")}}` | a comparison: equal, less than, greater than |
| `formatDate` | `{{formatDate date "d. MMMM yyyy"}}` | a formatted date |
| `sameDate` | `{{#if (sameDate from to "month")}}` | whether two dates share the year, month or day |
| `daysBetween` | `{{daysBetween start end}}` | number of calendar days |
| `formatFileSize` | `{{formatFileSize size}}` | a number of bytes with a unit |
| `asset` | `{{asset "img/logo.svg"}}` | the versioned address of a file of the set |
| `object` | `(object headline=title)` | a new object |
| `pick`, `omit` | `(omit this "picture")` | an object with only, or without, the named properties |
| `json` | `{{json data}}` | the value as JSON, for debugging |

## Text

`{{truncate text 40}}` gives the first 40 characters. With a suffix, `{{truncate text 200 "…"}}` cuts a longer text at the last word boundary within 200 characters and appends the suffix. A text that fits stays unchanged.

## Dates

```handlebars
{{formatDate date "EEEE, d. MMMM yyyy"}}
{{formatDate date lang.dateFormat locale="en-US"}}
```

**Values.** A date `YYYY-MM-DD` is that calendar day. A date-time with `Z` or an offset is shown in the server's `TIME_ZONE`. Anything else renders as nothing.

**Locale.** Names of months and weekdays are given in the effective locale of the page, or in the one passed as `locale`; without both in English.

**Pattern letters.**

| Letters | Meaning |
|---|---|
| `y`, `yyyy`, `yy` | year; `yy` with two digits |
| `M`, `MM`, `MMM`, `MMMM` | month: number, two digits, short name, name (`L` likewise) |
| `d`, `dd` | day |
| `E` to `EEE`, `EEEE` | weekday: short name, name |
| `H`, `HH`, `h`, `hh`, `a` | hour of 24, hour of 12, day period |
| `m`, `mm`, `s`, `ss` | minute, second |

Text in single quotes is literal, and `''` is a quote. Other letters are shown as they are.

**Ranges** are composed. This gives `12.–14. März 2027` in a German page:

```handlebars
{{#if (sameDate from to "month")}}
  {{formatDate from "d."}}–{{formatDate to "d. MMMM yyyy"}}
{{else}}
  {{formatDate from "d. MMMM yyyy"}} – {{formatDate to "d. MMMM yyyy"}}
{{/if}}
```

`sameDate` compares `"year"`, `"month"` (of the same year) or `"day"`, which is the default. `daysBetween` is negative if the second date lies before the first, and gives no value if either is not a date.

## File sizes

`{{formatFileSize size}}` writes a number of bytes in the page's locale: `1,23 MB` in a German page, `1.23 MB` in an English one. Options:

| Option | Default | Meaning |
|---|---|---|
| `base` | `1024` | `1000` for decimal units |
| `decimals` | `2` | decimals at most |
| `locale` | the page's | locale of number and unit |

A value that is not a number of zero or more renders as nothing.

## Files of the set

`asset` gives the address of a file in `static/` of the set, with the set hash: `{{asset "img/logo.svg"}}` gives `/assets/1a2b3c4d5e/img/logo.svg`. Browsers may keep files with this address for a year, because the address changes with any change to the set's static files (see [Caching in browsers](/operators/client-caching)).

The stylesheets and scripts the manifest names get these addresses by themselves, and so do files they refer to with relative addresses, such as fonts in a stylesheet. Use `asset` for other files, such as a logo or an icon in a template.

For a file the set does not contain, `asset` gives the address without the hash, and the server logs a warning once per file.

## Building contexts

`object` builds the nested values a template expects, so that a frontend template can be used as it is:

```handlebars
{{render "@teaser" (object
  headline=teaser.headline
  kicker=(object type=teaser.docType date=(formatDate teaser.date "dd.MM.yy"))
)}}
```

`pick` and `omit` take names as further arguments, as lists, or both. They let one shared item be shown differently in different places. A contact list whose data holds `"hide": ["email", "phone"]`:

```handlebars
{{#each contacts}}{{render "@contact-card" (omit this ../hide)}}{{/each}}
```

A value that is not an object gives an empty object.
