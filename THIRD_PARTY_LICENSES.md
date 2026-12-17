# Third-party notices

The plugin ZIP includes upstream license texts in `licenses/`. The source tree preserves the exact OCR submodule notices in `licenses/ocr-upstream/`. Generated builds place all notices under `dist/licenses/`. The proposed project MIT license applies only to the project's own code if approved.

| Component | Notice shipped in the plugin |
| --- | --- |
| PDF.js 5.4.624 · Apache-2.0 | `LICENSE_PDFJS`. The build adapts the worker's ICC/OpenJPEG resource loading. See [PDF.js source](https://github.com/mozilla/pdf.js/tree/v5.4.624). |
| Adobe CMap data | `cmaps_LICENSE`, the upstream redistribution conditions and attribution. |
| Foxit and Liberation standard fonts | `standard_fonts_LICENSE_FOXIT` and `standard_fonts_LICENSE_LIBERATION`. |
| ICC profile | `iccs_LICENSE`. |
| PDF.js OpenJPEG, JBIG2 and QCMS decoders | Original `wasm_LICENSE_*` files from the PDF.js distribution. |
| @noble/hashes 1.8.0 · MIT | `LICENSE_NOBLE_HASHES`. |
| Tesseract.js Core 6.1.2 · Apache-2.0 | `LICENSE_TESSERACT_CORE` and the submodule notices listed below. |
| Korean and English model data | `TESSERACT_DATA_NOTICE.txt` and `ocr-upstream/TESSDATA-BEST-LICENSE.txt`. The npm wrappers declare MIT. The integerized model payloads are derived from Apache-2.0 `tessdata_best` models. [Package data provenance](https://github.com/naptha/tesseract.js/blob/master/docs/faq.md) |

## OCR engine sources

The exact npm revision for Tesseract.js Core 6.1.2 is `3d12e9b2d4e0e9e64bd0793e2c55b2d8f6404884`. Its build and submodule tree identify the components below. The supplied WASM and model bytes are redistributed without changing their contents. This software is based in part on the work of the Independent JPEG Group. [Upstream build](https://github.com/naptha/tesseract.js-core/blob/3d12e9b2d4e0e9e64bd0793e2c55b2d8f6404884/build.sh)

| Component | Pinned submodule revision | Bundled reference |
| --- | --- | --- |
| Tesseract | `5a21eebeacd77dd181eec17317de7e3a20b7b9fb` | `TESSERACT-LICENSE.txt` |
| Leptonica | `4af068b56a9674da915debea4ed7e1b9885b17e8` | `LEPTONICA-LICENSE.txt` |
| GIFLIB | `fa37672085ce4b3d62c51627ab3c8cf2dda8009a` | `GIFLIB-COPYING.txt` |
| IJG libjpeg | `6c0fcb8ddee365e7abc4d332662b06900612e923` | `LIBJPEG-README.txt` |
| libpng | `a37d4836519517bdce6cb9d956092321eca3e73b` | `LIBPNG-LICENSE.txt` |
| LibTIFF | `b51bb157123264e26d34c09cc673d213aea61fc7` | `LIBTIFF-COPYRIGHT.txt` |
| libwebp | `20ef03ee351d4ff03fc5ff3ec4804a879d1b9d5c` | `LIBWEBP-COPYING.txt`, `LIBWEBP-PATENTS.txt` |
| OpenLibm | `ae2d91698508701c83cab83714d42a1146dccf85` | `OPENLIBM-LICENSE.txt` |
| zlib | `21767c654d31d2dccdde4330529775c6c5fd5389` | `ZLIB-README.txt` |

TypeScript, esbuild, Figma typings, Playwright and PyMuPDF are build/test dependencies. PyMuPDF powers the optional CLI and fixture generator and is offered upstream under AGPL or a commercial license. Its library and runtime are installed separately and are absent from the plugin ZIP. Review the CLI's distribution terms as part of approving the project license. [PyMuPDF licensing](https://pymupdf.readthedocs.io/en/latest/about.html#license-and-copyright)
