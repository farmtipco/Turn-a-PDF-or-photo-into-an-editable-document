# Architecture

## Browser converter

The root index.html loads static files from apps/web. No server-side conversion is involved.

1. app.js validates the size and extension. sample.js provides a fictional PDF to exercise the same path.
2. converter.js uses PDF.js to render previews, group text fragments by baseline and capture font runs, spacing and horizontal rules. A page with no text or an uploaded photo goes through Tesseract.js English OCR.
3. The tab holds an ordered array of pages with a preview blob, extracted lines and the current editable text. Each page keeps edits across navigation.
4. The preview and Word writer use a shared layout function. The docx library builds native paragraphs and page sections. The download is a local blob URL. Starting over clears the page state.

Libraries and OCR data are loaded on demand from versioned jsDelivr paths. This creates a dependency on CDN availability and trust. Consider self-hosting the assets before using the tool for sensitive documents.

## Python converter

The CLI calls extract_pages to produce ordered lines per page, then writes native DOCX paragraphs. The package has no service dependencies.

## Possible future server architecture

- apps/api will authorize access, issue expiring storage URLs and track jobs in PostgreSQL.
- apps/worker will consume job IDs from Redis, fetch private inputs and run the engine in an isolated process.
- packages/document_engine will evolve from lines into typed blocks with bounding boxes, styles and reading order. OCR and digital extraction will share this model.
- Verification will render output with LibreOffice and compare text, page count and layout before delivery.

Before accepting public uploads, enforce size and page limits, isolate parsers, restrict worker resources, redact logs and expire inputs and outputs.
