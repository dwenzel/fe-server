# Spec Delta

## ADDED Requirements

### Requirement: Template engines in the image
The published image SHALL contain the Handlebars engine only. A project whose set is written in Pug or Mustache SHALL be able to add that engine by building an image from the published one in which the library is installed in the directory `engines/` of the server, without changing the server's own packages.

#### Scenario: Pug set in the published image
- **WHEN** a container of the published image is started with a set in Pug mounted at `/srv/set`
- **THEN** the server starts with its default set and its log names the missing package `pug`

#### Scenario: Derived image with Pug
- **GIVEN** an image built from the published one with the Pug library installed in the directory `engines/` of the server
- **WHEN** a container of it is started with a set in Pug
- **THEN** the server activates that set, and the server's own packages are the same as in the published image
