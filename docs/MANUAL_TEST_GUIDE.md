# Figma Desktop acceptance checklist

Run the final ZIP from a disposable Design file. Record the submitted plugin ID and host version privately. Public test reports should contain an aggregate summary.

| Test | Procedure and evidence |
| --- | --- |
| Launch and message bridge | Import the final manifest, confirm the main connection, and open a synthetic PDF. Record worker mode separately from launch. |
| Editable and reference layers | Open `fixtures/synthetic-mixed.pdf` in Both mode. Verify editable text, vectors, images, the true blank page, page rotation and the reference frame. |
| Complex SVG and comparison | Compare an editable frame with its exported reference PNG. Check gradients, clipping and ordering, and record actual metrics plus visual exceptions. |
| OCR | Import `fixtures/ocr-scan.pdf` with OCR on and off. Verify the original image, default hidden text, and editable OCR lines. Record character and spacing errors separately from layer counts. |
| Recovery | Run `fixtures/recovery-19.pdf`. Restore a deleted managed layer, preserve a user edit, then cancel and resume without duplicate frames. In a separate test, confirm staged replacement and original frame preservation on failure. |
| New Community ID | Create a managed frame with the old build and open the same file using the final ID. Confirm existing artwork stays visible and that private checkpoint data is isolated across IDs. |
| Bounds | Confirm a sample over 32 MiB uses local range reads. Measure actual timing and memory separately if claimed. |

An optional authorized local 19-page PDF can be used as an additional check. Retain its PDF, exported plans and raw reports outside the public repository.
