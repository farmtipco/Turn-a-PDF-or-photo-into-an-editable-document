"""Local digital PDF conversion."""

from io import BytesIO
from pathlib import Path

import pdfplumber
from docx import Document


def extract_pages(source: Path) -> list[list[str]]:
    pages = []
    with pdfplumber.open(source) as pdf:
        for number, page in enumerate(pdf.pages, 1):
            lines = page.extract_text().splitlines()
            if not any(line.strip() for line in lines):
                raise ValueError(f"Page {number} has no readable text. OCR required.")
            pages.append(lines)
    if not pages:
        raise ValueError("No pages found.")
    return pages


def convert(source: Path, target: Path) -> None:
    if source.suffix.lower() != ".pdf" or target.suffix.lower() != ".docx":
        raise ValueError("Expected a PDF input and a DOCX output.")
    document = Document()
    for index, lines in enumerate(extract_pages(source)):
        for row, line in enumerate(lines):
            paragraph = document.add_paragraph(line)
            if index and row == 0:
                paragraph.paragraph_format.page_break_before = True

    buffer = BytesIO()
    document.save(buffer)
    with target.open("xb") as output:
        output.write(buffer.getbuffer())
