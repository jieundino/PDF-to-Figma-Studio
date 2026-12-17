"""Create and verify the install-ready ZIP, synthetic PDF and checksum file."""
import hashlib
import json
import shutil
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
NOTICES = {
    "cmaps_LICENSE", "iccs_LICENSE", "LICENSE_NOBLE_HASHES", "LICENSE_PDFJS",
    "LICENSE_TESSERACT_CORE", "standard_fonts_LICENSE_FOXIT", "standard_fonts_LICENSE_LIBERATION",
    "TESSERACT_DATA_NOTICE.txt", "wasm_LICENSE_JBIG2", "wasm_LICENSE_OPENJPEG",
    "wasm_LICENSE_PDFJS_JBIG2", "wasm_LICENSE_PDFJS_OPENJPEG", "wasm_LICENSE_PDFJS_QCMS",
    "wasm_LICENSE_QCMS",
}


def digest(path):
    value = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            value.update(chunk)
    return value.hexdigest()


def package(out):
    out.mkdir(parents=True, exist_ok=True)
    zip_path = out / f"PDF-to-Figma-Studio_v{VERSION}_plugin-only.zip"
    sample = out / "PDF-to-Figma-Studio_sample.pdf"
    manifest = json.loads((DIST / "manifest.json").read_text(encoding="utf-8"))
    if manifest["networkAccess"] != {"allowedDomains": ["none"]}:
        raise ValueError("Unexpected plugin network access")
    if manifest["editorType"] != ["figma"] or manifest["documentAccess"] != "dynamic-page":
        raise ValueError("Unexpected plugin target or document access")
    if (manifest["main"], manifest["ui"]) != ("code.js", "ui.html"):
        raise ValueError("Unexpected runtime entry point")
    upstream = {f.name for f in (ROOT / "licenses/ocr-upstream").glob("*.txt")}
    if len(upstream) != 11:
        raise ValueError("OCR upstream notice set incomplete")
    notice_paths = {f"licenses/{name}" for name in NOTICES}
    notice_paths |= {f"licenses/ocr-upstream/{name}" for name in upstream}

    with ZipFile(zip_path, "w", ZIP_DEFLATED, compresslevel=8) as archive:
        for name in sorted(notice_paths | {"manifest.json", "code.js", "ui.html"}):
            archive.write(DIST / name, name)
        for name in ("LICENSE", "THIRD_PARTY_LICENSES.md"):
            archive.write(ROOT / name, name)
        archive.write(ROOT / "docs/INSTALL.md", "INSTALL.md")
        archive.write(ROOT / "docs/PRIVACY.md", "PRIVACY.md")

    with ZipFile(zip_path) as archive:
        expected = notice_paths | {"manifest.json", "code.js", "ui.html", "LICENSE",
                                   "THIRD_PARTY_LICENSES.md", "INSTALL.md", "PRIVACY.md"}
        if set(archive.namelist()) != expected or archive.testzip() is not None:
            raise ValueError("Unexpected or corrupt plugin archive")
        ui = archive.read("ui.html")
        if b"<script src=" in ui or b"/*APP*/" in ui or len(ui) < 1_000_000:
            raise ValueError("Plugin UI is not a self-contained build")
    shutil.copyfile(ROOT / "fixtures/synthetic-mixed.pdf", sample)
    (out / "SHA256SUMS.txt").write_text(
        "".join(f"{digest(item)}  {item.name}\n" for item in (zip_path, sample)),
        encoding="utf-8", newline="\n")
    print(f"Verified {zip_path.name}, notices, manifest and sample")


if __name__ == "__main__":
    package(Path(sys.argv[1] if len(sys.argv) > 1 else "release"))
