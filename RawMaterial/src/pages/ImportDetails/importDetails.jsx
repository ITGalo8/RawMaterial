import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  FileText,
  Loader2,
  Search,
  Upload,
  X,
} from "lucide-react";
import Api from "../../auth/Api";
import { toFileUrl } from "../Contractor/helpers";

const UPLOAD_URL = "/common/uploadPOFile";
const SAVE_URL = "/v2/purchase/purchase-orders/import-details";
const updateUrl = (importDetailId) => `${SAVE_URL}/${importDetailId}`;

const MAX_FILE_MB = 10;
const MAX_CONTAINERS = 100;
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp";

// Document fields, grouped as in the API guide. Names are spelled exactly as the API expects.
const DOC_SECTIONS = [
  {
    title: "Shipping",
    docs: [
      ["commercial_invoice_doc", "Commercial Invoice"],
      ["country_origin_doc", "Country of Origin"],
      ["packeging_list_doc", "Packing List"],
      ["house_bill_of_loading", "House Bill of Lading"],
      ["malter_bill_of_loading", "Master Bill of Lading"],
    ],
  },
  {
    title: "HSS (third party)",
    thirdPartyOnly: true, // shown only for a Third Party Import
    docs: [
      ["hss_aggrement_doc", "HSS Agreement"],
      ["hss_invoice_doc", "HSS Invoice"],
      ["hss_insurance_doc", "HSS Insurance"],
    ],
  },
  {
    title: "MOOWR",
    docs: [
      ["space_cert_doc", "Space Certificate"],
      ["authority_letter_doc", "Authority Letter"],
      ["re_letter_doc", "RE Letter"],
    ],
  },
  {
    title: "Clearance and transport",
    docs: [
      ["transit_insurance_doc", "Transit Insurance"],
      ["out_of_charge_copy_doc", "Out of Charge Copy"],
      ["e_gate_pass_doc", "E-Gate Pass"],
      ["custome_permission_doc", "Customs Permission"],
      ["e_way_bill_doc", "E-Way Bill"],
      ["lr_copy_doc", "LR Copy"],
      ["lr_receiving_copy_doc", "LR Receiving Copy"],
    ],
  },
];
const DOC_KEYS = DOC_SECTIONS.flatMap((s) => s.docs.map(([key]) => key));
const THIRD_PARTY_DOC_KEYS = DOC_SECTIONS.filter((s) => s.thirdPartyOnly).flatMap((s) => s.docs.map(([key]) => key));

// Import type picked on the form. It decides whether the HSS (third party) documents apply.
const IMPORT_TYPES = [
  ["DIRECT", "Direct Import", "Goods imported directly by us"],
  ["THIRD_PARTY", "Third Party Import", "Imported through a third party (HSS); needs the HSS documents"],
];

// Data fields: [key, label, kind]. kind: text | date (ISO yyyy-mm-dd) | int | decimal | textarea
const FIELD_SECTIONS = [
  {
    title: "Commercial invoice",
    fields: [
      ["commercial_invoice_no", "Commercial Invoice No", "text"],
      ["commercial_invoice_date", "Commercial Invoice Date", "date"],
      ["quantity", "Quantity", "int"],
      ["unit", "Unit", "text"],
      ["commodity_discription", "Commodity Description", "textarea"],
    ],
  },
  {
    title: "Bills of lading",
    fields: [
      ["hbl_no", "HBL No (House Bill of Lading)", "text"],
      ["hbl_date", "HBL Date", "date"],
      ["mbl_no", "MBL No (Master Bill of Lading)", "text"],
      ["mbl_date", "MBL Date", "date"],
    ],
  },
  {
    title: "Bill of entry & duties",
    fields: [
      ["boe_no", "BOE No (Bill of Entry)", "text"],
      ["boe_date", "BOE Date", "date"],
      ["ass_value", "Assessable Value", "text"],
      ["bcd_amount", "BCD Amount", "decimal"],
      ["gst_amount", "GST Amount", "decimal"],
      ["sws_amount", "SWS Amount", "decimal"],
      ["e_way_bill", "E-Way Bill No", "text"],
    ],
  },
];
const FIELDS = FIELD_SECTIONS.flatMap((s) => s.fields);
const FIELD_KEYS = new Set(FIELDS.map(([key]) => key));
const EMPTY_VALUES = Object.fromEntries(FIELDS.map(([key]) => [key, ""]));

const apiMessage = (error, fallback) => error?.response?.data?.message || fallback;

// Saved record (API shape) -> form state
const recordToForm = (record) => ({
  values: Object.fromEntries(
    FIELDS.map(([key, , kind]) => {
      const v = record?.[key];
      if (v === null || v === undefined) return [key, ""];
      // Dates may come back as full ISO date-times; the date input needs yyyy-mm-dd
      return [key, kind === "date" ? String(v).slice(0, 10) : String(v)];
    }),
  ),
  docs: Object.fromEntries(DOC_KEYS.filter((k) => record?.[k]).map((k) => [k, record[k]])),
  containers: Array.isArray(record?.container_details)
    ? record.container_details.map((c) => ({
        container_no: String(c?.container_no ?? ""),
        seal_no: String(c?.seal_no ?? ""),
      }))
    : [],
});

// Form state -> API shape. Empty values are null so they compare and clear the same way.
const formToApi = ({ values, docs, containers }) => {
  const out = {};
  FIELDS.forEach(([key, , kind]) => {
    const v = String(values[key] ?? "").trim();
    if (v === "") out[key] = null;
    else if (kind === "int") out[key] = parseInt(v, 10);
    else if (kind === "decimal") out[key] = Math.round(parseFloat(v) * 100) / 100;
    else out[key] = v; // text, and dates already as ISO yyyy-mm-dd
  });
  DOC_KEYS.forEach((key) => {
    out[key] = docs[key] || null;
  });
  out.container_details = containers.map((r) => ({
    container_no: String(r.container_no).trim(),
    seal_no: String(r.seal_no).trim(),
  }));
  return out;
};

// Only the fields that differ from the saved record (container_details is compared and sent whole)
const changedFields = (saved, current) => {
  const body = {};
  Object.keys(current).forEach((key) => {
    if (JSON.stringify(current[key]) !== JSON.stringify(saved[key])) body[key] = current[key];
  });
  return body;
};

// ---------- Document slot: uploads the file as soon as it is picked ----------
const DocSlot = ({ label, path, uploading, error, disabled, onPick, onRemove }) => {
  const inputRef = useRef(null);
  const url = toFileUrl(path);
  return (
    <div
      className={`rounded-lg border p-3 ${
        error ? "border-red-300 bg-red-50" : path ? "border-green-200 bg-green-50/40" : "border-ink-200 bg-white"
      }`}
    >
      <p className="text-sm font-semibold text-ink-900">{label}</p>

      {uploading ? (
        <p className="mt-2 flex items-center gap-2 text-xs text-ink-600">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading…
        </p>
      ) : path ? (
        <div className="mt-2 flex items-center gap-2 rounded-md bg-green-50 px-2 py-1.5 text-xs">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-green-600" />
          <a
            href={url || undefined}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 flex-1 truncate font-medium text-green-800 hover:underline"
            title={path}
          >
            Uploaded · view <ExternalLink className="inline h-3 w-3" />
          </a>
          {!disabled && (
            <button
              type="button"
              onClick={onRemove}
              className="rounded p-0.5 text-ink-500 hover:bg-ink-200 hover:text-ink-900"
              aria-label={`Remove ${label}`}
              title="Remove"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ) : (
        <p className="mt-2 text-xs text-ink-400">No file</p>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
      {!disabled && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className={`${path ? "btn-outline" : "btn-primary"} mt-2 w-full py-1.5 text-xs`}
        >
          <Upload className="h-3.5 w-3.5" /> {path ? "Replace" : "Upload"}
        </button>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
};

// ---------- Sidebar entry: pick an Import PO first ----------
const ImportPoPicker = () => {
  const navigate = useNavigate();
  const [poNumber, setPoNumber] = useState("");
  const [pos, setPos] = useState([]);
  const [loading, setLoading] = useState(true);

  const search = async (term = "") => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: "1", limit: "50", type: "IMPORT" });
      if (term.trim()) params.set("poNumber", term.trim());
      const res = await Api.get(`/purchase/purchase-orders/show?${params}`);
      const list = (res?.data?.data || []).map((po) => ({
        id: po.id,
        poNumber: po.poNumber,
        poDate: po.poDate,
        vendorName: po.vendorName,
        companyName: po.companyName,
        status: po.status,
        type: String(po.type ?? po.poType ?? "").toUpperCase(),
      }));
      // Keep only Import POs, in case the API ignores the type filter
      setPos(list.filter((po) => po.type === "IMPORT"));
    } catch (error) {
      console.error("Error fetching import POs:", error);
      setPos([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    search();
  }, []);

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-[1100px] space-y-5">
        <div>
          <h1 className="text-lg font-bold text-ink-950 sm:text-xl">Import Details</h1>
          <p className="text-xs text-ink-500">Choose an Import purchase order to add its import details.</p>
        </div>

        <form
          className="card flex gap-2 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            search(poNumber);
          }}
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              value={poNumber}
              onChange={(e) => setPoNumber(e.target.value)}
              placeholder="Search by PO number"
              className="input pl-9"
            />
          </div>
          <button type="submit" className="btn-primary" disabled={loading}>
            Search
          </button>
        </form>

        <div className="card divide-y divide-ink-100">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-ink-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading import POs…
            </div>
          ) : pos.length === 0 ? (
            <div className="py-12 text-center text-sm text-ink-500">No Import purchase orders found.</div>
          ) : (
            pos.map((po) => (
              <button
                key={po.id}
                type="button"
                onClick={() => navigate(`/import-details/${po.id}`, { state: { poNumber: po.poNumber } })}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-brand-50"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink-950">{po.poNumber || "N/A"}</p>
                  <p className="truncate text-xs text-ink-500">
                    {po.vendorName || "—"}
                    {po.companyName && <> · {po.companyName}</>}
                    {po.poDate && <> · {new Date(po.poDate).toLocaleDateString("en-IN")}</>}
                  </p>
                </div>
                {po.status && <span className="badge bg-ink-100 text-ink-700">{po.status}</span>}
                <ChevronRight className="h-4 w-4 shrink-0 text-ink-400" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// ---------- Import details form for one PO ----------
const ImportDetailsForm = ({ poId }) => {
  const { state } = useLocation();
  const navigate = useNavigate();
  const poNumber = state?.poNumber;

  const [values, setValues] = useState(EMPTY_VALUES);
  const [docs, setDocs] = useState({}); // doc key -> fileUrl path from the upload API
  const [uploading, setUploading] = useState({}); // doc key -> true while uploading
  const [docErrors, setDocErrors] = useState({});
  const [containers, setContainers] = useState([]); // [{ container_no, seal_no }]
  const [containerCount, setContainerCount] = useState(""); // the "Number of containers" box (text so it can be cleared)
  const [importType, setImportType] = useState("DIRECT"); // "DIRECT" | "THIRD_PARTY"
  const isThirdParty = importType === "THIRD_PARTY";
  // HSS documents count only for a Third Party Import
  const activeDocs = isThirdParty
    ? docs
    : Object.fromEntries(Object.entries(docs).filter(([k]) => !THIRD_PARTY_DOC_KEYS.includes(k)));
  const [fieldErrors, setFieldErrors] = useState({}); // field -> message (client or API)
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedRecord, setSavedRecord] = useState(null); // the record as last saved (has id) -> later saves update it
  const [notice, setNotice] = useState(""); // short success / info message

  const anyUploading = Object.values(uploading).some(Boolean);

  const clearFieldError = (key) =>
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: "" } : prev));

  const setValue = (key, kind) => (e) => {
    const v = e.target.value;
    if (kind === "int" && !/^\d*$/.test(v)) return;
    if (kind === "decimal" && !/^\d*\.?\d{0,2}$/.test(v)) return;
    setValues((prev) => ({ ...prev, [key]: v }));
    clearFieldError(key);
  };

  // Step 1: upload right away and keep the returned path
  const uploadDoc = (key) => async (file) => {
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setDocErrors((prev) => ({ ...prev, [key]: `File must be under ${MAX_FILE_MB} MB` }));
      return;
    }
    if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.name)) {
      setDocErrors((prev) => ({ ...prev, [key]: "Only PDF or image files" }));
      return;
    }
    setUploading((prev) => ({ ...prev, [key]: true }));
    setDocErrors((prev) => ({ ...prev, [key]: "" }));
    clearFieldError(key);
    try {
      const form = new FormData();
      form.append("file", file); // field name must be "file"
      const res = await Api.post(UPLOAD_URL, form);
      const path = res?.data?.data?.fileUrl;
      if (!path) throw new Error("No file path returned");
      setDocs((prev) => ({ ...prev, [key]: path }));
    } catch (error) {
      console.error(`Error uploading ${key}:`, error);
      setDocErrors((prev) => ({ ...prev, [key]: apiMessage(error, "Upload failed. Try again.") }));
    } finally {
      setUploading((prev) => ({ ...prev, [key]: false }));
    }
  };

  const removeDoc = (key) => () =>
    setDocs((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });

  // Container rows: the count box decides how many containers there are.
  // Growing keeps what was typed; shrinking drops the last ones.
  const changeContainerCount = (e) => {
    const raw = e.target.value;
    if (!/^\d*$/.test(raw)) return;
    const n = Math.min(Number(raw || 0), MAX_CONTAINERS);
    setContainerCount(raw === "" ? "" : String(n));
    setContainers((prev) =>
      n <= prev.length
        ? prev.slice(0, n)
        : [...prev, ...Array.from({ length: n - prev.length }, () => ({ container_no: "", seal_no: "" }))],
    );
    clearFieldError("container_details");
  };
  const updateContainer = (index, key, value) => {
    setContainers((prev) => prev.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
    clearFieldError("container_details");
  };

  const validate = () => {
    const errs = {};
    const badRow = containers.findIndex(
      (r) => !String(r.container_no).trim() || !String(r.seal_no).trim(),
    );
    if (badRow !== -1) {
      errs.container_details = `Container ${badRow + 1}: enter both container no and seal no (or lower the number of containers)`;
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // Load a saved record into the form (after create / update the API returns it as saved)
  const applyRecord = (record) => {
    const form = recordToForm(record);
    setValues(form.values);
    setDocs(form.docs);
    setContainers(form.containers);
    setContainerCount(form.containers.length ? String(form.containers.length) : "");
    // A saved record with HSS documents is a Third Party Import
    if (THIRD_PARTY_DOC_KEYS.some((k) => form.docs[k])) setImportType("THIRD_PARTY");
    setSavedRecord(record);
  };

  // Map an API error onto the form: field errors under inputs, the rest in the banner
  const showApiError = (error, fallback) => {
    const data = error?.response?.data;
    if (Array.isArray(data?.errors) && data.errors.length) {
      const byField = {};
      const other = [];
      data.errors.forEach(({ field, message }) => {
        if (FIELD_KEYS.has(field) || DOC_KEYS.includes(field) || field === "container_details") {
          byField[field] = byField[field] ? `${byField[field]}; ${message}` : message;
        } else {
          other.push(message);
        }
      });
      setFieldErrors(byField);
      setFormError([data.message || "Please fix the highlighted fields", ...other].join(" · "));
    } else {
      setFormError(apiMessage(error, fallback));
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSave = async () => {
    if (saving) return;
    setFormError("");
    setNotice("");
    if (!validate()) return;
    if (anyUploading) {
      setFormError("Wait for the documents to finish uploading.");
      return;
    }

    // Direct Import: HSS documents are not sent (an update clears any saved ones)
    const current = formToApi({ values, docs: activeDocs, containers });

    // Update: send only what changed since the last save
    if (savedRecord?.id) {
      const body = changedFields(formToApi(recordToForm(savedRecord)), current);
      if (Object.keys(body).length === 0) {
        setNotice("No changes to save.");
        return;
      }
      setSaving(true);
      try {
        const res = await Api.put(updateUrl(savedRecord.id), body);
        applyRecord(res?.data?.data || { ...savedRecord, ...body });
        setFieldErrors({});
        setNotice("Import details updated.");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (error) {
        // A failed update saves nothing, so the form keeps the user's edits to fix and retry
        showApiError(error, "Failed to update import details");
      } finally {
        setSaving(false);
      }
      return;
    }

    // Create: purchase_order_id plus every filled field (empty ones are left out)
    const body = { purchase_order_id: poId };
    Object.entries(current).forEach(([key, value]) => {
      if (key === "container_details") {
        if (value.length) body[key] = value;
      } else if (value !== null) {
        body[key] = value;
      }
    });

    setSaving(true);
    try {
      const res = await Api.post(SAVE_URL, body);
      const record = res?.data?.data;
      if (record?.id) applyRecord(record);
      else setSavedRecord({ ...body, id: null });
      setFieldErrors({});
      setNotice("Import details saved. You can keep editing; changes update this record.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      showApiError(error, "Failed to save import details");
    } finally {
      setSaving(false);
    }
  };

  const visibleDocKeys = isThirdParty ? DOC_KEYS : DOC_KEYS.filter((k) => !THIRD_PARTY_DOC_KEYS.includes(k));
  const uploadedCount = visibleDocKeys.filter((k) => activeDocs[k]).length;

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-[1400px] space-y-5">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-700 hover:bg-ink-100"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-ink-950 sm:text-xl">Import Details · PO {poNumber || poId}</h1>
            <p className="text-xs text-ink-500">
              {savedRecord?.id ? `Saved · record ${savedRecord.id}` : "Not saved yet"} · {uploadedCount}/
              {visibleDocKeys.length} documents uploaded · {containers.length} container(s)
            </p>
          </div>
        </div>

        {notice && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" />
            <p className="min-w-0 flex-1 text-sm text-green-800">{notice}</p>
            <button
              type="button"
              onClick={() => setNotice("")}
              className="rounded p-1 text-green-700 hover:bg-green-100"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {formError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{formError}</div>
        )}

        <div className="space-y-5">
          {/* Import type: Third Party Import adds the HSS documents */}
          <section className="card">
            <div className="card-header">
              <h3 className="card-title">
                Import Type <span className="text-red-500">*</span>
              </h3>
            </div>
            <div className="card-body grid gap-3 sm:grid-cols-2">
              {IMPORT_TYPES.map(([value, label, hint]) => {
                const selected = importType === value;
                return (
                  <label
                    key={value}
                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                      selected ? "border-brand-500 bg-brand-50 ring-2 ring-brand-400/30" : "border-ink-200 hover:bg-ink-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="import_type"
                      value={value}
                      checked={selected}
                      onChange={() => setImportType(value)}
                      className="mt-0.5 h-4 w-4 accent-ink-950"
                    />
                    <span>
                      <span className="block text-sm font-semibold text-ink-950">{label}</span>
                      <span className="block text-xs text-ink-500">{hint}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          {FIELD_SECTIONS.map((section) => (
            <section key={section.title} className="card">
              <div className="card-header">
                <h3 className="card-title">{section.title}</h3>
              </div>
              <div className="card-body grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {section.fields.map(([key, label, kind]) => (
                  <div key={key} className={kind === "textarea" ? "sm:col-span-2 lg:col-span-4" : ""}>
                    <label className="label" htmlFor={key}>
                      {label}
                    </label>
                    {kind === "textarea" ? (
                      <textarea
                        id={key}
                        value={values[key]}
                        onChange={setValue(key, kind)}
                        rows={3}
                        className={`input resize-y ${fieldErrors[key] ? "border-red-400" : ""}`}
                      />
                    ) : (
                      <input
                        id={key}
                        type={kind === "date" ? "date" : "text"}
                        inputMode={kind === "int" ? "numeric" : kind === "decimal" ? "decimal" : undefined}
                        value={values[key]}
                        onChange={setValue(key, kind)}
                        placeholder={kind === "decimal" ? "0.00" : kind === "int" ? "0" : ""}
                        className={`input ${fieldErrors[key] ? "border-red-400" : ""}`}
                      />
                    )}
                    {fieldErrors[key] && <p className="mt-1 text-xs text-red-600">{fieldErrors[key]}</p>}
                  </div>
                ))}
              </div>
            </section>
          ))}

          {/* Container details: enter how many, then fill each one (two per row) */}
          <section className="card">
            <div className="card-header">
              <h3 className="card-title">Container details</h3>
            </div>
            <div className="card-body space-y-4">
              <div className="max-w-xs">
                <label className="label" htmlFor="container_count">
                  Number of containers
                </label>
                <input
                  id="container_count"
                  type="text"
                  inputMode="numeric"
                  value={containerCount}
                  onChange={changeContainerCount}
                  placeholder="e.g. 3"
                  className="input"
                />
                <p className="mt-1 text-xs text-ink-500">Up to {MAX_CONTAINERS}. Lowering the number removes the last containers.</p>
              </div>

              {containers.length > 0 && (
                <div className="grid gap-3 md:grid-cols-2">
                  {containers.map((row, index) => {
                    const incomplete = fieldErrors.container_details && (!String(row.container_no).trim() || !String(row.seal_no).trim());
                    return (
                      <div
                        key={index}
                        className={`rounded-lg border p-3 ${incomplete ? "border-red-300 bg-red-50" : "border-ink-200 bg-white"}`}
                      >
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">Container {index + 1}</p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="label" htmlFor={`container_no_${index}`}>
                              Container No
                            </label>
                            <input
                              id={`container_no_${index}`}
                              value={row.container_no}
                              onChange={(e) => updateContainer(index, "container_no", e.target.value)}
                              className="input"
                              placeholder="Container number"
                            />
                          </div>
                          <div>
                            <label className="label" htmlFor={`seal_no_${index}`}>
                              Seal No
                            </label>
                            <input
                              id={`seal_no_${index}`}
                              value={row.seal_no}
                              onChange={(e) => updateContainer(index, "seal_no", e.target.value)}
                              className="input"
                              placeholder="Seal number"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {fieldErrors.container_details && (
                <p className="text-xs text-red-600">{fieldErrors.container_details}</p>
              )}
            </div>
          </section>

          {/* Documents */}
          <section className="card">
            <div className="card-header">
              <h3 className="card-title">Documents</h3>
              <p className="text-xs text-ink-500">
                PDF or image, up to {MAX_FILE_MB} MB each. Each file uploads as soon as you pick it.
              </p>
            </div>
            <div className="card-body space-y-5">
              {DOC_SECTIONS.filter((section) => !section.thirdPartyOnly || isThirdParty).map((section) => (
                <div key={section.title}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">
                    <FileText className="mr-1 inline h-3.5 w-3.5" />
                    {section.title}
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {section.docs.map(([key, label]) => (
                      <DocSlot
                        key={key}
                        label={label}
                        path={docs[key]}
                        uploading={!!uploading[key]}
                        error={docErrors[key] || fieldErrors[key]}
                        onPick={uploadDoc(key)}
                        onRemove={removeDoc(key)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="sticky bottom-0 flex items-center justify-between gap-3 rounded-xl border border-ink-200 bg-white/95 px-4 py-3 shadow-pop backdrop-blur">
          <p className="text-xs text-ink-500">
            {anyUploading
              ? "Uploading documents…"
              : savedRecord?.id
                ? "Saving updates this record with only the fields you changed"
                : "All fields are optional · the first save creates the record"}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => navigate(-1)} disabled={saving} className="btn-outline">
              Cancel
            </button>
            <button type="button" onClick={handleSave} disabled={saving || anyUploading} className="btn-primary">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving ? "Saving…" : savedRecord?.id ? "Update Import Details" : "Save Import Details"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// /import-details        -> choose an Import PO
// /import-details/:poId  -> its import details form
const ImportDetails = () => {
  const { poId } = useParams();
  return poId ? <ImportDetailsForm poId={poId} /> : <ImportPoPicker />;
};

export default ImportDetails;
