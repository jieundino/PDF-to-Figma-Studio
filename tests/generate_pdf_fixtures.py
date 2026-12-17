"""Generate original test PDFs and a v0.1-schema plan without external assets."""
import json
import sys
from pathlib import Path

import fitz


ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "fixtures"
sys.path.insert(0, str(ROOT / "cli"))
from convert import convert


def save(doc, filename, **options):
    doc.set_metadata({"title": "Synthetic PDF to Figma Studio fixture"})
    doc.save(FIXTURES / filename, deflate=True, no_new_id=True, **options)


def checkerboard(index):
    samples = bytes(c for y in range(16) for x in range(16)
                    for c in ((35 + index, 80, 180) if (x // 4 + y // 4) % 2 else (234, 189, 66)))
    return fitz.Pixmap(fitz.csRGB, 16, 16, samples, False)


def synthetic_mixed():
    with fitz.open() as doc:
        page = doc.new_page(width=320, height=200)
        page.insert_text((20, 35), "Hello, synthetic PDF", fontsize=18)
        page.insert_text((20, 64), "한글 가나다", fontname="korea", fontsize=16)
        page.insert_text((20, 93), "int main() { return 0; }", fontname="cour", fontsize=13)
        page.draw_rect(fitz.Rect(24, 115, 126, 169), fill=(0.22, 0.40, 0.75))
        page.draw_circle((176, 142), 26, color=(0.13, 0.22, 0.45), width=2)
        doc.new_page(width=240, height=160).insert_image(fitz.Rect(25, 25, 175, 125), pixmap=checkerboard(1))
        doc.new_page(width=200, height=180)
        page=doc.new_page(width=300, height=200)
        page.insert_text((25, 40), "Rotated page")
        page.set_rotation(90)
        doc.new_page(width=240, height=140).insert_text((20, 34), "Mixed page dimensions")
        save(doc, "synthetic-mixed.pdf")


def recovery_document():
    with fitz.open() as doc:
        for i in range(1, 20):
            page=doc.new_page(width=240, height=160)
            page.insert_text((20, 29), f"Recovery seed {i:02d}", fontsize=17)
            page.insert_text((20, 56), "한글 복구", fontname="korea", fontsize=14)
            page.draw_rect(fitz.Rect(20, 71, 108, 133), fill=(0.1, 0.3, 0.7))
            page.insert_image(fitz.Rect(128, 71, 197, 132), pixmap=checkerboard(i))
        save(doc, "recovery-19.pdf")
    # Schema 1 is the JSON format accepted by the original CLI import path.
    convert(FIXTURES / "recovery-19.pdf", FIXTURES / "legacy-synthetic.json", scale=1)


def fidelity_document():
    with fitz.open() as doc:
        for _ in range(5):
            doc.new_page(width=400, height=200)
        page=doc.new_page(width=400, height=200)
        label, font, size = "<VectorKey>", "hebo", 12
        width=fitz.get_text_length(label,fontname=font,fontsize=size)
        x=170-width/2
        page.draw_rect(fitz.Rect(110, 82, 230, 154), fill=(0.87, 0.93, 1))
        page.insert_text((x, 120), label, fontname=font, fontsize=size)
        page.insert_text((280, 120), "Adjacent column", fontname=font, fontsize=size)
        save(doc,"fidelity-6.pdf")
    geometry={"baseline":[x,120],"width":width,"center":170}
    (FIXTURES/"fidelity-geometry.json").write_text(json.dumps(geometry,indent=2)+"\n",encoding="utf-8")


def ocr_document():
    with fitz.open() as text, fitz.open() as scanned:
        page=text.new_page(width=430,height=180)
        page.insert_text((25,56),"한글 문서 테스트",fontname="korea",fontsize=26)
        page.insert_text((25,109),"Offline OCR sample 123",fontname="helv",fontsize=24)
        pixmap=page.get_pixmap(matrix=fitz.Matrix(2,2),alpha=False)
        scanned.new_page(width=430,height=180).insert_image(page.rect,pixmap=pixmap)
        save(scanned,"ocr-scan.pdf")


def generate():
    FIXTURES.mkdir(exist_ok=True)
    with fitz.open() as doc:
        page = doc.new_page(width=260, height=170)
        page.insert_text((24, 40), "Standalone PDF", fontname="helv", fontsize=18, color=(0.18, 0.24, 0.72))
        page.draw_rect(fitz.Rect(24, 60, 94, 95), fill=(0.32, 0.68, 0.39), width=0)
        page.draw_line(fitz.Point(110, 65), fitz.Point(211, 101), color=(0.1, 0.1, 0.1), width=2)
        save(doc, "one-page.pdf")
        save(doc, "encrypted.pdf", encryption=fitz.PDF_ENCRYPT_AES_256, user_pw="fixture-password", owner_pw="owner-password")
        save(doc, "encrypted-empty-user-password.pdf", encryption=fitz.PDF_ENCRYPT_AES_256, user_pw="", owner_pw="owner-password")
        pixmap = page.get_pixmap(alpha=False)
    with fitz.open() as doc:
        scan = doc.new_page(width=260, height=170)
        scan.insert_image(scan.rect, pixmap=pixmap)
        save(doc, "scan.pdf")
    # The standard Korean CMap is external to the PDF, exercising the bundled reader factory.
    with fitz.open() as doc:
        page = doc.new_page(width=260, height=170)
        page.insert_text((24, 50), "한글 가나다", fontname="korea", fontsize=18)
        page.insert_text((24, 80), "English 123", fontname="cour", fontsize=12)
        save(doc, "korean-cmap.pdf")
    (FIXTURES / "corrupt.pdf").write_bytes(b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\n")
    synthetic_mixed()
    recovery_document()
    fidelity_document()
    ocr_document()


if __name__ == "__main__":
    generate()
