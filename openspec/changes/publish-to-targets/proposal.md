# Proposal

## Why

The prototype takes pages and items one request at a time and keeps them in memory. The concept requires that a source publishes content to one or more targets, automatically in batches or explicitly by an editor, and that a publishing action carries all required data. A source also needs to know what a target currently holds, and a target must keep its content across restarts.

## What Changes

- A **publication** carries one page with its slots and embedded items, or one independent item. It is accepted or rejected as a whole and replaces what the target held for it.
- A **batch** carries several publications and removals in one request and reports the outcome per entry.
- A page can be **unpublished**, which removes it and its items.
- **Shared data** (for example navigation and interface labels) is published once under a name and is available to all pages, so that a menu change does not require republishing every page.
- Each server instance is one **target** with a name. A publication can state the target it is meant for and is refused by any other.
- A source can read the **publication status** of pages to find out what is missing or outdated on a target.
- **BREAKING** Content is stored durably. The requirement that content is lost on restart is removed.

The existing endpoints for single pages and items stay.

## Capabilities

### New Capabilities

- `publishing`: publications, batches, unpublishing, shared data, target identity, publication status and durable storage.

### Modified Capabilities

- `content-pages`: volatile storage is removed.
- `content-items`: volatile storage is removed.

## Impact

- New endpoints in `spec/feServerAPI.yaml` under the backend API.
- A storage layer behind `src/middleware/pages.js` and `src/middleware/items.js`.
- The test reset mechanism (`src/testUtils/resetServer.js`, `tests/fixtures/reset-helper.js`) must clear durable storage.
- New configuration: target name, location of the database file.
- Storage uses the built-in `node:sqlite` module, which requires Node 22.13 or later.
- Depends on `define-content-model` (types, slots, embedded and independent items, validation).
