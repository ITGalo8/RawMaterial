// Reads the import details fields from an Out of Charge Copy (the ICEGATE Bill of Entry PDF), in the browser.
// The commercial invoices are not read: the user enters them.
// The PDF is a set of tables whose text order is scrambled, so every value is found by its position:
// it belongs to the nearest column header above it.
import { loadPdfjs } from "../../utils/documentNumberMatch";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// 16/11/2026, 19-11-2026 or 19-OCT-26 -> 2026-11-16 ("" when it is not a date)
const toIsoDate = (text) => {
  const m = /^(\d{1,2})[/-](\d{1,2}|[A-Z]{3})[/-](\d{4}|\d{2})$/i.exec(text || "");
  if (!m) return "";
  const month = /^\d/.test(m[2]) ? Number(m[2]) : MONTHS.indexOf(m[2].toUpperCase()) + 1;
  const day = Number(m[1]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return "";
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

// "2378620.70" -> "2378620.7" ("" when it is not a number)
const toAmount = (text) => {
  const plain = String(text || "").replace(/,/g, "");
  return /^\d+(\.\d+)?$/.test(plain) ? String(Math.round(Number(plain) * 100) / 100) : "";
};

// pdf.js may return neighbouring cells as one item: cut it up, estimating each part's x position
const splitItem = (item, regex) => {
  const unit = item.width / (item.str.length || 1);
  const parts = [];
  let offset = 0;
  item.str.split(regex).forEach((part) => {
    const text = part.trim();
    if (text) {
      const x0 = item.x + (offset + part.indexOf(text)) * unit;
      const x1 = x0 + text.length * unit;
      parts.push({ text, x0, x1, mid: (x0 + x1) / 2, y: item.y });
    }
    offset += part.length;
  });
  return parts;
};
const HEADER_START = /(?=\b\d{1,2}\.\s?[A-Z])|(?=\bBE (?:No|Date|Type)\b)/;

const toPage = (textItems) => {
  const items = textItems
    // Rotated text is the watermark and the side titles
    .filter((i) => i.str?.trim() && Math.abs(i.transform[1]) < 0.01)
    .map((i) => ({ str: i.str, width: i.width, x: i.transform[4], y: i.transform[5] }));
  return {
    headers: items.flatMap((i) => splitItem(i, HEADER_START)),
    words: items.flatMap((i) => splitItem(i, /(\s+)/)),
  };
};

// The table under the header row that contains `header`, down to the `end` label.
// cell(regex) -> the words nearest to that header, top to bottom.
const findTable = (page, header, end) => {
  const top = page.headers.find((h) => header.test(h.text));
  if (!top) return null;
  const columns = page.headers.filter((h) => Math.abs(h.y - top.y) < 2);
  const bottom = Math.max(0, ...page.headers.filter((h) => h.y < top.y - 2 && end.test(h.text)).map((h) => h.y));
  const words = page.words
    .filter((w) => w.y < top.y - 2 && w.y > bottom + 2)
    .sort((a, b) => (Math.abs(a.y - b.y) < 2 ? a.x0 - b.x0 : b.y - a.y));
  const nearest = (w) => columns.reduce((a, b) => (Math.abs(b.mid - w.mid) < Math.abs(a.mid - w.mid) ? b : a));
  return {
    words,
    cell: (regex) => words.filter((w) => regex.test(nearest(w).text)),
  };
};

// A long number wraps inside its cell: join the lines without a space
const joinWrapped = (words) =>
  words.reduce((text, w, i) => text + (i && Math.abs(words[i - 1].y - w.y) < 2 ? " " : "") + w.text, "");

const readManifest = (page) => {
  const table = findTable(page, /^6\.\s?MAWB/, /^1\.\s?BOND NO/);
  if (!table) return {};
  // Only the first manifest row: stop where a second IGM date starts
  const secondRow = table.cell(/^2\.\s?IGM DATE/).filter((w) => toIsoDate(w.text))[1];
  const cell = (regex) => table.cell(regex).filter((w) => !secondRow || w.y > secondRow.y + 2);
  return {
    mbl_no: joinWrapped(cell(/^6\.\s?MAWB/)),
    mbl_date: toIsoDate(cell(/^7\.\s?DATE/)[0]?.text),
    hbl_no: joinWrapped(cell(/^8\.\s?HAWB/)),
    hbl_date: toIsoDate(cell(/^9\.\s?DATE/)[0]?.text),
  };
};

const readDuties = (page) => {
  const table = findTable(page, /^18\.\s?TOT\.\s?ASS/, /^9\.\s?SG/);
  if (!table) return {};
  const amount = (regex) => toAmount(table.cell(regex)[0]?.text);
  return {
    // Not "2.ACD": that is Additional Customs Duty. The assessable value is "18.TOT.ASS VAL".
    ass_value: amount(/^18\.\s?TOT\.\s?ASS/),
    bcd_amount: amount(/^1\.\s?BCD/),
    sws_amount: amount(/^3\.\s?SWS/),
    gst_amount: amount(/^7\.\s?IGST/),
  };
};

// Container numbers of "PART - IV - ADDITIONAL DETAILS" (page 4). A long list runs on to the next Part IV
// pages, so every Part IV page is read. A container number is 4 letters and 7 digits.
const readContainers = (pages) => [
  ...new Set(
    pages
      .filter((page) => page.headers.some((h) => /^PART\s*-\s*IV\b/.test(h.text)))
      .flatMap((page) => page.words.filter((w) => /^[A-Z]{4}\d{7}$/.test(w.text)).sort((a, b) => b.y - a.y))
      .map((w) => w.text),
  ),
];

// Pages of pdf.js text items -> { values: form field -> text, containers: [container no], warnings }, or null when it is not a Bill of Entry
export const parseOutOfCharge = (pagesOfItems) => {
  const pages = pagesOfItems.map(toPage);
  const entry = pages[0] && findTable(pages[0], /^BE No$/, /^IEC\/Br/);
  const boeNo = entry?.cell(/^BE No$/)[0]?.text || "";
  if (!/^\d+$/.test(boeNo)) return null;

  const warnings = [];
  const containers = readContainers(pages);
  // The page header gives the number of containers: use it to check that none was missed
  const declared = findTable(pages[0], /^CONT$/, /^PKG$/)?.cell(/^CONT$/)[0]?.text || "";
  if (containers.length && /^\d+$/.test(declared) && Number(declared) !== containers.length) {
    warnings.push(`The PDF declares ${declared} containers but ${containers.length} were read; check the container list.`);
  }

  const values = {
    boe_no: boeNo,
    boe_date: toIsoDate(entry.cell(/^BE Date$/)[0]?.text),
    hbl_no: "",
    hbl_date: "",
    mbl_no: "",
    mbl_date: "",
    ass_value: "",
    bcd_amount: "",
    gst_amount: "",
    sws_amount: "",
    ...readManifest(pages[0]),
    ...readDuties(pages[0]),
  };
  return {
    values,
    containers,
    warnings,
  };
};

export const readOutOfCharge = async (file) => {
  const pdfjs = await loadPdfjs();
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  try {
    const pages = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      pages.push((await page.getTextContent()).items);
      page.cleanup();
    }
    return parseOutOfCharge(pages);
  } finally {
    pdf.destroy();
  }
};


// // Reads the import details fields from an Out of Charge Copy (the ICEGATE Bill of Entry PDF), in the browser.
// // The PDF is a set of tables whose text order is scrambled, so every value is found by its position:
// // it belongs to the nearest column header above it.
// import { loadPdfjs } from "../../utils/documentNumberMatch";

// const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// // 16/11/2026, 19-11-2026 or 19-OCT-26 -> 2026-11-16 ("" when it is not a date)
// const toIsoDate = (text) => {
//   const m = /^(\d{1,2})[/-](\d{1,2}|[A-Z]{3})[/-](\d{4}|\d{2})$/i.exec(text || "");
//   if (!m) return "";
//   const month = /^\d/.test(m[2]) ? Number(m[2]) : MONTHS.indexOf(m[2].toUpperCase()) + 1;
//   const day = Number(m[1]);
//   if (month < 1 || month > 12 || day < 1 || day > 31) return "";
//   const year = m[3].length === 2 ? `20${m[3]}` : m[3];
//   return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
// };

// // "2378620.70" -> "2378620.7" ("" when it is not a number)
// const toAmount = (text) => {
//   const plain = String(text || "").replace(/,/g, "");
//   return /^\d+(\.\d+)?$/.test(plain) ? String(Math.round(Number(plain) * 100) / 100) : "";
// };

// // "5000.000000" -> "5000", "12.500000" -> "12.5" ("" when it is not a number)
// const toQuantity = (text) => {
//   const plain = String(text || "").replace(/,/g, "");
//   return /^\d+(\.\d+)?$/.test(plain) ? String(Number(plain)) : "";
// };

// // pdf.js may return neighbouring cells as one item: cut it up, estimating each part's x position
// const splitItem = (item, regex) => {
//   const unit = item.width / (item.str.length || 1);
//   const parts = [];
//   let offset = 0;
//   item.str.split(regex).forEach((part) => {
//     const text = part.trim();
//     if (text) {
//       const x0 = item.x + (offset + part.indexOf(text)) * unit;
//       const x1 = x0 + text.length * unit;
//       parts.push({ text, x0, x1, mid: (x0 + x1) / 2, y: item.y });
//     }
//     offset += part.length;
//   });
//   return parts;
// };
// const HEADER_START = /(?=\b\d{1,2}\.\s?[A-Z])|(?=\bBE (?:No|Date|Type)\b)/;

// const toPage = (textItems) => {
//   const items = textItems
//     // Rotated text is the watermark and the side titles
//     .filter((i) => i.str?.trim() && Math.abs(i.transform[1]) < 0.01)
//     .map((i) => ({ str: i.str, width: i.width, x: i.transform[4], y: i.transform[5] }));
//   return {
//     headers: items.flatMap((i) => splitItem(i, HEADER_START)),
//     words: items.flatMap((i) => splitItem(i, /(\s+)/)),
//   };
// };

// // The table under the header row that contains `header`, down to the `end` label.
// // column(regex) -> that column's header; cell(regex) -> the words nearest to that header, top to bottom.
// const findTable = (page, header, end) => {
//   const top = page.headers.find((h) => header.test(h.text));
//   if (!top) return null;
//   const columns = page.headers.filter((h) => Math.abs(h.y - top.y) < 2);
//   const bottom = Math.max(0, ...page.headers.filter((h) => h.y < top.y - 2 && end.test(h.text)).map((h) => h.y));
//   const words = page.words
//     .filter((w) => w.y < top.y - 2 && w.y > bottom + 2)
//     .sort((a, b) => (Math.abs(a.y - b.y) < 2 ? a.x0 - b.x0 : b.y - a.y));
//   const nearest = (w) => columns.reduce((a, b) => (Math.abs(b.mid - w.mid) < Math.abs(a.mid - w.mid) ? b : a));
//   return {
//     words,
//     column: (regex) => columns.find((c) => regex.test(c.text)),
//     cell: (regex) => words.filter((w) => regex.test(nearest(w).text)),
//   };
// };

// // A long number wraps inside its cell: join the lines without a space
// const joinWrapped = (words) =>
//   words.reduce((text, w, i) => text + (i && Math.abs(words[i - 1].y - w.y) < 2 ? " " : "") + w.text, "");

// const readManifest = (page) => {
//   const table = findTable(page, /^6\.\s?MAWB/, /^1\.\s?BOND NO/);
//   if (!table) return {};
//   // Only the first manifest row: stop where a second IGM date starts
//   const secondRow = table.cell(/^2\.\s?IGM DATE/).filter((w) => toIsoDate(w.text))[1];
//   const cell = (regex) => table.cell(regex).filter((w) => !secondRow || w.y > secondRow.y + 2);
//   return {
//     mbl_no: joinWrapped(cell(/^6\.\s?MAWB/)),
//     mbl_date: toIsoDate(cell(/^7\.\s?DATE/)[0]?.text),
//     hbl_no: joinWrapped(cell(/^8\.\s?HAWB/)),
//     hbl_date: toIsoDate(cell(/^9\.\s?DATE/)[0]?.text),
//   };
// };

// const readDuties = (page) => {
//   const table = findTable(page, /^18\.\s?TOT\.\s?ASS/, /^9\.\s?SG/);
//   if (!table) return {};
//   const amount = (regex) => toAmount(table.cell(regex)[0]?.text);
//   return {
//     // Not "2.ACD": that is Additional Customs Duty. The assessable value is "18.TOT.ASS VAL".
//     ass_value: amount(/^18\.\s?TOT\.\s?ASS/),
//     bcd_amount: amount(/^1\.\s?BCD/),
//     sws_amount: amount(/^3\.\s?SWS/),
//     gst_amount: amount(/^7\.\s?IGST/),
//   };
// };

// // Number and date of the invoice a page belongs to ("" when the page does not give them)
// const readInvoice = (page) => {
//   const words = findTable(page, /^2\.\s?INVOICE NO\. & DT/, /^1\.\s?BUYER/)?.cell(/^2\.\s?INVOICE NO/) || [];
//   return {
//     no: joinWrapped(words.filter((w) => !toIsoDate(w.text))),
//     date: words.map((w) => toIsoDate(w.text)).find(Boolean) || "",
//   };
// };

// // Every invoice of the PDF: [{ no, date }]
// const readInvoices = (pages) => {
//   const invoices = new Map(); // invoice no -> date
//   pages.forEach((page) => {
//     const { no, date } = readInvoice(page);
//     if (no && !invoices.get(no)) invoices.set(no, date);
//   });
//   return [...invoices].map(([no, date]) => ({ no, date }));
// };

// // Item rows of every invoice page, each with its invoice number (a page without one continues the last invoice).
// // Text above a page's first item continues the previous item.
// const readItems = (pages) => {
//   const items = [];
//   let invoice = "";
//   pages.forEach((page) => {
//     invoice = readInvoice(page).no || invoice;
//     const table = findTable(page, /^5\.\s?QUANTITY/, /^GLOSSARY/);
//     const cth = table?.column(/^2\.\s?CTH/);
//     const price = table?.column(/^4\.\s?UNIT PRICE/);
//     if (!cth || !price) return;
//     const tariffs = table.cell(/^2\.\s?CTH/).filter((w) => w.x0 < cth.x1 && /^\d{6,8}$/.test(w.text));
//     const quantities = table.cell(/^5\.\s?QUANTITY/);
//     const units = table.cell(/^6\.\s?UQC/);
//     const onRow = (words, y) => words.find((w) => Math.abs(w.y - y) < 2)?.text || "";
//     const before = items.length;
//     tariffs.forEach((t) =>
//       items.push({ invoice, quantity: toQuantity(onRow(quantities, t.y)), unit: onRow(units, t.y), description: [] }),
//     );
//     // Descriptions are left aligned, so they are taken by the column's edges instead of the nearest header
//     table.words
//       .filter((w) => w.x0 > cth.x1 + 5 && w.x0 < price.x0 - 25)
//       .forEach((w) => {
//         const row = tariffs.filter((t) => t.y > w.y - 2).length - 1;
//         items[before + row]?.description.push(w.text);
//       });
//   });
//   return items.map((i) => ({ ...i, description: i.description.join(" ") }));
// };

// // Container numbers of "PART - IV - ADDITIONAL DETAILS" (page 4). A long list runs on to the next Part IV
// // pages, so every Part IV page is read. A container number is 4 letters and 7 digits.
// const readContainers = (pages) => [
//   ...new Set(
//     pages
//       .filter((page) => page.headers.some((h) => /^PART\s*-\s*IV\b/.test(h.text)))
//       .flatMap((page) => page.words.filter((w) => /^[A-Z]{4}\d{7}$/.test(w.text)).sort((a, b) => b.y - a.y))
//       .map((w) => w.text),
//   ),
// ];

// // Pages of pdf.js text items -> { values: form field -> text, invoices: [po_invoices row fields as text], containers: [container no], warnings }, or null when it is not a Bill of Entry
// export const parseOutOfCharge = (pagesOfItems) => {
//   const pages = pagesOfItems.map(toPage);
//   const entry = pages[0] && findTable(pages[0], /^BE No$/, /^IEC\/Br/);
//   const boeNo = entry?.cell(/^BE No$/)[0]?.text || "";
//   if (!/^\d+$/.test(boeNo)) return null;

//   const warnings = [];
//   const invoices = readInvoices(pages);
//   const items = readItems(pages);
//   const toRow = ({ no, date }, item) => {
//     let quantity = item?.quantity || "";
//     // The API takes up to 3 decimal places
//     if (/\.\d{4,}$/.test(quantity)) {
//       warnings.push(`Invoice ${no}: quantity ${quantity} has more than 3 decimals; enter it yourself.`);
//       quantity = "";
//     }
//     return {
//       commercial_invoice_no: no,
//       commercial_invoice_date: date,
//       commodity_description: item?.description || "",
//       quantity,
//       unit: item?.unit || "",
//     };
//   };
//   // One row per item; an invoice whose items could not be read still gets a row
//   const invoiceRows = invoices.flatMap((invoice) => {
//     const own = items.filter((item) => item.invoice === invoice.no);
//     return own.length ? own.map((item) => toRow(invoice, item)) : [toRow(invoice)];
//   });
//   items.filter((item) => !item.invoice).forEach((item) => invoiceRows.push(toRow({ no: "", date: "" }, item)));

//   const containers = readContainers(pages);
//   // The page header gives the number of containers: use it to check that none was missed
//   const declared = findTable(pages[0], /^CONT$/, /^PKG$/)?.cell(/^CONT$/)[0]?.text || "";
//   if (containers.length && /^\d+$/.test(declared) && Number(declared) !== containers.length) {
//     warnings.push(`The PDF declares ${declared} containers but ${containers.length} were read; check the container list.`);
//   }

//   const values = {
//     boe_no: boeNo,
//     boe_date: toIsoDate(entry.cell(/^BE Date$/)[0]?.text),
//     hbl_no: "",
//     hbl_date: "",
//     mbl_no: "",
//     mbl_date: "",
//     ass_value: "",
//     bcd_amount: "",
//     gst_amount: "",
//     sws_amount: "",
//     ...readManifest(pages[0]),
//     ...readDuties(pages[0]),
//   };
//   return { values, invoices: invoiceRows, containers, warnings };
// };

// export const readOutOfCharge = async (file) => {
//   const pdfjs = await loadPdfjs();
//   const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
//   try {
//     const pages = [];
//     for (let p = 1; p <= pdf.numPages; p++) {
//       const page = await pdf.getPage(p);
//       pages.push((await page.getTextContent()).items);
//       page.cleanup();
//     }
//     return parseOutOfCharge(pages);
//   } finally {
//     pdf.destroy();
//   }
// };
