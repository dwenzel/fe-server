# Tasks

## 1. Manifest

- [ ] 1.1 Accept and check `emailProtection` in `checkManifest`: an object with an optional shift (an integer from 1 to 9) and optional text replacements `at` and `lastDot`. Verify with unit tests in the template-set tests: a valid entry, shift 0, a non-text replacement, an unknown key.

## 2. Protection of email links

- [ ] 2.1 Add the module that encrypts an address with the shift and rewrites `mailto:` start tags and their link text in an HTML string, skipping comments, `<script>` and `<style>`. Verify with unit tests:
  - the fixture of dena's contact box (`nbjmup+lfjAa.v.h/psh`, vector 1);
  - single, double and unquoted `href`, and an entity in the address;
  - a `?subject=` query;
  - text that is not the address;
  - nested markup in the link text;
  - `mailto:` inside a script;
  - a document without links returned unchanged.
- [ ] 2.2 Apply it in `DocumentRenderer.page()` and `.item()` when the manifest switches it on. Verify with unit tests of the renderer: a set with protection gives protected links in a page and an item; a set without it gives unchanged output.
- [ ] 2.3 Switch on protection in the example set, and render a `mailto:` link in its demo item. Verify with a functional test:
  - the page HTML holds the token and the vector;
  - the JSON of the same page holds the plain address.

## 3. Documentation and checks

- [ ] 3.1 Document `emailProtection` and the expected decryption script in the README section on template sets. Verify by reading it against the specs.
- [ ] 3.2 Run all tests and the checks: unit, lint, functional twice, `openspec validate --all --strict`.

## Workflow follow-up

- In fe-server-dena: switch on `emailProtection` (shift 1, `(at)`, `.`), add a decryption script to the set's scripts, and declare `contactEmail` as plain data in the contact type.
