# Full text search

The server can make the published content searchable. It builds a search document for each page, each independent item and each indexed file, sends the documents to a search engine, and answers search queries itself: as JSON on [`/api/v1/search`](/reference/api#search) and as [results pages](/templates/search#results-pages). Visitors never reach the engine.

Search is on when two things are given: an engine in `SEARCH_ENGINE`, and a [search section](/templates/search) in the manifest of the active template set. The section says which content types are indexed and which of their fields. Without either, no documents are sent and queries are answered with 503.

## Engines

| `SEARCH_ENGINE` | Engine | For |
|---|---|---|
| `off` | none (default) | sites without search |
| `sqlite` | built in: SQLite FTS5 in the content database | small sites, development and tests |
| `solr` | Apache Solr 9 with the configset of the repository | everything else |

| Feature | `sqlite` | `solr` |
|---|---|---|
| Word forms (Wärmepumpe finds Wärmepumpen) | no; the last word of a search also finds words that begin with it | German and English stemming |
| Text of PDF and other files | no; files are found by name | yes, through Apache Tika |
| Counts per type and filter | yes | yes |
| Found words marked in snippets | yes | yes |

The engine can be changed at any time. On the next start the server rebuilds the index in the new engine.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `SEARCH_ENGINE` | `off` | `off`, `sqlite` or `solr` |
| `SEARCH_SOLR_URL` | – | address of the Solr core, such as `http://solr:8983/solr/fortlet`; required for `solr` |
| `SEARCH_SOLR_USER`, `SEARCH_SOLR_PASSWORD` | – | basic authentication at Solr; both or neither |
| `SEARCH_TIMEOUT` | `2000` | milliseconds a request to the engine may take |
| `SEARCH_MAX_QUERY_LENGTH` | `200` | characters a search text or filter value may have |
| `SEARCH_MAX_PAGE_SIZE` | `50` | hits a query may ask for per page |
| `SEARCH_BATCH_SIZE` | `50` | documents sent to the engine at once |

The server does not start if one of these has a value it cannot use, and names the setting in its log. The log line at start names the engine and its limits, never the credentials.

## Setting up Solr

The repository holds a Solr configset in `docker/solr/fortlet` (see its README). It defines the fields of the search documents, analysis for German and English, and the extract handler for file text. Solr 9.11 extracts text with a separate Apache Tika server; use Tika 3 (`apache/tika:3.2.3.0-full`), Tika 4 is not supported by Solr 9.

The Compose file of the repository has both, in the profile `search`:

```sh
SEARCH_ENGINE=solr SEARCH_SOLR_URL=http://solr:8983/solr/fortlet \
  docker compose --profile search up -d
```

With a Solr of your own, create a core from the configset, enable the module `extraction` (`SOLR_MODULES=extraction`) and set the system property `fortlet.tika.url` to the address of the Tika server. The server checks the schema name `fortlet-search-1` on start and in its status, so a core with another schema is noticed.

Keep Solr out of public reach. The server is its only client.

## How the index follows the content

A [redirect page](/publishers/pages#redirect-pages) has no document; when a page becomes one, its document is removed.

Every write that can change a search document puts its key into a queue in the content database: the page, its descendants when its address or locale changes, the independent item, and the files they list. A worker takes the entries in batches, builds the documents from the content as it is then, and sends them. So publishing never waits for the engine.

If the engine does not answer, the entries stay in the queue and are tried again, after 5 seconds and then at doubling intervals up to 10 minutes. Nothing is lost while the engine is down, also not across a restart. Queries are answered with 503 in that time, and results pages show that search is unavailable.

The index is rebuilt as a whole

- on the first start with an engine and a search section,
- when a template set with a changed search section is activated, or another engine or Solr address is configured,
- on request.

A rebuild sends every document anew and then removes all others from the engine. Until it is done, queries answer from the documents already there.

## Status and rebuild

Both need the API key.

```sh
curl -H "X-Api-Key: $API_KEY" https://example.org/api/v1/backend/search/status
```

```json
{
  "engine": "solr",
  "active": true,
  "features": { "stemming": true, "extraction": true, "facets": true, "highlighting": true },
  "health": { "ok": true },
  "pending": 0,
  "oldest": null,
  "lastError": null,
  "lastRun": "2026-12-23T17:00:10.702Z"
}
```

`pending` counts the waiting entries and `oldest` is the time the oldest of them was queued; both grow while the engine is down. `lastError` names the entry and message of the most recent failure among them. Addresses are left out of the messages.

```sh
curl -X POST -H "X-Api-Key: $API_KEY" https://example.org/api/v1/backend/search/rebuild
```

The answer is 202 with `{"queued":"all"}`, or 409 while search is off.

## Page cache

Results pages with a query in their address are not taken from or kept in the [page cache](/operators/page-cache); the page without a query is cached like any page. Answers of `/api/v1/search` carry `Cache-Control: no-store`.

## Several server processes

The queue lies in the content database, and each process keeps the index of its own content up to date. With the built-in engine the index lies there as well. Processes that send to one Solr core must hold the same content: a rebuild in one of them removes every document its own content does not have.
