# Architecture

Today the CLI calls extract_pages to produce ordered lines per page, then writes native DOCX paragraphs. The package has no service dependencies.

## Planned boundaries

- apps/web will handle upload, progress, preview and download.
- apps/api will authorize access, issue expiring storage URLs and track jobs in PostgreSQL.
- apps/worker will consume job IDs from Redis, fetch private inputs and run the engine in an isolated process.
- packages/document_engine will evolve from lines into typed blocks with bounding boxes, styles and reading order. OCR and digital extraction will share this model.
- Verification will render output with LibreOffice and compare text, page count and layout before delivery.

Before accepting public uploads, enforce size and page limits, isolate parsers, restrict worker resources, redact logs and expire inputs and outputs.
