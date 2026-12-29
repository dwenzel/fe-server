# Caching in browsers

The server tells browsers and caches in between how long they may keep what it sends, with the `Cache-Control` header. Repeat visits then load the files of the template set from the browser cache. Pages are checked again with a short conditional request.

## What the server sends

| Answer | `Cache-Control` |
|---|---|
| Pages and views | `public, max-age=<lifetime>` with the lifetime of the page or view; without one, `CLIENT_CACHE_PAGE_MAX_AGE`; `no-cache` when that is `0` (the default) |
| Static files of the set with the current set hash in the address | `public, max-age=31536000, immutable` (`CLIENT_CACHE_ASSET_MAX_AGE`) |
| Static files of the set without the hash, or with an outdated one | `no-cache` |
| Pages and views not found, and other client errors | `no-cache` |
| Server errors | `no-store` |
| Everything below `/api/v1/backend/` | `no-store` |
| Uploaded files under `/files/` | `public, max-age=31536000, immutable`, as before |
| Search and endpoints of other systems | unchanged |

`no-cache` does not mean "not kept": the browser keeps the answer but asks the server before using it again. Pages and views carry an entity tag, and the server answers an unchanged page with `304 Not Modified` and no body. A page from the [page cache](/operators/page-cache) gets the same header as a freshly rendered one, plain or compressed.

## Lifetimes of pages and views

A source can give a page a lifetime with the page property `cache` (see [Pages](/publishers/pages#lifetime-in-browsers)). A template set can give a view one in its manifest (see [Views](/templates/views#caching)).

The address of a [record page](/templates/record-pages) is sent with no longer `max-age` and `s-maxage` than the endpoint answer it was rendered from has left within `ENDPOINT_CACHE_LIFETIME`; an address rendered from an older answer is sent with `no-cache`.

A visitor who holds a page with a lifetime sees that copy until the lifetime ends, also when the page has been published again in between. The server cannot recall a copy kept in a browser. Choose lifetimes by how soon a change must reach every visitor. A lifetime of `0`, or none, sends `no-cache`: every visit revalidates and sees a new publication at once.

## Static files of the set

When a template set is activated, the server computes one hash over the paths and contents of all its static files, the set hash. The stylesheets and scripts the manifest names are addressed with it, for example `/assets/1a2b3c4d5e/css/site.css`, and templates use the helper [`asset`](/templates/helpers#files-of-the-set) for other files.

- References inside stylesheets and scripts, such as `url(../fonts/text.woff2)`, resolve below the same versioned folder and are kept for a year too.
- Any change to any static file gives the set a new hash, so browsers load all files of the set again once after a deployment.
- A page still held somewhere with an older hash gets the current files with `no-cache`.
- Addresses without the hash keep working and are revalidated.

This applies to Handlebars sets, which receive the manifest's styles and scripts from the server. Pug and Mustache sets write their addresses themselves; their files are revalidated.

## Settings

| Variable | Default | Purpose |
|---|---|---|
| `CLIENT_CACHE_PAGE_MAX_AGE` | `0` | Seconds for pages and views without a lifetime of their own; `0` sends `no-cache` |
| `CLIENT_CACHE_SHARED_MAX_AGE` | none | Seconds for shared caches such as a proxy or content delivery network (`s-maxage`) on pages and views |
| `CLIENT_CACHE_ASSET_MAX_AGE` | `31536000` | Seconds for static files of the set addressed with the current set hash |

All three are whole numbers of seconds. The server does not start if one has another value.

## Proxies and content delivery networks

The server does not notify a proxy or content delivery network of new publications. A proxy that follows `s-maxage` keeps a page for that long and serves it to everyone. Set `CLIENT_CACHE_SHARED_MAX_AGE` only if a page may be outdated for that long, or leave it unset and let the proxy revalidate with the entity tag.

Static files of the set are safe to keep in any cache: their address changes with their content.
