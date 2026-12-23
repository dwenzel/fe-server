# Proof of concept

Fortlet was tried with a real website: the public site of an organisation, about 1,700 pages in German, maintained in TYPO3 13 and styled by a frontend build of its own. This page sums up what was built, what it showed and what is still missing. Status: December 2026.

## What was built

- **The server:** Fortlet, as documented here.
- **A publisher:** [Fortlet Publisher](https://github.com/dwenzel/fortlet-publisher), a TYPO3 extension. Editors publish pages from the page tree or the edit form. A scheduled command publishes at start and end times and sends larger jobs in batches.
- **A template set for the site:** the templates of the existing frontend build, used unchanged, plus type definitions for 20 content types and a mapping of the TYPO3 content to them.

The site's pages were published from a copy of the TYPO3 installation, and 1,661 pages answer on both systems.

## What it showed

- **Delivery is fast and light.** One Node.js process and one SQLite file served the site more than ten times as fast as TYPO3, using a fraction of the CPU (figures below).
- **The CMS leaves the delivery path.** Pages are delivered without TYPO3, which can be updated or restarted without the website going down. In the test, two things still went to the CMS: files that had not been uploaded yet, and one application that uses the CMS's own search endpoints.
- **The frontend stays independent.** The existing templates worked without changes; the frontend team deploys them to the server without touching the CMS.
- **The contract holds.** Every page and item is checked against its type on receipt. A publish that does not match its type is refused, so a faulty mapping cannot break a page that is online.
- **Mapping is real work.** Each content type of the CMS needs a type definition and a mapping. For this site that meant 20 types; templates that expected HTML rendered by the CMS needed small wrapper templates.

## Numbers

Measured locally on one machine, with Docker limited to 6 CPUs. TYPO3 ran in production mode with Redis caches, and Fortlet as a single process. The load rose in steps of one minute each. The limit is the highest step at which 95 % of the answers took less than one second.

| Scenario | Fortlet | TYPO3 |
|---|---|---|
| Mix of 1,661 pages, page cache on | over 3,200 requests/s | 200 requests/s |
| The same, page cache off | 400 requests/s | 25 requests/s |
| 200 visitors browsing, cache on: 95 % of answers within | 3 ms | 21 ms |
| The same, cache off | 9 ms | 1.4 s |
| Images | over 3,200 requests/s | 200 requests/s |
| JSON data from another system (job listings) | over 3,200 requests/s | 200 requests/s |
| CPU at the limit | about 1 core | about 5 cores |

In the browser, with Lighthouse on a simulated slow mobile connection:

| | Fortlet | TYPO3 |
|---|---|---|
| Lighthouse performance | 98–100 | 96–98 |
| Main content visible (LCP) | 1.2–2.3 s | 2.3–2.6 s |

Fortlet compresses its responses since this test showed the need (see [Compression](/operators/compression)). Before that, its Lighthouse scores were 77–93. For the browser comparison, the consent manager and the web analytics of the TYPO3 pages were blocked, as the Fortlet pages do not load them yet.

These are figures from a developer machine. The ratios between the two systems are meaningful, the absolute numbers are not.

## Limitations

- **One process.** The server uses one CPU core, and its page cache belongs to that process. Running several processes needs a shared cache and publishing to all of them; this is not designed yet.
- **The whole page cache is cleared on every publish.** After each batch, every page is rendered again once, and answers are slower for about a minute.
- **Publishing is a step of its own.** Saving in the CMS does not change the website until the page is published.
- **Two systems to run.** The CMS stays for editing; the server is an additional service.

## Missing features

| Feature | State |
|---|---|
| Full text search | Not part of the server; needs a search service behind an [endpoint](/operators/endpoints) |
| Forms | Open |
| Detail pages for records of other systems (such as single job offers) | Open |
| Translations of the test site | Supported by the server, not yet published |
| Videos from YouTube or Vimeo | Open |
| Image variants made by the server | Images are cut by the CMS, as before |
| Content security policy | Open |
| Several processes, shared cache | Open |
| Release as a Docker image | A Dockerfile exists, a release process does not |

## Features the test used

Pages and items with slots, type definitions, template sets built from an existing frontend, menus, selections (lists by type, filter, date and editor's choice), shared data such as contacts, batches, files with byte ranges, data from other systems through endpoints, the page cache and compression.
