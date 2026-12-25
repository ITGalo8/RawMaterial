// Reads the text of an uploaded document (PDF or image) in the browser and
// checks whether a typed number (invoice / challan) appears in it.
// - PDFs with a text layer: text is read directly with pdfjs-dist (fast, exact).
// - Scanned PDFs and images: pages are OCR'd with tesseract.js (slower, may misread).

let pdfjsPromise = null;
export const loadPdfjs = () => {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.js?url"),
    ]).then(([pdfjs, worker]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    });
  }
  return pdfjsPromise;
};

const ocr = async (images) => {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    let text = "";
    for (const image of images) {
      const { data } = await worker.recognize(image);
      text += `\n${data.text}`;
    }
    return text;
  } finally {
    await worker.terminate();
  }
};

// Below this many letters/digits a PDF is treated as scanned and OCR'd
const MIN_TEXT_LAYER_CHARS = 20;
// Invoice numbers sit near the top of the first pages; OCR at most this many
const MAX_OCR_PAGES = 3;

const readPdf = async (file) => {
  const pdfjs = await loadPdfjs();
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  try {
    let text = "";
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      text += `\n${content.items.map((item) => item.str).join(" ")}`;
      page.cleanup();
    }
    if (text.replace(/[^a-z0-9]/gi, "").length >= MIN_TEXT_LAYER_CHARS) {
      return { text, ocr: false };
    }

    // No text layer: render the first pages and OCR them
    const canvases = [];
    for (let p = 1; p <= Math.min(pdf.numPages, MAX_OCR_PAGES); p++) {
      const page = await pdf.getPage(p);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      canvases.push(canvas);
      page.cleanup();
    }
    return { text: await ocr(canvases), ocr: true };
  } finally {
    pdf.destroy();
  }
};

/** Returns { text, ocr } for a PDF or image file. */
export const extractDocumentText = async (file) => {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (isPdf) return readPdf(file);
  return { text: await ocr([file]), ocr: true };
};

// Letters/digits only, upper case: "INV/2026-0042" and "inv 2026 0042" compare equal
const compact = (value) => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// OCR often swaps these look-alikes; fold them together when comparing OCR text
const foldLookAlikes = (value) =>
  value.replace(/O/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8").replace(/Z/g, "2");

// Words that differ between how a vendor is saved and how it prints its name
const GENERIC_NAME_WORDS = new Set([
  "M", "S", "MS", "THE", "AND", "OF", "PVT", "PRIVATE", "LTD", "LIMITED", "LLP", "INC",
  "CO", "COMPANY", "CORP", "CORPORATION", "INDIA",
]);

/**
 * True when the vendor's distinctive words appear in `text`, so
 * "ABC Industries Pvt. Ltd." matches "ABC INDUSTRIES PRIVATE LIMITED".
 * Needs every word for names of up to 2 words, otherwise at least 2 of every 3.
 */
export const documentContainsName = (text, name, { ocr = false } = {}) => {
  const fold = (value) => (ocr ? foldLookAlikes(value) : value);
  const words = String(name || "")
    .toUpperCase()
    .replace(/&/g, " ")
    .split(/[^A-Z0-9]+/)
    .filter((word) => word.length >= 2 && !GENERIC_NAME_WORDS.has(word));
  if (!words.length) return true; // nothing distinctive to look for
  const haystack = fold(compact(text));
  const found = words.filter((word) => haystack.includes(fold(word))).length;
  return words.length <= 2 ? found === words.length : found / words.length >= 2 / 3;
};

/** True when `number` appears in `text`, ignoring case, spaces and punctuation. */
export const documentContainsNumber = (text, number, { ocr = false } = {}) => {
  let needle = compact(number);
  let haystack = compact(text);
  if (!needle) return false;
  if (ocr) {
    needle = foldLookAlikes(needle);
    haystack = foldLookAlikes(haystack);
  }
  return haystack.includes(needle);
};
