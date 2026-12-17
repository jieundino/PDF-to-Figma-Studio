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
| GitHub-hosted workflow | PASS · [release verification run](https://github.com/jieundino/PDF-to-Figma-Studio/actions/runs/50060880282) completed successfully: tracked-file audit, npm install, build, Node/Python tests, Chromium integration, release packaging and artifact upload. Chromium setup previously required pinning the runner to Ubuntu 24.04 for Playwright 1.57.0. |
| Desktop with the packaged candidate or a new Community ID | NOT RUN in this preparation · prior v0.4.0 owner-run results below |

## Prior Figma Desktop evidence

The owner tested v0.4.0 in Figma Desktop on six synthetic pages spanning scans, vector graphics and visual comparison. They confirmed direct import, editable nodes, Blob worker fallback, SVG/vector and clipping behavior on the supplied cases, and the PNG comparison workflow. Two scan pages produced two original images and eight editable OCR text layers, hidden by default. The run reported three OCR geometry warnings. The owner also checked the hidden layers and reported correct English recognition on the sample. Korean spacing and OCR geometry are tracked separately from structural success.

### Desktop OCR sample · 2026-12-17

| Metric | p.1 | p.2 | Total |
| --- | ---: | ---: | ---: |
| Original image layers | 1 | 1 | 2 |
| OCR text layers | 4 | 4 | 8 |
| Expected / actual layers | 5/5 | 5/5 | 10/10 |
| Missing layers / reported errors / retries | 0/0/0 | 0/0/0 | 0/0/0 |
| Analysis (ms) | 2351 | 1399 | 3750 |
| Generation (ms) | 510 | 272 | 782 |
| Geometry warnings | 2 | 1 | 3 |

PDF.js reported `worker: fake` after `Blob worker blocked`; the embedded compatibility path completed both pages. Analysis plus generation totaled 4.532 s, not end-to-end wall-clock time. OCR PNG comparison was NOT_RUN; the separate visual-comparison fixture was manually checked by the owner.

| Original | Observed OCR |
| --- | --- |
| 한글 스캔 테스트 | 한글 스캔 테스트 |
| 문서를 불러옵니다. | 문 서 를 불 러 옵 니다. |
| 텍스트를 수정합니다. | 텍 스 트 를 수 정 합니다. |
| OCR TEST 2026 | OCR TEST 2026 |

Two of four lines match exactly; the two other lines contain five extra spaces each (10 total). All non-space characters match in this four-line sample. This is not a general character-accuracy benchmark. OCR execution and structural generation passed; Korean spacing and geometry require review. See [#1](https://github.com/jieundino/PDF-to-Figma-Studio/issues/1) and [#2](https://github.com/jieundino/PDF-to-Figma-Studio/issues/2). The causes are unconfirmed and no v0.4.1 fix is claimed.

The Desktop run does not establish forced WebAssembly-block behavior or performance at the 250 MiB limit. The current preparation reran the forced-block case in Chromium, and the original Desktop proof is scoped to the tested PCs, version and samples. A desktop rerun with the final assigned ID is pending.

## Remaining checks

- Reinstall the published v0.4.0 ZIP and rerun Desktop smoke tests; the preparation rebuild matches the original binaries but was not separately Desktop-tested.
- Confirm the final Figma ID and checkpoint behavior on a disposable Design file.
- Investigate the open OCR spacing and geometry issues before claiming improved OCR quality.
- Test soft masks, mesh shading and complex fonts against original documents if claiming broader compatibility.
- Measure memory and duration at the upper input limit, and benchmark OCR on a larger labeled scan set if publishing accuracy figures.

[Manual test guide](MANUAL_TEST_GUIDE.md) · [Privacy](PRIVACY.md) · [Publication approval](PUBLICATION.md)
