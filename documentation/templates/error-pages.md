# Error pages

When a page cannot be delivered as HTML, for example because its address is unknown, the server answers at the requested address with the error status, such as 404 or 500. It does not redirect. The answer is the first of these that renders:

1. **The page the source names** for the status, in the shared document [`errors`](/publishers/#error-pages). It is rendered like any page, with the template of its type and the shell, but with the error status.
2. **The error template of the set**, declared in the manifest under `errors`.
3. **A built-in page** of the server: a plain document with the status and a short message, without the design of the set.

A step that is missing or fails is logged and leads to the next one. Requests for JSON keep their JSON error, such as `{ "error": "Page not found" }`.

Error answers are not kept in the [page cache](/operators/page-cache).

## Declaring error templates

The manifest names a template per status, and one for every other status under `default`:

```json
"errors": {
  "404": { "template": "@page-not-found" },
  "default": { "template": "@error" }
}
```

Keys are statuses from 400 to 599, or `default`. Each value names a template of the set by its handle. A set without the entry has no error templates; the server goes on with the built-in page.

Validation reports every key that is not a status or `default`, every value without a handle, and every handle that is not in the set. Error templates render inside the shell, so only Handlebars sets can declare them.

## What an error template receives

The template receives `status`, the HTTP status as a number. It receives no page data and no message: the server does not pass on why the answer failed.

Shared data and menus are available as on a page, for the **context** of the answer:

- for an unknown address, the nearest stored page above it. `/en/missing` gets the context of `/en`, so the English labels and the menus of that section apply;
- for a page that fails to render, that page;
- otherwise, and when no page above the address is stored, the root page.

The shell receives the locale of the context, an empty title, empty metadata, and the styles and scripts of the set. A page's own assets do not apply.

```handlebars
{{#extend "@base"}}
  {{#content "content"}}
<main>
  <h1>{{status}}</h1>
  <p>{{lang.pageNotFound}}</p>
</main>
  {{/content}}
{{/extend}}
```

Because the title is empty, a shell that needs one can take it from shared data, for example `{{#if title}}{{title}}{{else}}{{lang.errorTitle}}{{/if}}`.

The example set in the repository declares a `default` error template, `templates/components/errors/error-page.hbs`.
