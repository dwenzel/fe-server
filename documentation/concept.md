# Concept

This document records why the frontend server exists and which principles its design follows.
Specifications under `openspec/` are checked against it. The terms are explained in the [content model](/content-model).

## Problem

Three observations from TYPO3 projects motivate the server:

1. **Coupling.** TYPO3 couples frontend rendering to the backend and its internal structures.
2. **Integration effort.** Configuration and adapting the frontend to the backend's data structure take a considerable share of the effort in developing and operating a project.
3. **Coordinated deployment.** The CMS bundle and the frontend must be released together, in matching versions and at the same time.

## Idea

The frontend server takes over the delivery of pages. A content source publishes data to it, the frontend project deploys templates to it, and the two no longer need to know each other's internals.

```
content source (CMS)  --- publish: data --->  +-----------+
                                              | fe-server |  --- HTML / JSON --->  visitor
frontend bundle  --- deploy: templates --->   +-----------+
```

## Principles

### The model is pages and items

The server does not mirror the internal structure of TYPO3 or of any other source. Terms such as content column, content type id or record uid do not appear in its interface.

- A **page** has properties, for example an id, a slug, a type that selects its template, and the assets it loads. A page contains items.
- An **item** is a piece of content. It can be embedded in a page or in another item, in which case it belongs to that parent. It can also be published on its own and then be used in any number of places, for example a news entry that appears in several lists.
- A page or item decides where its child items go: it holds them in named **slots**, in order. An item does not know where it is placed.
- A **selection** picks independent items by type, filter and order, for example the latest news of a category. It is resolved when a page is delivered.
- An item's **type** determines how it is delivered: which template renders it, or which data it provides to an application (an endpoint with JSON).

### Publishing transfers data, not markup

- A source publishes to one or more **targets**, for example preview and production.
- Publishing happens automatically in batches or explicitly by an editor.
- A publishing action carries **all data required** to deliver the content. The server does not call back into the source.
- The payload is pure data. Pre-rendered HTML fragments for nested content are not part of the model; nesting is expressed through child items. Editorial rich text is content and remains a value.
- Files are data as well. The source uploads the files its content refers to, or refers to them by external address, which keeps another host in the delivery path. Image sizes are cut by the source for now. The aim is that the frontend defines which image variants are needed and the server produces them.

### Templates come from the frontend

Templates are deployed from the frontend bundle directly to a server instance. They do not pass through the CMS.

## The contract

The contract between a source and the frontend is the data shape per page type and item type. The server holds it in machine-readable form so that all three parties can check against it: the source before publishing, the server on receipt, the frontend when templates change.

Two sources exist for deriving these shapes in an existing project:

| Source | Role | Caveat |
|---|---|---|
| Fixture data of the frontend's pattern library (for example Fractal context files) | The intended contract between backend and frontend | May have gaps or differ from what the backend delivers |
| Data the CMS passes to its template renderer today | What templates receive in production | Shaped by the current integration; contains pre-rendered HTML for nested content |

Where the two differ, the data observed at the renderer is treated as the more reliable description. The fixtures remain the reference for intent, and differences between the two are findings to resolve.

## Server and projects

The server is a general product. A project that uses it

- runs a released version of the server,
- deploys its own template set to it,
- publishes its content to it.

Nothing that belongs to a particular project is part of the server's repository: no templates, type definitions, content, configuration or documentation of a project. Examples and test fixtures in this repository are neutral.

The same holds for sources. An adapter that publishes from a CMS is a project of its own and lives outside this repository. Mapping the source's own kinds of content to the types of a template set is the adapter's task.

### Template languages

The server is meant to work with different template languages. A template set declares the language it is written in. Handlebars is the language the current work concentrates on and is built in. Pug and Mustache are optional engines: their adapters remain in the server, but their libraries are installed only where a set needs them, so that a site carries no code it does not use.

## Questions settled since

- **Formatted dates, labels, links and menus.** The source publishes raw dates, and templates format them with the server's [helpers](/templates/helpers). Labels are [shared data](/templates/shared-data). The server derives paths and [menus](/templates/menus) from the page tree.
- **Navigation and footer without republishing every page.** Menus follow the stored pages, and shared documents are replaced on their own.
- **Persistence.** Content is kept in an SQLite database file, one per target.
- **Files.** The server stores and delivers [files the source uploads](/publishers/files), named by the digest of their content.

Still open is how the server produces image variants the frontend defines.
