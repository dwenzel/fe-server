# Shared data

Data that every page needs, such as interface labels, is published once as a shared document and is available in every template under its name.

The manifest lists the names:

```json
"shared": ["lang"]
```

A source publishes the documents, optionally one per locale:

```bash
curl -X PUT -H 'X-Api-Key: <key>' -H 'Content-Type: application/json' \
  -d '{ "menu": "Menü", "dateFormat": "dd.MM.yyyy" }' \
  'http://localhost:8080/api/v1/backend/shared/lang?locale=de-DE'
```

Templates at any depth use it without passing it on:

```handlebars
<button>{{lang.menu}}</button>
{{formatDate date lang.dateFormat}}
```

## Which document a page gets

For each name, a page gets the document of its effective locale; else the one published without a locale; else an empty object. Documents are not merged: a document for a locale needs to be complete.

An item rendered by its own address gets the documents without a locale.

## Rules

- A document is a JSON object. Its content is not checked against a schema.
- A document under a name the manifest does not list is rejected with 400. The exception is `errors`, in which the source names its [error pages](/templates/error-pages); it is always accepted and has that meaning, so a set does not use it for other data.
- A replaced document shows on the next request. Pages are not published again.
- A value in the context of a template takes precedence over shared data of the same name. Choose names that data properties do not use.
- In a set with a [search section](/templates/search), `search` is the search data of results pages and cannot name shared data.
- In a set with [record pages](/templates/record-pages), `record` is the record of a record page and cannot name shared data.
