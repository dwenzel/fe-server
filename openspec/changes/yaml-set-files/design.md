## Context

See proposal.md for the motivation. Today two places read set files: `prepareTemplateSet` in `src/services/templates/template-set.js` reads `template-set.json` (`MANIFEST_FILE`) with `JSON.parse`, and `TypeRegistry.fromDirectory` in `src/services/types/type-registry.js` reads every `*.json` in `types/`. The image entrypoint (`docker/entrypoint.sh`) uses `/srv/set` only when `/srv/set/template-set.json` exists. `js-yaml` is already a dev dependency (4.x); Dependabot PR #132 proposes 5.x.

## Goals / Non-Goals

**Goals:**
- One reader for set files, used by the manifest and the type definitions, so both accept the same formats and report errors the same way.
- YAML that yields exactly the data JSON could express.

**Non-Goals:**
- YAML for published content, shared documents or API answers. Those stay JSON.
- YAML for anything else in a set (templates, static files) or for the server's own settings.
- Writing YAML: the server never converts or rewrites set files.

## Decisions

**A shared reader, `readSetFile(path)`.** A small module (for example `src/services/templates/set-files.js`) picks the parser by extension: `.json` with `JSON.parse`, `.yaml` and `.yml` with js-yaml. It returns the data or throws an error whose message names the file and, for YAML, the line and column from the exception's `mark`. It also offers the lookup of the manifest (the three names, a problem when more than one exists) and the list of type files (the three extensions, a problem for each base name found with more than one extension). Alternative: teach each caller about YAML separately; rejected because the duplicate rules and messages would drift apart.

**Core schema, explicitly.** js-yaml is called with `schema: CORE_SCHEMA`. js-yaml 4 defaults to a schema that turns `2026-12-26` into a `Date` and accepts merge keys and binary data; js-yaml 5 defaults to the core schema. Passing it explicitly gives the same result with both majors. Duplicate keys throw by default (the `json` option stays off). Alternative: the JSON schema of js-yaml, which is stricter about plain scalars; not needed, because the core schema (the schema YAML 1.2 recommends) already yields only JSON-compatible values and reads the forms people usually write.

**Aliases are allowed, but limited.** Anchors and aliases are useful for repeated schema parts in type definitions. The loaded data is used as-is (shared references are harmless, the data is only read). A limit on aliases (`maxAliases`, available in js-yaml 5) guards against alias expansion blowing up memory when a set comes from an untrusted place; with js-yaml 4 the set is trusted input from the project, as templates are. The limit is set when the dependency is at 5.x.

**Duplicates are problems, not precedence.** If `template-set.json` and `template-set.yaml` both exist, or `types/page-default.json` and `types/page-default.yml`, validation reports it and the set is not activated. A silent winner would let a stale file shadow the one a person edits. The duplicate check for types compares base names, so `page-default.yaml` and `page-default.yml` also conflict.

**Messages name the accepted names.** Without any manifest, the problem reads `the set has no manifest (template-set.json, template-set.yaml or template-set.yml)`. `MANIFEST_FILE` is replaced by a list `MANIFEST_FILES`; the only other user, the entrypoint, checks the three names itself.

**Runtime dependency.** `js-yaml` moves to `dependencies`. It is small and already in the lockfile as a dev dependency. The version range follows whatever main has when the work starts; if #132 is merged by then, `^5`.

**Example set in YAML.** `examples/example-set` is converted (manifest and all types), because it is the set the documentation points to and the one most functional tests and the image checks run with, so YAML is exercised end to end. The default set and the Pug and Mustache example sets stay JSON, which keeps JSON covered by the same tests.

## Risks / Trade-offs

- [Unquoted YAML values change type: `version: 1.10` becomes the number 1.1, `name: no` stays the string `no` under the core schema but surprises people coming from YAML 1.1] → The manifest checks already require strings where strings are expected and report the field; the documentation examples quote versions.
- [Two formats in one set make reviews slightly less uniform] → Allowed on purpose, so that a project can convert file by file; the documentation recommends one format per set.
- [Larger runtime dependency surface] → One small package, audited by `npm audit` in CI like the rest.

## Migration Plan

None needed: existing JSON sets work unchanged. A project converts by replacing files one by one; validation reports any file left in both formats. Rollback is to keep or restore the JSON files; a server older than this change ignores YAML files, and a set with only a YAML manifest is then reported as having no manifest.
