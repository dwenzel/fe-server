# container-image Specification

## Purpose

The container image lets operators run a released Fortlet server without a Node setup of their own. This capability defines what they can rely on: where images are published, where data and the template set go, how the container is configured, checked, stopped and logged.

## Requirements

### Requirement: Published images
For each release tag `<major>.<minor>.<patch>` of the server, an image SHALL be published to `ghcr.io/dwenzel/fortlet-server` with the tags `<major>.<minor>.<patch>`, `<major>.<minor>` and `latest`, for linux/amd64 and linux/arm64. No image SHALL be published for commits that are not release tags.

#### Scenario: Release 0.2.0
- **WHEN** the release tag `0.2.0` is pushed
- **THEN** the images `0.2.0`, `0.2` and `latest` are published for both platforms

#### Scenario: Commit on main
- **WHEN** a commit is pushed to main without a release tag
- **THEN** no image is published

### Requirement: Data in a volume
The image SHALL keep the content database and the managed files under `/data`, declared as a volume, so that content survives a replaced container.

#### Scenario: Upgrade keeps content
- **GIVEN** a container with `/data` on a volume has received published content
- **WHEN** it is replaced by a container of a newer image with the same volume
- **THEN** the new container delivers the content without it being published again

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

### Requirement: Configuration by environment
The image SHALL take all server settings from environment variables, with the same names and rules as the server. It SHALL NOT contain an API key or other secret.

#### Scenario: Missing API key
- **WHEN** a container is started without `API_KEY`
- **THEN** the server does not start and names the missing setting

### Requirement: Unprivileged user
The server in the image SHALL run as an unprivileged user that can write only `/data` and its temporary directory.

#### Scenario: Process user
- **WHEN** a container of the image is running
- **THEN** its server process does not run as root

### Requirement: Health check
The image SHALL declare a health check that asks the server's public health endpoint, so that container runtimes can tell a running server from a failed one.

#### Scenario: Healthy container
- **WHEN** a container has started and its server answers the health endpoint
- **THEN** the runtime reports the container as healthy

### Requirement: Stopping
On SIGTERM or SIGINT the server SHALL stop accepting connections, finish requests in flight, close its storage and exit with status 0 within 10 seconds; connections still open after that time SHALL be closed.

#### Scenario: docker stop
- **WHEN** a running container is stopped with the default stop timeout
- **THEN** the server exits by itself before the runtime kills it

#### Scenario: Request in flight
- **GIVEN** a request is being answered
- **WHEN** the server receives SIGTERM
- **THEN** the request is answered before the server exits

### Requirement: Logging
The server SHALL log to standard output. It SHALL write log files only when a log directory is configured with `LOG_DIRECTORY`.

#### Scenario: Default container
- **WHEN** a container runs without `LOG_DIRECTORY`
- **THEN** its log appears in the container's output and no log files are written

### Requirement: Template engines in the image
The published image SHALL contain the Handlebars engine only. A project whose set is written in Pug or Mustache SHALL be able to add that engine by building an image from the published one in which the library is installed in the directory `engines/` of the server, without changing the server's own packages.

#### Scenario: Pug set in the published image
- **WHEN** a container of the published image is started with a set in Pug mounted at `/srv/set`
- **THEN** the server starts with its default set and its log names the missing package `pug`

#### Scenario: Derived image with Pug
- **GIVEN** an image built from the published one with the Pug library installed in the directory `engines/` of the server
- **WHEN** a container of it is started with a set in Pug
- **THEN** the server activates that set, and the server's own packages are the same as in the published image

### Requirement: Dependency audit before publication
For a release tag, the runtime dependencies of the server SHALL be checked against the known vulnerabilities of the npm registry before the image is built. If a vulnerability of severity high or critical is found, no image SHALL be published for that tag. Vulnerabilities of lower severity and vulnerabilities in dev dependencies SHALL be reported without preventing publication.

#### Scenario: Release with a vulnerable runtime dependency
- **GIVEN** a runtime dependency of the server has a known vulnerability of severity high
- **WHEN** the release tag `0.6.0` is pushed
- **THEN** no image is published for `0.6.0`, and the failed check names the vulnerable package

#### Scenario: Release with a vulnerable dev dependency
- **GIVEN** only a dev dependency has a known vulnerability of severity high
- **WHEN** the release tag `0.6.0` is pushed
- **THEN** the images `0.6.0`, `0.6` and `latest` are published, and the vulnerability is reported in the check's log

#### Scenario: Release with a moderate vulnerability
- **GIVEN** a runtime dependency has a known vulnerability of severity moderate and none of higher severity
- **WHEN** the release tag `0.6.0` is pushed
- **THEN** the images are published, and the vulnerability is reported in the check's log

### Requirement: Image vulnerability scan before publication
For a release tag, the built image SHALL be scanned for known vulnerabilities in its operating-system packages and its Node.js runtime before it is published. If a vulnerability of severity high or critical is found for which a fixed version is available, no image SHALL be published for that tag. Vulnerabilities without a fixed version and those of lower severity SHALL be reported without preventing publication.

#### Scenario: Fixable vulnerability in the base image
- **GIVEN** an operating-system package of the base image has a known vulnerability of severity critical, and a fixed version of the package is available
- **WHEN** the release tag `0.6.0` is pushed
- **THEN** no image is published for `0.6.0`, and the failed check names the package and the vulnerability

#### Scenario: Vulnerability without a fix
- **GIVEN** the only known vulnerability of severity high in the image has no fixed version yet
- **WHEN** the release tag `0.6.0` is pushed
- **THEN** the images `0.6.0`, `0.6` and `latest` are published, and the vulnerability is reported in the check's log

#### Scenario: Moderate vulnerability
- **GIVEN** the image has a known vulnerability of severity medium with a fix, and none of higher severity
- **WHEN** the release tag `0.6.0` is pushed
- **THEN** the images are published, and the vulnerability is reported in the check's log

### Requirement: No package manager in the image
The published image SHALL NOT contain npm, npx or corepack. A project SHALL be able to add an optional template engine by installing it in a separate build stage and copying the directory `engines/` into an image built from the published one.

#### Scenario: npm is not available
- **WHEN** `npm` is run in a container of the published image
- **THEN** the command is not found

#### Scenario: Engine added through a build stage
- **GIVEN** an image built from the published one, with `engines/` copied from a build stage in which `pug@3` was installed
- **WHEN** a container of it is started with a set in Pug
- **THEN** the server activates that set, and the server's own packages are the same as in the published image
