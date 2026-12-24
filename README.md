# Paperflip

Turn a PDF or photo into an editable Word document. Choose a file, review the extracted text next to the original, edit it and download a DOCX. Use **Try a sample PDF** to run the full workflow with a fictional résumé.

## Run the website

From the repository root, start a static server.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://127.0.0.1:8000/) in a recent browser. The root index.html and relative assets in apps/web also work under a GitHub Pages project path. No build or API keys are required.

- Choose one PDF, PNG or JPEG up to 20 MB. PDFs can contain up to 10 pages.
- The browser loads PDF.js, Tesseract.js, English recognition data and docx from jsDelivr as needed. Internet access is required. The application processes documents in the tab and does not send them to a conversion server.
- Selectable PDF text keeps approximate positions and font styling. Pages without selectable text and photos use English OCR. Clear, upright images work best.
- Review every page. Images, graphical bullets, columns, tables, mixed scanned and selectable content, unusual fonts and reading order may be lost or changed. Each line becomes an editable Word paragraph. Edits can change formatting and pagination.

See [architecture](docs/architecture.md) for details.

## Python CLI

The independent CLI supports simple, single-column PDFs with selectable text. It stops on pages without text. Use Python 3.11 or 3.12. On macOS or Linux, from the repository root:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[test]'
python -m unittest discover -s tests/integration
python -m document_engine convert --input sample.pdf --output result.docx
```

Supply a trusted PDF and a new output filename. Keep real documents and credentials out of Git.

## Browser tests

With the static server running, use the same virtual environment in another terminal. These tests require internet access for conversion assets.

```sh
python -m pip install playwright
python -m playwright install chromium
python -m unittest discover -s tests/web
```

The tests use synthetic inputs and inspect the exported Word files. Set PAPERFLIP_URL to test a different local server.
