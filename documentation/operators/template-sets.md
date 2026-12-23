# Deploying a template set

A template set holds the templates, type definitions and static files of a site. It belongs to the frontend project and is deployed to the server directly, without involving the content source. [Structure of a set](/templates/) describes its content.

## Location

`TEMPLATE_SET` names the directory of the set. The server itself stays unchanged:

```bash
TEMPLATE_SET=/srv/my-site/set API_KEY="$API_KEY" npm start
```

The [container image](/operators/container#providing-the-template-set) uses `/srv/set` without further settings:

```bash
docker run -p 8080:8080 -v /srv/my-site/set:/srv/set:ro -e API_KEY="$API_KEY" ghcr.io/dwenzel/fortlet-server:0.4
```

If the output of the frontend's build should stay as it is, keep the manifest, the types and the shell template in one directory and name the build output in `TEMPLATE_BUNDLE`. The server adds the `templates/` and `static/` directories of the bundle to those of the set.

## Activating a new version

The server reads the set when it starts. After deploying a new version to the same location, activate it without a restart:

```bash
curl -X POST -H 'X-Api-Key: <key>' \
  http://localhost:8080/api/v1/backend/template-set/activate
```

The server validates the set first. The answer is one of:

| Status | Meaning |
|---|---|
| 200 | The set is active. The answer gives its name and version. |
| 422 | The set is not valid. `problems` lists everything found; the previous set stays active. |

A request in progress is answered entirely with the set that was active when it began. The page cache is cleared.

## Content that no longer fits

A new set may contain stricter type definitions than the stored content was written for. This does not prevent activation. The answer lists the affected pages and items under `incompatible`, each with its violations; they are also logged. They are delivered as before, and the content source needs to publish them again.

## When a set is not valid

If the configured set is not valid **at start**, the server logs every problem and starts with its default set, which has the page type `default` and no item types. Publications with other types are rejected then. After a start or restart, check the active set:

```bash
curl http://localhost:8080/api/v1/version
```
