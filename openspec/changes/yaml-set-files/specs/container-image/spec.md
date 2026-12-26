## MODIFIED Requirements

### Requirement: Template set location
The image SHALL read the template set from `/srv/set` and its frontend bundle from `/srv/bundle` by default. A project SHALL be able to provide them by mounting directories there or by building an image `FROM` the published one with the set copied in. The image SHALL recognise a set at `/srv/set` by a manifest in any of the file names the server accepts (`template-set.json`, `template-set.yaml`, `template-set.yml`). Without a set at that location, the server SHALL start with its default set.

#### Scenario: Mounted set
- **WHEN** a container is started with a set mounted read-only at `/srv/set`
- **THEN** the server validates and activates that set

#### Scenario: Derived image
- **WHEN** a project builds an image from the published one with its set copied to `/srv/set`
- **THEN** a container of that image activates the project's set without a mount

#### Scenario: Set with a YAML manifest
- **WHEN** a container is started with a set at `/srv/set` whose manifest is `template-set.yaml`
- **THEN** the server validates and activates that set
