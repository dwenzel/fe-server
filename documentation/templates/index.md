# Structure of a template set

A template set is what a frontend project deploys to a server: templates, the type definitions of the content they render, static files and a manifest. The server renders with exactly one active set. [Deploying a template set](/operators/template-sets) describes how a set reaches the server.

The repository contains two sets to look at: the minimal default set in `templates/`, and [`examples/example-set/`](https://github.com/dwenzel/fe-server/tree/main/examples/example-set), which shows most features.

## Layout

```
my-set/
  template-set.yaml     manifest (or template-set.json)
  types/                one YAML or JSON file per type definition
  templates/            templates in the set's language, at any depth
  static/               files served under the public path
```

Only files with an extension of the set's language are templates. Other files beside them, such as fixture scripts of a pattern library, are neither loaded nor run: a set contains no program code for the server.

## File formats

The manifest and the type definitions can be written in YAML or JSON: `template-set.yaml`, `template-set.yml` or `template-set.json`, and files ending in `.yaml`, `.yml` or `.json` in `types/`. Both formats describe the same data, and a set may mix them, for example while it is converted file by file. YAML allows comments; one format per set is easier to review.

YAML is read as plain data only: maps, lists, strings, numbers, booleans and null. A value that looks like a date stays text, tags such as `!include` are refused, and a key that appears twice in a map is an error. Quote values that must stay text but look like numbers, such as a version `"1.10"`, which YAML would read as the number 1.1.

Two files for the same thing are an error: two manifests, or `page-default.json` next to `page-default.yaml`. The server names both files and does not activate the set.

## Manifest

```yaml
name: my-site
version: "1.4.0"
language: handlebars
publicPath: /assets
styles: [css/main.css]
scripts: [js/main.js]
shell: "@document"
shared: [lang]
```

The same manifest as `template-set.json`:

```json
{
  "name": "my-site",
  "version": "1.4.0",
  "language": "handlebars",
  "publicPath": "/assets",
  "styles": ["css/main.css"],
  "scripts": ["js/main.js"],
  "shell": "@document",
  "shared": ["lang"]
}
```

These entries are required:

| Entry | Meaning |
|---|---|
| `name`, `version` | Identify the set; reported on `/api/v1/version` |
| `language` | Template language of the whole set: `handlebars`, `pug` or `mustache` |
| `publicPath` | URL path under which the files of `static/` are served. Below it no page is resolved |
| `styles`, `scripts` | Files in `static/` every page loads; may be empty lists. Handlebars sets receive them with the set hash in the address, see [Caching in browsers](/operators/client-caching) |
| `shell` | Handle of the template that forms the HTML document around a page |
| `shared` | Names of [shared data](/templates/shared-data); may be an empty list |

Seven entries are optional: [`menus`](/templates/menus), [`emailProtection`](/templates/email-protection), [`search`](/templates/search), [`errors`](/templates/error-pages), [`contentSecurityPolicy`](/templates/content-security-policy), [`views`](/templates/views) and [`records`](/templates/record-pages).

## Template languages

Handlebars is the language the server is developed for. Types, slot bindings, handles, menus and shared data work in Handlebars sets.

Sets in Pug or Mustache are supported to a smaller extent: they render every page with `templates/<language>/pages/page` and every item with `templates/<language>/items/item`, whatever its type. `examples/pug-set` and `examples/mustache-set` in the repository show such sets.

Handlebars is built into the server. Pug and Mustache are optional engines: the server loads their library only when the active set is written in that language, and only from what is installed with the server, never from the set. The operator installs the library in the directory `engines/` of the server, see [Optional template engines](/operators/#optional-template-engines). Without it, the set is not valid, and validation names the package:

```text
language pug needs the package "pug", which is not installed
```

The supported versions are `pug` 3 and `mustache` 4; another major version is reported the same way.

The rest of this section describes Handlebars sets.

## Generic templates

The lists of all pages and items (`/api/v1/pages`, `/api/v1/items`) do not belong to a type. They are rendered with these templates of the set:

```
templates/<language>/pages/page-list
templates/<language>/items/item-list
templates/<language>/layouts/main
```

In a Pug or Mustache set, `templates/<language>/errors/error` is shown when a page or item cannot be rendered with the generic templates; it receives `statusCode` and a short `message`.

Error pages of page delivery, such as the answer to an unknown address, are described in [Error pages](/templates/error-pages).

## Validation

The server activates a set only if all of this holds, and otherwise reports every problem:

- there is one manifest, and it is complete and valid;
- every manifest and type file can be read, and no name exists in two formats;
- the type definitions form a valid set;
- every type rendered by a template names one that exists;
- every handle is unique;
- every template compiles;
- every [view](/templates/views#validation) is valid;
- every [record page](/templates/record-pages#validation) declaration is valid.
