# Frontend Server Fortlet

```
                 |>
                 |
   _   _   _     |     _   _   _
  | |_| |_| |    |    | |_| |_| |
  |         |_   _   _|         |
  |   []    | |_| |_| |   []    |
  |         |   ___   |         |
  |   []    |  /|||\  |   []    |
  |         |  |||||  |         |
 _|_________|__|||||__|_________|_
```

[![Test](https://github.com/dwenzel/fe-server/actions/workflows/test.yml/badge.svg)](https://github.com/dwenzel/fe-server/actions/workflows/test.yml)
[![Matrix Testing](https://github.com/dwenzel/fe-server/actions/workflows/test-matrix.yml/badge.svg)](https://github.com/dwenzel/fe-server/actions/workflows/test-matrix.yml)
[![Docker Testing](https://github.com/dwenzel/fe-server/actions/workflows/docker-test.yml/badge.svg)](https://github.com/dwenzel/fe-server/actions/workflows/docker-test.yml)
[![Node.js Version](https://img.shields.io/badge/node-%5E22.13%20%7C%7C%20%3E%3D24-brightgreen.svg)](https://nodejs.org)

**fortlet**, *noun*: a small fort. Too small for a legion, just right for a website.

## Why?

A content management system is a fine place to manage content. It is less fond of being visited by the entire internet, and yet that is what we usually make it do.

Fortlet stands in front. The CMS hands over its content at the gate, as plain data, and may then go back to sleep, be updated, or have one of its days. The frontend team brings the templates and never has to learn what a content element is. The guard at the gate checks everyone's papers against a JSON Schema and cannot be bribed.

The garrison consists of one Node.js process and one SQLite file. There is no moat, no drawbridge and no cluster of catapults. If you need to defend an empire, you may want a bigger fort. For the rest of us, there is Fortlet.

## What it does

A server that delivers websites from published data. A content source, such as a CMS, publishes pages and items as JSON. A frontend project deploys a template set with templates and type definitions. The server checks the content against the types and delivers it as HTML or JSON, and can make it searchable with a built-in index or Apache Solr. Source and frontend do not need to know each other's internals.

```
content source (CMS)  --- publish: data --->  +-----------------+
                                              |     Fortlet     |  --- HTML / JSON --->  visitor
frontend project  --- deploy: templates --->  +-----------------+
```

## Quick start

With Docker, using the example template set:

```bash
export API_KEY="$(openssl rand -hex 32)"
docker build -t fortlet-server .
docker run --rm -p 8080:8080 \
  -v "$PWD/examples/example-set:/srv/set:ro" \
  -e API_KEY \
  fortlet-server
```

In another terminal, set `API_KEY` to the same value before running the commands below.

Publish a root page and open `http://localhost:8080/`:

```bash
curl -X POST http://localhost:8080/api/v1/backend/pages \
  -H "X-Api-Key: $API_KEY" -H 'Content-Type: application/json' \
  -d '{ "id": "11111111-1111-4111-8111-111111111111", "isRoot": true, "name": "Home", "data": { "description": "Welcome" } }'
```

Released versions are published as the image `ghcr.io/dwenzel/fortlet-server`, see [Container image](https://dwenzel.github.io/fe-server/operators/container).

Without Docker, the server needs Node.js 22.13 or later: `npm ci`, then `API_KEY="$(openssl rand -hex 32)" npm start`.

The API key must have at least 32 characters; the server does not start with a shorter one.

## Documentation

The documentation is published at <https://dwenzel.github.io/fe-server/>. Its sources are in [`documentation/`](documentation/).

- [Getting started](documentation/getting-started.md), [concept](documentation/concept.md) and [content model](documentation/content-model.md)
- For operators: [installation](documentation/operators/index.md), [settings](documentation/operators/settings.md), [running the server](documentation/operators/running.md), [full text search](documentation/operators/search.md)
- For template set authors: [structure of a set](documentation/templates/index.md), [search](documentation/templates/search.md)
- For publisher authors: [publishing content](documentation/publishers/index.md)
- For contributors: [development](documentation/contributors/index.md), [architecture](documentation/contributors/architecture.md), [contributing](CONTRIBUTING.md)
- [API overview](documentation/reference/api.md) and [OpenAPI document](spec/feServerAPI.yaml)

## License

Fortlet is free software, released under the GNU General Public License, version 2 or (at your option) any later version. See [LICENSE](LICENSE).
