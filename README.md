# Turn a PDF or photo into an editable document

The first milestone is a local Python converter for simple, single-column PDFs with selectable text. Each extracted line becomes an editable Word paragraph. Source pages are separated by page breaks. Word may reflow the result.

## Local development

Use Python 3.11 or 3.12. From the repository root on macOS or Linux:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[test]'
python -m unittest discover -s tests/integration
python -m document_engine convert --input sample.pdf --output result.docx
```

Supply your own trusted PDF and choose a new output filename. Processing runs locally. Keep real documents and credentials out of Git.

## Scope

Pages with no extractable text stop conversion. Images, scanned regions on mixed pages, tables, and precise formatting are not reproduced. Check the output against the source.

Next milestones include layout reconstruction, visual comparison, OCR for scans and photos, and a web upload and preview flow. See [architecture](docs/architecture.md).
