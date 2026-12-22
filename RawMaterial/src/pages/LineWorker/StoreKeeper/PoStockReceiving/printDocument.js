// Print an uploaded document: it opens in a new tab (so it is visible, like View)
// and the browser's print dialog opens on top of it.
// If the file can't be loaded by the page (another server that blocks it, or a
// Word/Excel file), the tab just shows the file so it can be printed with Ctrl+P.

const IMAGE_RE = /\.(jpe?g|png|webp|gif|bmp)(\?.*)?$/i;
const PDF_RE = /\.pdf(\?.*)?$/i;

const escapeHtml = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const PAGE_STYLE = `
  html,body{margin:0;height:100%;background:#F7F7F5;font-family:Inter,system-ui,sans-serif;color:#161614}
  .bar{position:sticky;top:0;display:flex;align-items:center;justify-content:space-between;gap:12px;
    padding:10px 16px;background:#0B0B0A;color:#fff;font-size:14px;font-weight:600}
  .bar button{border:0;border-radius:8px;padding:8px 14px;background:#FACC15;color:#0B0B0A;font-weight:700;cursor:pointer}
  .wrap{display:flex;justify-content:center;padding:16px}
  img{max-width:100%;height:auto;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.12)}
  .msg{padding:48px 16px;text-align:center;color:#55554F}
  @media print{.bar{display:none}body{background:#fff}.wrap{padding:0}img{box-shadow:none}@page{margin:12mm}}
`;

const writePage = (win, title, body) => {
  win.document.open();
  win.document.write(`<!doctype html><html><head><meta charset="utf-8">
<title>${escapeHtml(title)}</title><style>${PAGE_STYLE}</style></head><body>${body}</body></html>`);
  win.document.close();
};

export const printDocument = async (url, title = "Document") => {
  if (!url) return;

  // Open the tab straight away (inside the click), or the browser blocks it as a popup
  const win = window.open("", "_blank");
  if (!win) {
    alert("The browser blocked the new tab. Please allow pop-ups for this site to print documents.");
    return;
  }
  writePage(win, title, `<div class="msg">Loading ${escapeHtml(title)}…</div>`);

  const isImage = IMAGE_RE.test(url);
  const isPdf = PDF_RE.test(url);

  // Only PDFs and images can open the print dialog by themselves: show anything else as it is
  if (!isImage && !isPdf) {
    win.location.href = url;
    return;
  }

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(isPdf ? new Blob([blob], { type: "application/pdf" }) : blob);

    if (isImage) {
      writePage(
        win,
        title,
        `<div class="bar"><span>${escapeHtml(title)}</span><button onclick="window.print()">Print</button></div>
<div class="wrap"><img id="doc" src="${blobUrl}" alt="${escapeHtml(title)}"></div>`,
      );
      const img = win.document.getElementById("doc");
      const print = () => {
        win.focus();
        win.print();
      };
      if (img.complete) print();
      else img.onload = print;
    } else {
      // The PDF shows in the browser's viewer; the print dialog opens once it has loaded
      win.location.href = blobUrl;
      const started = Date.now();
      const waitAndPrint = () => {
        try {
          if (win.closed) return;
          if (win.document.readyState === "complete" && win.location.href === blobUrl) {
            setTimeout(() => {
              win.focus();
              win.print();
            }, 400);
            return;
          }
        } catch {
          // still switching pages
        }
        if (Date.now() - started < 15000) setTimeout(waitAndPrint, 200);
      };
      setTimeout(waitAndPrint, 300);
    }
    // Keep the file available while the tab is open
    setTimeout(() => URL.revokeObjectURL(blobUrl), 10 * 60 * 1000);
  } catch (err) {
    console.warn("Could not load the document for printing, showing it instead:", err);
    // Show the file itself; print it from there with Ctrl+P
    win.location.href = url;
  }
};
