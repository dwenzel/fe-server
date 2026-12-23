# Installation

The server is a Node.js application that keeps its content in an SQLite database file. One instance serves one target. It needs no other services.

## Container image

Each release is published as `ghcr.io/dwenzel/fortlet-server`. The image holds the server and its default template set.

```bash
docker run -d --name my-site -p 8080:8080 \
  -v my-site-data:/data \
  -v /srv/my-site/set:/srv/set:ro \
  -e API_KEY="$API_KEY" \
  -e TARGET_NAME=production \
  ghcr.io/dwenzel/fortlet-server:0.3
```

- **`/data`** holds the content database and the uploaded files. Without a volume, they are lost when the container is removed.
- **`/srv/set`** is the project's [template set](/operators/template-sets), mounted or copied into an image of the project's own.
- **`API_KEY`** protects the backend API. There is no built-in key; the server does not start without one.

[Container image](/operators/container) describes paths, permissions, health, stopping, memory and upgrades.

::: warning
The `docker-compose.yml` of the repository is meant for trying the server out and for its tests. It uses a known test key and has no volume for the content.
:::

## Node.js

The server requires Node.js 22.13 or later (`^22.13.0 || >=24.0.0`), because it uses the built-in `node:sqlite` module.

```bash
npm ci --omit=dev
TEMPLATE_SET=/srv/my-site/set API_KEY="$API_KEY" TARGET_NAME=production npm start
```

By default the content database lies in `data/` in the server's directory, which then needs write access; `CONTENT_DATABASE` and `FILES_DIRECTORY` name other places. The server logs to the console; set `LOG_DIRECTORY` for [log files](/operators/running#logs).

## After the start

```bash
curl http://localhost:8080/api/v1/health    # {"status":"healthy"}
curl http://localhost:8080/api/v1/version   # target and active template set
```

Check that the version endpoint names the expected template set: if the configured set is not valid, the server starts with its [default set](/operators/template-sets#when-a-set-is-not-valid) instead.

An empty server answers 404 for every page until a source has [published](/publishers/) a root page.

## Checklist for a public server

- Set `API_KEY` to a secret of its own for each target.
- Set `TARGET_NAME`, so that a source cannot write to the wrong server by mistake.
- Keep the database and the uploaded files on a persistent volume and [back it up](/operators/running#backup).
- Run the server behind a reverse proxy that terminates TLS. The server speaks HTTP only.
- If that proxy compresses responses, set `COMPRESSION=off`, see [Compression](/operators/compression).
- Restrict `/api/v1/backend/` to the content sources in the proxy, if they have known addresses.
- Leave `TEST_RESET` unset.
