# Proposal

## Why

Published data refers to files by external address for now (change `deliver-assets`, step 1). Some content does not pass through the publisher, though: a JavaScript app in a page can load data directly from an endpoint of the CMS, and that data can name files by paths relative to the site, such as `/fileadmin/…`. The browser requests these paths from the Fortlet server, which does not hold the files and answers 404. Rewriting the CMS response would mean project code in the CMS.

The user decided on a redirect in the server, marked as **provisional**: it bridges the time until the server manages files itself, and is removed then.

## What Changes

- A new setting `FILE_REDIRECTS` names path prefixes and, for each, the base address of a file host, e.g. `/fileadmin/=https://cms.example.org`.
- A GET or HEAD request whose path begins with such a prefix is answered with a temporary redirect to the same path and query at the base address. The server neither fetches nor checks the file.
- The template set's static files and the API keep precedence. The server refuses to start if a prefix is malformed, overlaps the API, or overlaps the public path of the set it starts with, or if a base address is not an absolute `http` or `https` address.
- Without the setting nothing changes.
- The feature is documented as provisional, to be replaced by files the server manages (change `deliver-assets`).

## Capabilities

### New Capabilities

- `file-redirects`: provisional redirects of file paths to a file host.

### Modified Capabilities

None.

## Impact

- **Code:** a configuration module for the setting, a small router mounted after the set's static files, the check at start; unit and functional tests.
- **Documentation:** the README configuration table and the section on images and other files.
- **Deployments:** opt-in. A project that serves the CMS's file paths from the Fortlet origin sets `FILE_REDIRECTS`; others are not affected.
- **Later:** when managed assets exist, the capability is retired and the setting removed.
