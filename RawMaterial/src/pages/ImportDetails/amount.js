// Amount display shared by the import details form and history
export const isAmountKind = (kind) => kind === "decimal" || kind === "money";

// Exact figure with Indian digit grouping: ₹ 3,45,423.00
export const formatInr = (raw) => {
  const n = Number(raw);
  if (String(raw ?? "").trim() === "") return "";
  if (!Number.isFinite(n)) return String(raw); // e.g. an old free-text value: show it as saved
  return `₹ ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

// Short form in Indian units: ₹ 34.54 Cr, ₹ 3.45 Lakh, ₹ 1.25 Thousand (below 1,000: the exact amount)
const UNITS = [
  [10000000, "Cr"],
  [100000, "Lakh"],
  [1000, "Thousand"],
];

export const formatInrShort = (raw) => {
  const n = Number(raw);
  if (String(raw ?? "").trim() === "" || !Number.isFinite(n)) return "";
  const abs = Math.abs(n);
  const unit = UNITS.find(([size]) => abs >= size);
  if (!unit) return formatInr(n);
  // Up to 2 decimals, without trailing zeros: 34.54 Cr, 1 Cr, 3.5 Lakh
  const value = Math.floor((abs / unit[0]) * 100) / 100;
  const text = value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  return `${n < 0 ? "-" : ""}₹ ${text} ${unit[1]}`;
};
