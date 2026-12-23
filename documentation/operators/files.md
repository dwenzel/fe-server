# Images and other files

Content refers to images and documents for download in one of two ways:

- **uploaded files**, which the content source [uploads](/publishers/files) and the server stores and delivers;
- **external addresses** of files on another host, which the server passes on unchanged.

The publisher decides which of them it uses. The static files of the frontend are not affected; they are part of the [template set](/operators/template-sets).

## Uploaded files

The server delivers them under `/files/<digest>/<name>`, where the digest is the SHA-256 of the content. A page that uses only uploaded files stays complete while the CMS is not reachable.

All paths under `/files/` belong to these files. A top-level page with the slug `files` and the pages below it cannot be reached.

### Storage

Files lie in `FILES_DIRECTORY`, by default the directory `files` next to the content database, so `data/files`, or `/data/files` in the [container image](/operators/container). Each file is stored once, however many documents use it. The database holds the media type and size of every file and records which document refers to which file.

Directory and database belong together: [back up](/operators/running#backup) and move both.

::: warning Write content only through the server
The record of references is kept by database triggers that call a function the server provides. Another program that writes pages, items or shared documents into the database fails on them.
:::

### Allowed types

`FILE_TYPES` lists the media types that may be uploaded, separated by commas. A value replaces the default list:

- images: JPEG, PNG, GIF, WebP, AVIF, SVG
- PDF, ZIP, and Word, Excel and PowerPoint files (`.doc`, `.docx`, `.xls`, `.xlsx`, `.ppt`, `.pptx`)
- audio: `audio/mpeg`, `audio/mp4`, `audio/ogg`, `audio/wav`
- video: `video/mp4`, `video/webm`

The server relies on the type the source states and does not examine the content. `FILE_MAX_SIZE` limits the size of a file; `BODY_LIMIT` does not apply to uploads. A reverse proxy in front of the server may have a limit of its own.

### Delivery

- `Cache-Control: public, max-age=31536000, immutable`: browsers and proxies may keep a file for a year, since its address changes with its content.
- `ETag` with the digest; a request with a matching `If-None-Match` is answered with 304.
- `X-Content-Type-Options: nosniff`.
- SVG files, which can contain scripts, carry a `Content-Security-Policy` that blocks scripts and external resources when the file is opened directly.
- `Accept-Ranges: bytes`: a request for one byte range (`Range: bytes=…`) is answered with 206 and that part, so browsers can seek in videos. A range beyond the end of the file is answered with 416; `If-Range` with the ETag is respected; several ranges in one request are answered with the whole file.

### Removal

The server removes files no page, item or shared document refers to, at start and then once a day. A file is kept for `FILE_RETENTION` days, counted from its last upload or from the last change of a document that referred to it. The log states how many files were removed.

## External addresses

Where such files are served from is the project's choice:

- the CMS itself, with the image sizes it has produced. The CMS then stays in the delivery path for files;
- a dedicated file server, for example with a read-only copy of the CMS's file storage;
- a content delivery network in front of either.

Absolute addresses keep a page correct whichever host serves it. A path relative to the site only works if the same host serves the files, for example through a reverse proxy in front of the server.

## Redirecting file paths

::: warning Provisional
This setting is meant only for data that does not pass through publishing, and is planned to be removed once the server handles the file paths in endpoint answers. Files in published content should be uploaded or have an absolute address.
:::

Answers of [endpoints](/operators/endpoints) can contain file paths of the system they come from. The server can redirect such paths to the file host:

```bash
FILE_REDIRECTS=/uploads/=https://cms.example.org
```

A GET or HEAD request for `/uploads/a/photo.jpg?v=2` is answered with status 307 and the address `https://cms.example.org/uploads/a/photo.jpg?v=2`. Browsers may keep the redirect for five minutes. The server neither fetches nor checks the file.

- Several pairs are separated by commas. A prefix begins and ends with `/`; the base address is absolute and has no query.
- The server does not start if a prefix overlaps another one, `/api/` or the public path of the template set.
- A prefix takes precedence over a page with the same path.
- Requests with other methods are not redirected. A path with a `.` or `..` segment answers 404.
