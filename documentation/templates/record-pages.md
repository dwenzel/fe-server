# Record pages

A browser application on a page often lists records that come from another system through an [endpoint](/operators/endpoints), such as job ads, and links each record to an address of its own below a detail page, such as `/careers/ad/job/energy-consultant-48229445`. A record page answers such addresses: the server looks the record up in the endpoint's answer and renders the detail page with it. An unknown record answers 404.

## The records section

The manifest declares record pages under `records`, keyed by page type:

```yaml
records:
  job-detail:
    endpoint: jobs
    list: data
    key: id
    segment: job
    match: last
```

| Option | Meaning |
|---|---|
| `endpoint` | the name of a configured endpoint (`ENDPOINTS`) whose answer holds the records; required |
| `key` | the field of a record that holds its key; required |
| `list` | the place of the list of records in the answer, as a dot path such as `data` or `result.items`; without it, the answer itself is the list |
| `query` | a fixed query string sent to the endpoint, without `?`; optional |
| `segment` | a fixed address segment between the page and the record part, such as `job`; optional |
| `match` | how the key is taken from the record part: `whole` (default), the whole part; `last`, the text after the last separator; `first`, the text before the first separator |
| `separator` | the separator of `last` and `first`; default `-` |

With the declaration above, pages of the type `job-detail` answer `<page address>/job/<name>-<key>`. The project maps its detail page to that type.

## Addresses

An address below a record page names a record if it consists of the declared segment, if any, and exactly one further part, the record part, from which a key can be taken in the declared way. The record part may hold letters, digits, `-`, `_` and `.`, and at most 200 characters.

- The key is compared as text with the key field of each record, so `48229445` finds a record whose `id` is the number `48229445`.
- The name before the key is not checked: `/job/energy-consultant-48229445` and `/job/other-48229445` show the same record. Write a canonical link from the record's fields if the address should be unique.
- An address that names no record answers 404, with the record page as the context of the [error page](/templates/error-pages): an unknown key, a part that yields no key, a missing or different segment, further segments, or a part outside the limits. For a part that yields no key or breaks the limits, the endpoint is not asked.
- The page at its own address is delivered as before, without a record.

## Data in the templates

A record page rendered for a record gives its shell, its page templates and the templates of its items `record`: the fields of the record as the endpoint gives them, and `key`, the key taken from the address. A field of the record named `key` is replaced by it.

```handlebars
<title>{{#if record}}{{record.title}} | {{/if}}{{title}}</title>
<link rel="canonical" href="https://www.example.org/careers/ad/job/{{record.slug}}">
<div id="job-app" data-detail-id="{{record.key}}" data-detail-path="/careers/ad/job/"></div>
```

As JSON, a record address answers the page's JSON with the record under `record`.

In a set with record pages, `record` cannot name shared data or a menu.

## The endpoint's answer

The record is taken from the answer the server keeps for the endpoint and the declared query string, with the endpoint's lifetime, refresh and fallback (see [Endpoints](/operators/endpoints)). An application on the page that loads `/endpoints/<name>` with the same query shares that answer. Only the visitor's accepted languages are passed on to the source.

- No usable answer and nothing kept: the record address answers 502, or 504 when the source did not answer in time.
- An answer whose `list` is missing or not a list counts as not usable; the server logs it.

## Caching

With the [page cache](/operators/page-cache) on, each record address is kept on its own. It is cleared with its page and expires no later than the endpoint answer it was rendered from. An address rendered from an answer past the endpoint's lifetime is not kept. Browsers receive no longer lifetime than that either (see [Caching in browsers](/operators/client-caching)).

## Validation

The set is not activated if a declaration names a type that is not a page type of the set, lacks `endpoint` or `key`, gives an invalid endpoint name, `match`, `separator`, `segment`, `list` or `query`, or has an unknown option. Each problem names the page type and the option.

An endpoint that the server does not configure is not a reason to refuse the set: the server logs a warning when it activates the set, and the record addresses of such pages answer 404.
