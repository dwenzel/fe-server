# Tasks

## 1. Engine registry

- [ ] 1.1 Add `src/services/templates/engines.js` with Handlebars built in and Pug and Mustache loaded on demand (resolve from the server's own location, then dynamic `import()`; cache successes, not failures; check the major version); unit tests for a loaded engine, a missing package, a wrong major version, and a load that succeeds after a failed one
- [ ] 1.2 `template-set.js` takes languages, extensions and compilers from the registry; preparing and validating a set become asynchronous; a missing engine is reported as a validation problem naming the package while the other checks still run; start (`selectStartSet`) and the activation route await it; unit tests for a set whose engine is missing (registry given a failing loader), and all existing template set, activation and start tests pass
- [ ] 1.3 `template-renderer.js` and the Pug and Mustache adapters get their library from the registry instead of static imports; existing renderer and adapter tests pass; a check that loading `src/server.js` with a Handlebars set imports neither `pug` nor `mustache`

## 2. Dependencies and example sets

- [ ] 2.1 `package.json`: `pug` and `mustache` move to the development dependencies and are declared as optional peer dependencies (`pug` 3, `mustache` 4); `npm ci --omit=dev` installs neither (checked on the lockfile and in the image); runtime package count reported in the PR
- [ ] 2.2 `examples/pug-set` and `examples/mustache-set` with a manifest, one page type and the generic templates; tests validate and render a page with each, and validate the Mustache set with the engine reported missing
- [ ] 2.3 Documentation: template languages (Handlebars built in, Pug and Mustache need their package, message when missing), installation, contributors' architecture (the registry, and option b as a possible later step), concept page; changelog entry with the breaking change

## 3. Container image

- [ ] 3.1 `docker/check-image.sh`: the published image with `examples/pug-set` mounted starts with the default set and its log names `pug`; an image derived from it with the documented `npm install` activates the Pug set; the server's own packages in `/app/node_modules` are unchanged apart from the added engine
- [ ] 3.2 Container image documentation: a derived image that adds Pug or Mustache, with the verified command

## 4. Checks

- [ ] 4.1 All unit and functional tests, ESLint, the image checks and `openspec validate --all --strict` pass
