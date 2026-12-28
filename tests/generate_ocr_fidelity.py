"""Generate raster-only text fixtures from original Korean sample sentences."""
import json
import os
from pathlib import Path

import fitz

ROOT = Path(__file__).resolve().parents[1] / "fixtures"
PAGES = [
    ["한글 글자와 정상 공백", "오늘은 문서를 읽고 내용을 확인합니다.",
     "개발 버전 PDF Studio 2.1 (테스트)!", "int count = 42; // 테스트"],
    ["공백 하나도 의미를 바꿀 수 있습니다.", "서로 다른 글꼴과 크기로 확인합니다.",
     "서울 2026-12-18 / 35%", "새 문서를 열 수 있습니다."],
]

with fitz.open() as scans:
    for index, lines in enumerate(PAGES):
        with fitz.open() as text:
            page = text.new_page(width=580, height=280)
            fonts = ["korea", "korea", "korea", "korea"]
            system_fonts = Path(os.environ.get("WINDIR", "")) / "Fonts"
            for row, filename in [(0, "malgun.ttf"), (1, "malgunbd.ttf")]:
                candidate = system_fonts / filename
                if candidate.is_file():
                    font = f"FixtureFont{row}"
                    page.insert_font(fontname=font, fontfile=str(candidate))
                    fonts[row] = font
            # The wide line spacing isolates the line segmentation comparison.
            for row, (line, font) in enumerate(zip(lines, fonts)):
                page.insert_text((25, 50 + 56 * row), line, fontname=font,
                                 fontsize=[22, 18, 16, 14][row])
            image = page.get_pixmap(dpi=180 if index == 0 else 85, alpha=False)
            scans.new_page(width=580, height=280).insert_image(page.rect, pixmap=image)
    scans.set_metadata({"title": "Synthetic OCR fidelity fixture"})
    scans.save(ROOT / "ocr-fidelity.pdf", deflate=True, no_new_id=True)

(ROOT / "ocr-fidelity-truth.json").write_text(
    json.dumps(PAGES, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
