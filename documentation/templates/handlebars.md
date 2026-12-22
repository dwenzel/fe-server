# Handlebars templates

## Handles

Every template is addressed by its handle: `@` and its file name without extension, wherever the file lies. `templates/molecules/teaser/teaser.hbs` is `@teaser`. File names must therefore be unique within the set. A suffix beginning with `--`, as in `@teaser--wide`, is ignored.

## Including templates

```handlebars
{{> @teaser}}
{{render "@teaser" entry}}
{{render "@teaser" entry merge=true}}
```

- `{{> @teaser}}` includes a template with the current context.
- `render` renders it with the context passed. Without a context, or with an empty one, it uses the value stored under the handle in the data of the page, or an empty context.
- With `merge=true`, the context passed is laid over that stored value.

A reference to a template that does not exist makes rendering fail; the visitor gets an error page with status 500, and the log names the handle.

## Layouts

A layout defines blocks with default content:

```handlebars
{{!-- base.hbs --}}
<header>{{#block "header"}}My site{{/block}}</header>
{{#block "content"}}{{/block}}
```

A page template extends it and fills them:

```handlebars
{{#extend "@base"}}
  {{#content "content"}}
    <main>{{main}}</main>
  {{/content}}
{{/extend}}
```

## Context of a template

The template of a page or item gets its `data`: a property `title` of the data is `{{title}}`. Added to it are:

- the slots, under the keys their [bindings](/templates/types#slots) name;
- in place of a [selection](/templates/selections), the list of what it picked;
- [shared data](/templates/shared-data) and [menus](/templates/menus) under their names. A value of the data with the same name takes precedence.

`@root` is the context of the page and `@locale` its effective locale, in every template.

The page's `name`, `slug` and `metadata` are not part of the context of the page template; the shell receives the title and the metadata.

::: warning Names of helpers
A name that is also a [helper](/templates/helpers), such as `content`, `block`, `object`, `pick` or `json`, calls the helper instead of showing the value. Avoid these names for data properties and slot keys, or write `{{this.content}}`.
:::

Missing values render as nothing. The server never fills in demonstration data.

## Markup in values

`{{value}}` escapes HTML. The content of slots is markup already and is output as it is. For rich text in the data, use three braces:

```handlebars
{{{text}}}
```

The server does not clean rich text. What a source publishes is what a template with three braces outputs.

## The shell

The manifest's `shell` names the template of the complete HTML document. It receives:

| Key | Content |
|---|---|
| `body` | the markup of the page |
| `title` | the page's metadata title, else its name |
| `metadata` | the page's metadata: `title`, `description`, `robots`, `keywords` |
| `locale` | the page's effective locale, if it has one |
| `styles`, `scripts` | addresses of the set's files, then of the page's own assets |

```handlebars
<!DOCTYPE html>
<html{{#if locale}} lang="{{locale}}"{{/if}}>
<head>
  <meta charset="UTF-8">
  <title>{{title}}</title>
  {{#if metadata.description}}<meta name="description" content="{{metadata.description}}">{{/if}}
  {{#each styles}}<link rel="stylesheet" href="{{this}}">{{/each}}
</head>
<body>
{{body}}
{{#each scripts}}<script src="{{this}}"></script>{{/each}}
</body>
</html>
```

An item requested by its own address is rendered in the same shell, without metadata and locale.
