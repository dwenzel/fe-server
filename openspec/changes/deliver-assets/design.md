# Design

## Context

See `proposal.md`. A typical TYPO3 integration produces each size per image with the CMS's own image processing, stores the results in its file storage, and passes the templates a structure of addresses keyed by usage and breakpoint. The widths are set in the CMS configuration. Editors can set crop areas per image.

## Goals / Non-Goals

**Goals:**
- A target that can deliver pages while the CMS host is unreachable.
- Image sizes owned by the frontend.
- A first step that needs nothing built in the server.

**Non-Goals:**
- Video hosting. Videos on external platforms stay external addresses.
- Access-protected files.
- A content delivery network. The addresses are designed so that one can be put in front.

## Decisions

### Two kinds of reference, external first
With external addresses, the source publishes image data in the shape the templates expect, with addresses of the files the CMS has already produced. Nothing in the server has to exist for that. Sizes stay defined in the CMS.

The address need not point at the CMS host. A dedicated asset server can deliver the files, for example from a read-only copy or mount of the CMS's file storage, or a content delivery network can serve them; then the CMS host is not in the delivery path. The server treats the address as data either way. Addresses are published absolute; a path relative to the site works only where the same host serves the files, e.g. behind a reverse proxy.

Both kinds of reference are justified, not just the second as the goal: external addresses fit projects whose files are already delivered well elsewhere. The first step is built now (decided 2026-12-20); managed assets follow later.

### The source uploads originals; the target produces variants
Alternative A, the source produces and uploads every variant: keeps the sizes in the CMS, which is the coupling the project wants to remove, and a changed breakpoint would require republishing all images. It stays open as a variant of managed assets, to be weighed when they are taken up: the source could send pre-rendered variants for the sizes the set defines, so that the target needs no image processing.

Alternative B, the target fetches originals from the source when needed: contradicts the principle that a publishing action carries everything and that the target does not call back.

### Content digest as identifier
SHA-256 of the file content. The source can compute it before uploading and ask whether the target has the file. Identical files used on several pages are stored once.

### Crop and focus travel with the reference, not with the asset
The same image can be cropped differently in two places. Coordinates are relative, so they are independent of any size.

### Variants on first request, kept afterwards
Producing all variants at upload would delay publishing and produce sizes nobody requests. The address contains everything that determines the result, so a kept variant never goes stale.

## Risks / Trade-offs

- [Existing templates read images in the shape of their current integration] → A mapping per type definition from variant names to the keys the templates read, or adapted templates. To be decided when managed assets are taken up; it does not affect the first step.
- [Image processing on first request can be slow and can be abused to create load] → Only variant names from the active set are accepted, and crop values are part of published content, so the set of possible results is bounded by what was published.
- [Image processing adds a dependency with native code] → The library is chosen when this change is taken up, with the supported Node versions and the container image in mind.

## Open Questions

- For managed assets: whether the target produces the variants from originals or the source sends pre-rendered variants for the sizes the set defines (see Alternative A).

- Which image formats the variants are delivered in, and whether the format is negotiated per request.
- The retention period and whether removal runs on a schedule or on publication.
