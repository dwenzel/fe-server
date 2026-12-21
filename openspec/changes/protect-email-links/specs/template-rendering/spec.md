## ADDED Requirements

### Requirement: Protected email links
When the active set switches on email protection, the system SHALL deliver every link to a `mailto:` address in a rendered HTML document with `href="#"`, the attribute `data-mailto-token` holding the `mailto:` address encrypted by the shift, and `data-mailto-vector` holding the shift. Other attributes of the link and documents of sets without email protection SHALL stay unchanged.

#### Scenario: Contact box
- **GIVEN** a set with email protection, shift 1 and `(at)` for `@`
- **WHEN** a page with a link `<a href="mailto:dev@example.org" class="c-link">dev@example.org</a>` is rendered
- **THEN** the document holds `<a href="#" class="c-link" data-mailto-token="nbjmup+efwAfybnqmf/psh" data-mailto-vector="1">dev(at)example.org</a>`

#### Scenario: Link in rich text
- **GIVEN** a set with email protection
- **WHEN** an item whose rich text contains a `mailto:` link with the text "write to us" is rendered
- **THEN** the link is protected and its text stays "write to us"

#### Scenario: Data stays plain
- **WHEN** the same page is requested as JSON
- **THEN** the address is delivered as published

#### Scenario: Set without protection
- **WHEN** a page with a `mailto:` link is rendered with a set that does not switch on email protection
- **THEN** the link is delivered as the template rendered it

### Requirement: Visible text of protected links
Where the visible text of a protected link is the address itself, the system SHALL show it with the replacements the manifest states for `@` and the last dot. Any other text SHALL stay as rendered.

#### Scenario: Address as text
- **GIVEN** a set with email protection, `(at)` for `@` and ` (dot) ` for the last dot
- **WHEN** a link whose text is `info@example.org` is protected
- **THEN** the link shows `info(at)example (dot) org`

### Requirement: Encryption of protected addresses
The system SHALL encrypt a protected `mailto:` address by moving each character within the ranges `+` to `:`, `@` to `Z` and `a` to `z` forward by the shift, wrapping within its range, and leaving other characters unchanged, so that moving them back by the shift restores the address.

#### Scenario: Wrapping at the end of a range
- **WHEN** the address `mailto:zz@example.org` is protected with shift 1
- **THEN** the token is `nbjmup+aaAfybnqmf/psh`
