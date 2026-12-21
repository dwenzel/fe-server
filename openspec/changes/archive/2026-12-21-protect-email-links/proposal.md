# Proposal

## Why

Publishers send email addresses as plain data, the way the source holds them. Pages that show these addresses as `mailto:` links hand them to address harvesters. Sites built with TYPO3 commonly protect them:
- every `mailto:` link, in contact boxes and in rich text, is rendered with an encrypted token;
- a small script reverses the encryption on click.

With Fortlet the data stays plain, and the protection becomes a matter of rendering. The user decided the server does it, switched on per template set.

## What Changes

- A template set can switch on protection of email links in its manifest, with an optional shift, and replacements for `@` and the last dot in visible addresses.
- When it is switched on, the server rewrites every `mailto:` link in the HTML documents it renders with the set:
  - the link gets `href="#"`, `data-mailto-token` (the encrypted `mailto:` address) and `data-mailto-vector` (the shift);
  - link text that is the address itself is shown with the replacements, for example `info(at)example.org`.
- The encryption is the character shift TYPO3 uses, so the decryption script TYPO3 ships, or an equivalent one, works unchanged. The set brings that script as one of its own scripts.
- Content, JSON delivery and the public query keep the plain addresses.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `template-deployment`: the manifest may switch on email protection and is validated for it.
- `template-rendering`: rendered documents carry protected email links when the set asks for it.

## Impact

- **Code:**
  - `src/services/templates/template-set.js`: the manifest entry and its check;
  - a new module that rewrites `mailto:` links in an HTML string;
  - `DocumentRenderer`: applies it to page and item documents of a set that switched it on.
- **Template sets:** opt-in, so no change for existing sets. A set switches it on and adds a decryption script.
- **Publishers:** send email addresses plain. For a contact box that is, for example, `contactEmail { url: "mailto:…", label: "…" }`.
- **Documentation:** a README section.
