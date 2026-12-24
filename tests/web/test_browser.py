"""Browser smoke tests. Serve the repository root locally as described in README."""
import io
import os
import unittest

from docx import Document
from playwright.sync_api import expect, sync_playwright
from reportlab.pdfgen.canvas import Canvas


class WebTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        cls.browser = playwright.chromium.launch()
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page()
        self.addCleanup(self.page.close)
        self.page.goto(os.environ.get("PAPERFLIP_URL", "http://127.0.0.1:8000/"))
        self.editor = self.page.locator("#editor")

    def download(self):
        with self.page.expect_download(timeout=60000) as download:
            self.page.click("#save")
        return Document(download.value.path())

    def upload_pdf(self, pages):
        stream = io.BytesIO()
        pdf = Canvas(stream)
        for i in range(pages):
            pdf.drawString(50, 700, f"Sheet {i + 1}")
            pdf.showPage()
        pdf.save()
        self.page.set_input_files("#file", {
            "name": "example.pdf", "mimeType": "application/pdf", "buffer": stream.getvalue()
        })

    def test_sample_edit_and_export(self):
        self.page.click("#sample")
        expect(self.editor).to_contain_text("Jordan Lee", timeout=60000)
        self.editor.focus()
        self.page.keyboard.press("Control+Home")
        self.page.keyboard.type("Dr. ")
        doc = self.download()
        self.assertEqual(doc.paragraphs[0].text, "Dr. Jordan Lee")
        self.assertTrue(doc.paragraphs[0].runs[0].bold)
        self.assertIn("SKILLS", [p.text for p in doc.paragraphs])

    def test_page_limit_and_edits(self):
        self.upload_pdf(11)
        expect(self.page.locator("#error")).to_contain_text("10 pages", timeout=60000)
        self.upload_pdf(2)
        expect(self.editor).to_have_text("Sheet 1", timeout=60000)
        self.page.click("#next")
        self.editor.fill("Revised page")
        self.page.click("#prev")
        self.page.click("#next")
        expect(self.editor).to_have_text("Revised page")
        doc = self.download()
        self.assertEqual(len(doc.sections), 2)
        self.assertEqual([p.text for p in doc.paragraphs if p.text], ["Sheet 1", "Revised page"])

    def test_mobile_photo(self):
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        # Generate a clean test image without committing anyone's documents.
        self.page.evaluate("""() => {
            const canvas = document.createElement("canvas");
            canvas.width = 960;
            canvas.height = 360;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, 960, 360);
            ctx.fillStyle = "black";
            ctx.font = "64px Arial";
            ctx.fillText("Project report", 80, 180);
            return new Promise(resolve => canvas.toBlob(blob => {
                const dataTransfer = new DataTransfer();
                dataTransfer.items.add(new File([blob], "report.png", {type: blob.type}));
                document.querySelector("#drop").dispatchEvent(
                    new DragEvent("drop", {bubbles: true, dataTransfer}));
                resolve();
            }));
        }""")
        expect(self.editor).to_contain_text("Project report", timeout=120000)
        self.assertIn("Project report", self.download().paragraphs[0].text)

    def test_drawn_list_and_rule(self):
        stream = io.BytesIO()
        pdf = Canvas(stream)
        pdf.drawString(50, 720, "Checklist")
        pdf.line(50, 716, 530, 716)
        for y, label in ((680, "Read"), (660, "Review")):
            pdf.circle(54, y + 4, 1.5, stroke=0, fill=1)
            pdf.drawString(65, y, label)
        pdf.save()
        self.page.set_input_files("#file", {
            "name": "list.pdf", "mimeType": "application/pdf", "buffer": stream.getvalue()
        })
        expect(self.editor).to_contain_text("• Read", timeout=60000)
        doc = self.download()
        self.assertIn("w:pBdr", doc.paragraphs[0]._p.xml)
        self.assertEqual(doc.paragraphs[-1].text, "•\tReview")
