# Case study

## Motivation

The owner used Claude and Codex to create a game-client-programmer portfolio PDF and wanted to refine individual text, images and diagrams without regenerating the entire document. The first importer targeted that portfolio; the later versions turned it into a reusable, local-first Figma plugin. Requirements, reproduction inputs, validation criteria and Desktop feedback came from the owner; AI assisted implementation, debugging, tests and documentation.

## Recovering an interrupted import

An early 19-page import left pages 9–19 empty because the frames could exist before layer generation completed. The original interruption's trigger was never established. A controlled test injected one failure per editable/reference frame, then verified that reopening recovered 22 empty frames, preserved 16 completed frames and kept the total at 38. A separate test preserved user-edited text while restoring a missing vector. The public test reproduces this shape with a hand-generated PDF and a Figma API mock.

## Recovering a missing message acknowledgment

In v0.2.0, PDF parsing and previews worked in Figma Desktop, but starting an import timed out. A Chromium mock relay reproduced the symptom when the sender-window information was omitted: the UI rejected the response because it required `event.source` to equal the parent window. v0.2.1 added a connection token and request, job and page identifiers, plus a connection check. On delayed replies the UI queries status before resending writes. A mock test with a missing response verified that an error was shown without creating frames. After the fix, an owner-run 20-page Desktop import reported 17 completed, 3 partial and 0 failed pages, with expected layer counts matched on all 20; no visual comparison was run in that execution.

## Diagnosing text position

A later use case showed that a matching layer count could hide a visible layout defect. PDF.js emitted a standalone inter-column space that widened a short centered diagram label. Excluding the synthetic gap and protecting the source baseline and center reduced its planned width from about 138.16 pt to 85.69 pt in the original case. The public test uses an original six-page fixture, a centered test label and an adjacent column to exercise the same mechanism.

The original width result is from PDF parsing and mock Figma, not a post-fix Desktop pixel comparison.

## Desktop OCR acceptance

On 2026-12-17 the owner tested six synthetic pages covering scanned PDF, vector graphics and PNG comparison. The two scan pages produced 10/10 expected layers (2 images and 8 OCR text nodes), no reported errors or retries, with three geometry warnings. Korean spacing remains a quality limitation: two of four mixed-language lines matched exactly, with 10 excess spaces in the other two. PDF.js fell back to its embedded compatibility mode after a blocked Blob worker. See [QA details](QA_REPORT.md) and open [spacing](https://github.com/jieundino/PDF-to-Figma-Studio/issues/1) / [geometry](https://github.com/jieundino/PDF-to-Figma-Studio/issues/2) issues.

## Distribution

The prototype moved from Python-to-JSON conversion to offline PDF.js, resilient Figma messaging and local OCR. Public fixtures, fixed versions and transparent verification scope make the regressions reusable without sharing original inputs. The [v0.4.0 preview release](https://github.com/jieundino/PDF-to-Figma-Studio/releases/tag/v0.4.0) includes installation and source ZIPs, a synthetic sample, QA report and checksums. [Hosted CI](https://github.com/jieundino/PDF-to-Figma-Studio/actions/runs/50060880282) completed build, test and packaging checks. Community publication and a fresh Desktop smoke test of the public ZIP remain pending. [QA details](QA_REPORT.md)
