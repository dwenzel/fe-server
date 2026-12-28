## REMOVED Requirements

### Requirement: Redirecting file paths to a file host
**Reason**: Provisional from the start, until the server no longer needs to send browsers to the source system's file paths. Applications that loaded data with such paths from endpoints of the source can now be served from published content through views, whose files are uploaded and served under `/files/`.
**Migration**: Serve such applications through views, or give files absolute addresses. Remove `FILE_REDIRECTS` from the configuration; a server that still has it logs a warning at start and ignores it.

### Requirement: Requests that are not redirected
**Reason**: Part of the removed redirects.
**Migration**: None.

### Requirement: Checking file redirects at start
**Reason**: Part of the removed redirects. The setting is no longer read; see the migration of "Redirecting file paths to a file host".
**Migration**: Remove `FILE_REDIRECTS`.

### Requirement: Static files before redirects
**Reason**: Part of the removed redirects. The set's static files and the API are served as before.
**Migration**: None.
