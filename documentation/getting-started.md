# Getting started

This page starts a server with the example template set, publishes two pages and an item, and requests the result. It needs Docker, `curl` and a checkout of the repository.

## Start the server

```bash
git clone https://github.com/dwenzel/fe-server.git
cd fe-server
docker build -t fortlet-server .
export API_KEY="$(openssl rand -hex 32)"
docker run --rm -p 8080:8080 \
  -v "$PWD/examples/example-set:/srv/set:ro" \
  -e API_KEY \
  fortlet-server
```

The key must have at least 32 characters. The commands below send it as `$API_KEY`; in another terminal, set the variable to the same value first.

The version endpoint names the active template set:

```bash
curl http://localhost:8080/api/v1/version
```

```json
{ "version": "v1", "server": "Frontend Server API", "target": null, "templateSet": { "name": "example", "version": "0.1.0" } }
```

The server holds no content yet, so `http://localhost:8080/` answers 404.

## Publish a root page

Every site has one root page. It is delivered at `/`. The source chooses the ids, which are UUIDs.

```bash
curl -X POST http://localhost:8080/api/v1/backend/pages \
  -H "X-Api-Key: $API_KEY" -H 'Content-Type: application/json' \
  -d '{
    "id": "11111111-1111-4111-8111-111111111111",
    "isRoot": true,
    "name": "Home",
    "locale": "en-US",
    "metadata": { "title": "Example site" },
    "data": { "description": "Welcome" }
  }'
```

The answer has status 201 and holds the id and a [fingerprint](/publishers/targets#publication-status) of the content.

## Publish a page and an item

A batch takes several entries. This one publishes a page with a list, and a news item the list refers to:

```bash
curl -X POST http://localhost:8080/api/v1/backend/batch \
  -H "X-Api-Key: $API_KEY" -H 'Content-Type: application/json' \
  -d '{
    "entries": [
      { "action": "publish", "page": {
        "id": "22222222-2222-4222-8222-222222222222",
        "isRoot": false,
        "parent": "11111111-1111-4111-8111-111111111111",
        "slug": "news",
        "name": "News",
        "slots": { "main": [
          { "id": "55555555-5555-4555-8555-555555555555", "type": "list",
            "data": { "text": "Latest" },
            "slots": { "entries": [ { "ref": "33333333-3333-4333-8333-333333333333" } ] } }
        ] }
      } },
      { "action": "publish", "item": {
        "id": "33333333-3333-4333-8333-333333333333",
        "type": "news",
        "data": { "date": "2027-01-15", "text": "First entry" }
      } }
    ]
  }'
```

## Request the page

Open `http://localhost:8080/news` in a browser, or request the same page as JSON:

```bash
curl -H 'Accept: application/json' http://localhost:8080/news
```

The container was started with `--rm` and without a volume, so its content is gone when it stops. [Installation](/operators/) describes how to keep it.

## An unknown address

Request an address that does not exist:

```bash
curl -i http://localhost:8080/news/missing
```

The answer has status 404 and shows the error template of the example set, with the menus of `/news`. A source can name a page of its own for this, in the shared document `errors`. This publishes a page and names it for 404:

```bash
curl -X POST http://localhost:8080/api/v1/backend/pages \
  -H "X-Api-Key: $API_KEY" -H 'Content-Type: application/json' \
  -d '{
    "id": "66666666-6666-4666-8666-666666666666",
    "parent": "11111111-1111-4111-8111-111111111111",
    "slug": "not-found",
    "name": "Page not found",
    "data": { "description": "This page does not exist. Try the news." }
  }'
curl -X PUT http://localhost:8080/api/v1/backend/shared/errors \
  -H "X-Api-Key: $API_KEY" -H 'Content-Type: application/json' \
  -d '{ "404": "66666666-6666-4666-8666-666666666666" }'
```

`/news/missing` now shows that page, still with status 404. [Error pages](/templates/error-pages) describes the order.

## Where to go next

- [Content model](/content-model): pages, items, slots and selections, the terms all other pages use.
- [Installation](/operators/) and [settings](/operators/settings), to run a server.
- [Structure of a template set](/templates/), to render your own design.
- [Publishing content](/publishers/), to write to the server from a content source.
