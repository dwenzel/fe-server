## Context

`FILE_REDIRECTS` (`prefix=base` pairs) answers GET/HEAD requests under a prefix with a 307 to the file host, with `Cache-Control: max-age=300`. It is checked at start against `/api/` and the start set's public path, warns when a later set overlaps, and runs after the set's static files and the API but before pages. The capability was marked provisional in its spec.

The one known installation that used it has moved its only consumer, a media application fed by endpoints of the source, to views. A read-only check there found no stored page, item or shared document with a site-relative `/fileadmin/` or `/uploads/` path (links in rich text are absolute addresses of other hosts and never reached the redirects), none in the remaining endpoint answers, and none in the set or the rendered pages.

## Goals / Non-Goals

**Goals:**
- Remove the redirects completely: setting, router, start checks, tests, CI and documentation.
- Make the removal visible to operators who still have the setting.

**Non-Goals:**
- Uploading files that content links to with absolute addresses of the source's own domain. That is a question for the publisher, recorded separately.
- A replacement redirect mechanism; operators who need one can configure it in a reverse proxy.

## Decisions

### 1. Remove instead of deprecate

The capability was provisional from the start, and the only known use is gone. A deprecation period would keep the code, the start checks and the precedence over pages for no user.

### 2. Warn on a leftover setting, do not refuse to start

A server that finds `FILE_REDIRECTS` in its environment logs one warning at start ("FILE_REDIRECTS is no longer supported and is ignored; see the CHANGELOG") and starts. Refusing to start would make an upgrade fail on a line that no longer has an effect; silently ignoring it would hide why former redirect paths now answer 404. The warning is the middle way; it can be dropped in a later release.

Alternative considered: refuse to start. Safer against unnoticed 404s, but turns every upgrade with an old environment file into an outage.

### 3. Former prefixes become ordinary paths

Requests under a former prefix go through the normal order (static files, API, views, pages) and end in a page or 404. No special 410 answer.

## Risks / Trade-offs

- [An installation still relies on redirects] → the breaking change is in the CHANGELOG with the migration; the start warning names the setting; a reverse proxy can redirect instead.
- [Absolute links in content to the source's own domain keep pointing there] → unchanged by this change; tracked separately.

## Migration Plan

1. Release with the change listed under Breaking changes.
2. Installations remove `FILE_REDIRECTS` from their environment and, if it was there only for the redirects, the source's file host from their Content Security Policy.
