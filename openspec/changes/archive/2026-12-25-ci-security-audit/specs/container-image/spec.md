# Spec Delta

## ADDED Requirements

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
