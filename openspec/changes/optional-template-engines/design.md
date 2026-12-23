# Design

## Context

- The template languages are known in two places: `template-set.js` has a table of languages and file extensions and a table of compilers used to validate templates, with static imports of `handlebars`, `pug` and `mustache`. `template-renderer.js` imports the three adapters, and the Pug and Mustache adapters import their libraries at module load.
- So every installation loads all three libraries at start, whichever set is active.
- Only Handlebars sets render pages and items by type (`DocumentRenderer`); Pug and Mustache sets use the generic templates `pages/page` and `items/item` of their language.
- Activation can happen at start (`TEMPLATE_SET`) and later through the authenticated activation request; both go through preparing and validating the set.
- No example set and no functional test uses Pug or Mustache today; unit tests cover their compilation and the adapters.

## Goals / Non-Goals

**Goals:**
- A server without the Pug and Mustache libraries starts, validates and renders Handlebars sets unchanged.
- A set in an optional language works as before once its library is installed next to the server.
- A missing engine is reported like any other validation problem, naming the package.

**Non-Goals:**
- Engines as separate packages with a versioned interface, and engines from third parties (option b, recorded below for later).
- Rendering by type for Pug or Mustache sets.
- New template languages.

## Decisions

### 1. One registry of engines
A module `src/services/templates/engines.js` describes each language: its name, file extensions, the npm package it needs (none for Handlebars), and a function that loads it and returns what validation and rendering need: a compile function for validation and the adapter class for rendering. `template-set.js` takes the extensions and the compile function from the registry; `template-renderer.js` takes the adapter from it. The registry is the one place where languages are listed.
*Alternative:* keep the two tables and guard the imports where they are. Rejected: the knowledge about one language would stay spread over three files.

### 2. Loading on demand, from the server's own installation
Handlebars is imported statically. For Pug and Mustache the registry resolves the package from the server's own location (`createRequire(import.meta.url).resolve(name)`) and loads it with a dynamic `import()` of the resolved file. Resolution walks up from the server's source tree, so only packages installed with the server are found; the set's directory is never on the path. Preparing and validating a set are synchronous today (`prepareTemplateSet`, `selectStartSet`); they become asynchronous so that the engine is loaded before the templates are compiled. The start in `server.js` can await at module level, and the activation route already runs in an async handler.
*Alternative:* a setting naming an engine directory. Not needed while engines are installed next to the server; it can come with option b.

### 3. A missing engine is a validation problem
If the package cannot be resolved, validation reports `language pug needs the package "pug", which is not installed` and skips compiling the templates; the other checks (manifest, types, handles) still run, so all other problems are reported in the same run. At start this leads to the default set, as for any invalid set; on an activation request the active set stays and the caller gets the problems.

### 4. Supported versions
`pug` and `mustache` are declared as optional peer dependencies with the ranges tested today (`pug` 3, `mustache` 4), and as development dependencies, so `npm ci` installs them for development and CI and `npm ci --omit=dev` does not. When loading, the registry reads the major version of the resolved package; another major version is reported as a validation problem naming the supported one. No semver library is added for this.

### 5. A failed load is not remembered
A loaded engine is cached for the life of the process. A failure is not cached, so an engine installed while the server runs is found by the next activation request without a restart (spec scenario "Engine installed after the start").

### 6. Derived image
The documentation shows:
```dockerfile
FROM ghcr.io/dwenzel/fortlet-server:<version>
USER root
RUN cd /app && npm install --omit=dev --no-save --ignore-scripts pug@3
USER node
```
The exact `npm` invocation is verified during implementation (it must leave the server's own dependencies as they are); `docker/check-image.sh` checks both the published image with a Pug set (falls back, names the package) and such a derived image (activates the set).

### 7. Example sets
`examples/pug-set` and `examples/mustache-set`, each with a manifest, one page type and the generic templates, keep showing that the server is not bound to one engine. Tests validate and render both with the libraries installed, and validate one with the engine reported missing (by giving the registry a loader that fails), so the missing-engine path is tested without uninstalling anything.

### Later: separate engine packages (option b)
Each engine could become a package of its own (for example `fortlet-engine-pug`) implementing the registry's interface, found by a naming convention or a setting. That would allow third-party engines (Nunjucks, Liquid and others) and remove the adapters from the server. It needs a versioned, documented engine interface and packages to publish and maintain, so it waits until there is a need. The registry of decision 1 is the shape such packages would implement.

## Risks / Trade-offs

- [Installations with a Pug or Mustache set break on upgrade] → BREAKING note in the changelog and the release notes; the validation message names the package to install; the server falls back to the default set rather than failing to start.
- [Node caches a failed dynamic import] → resolution with `createRequire().resolve` happens before `import()`, and only a resolved file is imported; a test covers installing an engine after a failed attempt.
- [`npm install` in a derived image changes the server's dependency tree] → the documented command is checked in `docker/check-image.sh`; the server's own packages are compared before and after.
- [Async preparation of sets touches start and activation] → covered by the existing tests of activation and start fallback, which must pass unchanged.

## Migration Plan

- Release after 0.3.0 with the breaking change listed. Installations with a Handlebars set need no action.
- Installations with a Pug or Mustache set run `npm install pug` (or `mustache`) next to the server, or build a derived image.
- Rollback: the previous release still contains all engines.
