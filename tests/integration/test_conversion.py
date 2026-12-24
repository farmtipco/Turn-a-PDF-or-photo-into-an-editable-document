import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from docx import Document
from reportlab.pdfgen.canvas import Canvas

from document_engine import convert


def make_pdf(path, pages):
    pdf = Canvas(str(path))
    for text in pages:
        if text:
            pdf.drawString(50, 700, text)
        pdf.showPage()
    pdf.save()

class ConversionTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)

    def test_editable_pages(self):
        source, target = self.root / "input.pdf", self.root / "out.docx"
        make_pdf(source, ["Sample heading", "Second page"])
        convert(source, target)
        paragraphs = Document(target).paragraphs
        assert [p.text for p in paragraphs] == ["Sample heading", "Second page"]
        assert paragraphs[1].paragraph_format.page_break_before


    def test_no_partial_conversion(self):
        source, target = self.root / "input.pdf", self.root / "out.docx"
        make_pdf(source, ["Readable", ""])
        with self.assertRaisesRegex(ValueError, "Page 2"):
            convert(source, target)
        assert not target.exists()


    def test_no_overwrite(self):
        source, target = self.root / "input.pdf", self.root / "out.docx"
        make_pdf(source, ["Sample"])
        target.write_bytes(b"existing")
        with self.assertRaises(FileExistsError):
            convert(source, target)
        assert target.read_bytes() == b"existing"
