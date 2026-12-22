# Tasks

## 1. Delivery and upload

- [x] 1.1 Answer one byte range with 206, a range beyond the file with 416, respect `If-Range`, state `Accept-Ranges`; read the part from the store; verify with unit tests for the forms of a range and a functional test
- [x] 1.2 Leave uploads out of the API's JSON parsing; verify with a unit test that uploads a JSON file and still reads the list of missing files as JSON

## 2. Documentation and checks

- [x] 2.1 OpenAPI responses 206 and 416; operator documentation of files
- [x] 2.2 Run lint, the unit tests, the functional tests against a running server and `openspec validate --all --strict`
