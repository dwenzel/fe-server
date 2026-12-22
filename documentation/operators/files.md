# Images and other files

The server delivers the static files of the template set. It does not store or deliver files of the content, such as images or documents for download. Published data refers to them by **external address**, which the server delivers as published.

## Where files are served from

This is the project's choice:

- the CMS itself, with the image sizes it has produced. The CMS then stays in the delivery path for files;
- a dedicated file server, for example with a read-only copy of the CMS's file storage;
- a content delivery network in front of either.

Absolute addresses keep a page correct whichever host serves it. A path relative to the site only works if the same host serves the files, for example through a reverse proxy in front of the server.

## Redirecting file paths

::: warning Provisional
This setting bridges the time until the server manages files itself, and will be removed then.
:::

Some paths reach the browser without passing through the publisher, for example in data a browser application loads from the CMS. The server can redirect such paths to the file host:

```bash
FILE_REDIRECTS=/uploads/=https://cms.example.org
```

A GET or HEAD request for `/uploads/a/photo.jpg?v=2` is answered with status 307 and the address `https://cms.example.org/uploads/a/photo.jpg?v=2`. Browsers may keep the redirect for five minutes. The server neither fetches nor checks the file.

- Several pairs are separated by commas. A prefix begins and ends with `/`; the base address is absolute and has no query.
- The server does not start if a prefix overlaps another one, `/api/` or the public path of the template set.
- A prefix takes precedence over a page with the same path.
- Requests with other methods are not redirected. A path with a `.` or `..` segment answers 404.
