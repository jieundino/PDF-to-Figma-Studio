# PDF to Figma Studio

Convert a PDF into editable text, images and vectors in Figma Design. It started as a way to refine an AI-assisted portfolio PDF in Figma without regenerating the entire document. A failed multi-page import left empty frames and made it hard to resume without duplicating work. It evolved from a Python-to-JSON importer into a self-contained plugin with page-level recovery and optional local OCR.

[한국어](README.ko.md) · [Architecture](docs/ARCHITECTURE.md) · [QA](docs/QA_REPORT.md) · [Case study](docs/CASE_STUDY.md) · [Privacy](docs/PRIVACY.md)

## Install and use

1. Extract the [v0.4.0 plugin-only ZIP](https://github.com/jieundino/PDF-to-Figma-Studio/releases/download/v0.4.0/PDF-to-Figma-Studio_v0.4.0_plugin-only.zip) to a folder. In Figma Desktop, open a Figma Design file.
2. Open **Plugins → Development → Import plugin from manifest**. Select the extracted `manifest.json` and run **PDF to Figma Studio** from the Development menu.
3. Drop in a PDF, select pages, and choose **Editable**, **Reference**, or **Both**. Reopen the same file and settings to resume a managed import. Start with the [synthetic sample](fixtures/synthetic-mixed.pdf).
4. Enable Korean/English OCR in advanced settings for scanned pages if needed. Recognized text is editable and hidden by default to preserve the appearance of the scan.

The ZIP contains the build and offline assets. Node.js and Python are required only for development or fixture generation. The current manifest carries the existing development ID. Community publication and the assigned ID are covered in the [publication guide](docs/FIGMA_COMMUNITY.md).

## Features and limits

- Direct PDF import, selected pages, on-demand thumbnails, editable Figma nodes and reference PNGs.
- Page checkpoints, retry and status queries, layer validation and recovery, opt-in staged replacement of earlier untouched frames.
- Bundled PDF.js with an in-iframe fallback when Blob workers are blocked. The plugin manifest denies network access.
- On-device Korean and English OCR, local range reads for PDFs of at least 32 MiB, and optional visual comparison.

Font substitutions, complex clipping, blend modes, internal links and mesh shading can require review. OCR accuracy and word spacing vary. With WebAssembly blocked, the scan image is retained and OCR is skipped. Input is capped at 250 MiB. The release QA distinguishes the observed 33 MiB case from capacity and memory limits that remain unmeasured. [QA report](docs/QA_REPORT.md)

## Verification and known issues

- [v0.4.0 preview release](https://github.com/jieundino/PDF-to-Figma-Studio/releases/tag/v0.4.0) and [successful hosted CI run](https://github.com/jieundino/PDF-to-Figma-Studio/actions/runs/50060880282).
- 23 Node and 3 Python tests passed; a 19-page mock regression preserved 16 frames and recovered 22. Owner-run Desktop QA covered six synthetic pages, including two scans with 10/10 expected layers (2 images, 8 OCR text nodes).
- OCR spacing ([#1](https://github.com/jieundino/PDF-to-Figma-Studio/issues/1)) and geometry warnings ([#2](https://github.com/jieundino/PDF-to-Figma-Studio/issues/2)) remain open; v0.4.1 is not released. Structural completeness is not OCR accuracy or pixel-perfect fidelity.
- The original v0.4.0 build was Desktop-tested; a fresh Desktop smoke test of the published ZIP and Community publication are pending. See [QA scope](docs/QA_REPORT.md).

## Development

Use Node.js 24 and npm. Python 3.10+ is used for the optional CLI, fixture regeneration and release packaging. Fixtures in the repository are synthetic and ready for the browser and Node tests.

```sh
npm ci
npm run build
npm test
npx playwright-core install chromium
npm run test:browser
python -m pip install -r cli/requirements.txt
python -m unittest discover -s tests -v
```

See [contributing](CONTRIBUTING.md) for fixture generation and [release preparation](docs/PUBLICATION.md) for checksums, packaging and publication steps.

## Development credit and licensing

This project was developed with AI assistance for implementation, debugging, tests and documentation. The project owner supplied requirements, sample inputs and feedback, reproduced layout issues, and ran the Figma Desktop acceptance checks. Historical private material was used for local validation. The repository fixtures are separately generated.

The project's own code is licensed under [MIT](LICENSE). Bundled components retain their [third-party licenses](THIRD_PARTY_LICENSES.md).
