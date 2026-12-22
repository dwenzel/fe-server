# Proposal

## Why

Published data refers to files: images in several sizes, documents for download, audio. Today the data carries addresses on the CMS host, so the CMS stays in the delivery path: a page on the server shows its images only while the CMS host answers, and a load test of the server measures the CMS as well.

The first step, files by external address, is in place. This change adds the second: the source uploads the files the published data refers to, and the server stores and delivers them itself. The source uploads the files as they are, including the image sizes it has already cut (decided 2026-12-22): a CMS such as TYPO3 cuts them with its file API during publishing, without a frontend of its own, so pages look as the source made them and the server needs no image processing. Image sizes defined by the template set and cut by the server remain a possible later step and are not part of this change.

## What Changes

- Data can refer to a file in two ways: as an **external address**, delivered as published, or as a **managed file** the server holds, referred to by its address on the server, `/files/<digest>/<name>`.
- A source uploads a managed file to the server. The file is identified by the SHA-256 digest of its content, so uploading is repeatable and a file is stored once. A source can ask which of a list of files the server lacks, so that it uploads only those.
- A publication that refers to a managed file the server does not hold is rejected and names the missing files.
- The server delivers managed files under their address, which changes with the content, so browsers and proxies may keep them without limit.
- Managed files no content has referred to for a retention period are removed.
- Settings for the storage directory, the largest file, the allowed media types and the retention period.

## Capabilities

### New Capabilities

- `assets`: references to files in published data, upload and storage of managed files, their delivery and removal.

### Modified Capabilities

None.

## Impact

- New backend endpoints for upload and existence checks, and the public path `/files/` for delivery; a top-level page with the slug `files` is no longer reachable.
- A storage directory for the files next to the content database, and two tables in it for the files and the references to them.
- Writes of pages, items and shared documents check their file references.
- The publisher (a separate project) uploads the files and publishes their addresses on the server; its change is proposed there.
- The provisional file redirects stay for paths that do not pass through the publisher, such as file paths in the data of a JavaScript app.
