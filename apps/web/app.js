"use strict";

const el = id => document.getElementById(id);
const editor = el("editor");
const drop = el("drop");
let pages = [], current = 0, filename = "";

function show(id) {
  for (const section of ["home", "busy", "review"]) el(section).hidden = id !== section;
  el("error").hidden = true;
}

function error(message) {
  el("error").textContent = message;
  el("error").hidden = false;
  el("error").scrollIntoView({ block: "nearest" });
}

// Match the scale of the adjacent page. A plain text editor is easier to
// read for OCR results and small screens.
function renderEditor(page) {
  const typeset = !page.scanned && editor.clientWidth >= 440;
  editor.classList.toggle("typeset", typeset);
  if (!typeset) {
    editor.textContent = page.text;
    return;
  }
  const units = points => (points * 100 / page.width) + "cqw";
  editor.replaceChildren();
  for (const { line, runs, size, gap, height } of layout(page, 0)) {
    const row = document.createElement("div");
    row.style.paddingTop = units(gap);
    row.style.marginLeft = units(line?.x ?? 54);
    row.style.fontSize = units(size);
    row.style.lineHeight = units(height);
    if (line?.rule) row.className = "rule";
    for (const [index, run] of runs.entries()) {
      const span = document.createElement("span");
      span.textContent = run.text;
      span.style.fontFamily = run.family || "Arial";
      span.style.fontSize = units((run.size || size) * 0.98);
      if (run.bold) span.style.fontWeight = "bold";
      if (run.italics) span.style.fontStyle = "italic";
      if (run.tab) span.style.marginLeft = units(run.x - runs[index - 1].end);
      row.append(span);
    }
    if (!row.textContent) row.append(document.createElement("br"));
    editor.append(row);
  }
}

function display(index) {
  current = index;
  const page = pages[current];
  if (el("source").src) URL.revokeObjectURL(el("source").src);
  el("source").src = URL.createObjectURL(page.preview);
  renderEditor(page);
  document.querySelectorAll(".pane").forEach(pane => pane.scrollTop = 0);
  el("prev").disabled = current === 0;
  el("next").disabled = current === pages.length - 1;
  el("pages").hidden = pages.length === 1;
  el("counter").textContent = "Page " + (current + 1) + " of " + pages.length;
  el("hint").textContent = !page.text.trim() ? "No text detected on this page. Type in the editor to add text."
    : page.scanned ? "Text recognition can make mistakes. Check names and numbers before downloading."
    : "Click the text to make corrections before downloading. Word may reflow the layout.";
}

async function openFile(files) {
  if (!files.length || el("home").hidden) return;
  if (files.length !== 1) return error("Choose one file at a time.");
  const file = files[0];
  if (!/\.(pdf|png|jpe?g)$/i.test(file.name)) return error("Choose a PDF, JPG or PNG file.");
  if (!file.size || file.size > 20 * 1024 * 1024) return error("Choose a non-empty file up to 20 MB.");
  filename = file.name;
  show("busy");
  el("cancel").focus();
  const report = message => el("status").textContent = message;
  report("Opening document…");
  try {
    pages = await readDocument(file, report);
    show("review");
    el("filename").textContent = filename;
    display(0);
    el("back").focus();
  } catch (err) {
    show("home");
    const messages = {
      PasswordException: "This PDF is locked. Choose a copy without password protection.",
      InvalidPDFException: "This PDF could not be read. Choose a valid PDF.",
      InvalidStateError: "This image could not be read. Try another JPG or PNG.",
    };
    error(err instanceof InputError ? err.message : messages[err.name] ||
      "Couldn’t read the file or load the conversion tools. Check your connection and try again.");
  }
}

editor.addEventListener("input", () => pages[current].text = editor.innerText);
el("prev").onclick = () => display(current - 1);
el("next").onclick = () => display(current + 1);
el("cancel").onclick = () => location.reload();
el("back").onclick = () => {
  if (pages.some(p => p.text !== p.lines.map(l => l.text).join("\n")) &&
      !confirm("Clear this document and any changes?")) return;
  URL.revokeObjectURL(el("source").src);
  el("source").removeAttribute("src");
  editor.textContent = el("filename").textContent = filename = "";
  pages = [];
  show("home");
  el("choose").focus();
};

el("save").onclick = async () => {
  if (!pages.some(page => page.text.trim())) return error("Add text before downloading.");
  el("error").hidden = true;
  el("save").disabled = el("back").disabled = true;
  el("save").textContent = "Preparing…";
  try {
    const url = URL.createObjectURL(await createWord(pages));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename.replace(/\.[^.]+$/, "") + ".docx";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {
    error("Couldn’t create the Word file. Check your connection and try again.");
  } finally {
    el("save").disabled = el("back").disabled = false;
    el("save").textContent = "Download DOCX ↓";
  }
};

drop.onclick = event => {
  if (event.target !== el("file")) el("file").click();
};
el("file").onchange = event => {
  openFile(event.target.files);
  event.target.value = "";
};
window.ondragover = window.ondrop = event => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  if (event.type === "drop") {
    drop.classList.remove("drag");
    openFile(event.dataTransfer.files);
  } else drop.classList.add("drag");
};
window.ondragleave = event => {
  if (!event.relatedTarget) drop.classList.remove("drag");
};
el("sample").onclick = () => {
  const bytes = Uint8Array.from(atob(samplePdf), c => c.charCodeAt(0));
  openFile([new File([bytes], "Sample resume.pdf", { type: "application/pdf" })]);
};
for (const button of document.querySelectorAll("[data-modal]")) {
  button.onclick = () => el(button.dataset.modal).showModal();
}
