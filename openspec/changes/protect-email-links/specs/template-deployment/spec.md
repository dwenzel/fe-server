## ADDED Requirements

### Requirement: Email protection in the manifest
The system SHALL accept in a manifest an optional `emailProtection` entry. When present, it switches on protection of email links, and MAY state the shift (an integer from 1 to 9, default 1), the text that replaces `@` in visible addresses, and the text that replaces their last dot. The system SHALL NOT activate a set whose `emailProtection` entry is malformed.

#### Scenario: Protection switched on
- **WHEN** a set whose manifest has `emailProtection` with the shift 1 and `(at)` for `@` is activated
- **THEN** the set is active and its documents carry protected email links

#### Scenario: Malformed entry
- **WHEN** a set whose manifest has `emailProtection` with the shift 0 or a replacement that is not text is validated
- **THEN** the set is not activated and the report names the entry
