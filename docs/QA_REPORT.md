# Public release QA · v0.4.0

## Preparation rebuild

The rebuilt `code.js`, `ui.html` and development `manifest.json` match the original installation archive byte for byte. The preparation changes fixtures, tests, release configuration, documentation and notices. The original source and plugin archives remain intact.

| Verification | Result and scope |
| --- | --- |
| Dependency install, TypeScript and plugin build | PASS · clean npm install from lock, local build and manifest/resource checks |
| Node and CLI | PASS · 23 Node tests with a Figma API mock, 3 Python tests, including generated legacy JSON |
| Chromium direct import and worker restrictions | PASS · real PDF.js in bundled UI, mock Figma main, no external requests in the harness |
| Synthetic 19-page recovery | PASS · 38 mock frames, 16 preserved, 22 repaired, edited text retained |
| Authorized local 19-page PDF regression | PASS · complete PDF.js parse and same mock recovery assertions; source input and raw results remain private |
| Text geometry | PASS · synthetic page 6 source width, baseline and centered label with mock Figma |
| OCR and blocked WebAssembly | PASS · bundled models with workers blocked and WebAssembly allowed; separate blocked-WebAssembly test keeps scan image and marks partial completion |
| Complex graphics | PASS · one clipped axial gradient and rectangular clipping coverage in fixtures; no claim for all SVG or PDF effects |
| Large PDF | PASS · 33 MiB fixture, local range route, independent SHA-256 equality and generated layer plan |
| GitHub-hosted workflow | Initial hosted build, Node and Python checks passed. Chromium setup required pinning the runner to Ubuntu 24.04 for Playwright 1.57.0. See the Actions result for the release commit. |
| Desktop with the packaged candidate or a new Community ID | NOT RUN in this preparation · prior v0.4.0 owner-run results below |

## Prior Figma Desktop evidence

The owner tested v0.4.0 in Figma Desktop on six synthetic pages spanning scans, vector graphics and visual comparison. They confirmed direct import, editable nodes, Blob worker fallback, SVG/vector and clipping behavior on the supplied cases, and the PNG comparison workflow. Two scan pages produced two original images and eight editable OCR text layers, hidden by default. The run reported three OCR geometry warnings. A small Korean sample showed extra spaces in two lines; it is not a general character accuracy measurement.

The Desktop run does not establish forced WebAssembly-block behavior or performance at the 250 MiB limit. The current preparation reran the forced-block case in Chromium, and the original Desktop proof is scoped to the tested PCs, version and samples. A desktop rerun with the final assigned ID is pending.

## Remaining checks

- Confirm the final Figma ID and checkpoint behavior on a disposable Design file.
- Test soft masks, mesh shading and complex fonts against original documents if claiming broader compatibility.
- Measure memory and duration at the upper input limit, and benchmark OCR on a larger labeled scan set if publishing accuracy figures.

[Manual test guide](MANUAL_TEST_GUIDE.md) · [Privacy](PRIVACY.md) · [Publication approval](PUBLICATION.md)
