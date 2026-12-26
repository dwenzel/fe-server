# Tasks

## 1. Reader for set files

- [ ] 1.1 Move `js-yaml` from devDependencies to dependencies in `package.json` and `package-lock.json` (range as on main at the time: `^4` or `^5` after #132); verify with `npm ci` and `npm ls js-yaml --omit=dev`.
- [ ] 1.2 Add a shared reader (e.g. `src/services/templates/set-files.js`): parse by extension (`.json`, `.yaml`, `.yml`) with js-yaml's core schema; errors name the file, and for YAML the line and column; find the manifest among the three names and report more than one; list type files of the three extensions and report base names found with more than one extension; with js-yaml 5, limit aliases. Verify with unit tests for each case of the spec (YAML equal to JSON, date-like value stays a string, duplicate key, syntax error with position, custom tag refused, two manifests, same type in two formats, no manifest).

## 2. Use it for the manifest and the types

- [ ] 2.1 `prepareTemplateSet` reads the manifest through the reader; `MANIFEST_FILE` becomes the list of accepted names; the missing-manifest problem names the three names. Verify with `tests/unit/services/templates/template-set.test.js` cases for a YAML manifest, two manifests and no manifest.
- [ ] 2.2 `TypeRegistry.fromDirectory` reads `.json`, `.yaml` and `.yml` files through the reader and reports duplicates; the source label of a definition names its file as today. Verify with `tests/unit/services/types/type-registry.test.js` cases for YAML types, mixed formats, a duplicate base name and a YAML syntax error.
- [ ] 2.3 Document the formats in `documentation/templates/index.md` (manifest) and `documentation/templates/types.md` (types): YAML in the examples of set files, JSON stays valid, one format per set recommended, quote versions. Published content examples stay JSON. Verify the docs site builds.

## 3. Image and example set

- [ ] 3.1 `docker/entrypoint.sh` uses `/srv/set` when any of the three manifest names exists there; update `documentation/operators/container.md` accordingly. Verify with the image checks (`docker/check-image.sh`), which mount the example set.
- [ ] 3.2 Convert `examples/example-set` (manifest and all types) to YAML with the same data; adjust tests that read its files directly (`tests/functional/search.test.js`, `tests/functional/template-set.test.js`, `tests/unit/services/templates/example-sets.test.js`). Verify that the type list of the example set via the backend API is identical before and after (compare the JSON), and that unit, functional and image checks pass.

## 4. Release notes and checks

- [ ] 4.1 Add the change to the CHANGELOG (Unreleased: Added; Development: js-yaml is a runtime dependency). Verify: unit tests, lint, functional tests and `openspec validate --all --strict` pass.

## Workflow follow-up

- After the merge: archive the change on main with a [DOC] commit.
