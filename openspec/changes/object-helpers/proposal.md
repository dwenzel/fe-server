# Proposal

## Why

An item published once and used in several places can be shown differently in each. In dena, contacts are shared items, and each contact element hides some of their parts, depending on its layout:
- picture only;
- email and phone only;
- and so on.

Templates can pass an object to another template only as it is. So a list cannot hide parts of its entries, short of a copy of the frontend's template, or flags added to it.

## What Changes

- Handlebars templates get two helpers that build a new object from an existing one:
  - `omit`: the object without the named properties;
  - `pick`: the object with only the named properties.
- Names are given as further arguments or as a list, so a list item can carry them as data, for example `hide: ["contactEmail", "contactPhone"]`. Then `{{render '@ce-contact-box' (omit this ../hide)}}` shows each entry without those parts.
- The original object is not changed. A value that is not an object gives an empty object.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `template-rendering`: helpers to leave out or keep properties of an object.

## Impact

- **Code:** `src/services/templates/handlebars-helpers.js`, with unit tests.
- **Template sets:** additive. fe-server-dena adds a `hide` list to `contact-list` and its own small contact list template.
- **Publishers:** for dena, the publisher maps the contact element's layout to `hide`.
