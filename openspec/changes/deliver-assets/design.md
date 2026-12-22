# Design

## Context

See `proposal.md`. A typical TYPO3 integration cuts each size of an image with the CMS's file API, stores the results in its file storage, and hands the templates a structure of addresses keyed by usage and breakpoint. Editors set crop areas per image. A publisher built on the file API produces the same files during publishing, also in a scheduled task, without frontend rendering.

## Goals / Non-Goals

**Goals:**
- A server that delivers pages with their files while the CMS host is unreachable.
- Pages that look as the source made them: the same sizes and crops.
- Templates that need no change: a managed file is an address like any other.

**Non-Goals:**
- Image sizes defined by the template set and cut by the server. A possible later step (see below).
- Video hosting. Videos on external platforms stay external addresses.
- Access-protected files.
- A content delivery network. The addresses are designed so that one can be put in front.
- Files in data the server does not receive through publishing, such as the answers of endpoints of other systems. The provisional file redirects stay for them.

## Decisions

### Two kinds of reference
An external address is delivered as published; nothing in the server has to exist for it. It fits projects whose files are delivered well elsewhere, for example by a dedicated asset server or a content delivery network. A managed file is held by the server. Both stay; a project chooses per publisher.

### The source uploads files as they are, including cut sizes
Decided 2026-12-22. The source uploads every file the published data refers to: originals for downloads, and for images each size it has cut, as a file of its own. The server stores and delivers bytes; it needs no image library, and sizes and crops stay as the source made them.

Alternative, the source uploads originals and the server cuts the sizes the template set defines: moves the sizes to the frontend, which is the long-term aim, but needs an image library with native code, a mapping from sizes to the keys existing templates read, and crop data in the content. It stays a possible later change. Managed files as specified here are its basis: originals are uploaded the same way.

Alternative, the server fetches files from the source when needed: contradicts the principle that a publishing action carries everything and that the server does not call back.

### References are addresses on the server
Published data refers to a managed file by its path on the server, `/files/<digest>/<name>`, as a string wherever the schema allows an address. Templates receive it unchanged, so they need no change and no lookup happens at rendering. The server recognises a reference by the form of the path: `/files/`, followed by 64 lowercase hexadecimal digits and `/`, at the start of a string or inside one after a quote, `=`, `(`, a comma or white space. So links and images in rich text (`<a href="/files/…">`), `srcset` and CSS `url(…)` count, while the path of an address on another host (`https://example.org/files/…`) does not. The same rule serves the completeness check and the reference index; the index uses it through a SQL function the server registers on the database. The name after the digest is free; it gives the address a readable ending and a file extension, and is not checked against the upload.

Alternative, an object such as `{ "file": "<digest>" }` resolved at rendering: needs every schema and template to know the shape, and a lookup per file on every render.

### Content digest as identifier
SHA-256 of the file content, in lowercase hexadecimal. The source computes it before uploading and sends it with the file; the server recomputes it and refuses a file whose content does not match. Identical files used on several pages are stored once. The address changes when the content changes, so a delivered file may be kept by browsers for a year and marked immutable.

### Upload in two steps
`POST /api/v1/backend/files/missing` with a list of digests answers which of them the server lacks. `PUT /api/v1/backend/files/<digest>` with the content as body and its media type in `Content-Type` stores one file: 201 when it is new, 200 when it is already held (the body is still checked against the digest). `HEAD` on the same path answers 200 or 404. All with the API key like other backend endpoints. Uploads are raw bodies, not multipart forms, so a file is streamed to a temporary file while its digest is computed and moved into place only when it matches.

### Storage
Files lie in a directory (`FILES_DIRECTORY`, default `files` next to the content database, so `data/files` by default), under two levels named by the first characters of the digest. Media type, size and the time of upload are kept in a table of the content database. Access to the file system is kept to a few methods of the file store (placing an upload, reading for delivery, removing), so that object storage can be separated out later; no separate interface is introduced before a second backend exists.

### Completeness and the reference index
Every write of a page, item or shared document collects the managed references in its data and slots. If one names a file the server does not hold, the write is refused with status 400, and the violations name each missing file. A table records which document refers to which file; it is replaced on every write of the document and cleared when the document is removed.

### Removal
A file that no document refers to is removed when the retention period (`FILE_RETENTION`, default 7 days) has passed since its upload or since the last document referring to it changed. The sweep runs at start and then once a day. A file uploaded ahead of its publication is therefore kept at least for the retention period.

### Delivery
`GET` and `HEAD` on `/files/<digest>/<name>` deliver the file with its stored media type, `Cache-Control: public, max-age=31536000, immutable` and the digest as `ETag`. An unknown digest, or a path not of that form, answers 404. The path is mounted before the pages, like the file redirects and endpoints.

### Allowed types and size
`FILE_TYPES` lists the allowed media types, by default common image types (JPEG, PNG, GIF, WebP, AVIF, SVG), PDF, office documents, ZIP, and common audio and video types. `FILE_MAX_SIZE` limits a file, by default 100 MB. A type not allowed answers 415, a larger file 413. SVG files are delivered with a `Content-Security-Policy` that blocks scripts, because they can contain them.

## Risks / Trade-offs

- [Every size of an image is uploaded and stored] → Storage grows with the number of sizes, as it does in the CMS. Identical files are stored once, and unreferenced files are removed.
- [Sizes stay defined in the source] → A changed breakpoint needs the images published again. Accepted for now; the later server-side cutting removes it.
- [A string that happens to contain `/files/` and a digest after a quote, `=` or white space is taken for a reference] → Such text does not occur by chance; the form is fixed and documented. At worst a document is refused until the file is uploaded, or a file is kept longer.
- [The reference index depends on a SQL function of the server] → A tool that writes documents into the database directly would fail on the triggers; content is written only through the server.
- [Large uploads hold a request open] → Streamed to disk, limited by `FILE_MAX_SIZE`.
- [The publisher must change before any of this is used] → Its change is proposed in its own project; until then, external addresses keep working unchanged.

## Open Questions

- Whether the server should also offer the cut sizes it receives under names of the template set, as a step towards server-side sizes.
