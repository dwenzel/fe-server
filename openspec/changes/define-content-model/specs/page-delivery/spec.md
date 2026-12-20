# Spec Delta

## ADDED Requirements

### Requirement: Page JSON includes the item tree
The system SHALL include the items of a page when it delivers the page as JSON: by slot, in the order of the slot, with the slots of each item included in the same way. A reference SHALL be delivered as the item it refers to, and a selection as the items it picks.

#### Scenario: Page with nested items
- **GIVEN** a page with an item in slot `main` that has two embedded items in slot `left`
- **WHEN** a client requests the page as JSON
- **THEN** the response contains the item under the page's slot `main`
- **AND** the two items under that item's slot `left`, in order

#### Scenario: Referenced item
- **GIVEN** a page whose slot `main` holds a reference to an independent item
- **WHEN** a client requests the page as JSON
- **THEN** the response contains the current content of that item at the place of the reference

#### Scenario: Selection in an item
- **GIVEN** a page with an item whose data holds a selection of the latest news
- **WHEN** a client requests the page as JSON
- **THEN** the response contains the selection in the item's data as stored
- **AND** the picked items next to the data, with the total number of matches

#### Scenario: Page without items
- **WHEN** a client requests a page without items as JSON
- **THEN** the response contains the page with no slot entries
