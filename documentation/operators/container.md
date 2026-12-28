# Container image

Each release of the server is published as a container image for linux/amd64 and linux/arm64:

```text
ghcr.io/dwenzel/fortlet-server:<version>   e.g. 0.10.0, never changes
ghcr.io/dwenzel/fortlet-server:<major>.<minor>   e.g. 0.10, follows the patch releases
ghcr.io/dwenzel/fortlet-server:latest      the newest release
```

Images are built only from release tags, not from other commits. Pin a version or `<major>.<minor>` in production rather than `latest`.

## Running the image

```bash
docker run -d --name my-site -p 8080:8080 \
  -v my-site-data:/data \
  -v /srv/my-site/set:/srv/set:ro \
  -e API_KEY="$API_KEY" \
  -e TARGET_NAME=production \
  ghcr.io/dwenzel/fortlet-server:0.10
```

The server does not start without `API_KEY` or with one shorter than 32 characters; the image contains no key and no other secret. It reports the setting and exits with status 1. Generate a key with `openssl rand -hex 32`.

| Path | Content |
|------|---------|
| `/data` | Content database (`/data/content.sqlite`) and uploaded files (`/data/files`). Declared as a volume. Without a named volume or a bind mount, the content is lost when the container is removed |
| `/srv/set` | The project's [template set](/operators/template-sets), read-only is enough |
| `/srv/bundle` | The set's frontend bundle, if the set is assembled with one |

With `BACKEND_PORT`, the backend API has a port of its own. Publish it only where the content source can reach it, for example on the host's internal address, and the public port as usual:

```bash
docker run -d --name my-site \
  -p 8080:8080 -p 10.0.0.5:8081:8081 \
  -e BACKEND_PORT=8081 \
  -e API_KEY="$API_KEY" \
  ghcr.io/dwenzel/fortlet-server:0.10
```

The health check of the image uses the public port.

All settings are environment variables, with the names and rules of the [settings](/operators/settings). The image sets `PORT=8080`, `NODE_ENV=production`, `CONTENT_DATABASE=/data/content.sqlite` and `FILES_DIRECTORY=/data/files`.

## Providing the template set

The server uses `/srv/set` when it holds a manifest (`template-set.json`, `template-set.yaml` or `template-set.yml`), and `/srv/bundle` when that directory exists. `TEMPLATE_SET` and `TEMPLATE_BUNDLE` name other places. Without a set, the server starts with its default set; check `/api/v1/version` to see which set is active.

There are two ways to bring the set in:

- **Mount it**, as above. A new set version is deployed by replacing the directory and [activating](/operators/template-sets) it, or by restarting the container.
- **Derive an image** that contains the set, so that one image holds everything a site needs:

  ```dockerfile
  FROM ghcr.io/dwenzel/fortlet-server:0.10
  COPY set /srv/set
  # COPY bundle /srv/bundle
  ```

  A container of that image activates the set without a mount. The content stays in the `/data` volume.

## Optional template engines

The image renders Handlebars sets. For a set in Pug or Mustache, build an image that adds the library to `/app/engines`. The image contains no package manager (no npm, npx, corepack or yarn), so install the library in a build stage of its own, on the Node.js image the server is built on, and copy the directory in:

```dockerfile
FROM node:24-bookworm-slim AS engines
WORKDIR /engines
COPY --from=ghcr.io/dwenzel/fortlet-server:0.10 /app/engines/package.json ./
RUN npm install --ignore-scripts --no-audit --no-fund pug@3

FROM ghcr.io/dwenzel/fortlet-server:0.10
COPY --from=engines /engines/ /app/engines/
COPY set /srv/set
```

Use `mustache@4` for a Mustache set. Images up to 0.6 still contain npm; the recipe works for them too. The server's own packages in `/app/node_modules` stay as they are; the image checks of the repository verify this and that such an image activates a set in Pug. A container of the published image with a set in Pug starts with the default set and logs `language pug needs the package "pug", which is not installed`.

## User and permissions

The server runs as the user `node` (uid 1000, gid 1000). It writes only to `/data` and to `/tmp`; the application files belong to root.

A named volume is prepared by the image. A bind-mounted directory must be writable by uid 1000:

```bash
mkdir -p /srv/my-site/data && chown 1000:1000 /srv/my-site/data
```

Otherwise run the container with `--user` set to the owner of the directory.

The root filesystem can be read-only, with a temporary directory in memory:

```bash
docker run --read-only --tmpfs /tmp -v my-site-data:/data ...
```

## Health

The image declares a health check against the public endpoint `/api/v1/health`, every 30 seconds, and every 2 seconds during the first 20 seconds. `docker ps` shows the container as `healthy` once the server answers. In Kubernetes, use the same endpoint for the readiness and liveness probes; the image's own check is not used there.

## Stopping

On SIGTERM and SIGINT the server stops accepting connections, lets requests in flight finish for up to 8 seconds, closes the remaining connections and the database, and exits with status 0. `docker stop` and Kubernetes wait 10 seconds by default, so the server ends before it is killed. A second signal ends it at once with status 1.

## Logs

The server logs to standard output, which `docker logs` and log collectors read. It writes log files only when `LOG_DIRECTORY` is set, see [Logs](/operators/running#logs).

## Memory

Besides the base usage of Node.js, the server keeps two caches in memory, each limited by `PAGE_CACHE_MAX_SIZE` (256 megabytes by default): the [page cache](/operators/page-cache) and the kept answers of [endpoints](/operators/endpoints). The limit counts the size of the cached text; the memory used for it can be up to about twice as much, because JavaScript keeps text with non-Latin characters in two bytes per character.

As an example, a site with about 1,700 pages filled 111 megabytes of the page cache when every page had been requested once, with compression on: 84 megabytes of HTML (about 49 kilobytes a page) and 27 megabytes of compressed copies. For a site of that size, plan 256 to 512 megabytes of memory on top of the base usage, and set the container's memory limit accordingly. Lower `PAGE_CACHE_MAX_SIZE` where memory is short; fewer pages stay cached then, and more are rendered again.

## Upgrades

1. [Back up](/operators/running#backup) the `/data` volume.
2. Start a container of the new image with the same volume, set and settings, and remove the old one.

The content is kept in the volume and need not be published again. To return to the previous version, start its image with the backup. Read the [changelog](https://github.com/dwenzel/fe-server/blob/main/CHANGELOG.md) before an upgrade; changes that need action are marked there.

## Building the image yourself

```bash
docker build -t fortlet-server .
docker run --rm -p 8080:8080 -e API_KEY="$(openssl rand -hex 32)" fortlet-server
```

`npm run docker:build` and `npm run docker:run` do the same; the latter passes `API_KEY` from the environment.
