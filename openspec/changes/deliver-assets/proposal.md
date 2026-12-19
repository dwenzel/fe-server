# Proposal

## Why

Published data refers to files: images in several sizes, documents for download, audio. The concept leaves open how these reach a target. Today TYPO3 computes every image size the templates need and hands the templates finished addresses; the sizes are defined in the CMS configuration although they are a matter of the frontend's layout.

Two steps are decided. For now, published data refers to files by external address. This keeps the CMS in the delivery path and leaves the image sizes defined there, which contradicts the aim of decoupling and is accepted as a temporary state. Later, the frontend defines which image variants are needed and the server produces them from originals. This change specifies both; only the first step is needed to begin with.

## What Changes

- Data can refer to a file in two ways: as an **external address**, delivered as published, or as a **managed asset** stored on the target.
- A source uploads the original of a managed asset to the target. The asset is identified by a digest of its content, so uploading is repeatable and a file is stored once.
- A publication that refers to a managed asset the target does not hold is rejected and names the missing assets.
- The template set defines **image variants** by name (width, aspect ratio, format). The target produces them from the original.
- A reference can carry an editorial **crop area** and **focus point**, which are content and come from the source.
- Templates receive, for every managed image, the addresses and dimensions of all variants.
- Managed assets no content refers to are removed after a retention period.

## Capabilities

### New Capabilities

- `assets`: references to files in published data, upload and storage of originals, image variants, and their delivery.

### Modified Capabilities

None.

## Impact

- New endpoints for upload and for delivery of originals and variants.
- A new runtime dependency for image processing.
- Storage for originals and generated variants.
- The template set manifest gains variant definitions (change `render-deployed-templates`).
- Publications are checked for asset references (change `publish-to-targets`).
- Templates written for a CMS integration often expect image data in a shape tied to that integration. Using managed assets with such templates needs a mapping in the type definitions or changes to the templates.
