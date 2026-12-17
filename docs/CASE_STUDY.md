# Case study

## Recovering an interrupted import

An early 19-page import left pages 9–19 empty because the frames could exist before layer generation completed. The original interruption's trigger was never established. A controlled test injected one failure per editable/reference frame, then verified that reopening recovered 22 empty frames, preserved 16 completed frames and kept the total at 38. A separate test preserved user-edited text while restoring a missing vector. The public test reproduces this shape with a hand-generated PDF and a Figma API mock.

## Diagnosing text position

A later use case showed that a matching layer count could hide a visible layout defect. PDF.js emitted a standalone inter-column space that widened a short centered diagram label. Excluding the synthetic gap and protecting the source baseline and center reduced its planned width from about 138.16 pt to 85.69 pt in the original case. The public test uses an original six-page fixture, a centered test label and an adjacent column to exercise the same mechanism.

## Distribution

The prototype moved from Python-to-JSON conversion to offline PDF.js, resilient Figma messaging and local OCR. Public fixtures, fixed versions and transparent verification scope make the regressions reusable without sharing original inputs. [QA details](QA_REPORT.md)
