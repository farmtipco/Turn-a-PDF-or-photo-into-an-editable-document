"use strict";

// Fetch conversion tools only after the user chooses a document.
const cdn = "https://cdn.jsdelivr.net/npm/";
const pdfRoot = cdn + "pdfjs-dist@4.10.38/";
const ocrRoot = cdn + "tesseract.js@6.0.1/dist/";

function loadScript(path, name) {
  if (window[name]) return Promise.resolve(window[name]);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = path;
    script.onload = () => resolve(window[name]);
    script.onerror = () => reject(new Error("Cannot load " + name));
    document.head.append(script);
  });
}

class InputError extends Error {}

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  return canvas;
}

// Group PDF text fragments by baseline in visual order. Keep the individual
// font runs for export, even when adjacent fragments form one word.
function readLines(pdf, page, viewport, content) {
  const parts = [];
  for (const item of content.items) {
    if (!item.str?.trim()) continue;
    const matrix = pdf.Util.transform(viewport.transform, item.transform);
    const [, , a, b, x, y] = matrix;
    const size = Math.hypot(a, b);
    const font = page.commonObjs.has(item.fontName) && page.commonObjs.get(item.fontName);
    const name = font?.name || "";
    parts.push({
      x, y, size, text: item.str, end: x + item.width,
      bold: !!font?.bold || /bold|black|heavy/i.test(name),
      italics: !!font?.italic || /italic|oblique/i.test(name),
      family: /times|georgia|garamond/i.test(name) ? "Times New Roman" : "Arial",
    });
  }
  const rows = [];
  for (const part of parts.sort((a, b) => a.y - b.y)) {
    const last = rows.at(-1);
    if (last && part.y - last.y < Math.max(2, part.size * 0.55)) {
      last.parts.push(part);
    } else {
      rows.push({ y: part.y, parts: [part] });
    }
  }
  return rows.map(({ y, parts }) => {
    parts.sort((a, b) => a.x - b.x);
    const runs = [];
    let end = parts[0].x, size = 0;
    for (const part of parts) {
      let text = part.text;
      if (part.x - end > part.size * 0.14 && !/^\s/.test(text)
          && !/\s$/.test(runs.at(-1)?.text)) text = " " + text;
      const tab = part.x - end > part.size * 1.6;
      runs.push({ ...part, text, tab });
      end = part.end;
      size = Math.max(size, part.size);
    }
    return { text: runs.map(r => r.text).join(""), x: parts[0].x, y, size, runs };
  });
}

// Long dividers and list dots are often vector drawings, absent from the
// text layer. Check only the narrow bands next to the extracted text.
function readMarks(canvas, lines, scale) {
  if (!lines.length) return;
  const { width, height } = canvas;
  const pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
  function dark(x, y) {
    const i = (y * width + x) * 4;
    return pixels[i] + pixels[i + 1] + pixels[i + 2] < 590;
  }
  function hasRule(line) {
    const start = Math.max(0, Math.round((line.y + 1) * scale));
    const end = Math.min(height, Math.ceil((line.y + Math.min(9, line.size * 0.7)) * scale));
    for (let y = start; y < end; y++) {
      let count = 0;
      for (let x = 0; x < width; x++) {
        count = dark(x, y) ? count + 1 : 0;
        if (count > width * 0.65) return true;
      }
    }
    return false;
  }

  // Require a small, isolated, roughly circular mark repeated at the same
  // indent. Reject stray pixels, rules, and punctuation on adjacent lines.
  const groups = new Map();
  for (const line of lines) {
    line.rule = hasRule(line);
    const em = line.size * scale;
    if (em < 9 || em > 90 || /^[•●▪-]/.test(line.text)) continue;
    const left = Math.max(0, Math.floor(line.x * scale - 1.65 * em));
    const right = Math.min(width, Math.floor(line.x * scale - 0.22 * em));
    let x0 = width, x1 = 0, y0 = height, y1 = 0, count = 0;
    for (let y = Math.max(0, Math.round(line.y * scale - 0.85 * em));
         y < Math.min(height, line.y * scale + 0.15 * em); y++) {
      for (let x = left; x < right; x++) {
        if (!dark(x, y)) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        count++;
      }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (!count || w < em * 0.14 || w > em * 0.4 || Math.abs(w - h) > 1 ||
        count < w * h * 0.55 || x0 === left || x1 === right - 1) continue;
    const x = Math.round(x0 / scale);
    if (!groups.has(x)) groups.set(x, []);
    groups.get(x).push(line);
  }
  for (const [x, group] of groups) {
    if (group.length < 2) continue;
    for (const line of group) {
      line.runs[0].tab = true;
      line.runs.unshift({ text: "•", x, end: x + line.size * 0.4, size: line.size });
      line.runs[1].text = " " + line.runs[1].text;
      line.text = "• " + line.text;
      line.x = x;
    }
  }
}

async function readDocument(file, report) {
  const pages = [];
  let task, worker;
  async function recognize(canvas, number) {
    report("Loading text recognition…");
    if (!worker) {
      const ocr = await loadScript(ocrRoot + "tesseract.min.js", "Tesseract");
      worker = await ocr.createWorker("eng", 1, {
        workerPath: ocrRoot + "worker.min.js",
        corePath: cdn + "tesseract.js-core@6.0.0",
        langPath: cdn + "@tesseract.js-data/eng@1.0.0/4.0.0_best_int",
        errorHandler: () => report("Recognition failed. Cancel and retry with a clear image."),
        logger: event => {
          if (event.status === "recognizing text") {
            report("Recognizing text · " + Math.round(event.progress * 100) + "%");
          }
        },
      });
    }
    report("Recognizing text on page " + number + "…");
    const { data } = await worker.recognize(canvas);
    return data.text.trim() ? data.text.trim().split("\n").map(text => ({ text })) : [];
  }

  async function addPage(canvas, lines, width = 612, height = 792) {
    const scanned = !lines.length;
    if (scanned) lines = await recognize(canvas, pages.length + 1);
    const preview = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!preview) throw new InputError("Image too large. Try a smaller file.");
    pages.push({ preview, lines, width, height, scanned, text: lines.map(l => l.text).join("\n") });
    canvas.width = canvas.height = 0;
  }

  try {
    if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
      const pdf = await import(pdfRoot + "build/pdf.min.mjs");
      pdf.GlobalWorkerOptions.workerSrc = pdfRoot + "build/pdf.worker.min.mjs";
      task = pdf.getDocument({
        data: await file.arrayBuffer(), isEvalSupported: false,
        standardFontDataUrl: pdfRoot + "standard_fonts/",
        cMapUrl: pdfRoot + "cmaps/", cMapPacked: true,
      });
      const doc = await task.promise;
      if (doc.numPages > 10) throw new InputError("Choose a PDF with 10 pages or fewer.");
      for (let i = 1; i <= doc.numPages; i++) {
        report("Reading page " + i + " of " + doc.numPages + "…");
        const page = await doc.getPage(i);
        const viewport = page.getViewport({ scale: 1 });
        const { width, height } = viewport;
        const scale = 2200 / Math.max(width, height);
        const canvas = makeCanvas(width * scale, height * scale);
        await page.render({
          canvasContext: canvas.getContext("2d"), viewport: page.getViewport({ scale }),
        }).promise;
        const lines = readLines(pdf, page, viewport, await page.getTextContent());
        readMarks(canvas, lines, scale);
        await addPage(canvas, lines, width, height);
        page.cleanup();
      }
    } else {
      const image = await createImageBitmap(file);
      const scale = Math.min(2, 2500 / Math.max(image.width, image.height));
      const canvas = makeCanvas(image.width * scale, image.height * scale);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      await addPage(canvas, []);
    }
    if (!pages.some(page => page.text.trim())) {
      throw new InputError("No text found. Try a sharper, upright image with clear English text.");
    }
    return pages;
  } finally {
    await worker?.terminate();
    await task?.destroy();
  }
}

// Preserve formatting for existing lines. Inserted lines get normal body styling.
function layout(page, top) {
  const text = page.text.split("\n");
  const sameLength = text.length === page.lines.length;
  const lookup = new Map(page.lines.map(line => [line.text, line]));
  let bottom = top;
  return text.map((value, i) => {
    const line = sameLength ? page.lines[i] : lookup.get(value);
    const size = line?.size || 11;
    const gap = Math.max(0, (line?.y ?? 0) - size - bottom);
    const height = size * 1.14;
    bottom += height + gap;
    const runs = line?.runs && value === line.text ? line.runs :
      [{ ...line?.runs?.[0], text: value }];
    return { line, runs, size, height, gap };
  });
}

function paragraphs(page, word, left, top) {
  return layout(page, top).map(({ line, runs, height, gap, size }) => {
    const border = line?.rule ? {
      bottom: { style: word.BorderStyle.SINGLE, size: 6, space: 1, color: "555555" },
    } : undefined;
    return new word.Paragraph({
      border,
      tabStops: runs.filter(r => r.tab).map(r => ({
        type: word.TabStopType.LEFT, position: Math.round((r.x - left) * 20),
      })),
      indent: { left: Math.max(0, Math.round(((line?.x ?? left) - left) * 20)) },
      spacing: {
        before: Math.round(gap * 20), after: 0,
        line: Math.round(height * 20), lineRule: word.LineRuleType.EXACT,
      },
      children: runs.map(run => new word.TextRun({
        children: [
          ...(run.tab ? [new word.Tab()] : []),
          (run.tab ? run.text.trimStart() : run.text).replace(/[\x00-\x08\x0b-\x1f]/g, ""),
        ],
        font: run.family || "Arial", bold: run.bold, italics: run.italics,
        // Half-points with a small allowance for font substitution in Word.
        size: Math.max(2, Math.round((run.size || size) * 0.98 * 2)),
      })),
    });
  });
}

async function createWord(pages) {
  const word = await loadScript(cdn + "docx@9.5.1/dist/index.iife.js", "docx");
  const sections = pages.map(page => {
    const left = page.lines.reduce((min, line) => Math.min(min, line.x ?? 54), 54);
    const top = page.scanned ? 54 : 0;
    const landscape = page.width > page.height;
    return {
      properties: {
        page: {
          size: {
            width: Math.round(20 * Math.min(page.width, page.height)),
            height: Math.round(20 * Math.max(page.width, page.height)),
            orientation: landscape ? word.PageOrientation.LANDSCAPE : word.PageOrientation.PORTRAIT,
          },
          margin: { left: Math.max(0, Math.round(left * 20)), top: top * 20,
            right: page.scanned ? 1080 : 120, bottom: page.scanned ? 1080 : 0 },
        },
      },
      children: paragraphs(page, word, left, top),
    };
  });
  return word.Packer.toBlob(new word.Document({ sections }));
}
