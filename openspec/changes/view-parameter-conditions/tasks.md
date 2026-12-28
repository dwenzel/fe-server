# Tasks

## 1. Declarations

- [x] 1.1 Checks at activation for condition values (filters only, not with `list`, form of selection filters), `absent` (filters only), `to: path`; each problem names view and option; unit tests
- [x] 1.2 Checks for shared parts as `{ path, fallback }`: placeholders of declared parameters that are not ignored, whole property names, fallback without placeholders in a shared document of the set; unit tests

## 2. Answers

- [x] 2.1 Request building: condition values and `absent` added as filters on the parameter's property; day-relative bounds resolved as in selections; `to: path` changes nothing in the selection; unit tests
- [x] 2.2 Shared parts: placeholders filled with the raw parameter values, fallback when a parameter is absent or the path does not exist, 400 for a value that is not a plain name; both documents recorded for the page cache; unit tests
- [x] 2.3 Functional tests: archive condition with and without the parameter; shared part per site with fallback; 400 for a bad placeholder value; a write of the fallback document clears the answer

## 3. Documentation and example

- [x] 3.1 `documentation/templates/views.md`: conditions, `absent`, `to: path`, placeholders and fallback, the note on missing values
- [x] 3.2 Example set: an archive-like parameter on `news`, a site-chosen shared part on `news-filters`
- [x] 3.3 CHANGELOG (Unreleased, Added)
