# Proposal

## Why

The server supports three template languages to show that it does not depend on one engine. Every installation carries all three libraries, although a set uses exactly one and only Handlebars sets render pages and items by type. Pug alone brings 51 of the 156 runtime packages. Each package is code from another maintainer that runs in the server and ships in the container image, whether a site uses it or not.

## What Changes

- Handlebars stays built in: the default set, rendering by type and the document shell depend on it.
- Pug and Mustache become optional engines. The server keeps their adapters, but their libraries are no longer installed with the server. When the active set declares one of these languages, the server loads the library at that moment.
- **BREAKING:** an installation whose set is written in Pug or Mustache must install that library in the directory `engines/` of the server (`npm install pug@3` or `npm install mustache@4` there, or in an image derived from the published one). Without it, the set fails validation with a message naming the missing package, and the server keeps or falls back to the default set, as for any set that is not valid.
- Engines are loaded only from what is installed with the server (its own packages and the directory `engines/`), never from the template set's directory.
- The published image contains Handlebars only. The documentation shows a derived image that adds Pug or Mustache.
- Small example sets in Pug and Mustache, validated and rendered in the tests, keep showing that the server works with several engines. CI installs both libraries as development dependencies.
- Not part of this change, recorded for later: engines as separate packages with a versioned engine interface (for example `fortlet-engine-pug`), which would also allow engines from third parties.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `template-rendering`: Pug and Mustache are available only when their library is installed; Handlebars is always available.
- `template-deployment`: validation names a template language whose engine is not installed; engines never come from the set.
- `container-image`: the image contains the Handlebars engine only; other engines are added in a derived image.

## Impact

- `src/services/templates/template-set.js` (languages and compilers used in validation) and `src/services/templates/template-renderer.js` (adapters) use one registry of engines instead of importing all libraries; the Pug and Mustache adapters load their library on demand.
- `package.json`: `pug` and `mustache` move to the development dependencies and are declared as optional peer dependencies with the supported version ranges.
- New example sets for Pug and Mustache, with tests that validate and render them, with and without the library.
- `docker/check-image.sh`: a Pug set in the published image falls back to the default set and names the package; a derived image with Pug activates it.
- Documentation: template languages, installation, container image (derived image with an engine), changelog with the breaking change.
- Planned for the release after 0.3.0.
