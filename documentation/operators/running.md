# Running the server

## Health and version

Both endpoints need no key:

- `GET /api/v1/health` answers 200 with `{"status":"healthy"}` as long as the process handles requests. It does not check the database or the template set.
- `GET /api/v1/version` gives the API version, the target and the name and version of the active template set.

## Logs

The server logs to the console (standard output), where a container runtime or a process manager collects it. Log files are written only when `LOG_DIRECTORY` names a directory: `combined.log` with all messages and `error.log` with errors only. The server creates the directory if it is missing. The files are not rotated.

`LOG_LEVEL` sets the lowest level that is logged. At `info`, the server logs its settings at start and every write.

## Backup

The content lies in two places, which belong together:

- the file named by `CONTENT_DATABASE`. SQLite keeps recent changes in two further files beside it, with the endings `-wal` and `-shm`;
- the [uploaded files](/operators/files#storage) in `FILES_DIRECTORY`.

To make a copy, stop the server and copy all files that begin with the name of the database, and the directory.

The content can also be restored by uploading the files and publishing everything again from the content source.

## Updating

1. Stop the server and back up the content.
2. Start the new version with the same settings, database, files and template set.
3. Check `/api/v1/version` for the active template set and the log for problems.

## Access

- The backend API (`/api/v1/backend/`) requires the header `X-Api-Key`. There is one key per server instance.
- Everything else is public: pages, items, uploaded files, the query endpoints and the type definitions. Do not publish data that must not be read by everyone, even if no template shows it.
- Every response allows requests from other origins (`Access-Control-Allow-Origin: *`).

## Common problems

| Observation | Likely cause |
|---|---|
| Every page answers 404 | No root page is published, or the content database is new, for example because no volume is mounted |
| An unknown address shows a plain page with only the status | The source names no [error page](/templates/error-pages) in `errors`, and the set declares no error template; the log names the step that was missing or failed |
| Publications are rejected with `undefined … type` | The configured template set is not active; see the log at start and `/api/v1/version` |
| A write answers 409 and names a target | The source is configured for another target than `TARGET_NAME` |
| A batch answers 413 | The request is larger than `BODY_LIMIT` |
| An upload answers 413 or 415 | The file is larger than `FILE_MAX_SIZE`, or its type is not among `FILE_TYPES`. A 413 can also come from a proxy in front of the server |
| Publications are rejected with `file … is not held by the server` | The source did not [upload](/publishers/files) the file first, or it was removed after `FILE_RETENTION` |
| New content does not show | `X-Cache: HIT` on a server with several processes, see [Page cache](/operators/page-cache#several-server-processes) |
| The process ends right after the start | A setting is not valid; the last error in the log names it |
