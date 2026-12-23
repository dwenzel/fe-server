# Proof of concept

In a typical TYPO3 project, the CMS manages the content and also builds every page a visitor sees. Fortlet splits these two jobs: the CMS stays the editing tool, and a small separate server delivers the website.

We tried this with a real website: the public site of an organisation, about 1,700 pages in German plus an English version, maintained in TYPO3 13 and styled by a frontend project of its own. This page sums up what the trial showed. Status: December 2026.

## In short

The site could be delivered by Fortlet from data published by TYPO3, using the frontend's existing templates unchanged. It became faster and cheaper to run, and the CMS could be taken off the internet. Above all, we expect less work in projects: the frontend team owns the templates entirely, and the CMS no longer has to be adapted to them.

## Why change anything

- **Two teams, one release.** Templates live inside the CMS project. Every frontend change needs backend work and a joint release.
- **Integration work.** A large share of project effort goes into fitting the frontend to the CMS's data structures and configuration.
- **The CMS is exposed.** The CMS, with its editor login, its scripting language and its database, answers every visitor on the internet. Every security update is urgent, and every outage takes the website down.

## What the concept changes

### Productivity

- **Templating belongs to the frontend.** The frontend team builds its templates and deploys them directly to the server, without CMS knowledge and without waiting for a backend release.
- **Less integration work in the CMS.** The CMS only publishes data. A generic extension, [Fortlet Publisher](https://github.com/dwenzel/fortlet-publisher), does most of this for TYPO3: publishing from the page tree, translations, start and end times, files, and shared records such as contacts.
- **What remains project-specific** is a mapping from the CMS's content to the data the templates expect. Much of it exists only because the trial's templates had been written for TYPO3's data. More general mapping rules, and templates designed for plain data, would make this part small.
- **A checked contract.** Both sides agree on the data for each content type, and the server checks every publish against it. Errors show up when publishing, not on the live site.

These gains are what we expect from the trial. They were not measured.

### Operations

- **Small and simple.** The website runs as one Node.js process with one database file. No scripting language runtime for the CMS, no database server, no cache cluster.
- **Much less hardware.** At its limit, Fortlet delivered 16 times as many pages per second as TYPO3, on a fifth of the CPU (numbers below).
- **The CMS can fail without the site.** The CMS can be updated, restarted or be down; the last published state stays online.
- **Independent releases.** Frontend, CMS and server are released separately.
- **Easy backup and recovery.** The published website is one file plus the uploaded files, and it can always be published again from the CMS.

### Security

- **The CMS can be enclosed.** The CMS only needs to send data to the server. It can sit in an internal network or behind a VPN, with no route from the internet.
- **A small public surface.** The public server has no editor login and no database server. It accepts content only with a key, and can be set to accept it only from the CMS's address.
- **Mistakes cannot break the site.** Content that does not match its type is refused before it goes online.

## What the test showed

Fortlet and a copy of the TYPO3 installation were compared on the same developer machine. The ratios are meaningful; the absolute figures are not production figures.

| | Fortlet | TYPO3 |
|---|---|---|
| Pages per second at the limit, with cache | over 3,200 | 200 |
| The same, without cache | 400 | 25 |
| Answer time for 200 visitors browsing, with cache (95 % of answers within) | 3 ms | 21 ms |
| The same, without cache | 9 ms | 1.4 s |
| CPU needed at the limit | about 1 core | about 5 cores |
| Google Lighthouse score, mobile | 95–100 | 95–99 |
| Main content visible on a slow mobile connection | 1.5–2.8 s | 2.0–2.7 s |

For the browser comparison, both systems loaded the same fonts, styles and scripts, and the cookie consent and the web analytics of the TYPO3 pages were blocked, because the Fortlet pages did not load them yet. On a slow mobile connection, Fortlet showed the main content 0.4–0.5 s sooner on three of the four pages measured; on the fourth, a page with an interactive application, both were level.

## Where it stands

**Worked in the trial:** the German site and most of the English site, with navigation, teaser and news lists, contacts, downloads, a media library, a job feed from another system and an embedded search application.

**Not covered yet:**

| Feature | State |
|---|---|
| Full text search | Not part of the server; needs a search service behind an [endpoint](/operators/endpoints) |
| Forms | Open |
| Language switch | Pages in several languages work; the link between translations of a page is missing |
| Detail pages for records of other systems (such as single job offers) | Open |
| Videos from YouTube or Vimeo | Open |
| Cookie consent and web analytics | To be added to the templates |

## Limitations and risks

- **Not measured on production hardware.** A measurement close to production is needed before decisions on sizing.
- **One server process.** Running several processes or servers for redundancy needs a shared cache and publishing to all of them. This is not designed yet.
- **Every publish clears the whole page cache.** Pages are rebuilt once afterwards, so the site is briefly slower.
- **Publishing is a separate step for editors.** Saving in the CMS does not change the website until the page is published.
- **Interactive features need their own services.** Search, forms and similar features no longer come from the CMS; each needs a solution.
- **Two systems to run.** The CMS stays for editing.

## Possible additions

- **Full text search.** A search service, such as Solr or Elasticsearch, fed with the published content and queried through an [endpoint](/operators/endpoints).
- **Page cache per page.** Clearing only the pages a publish affects, instead of the whole cache, so the site stays fast while editors publish.
- **Horizontal scaling.** Several server processes or machines behind a load balancer, for more load and for redundancy, with publishing reaching all of them.
- **A shared cache.** A cache service such as Redis, shared by all processes, so a page is rendered once for all of them.
- **An external database.** Today each server keeps its content in a SQLite file. A database service such as PostgreSQL would let several servers share one copy of the content, and fit setups where databases are run and backed up centrally. For a single server, the file remains the simpler choice.
- **Image variants made by the server.** The frontend names the sizes it needs, and the server produces them from the original file.
- **Forms.** Receiving form data and passing it on, for example by email or to another service. How exactly is still to be discussed.
- **A release as a Docker image**, for simple deployment.
