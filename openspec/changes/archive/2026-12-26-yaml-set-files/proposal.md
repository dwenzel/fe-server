## Why

The manifest and the type definitions of a template set are written by people in the frontend project, and the server reads them only as JSON. JSON has no comments and needs quotes and commas everywhere, which makes larger type definitions hard to read and to review. YAML describes the same data, allows comments, and is what many frontend projects already use for configuration.

## What Changes

- The server reads the manifest of a set from `template-set.json`, `template-set.yaml` or `template-set.yml`.
- The server reads each type definition from a `.json`, `.yaml` or `.yml` file in `types/`. One set may mix the formats.
- Two files that would define the same thing are a validation problem: more than one manifest file, or two type files with the same base name and different extensions (`page-default.json` and `page-default.yaml`). No format wins silently.
- YAML is read with the core schema only: plain data (maps, lists, strings, numbers, booleans, null). Dates stay strings, there are no custom tags, and duplicate keys are an error. The loaded data is checked exactly like JSON data.
- A YAML syntax error is reported with the file and the line and column.
- The image uses `/srv/set` when it holds a manifest in any of the three file names.
- The example set (`examples/example-set`) is converted to YAML; the default set and the Pug and Mustache example sets stay JSON, so both formats are in use and tested.
- The documentation shows YAML in its examples and states that JSON stays valid.
- `js-yaml` becomes a runtime dependency (one package, no further dependencies).

Nothing changes for existing sets in JSON.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `template-deployment`: new requirement on the file formats of the manifest and the type definitions, and the problems validation reports for them.
- `container-image`: the set at `/srv/set` is recognised by a manifest in YAML as well.

## Impact

- `src/services/templates/template-set.js` (manifest lookup and parsing), `src/services/types/type-registry.js` (`fromDirectory`), a small shared reader for set files.
- `docker/entrypoint.sh` (set detection).
- `package.json`: `js-yaml` moves from devDependencies to dependencies.
- `examples/example-set`: manifest and types as YAML; tests that read its files directly.
- Documentation: template sets, types, container, CHANGELOG.
- No change to the APIs: the backend still lists types as JSON, and published content is still JSON.
