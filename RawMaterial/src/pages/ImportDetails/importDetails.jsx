import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, FileText, Loader2, Paperclip, Plus, Upload, X } from "lucide-react";
import Api from "../../auth/Api";

// Saves an import detail record as multipart.
// Opened from an Import PO (/import-details/:poId): every save sends purchase_order_id,
// and GET /purchase/import-details/:poId loads what that PO already has.
// Opened from the sidebar (/import-details): a standalone entry with no PO.
// The first save creates the record; later saves send its `id` so the same record is updated.
const IMPORT_DETAILS_URL = "/purchase/import-details";

const MAX_FILE_MB = 10;
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp";

// Documents, keyed by their column in po_import_detail
const DOC_SECTIONS = [
  {
    title: "Shipping documents",
    docs: [
      ["commercial_invoice_doc", "Commercial Invoice"],
      ["packeging_list_doc", "Packing List"],
      ["house_bill_of_loading", "House Bill of Lading"],
      ["malter_bill_of_loading", "Master Bill of Lading"],
    ],
  },
  {
    title: "HSS documents",
    docs: [
      ["hss_aggrement_doc", "HSS Agreement"],
      ["hss_invoice_doc", "HSS Invoice"],
      ["hss_insurance_doc", "HSS Insurance"],
    ],
  },
  {
    title: "Certificates & letters",
    docs: [
      ["space_cert_doc", "Space Certificate"],
      ["authority_letter_doc", "Authority Letter"],
      ["re_letter_doc", "RE Letter"],
      ["transit_insurance_doc", "Transit Insurance"],
    ],
  },
  {
    title: "Customs clearance & dispatch",
    docs: [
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

// Text / number / date fields: [key, label, kind]
const FIELD_SECTIONS = [
  {
    title: "Commercial invoice",
    fields: [
      ["commercial_invoice_no", "Commercial Invoice No", "text"],
      ["commercial_invoice_date", "Commercial Invoice Date", "datetime"],
      ["quantity", "Quantity", "int"],
      ["unit", "Unit", "text"],
      ["commodity_discription", "Commodity Description", "textarea"],
    ],
  },
  {
    title: "Bills of lading",
    fields: [
      ["hbc_no", "HBL No", "text"],
      ["hbc_date", "HBL Date", "datetime"],
      ["mbc_no", "MBL No", "text"],
      ["mbc_date", "MBL Date", "datetime"],
    ],
  },
  {
    title: "Bill of entry & duties",
    fields: [
      ["boe_no", "BOE No", "text"],
      ["boe_date", "BOE Date", "datetime"],
      ["ass_value", "Assessable Value", "text"],
      ["bcd_amount", "BCD Amount", "decimal"],
      ["gst_amount", "GST Amount", "decimal"],
      ["sws_amount", "SWS Amount", "decimal"],
      ["e_way_bill", "E-Way Bill No", "text"],
    ],
  },
];
const FIELDS = FIELD_SECTIONS.flatMap((s) => s.fields);
const EMPTY_VALUES = Object.fromEntries(FIELDS.map(([key]) => [key, ""]));

// DateTime from the API -> local "yyyy-MM-ddTHH:mm" for <input type="datetime-local">
const toDateTimeInput = (v) => {
  if (!v) return "";
  const d = new Date(v);
  if (isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// Picked local date-time -> ISO string the DateTime column accepts
const toIsoDateTime = (v) => {
  const d = new Date(v);
  return isNaN(d.getTime()) ? "" : d.toISOString();
};

const fileNameFromUrl = (url) => {
  try {
    return decodeURIComponent(String(url).split("?")[0].split("/").pop()) || "Current file";
  } catch {
    return "Current file";
  }
};

const DocSlot = ({ label, file, savedUrl, error, uploading, onPick, onClear, onUpload }) => {
  const inputRef = useRef(null);
  return (
    <div className={`rounded-lg border p-3 ${error ? "border-red-300 bg-red-50" : "border-ink-200 bg-white"}`}>
      <p className="text-sm font-semibold text-ink-900">{label}</p>

      {file ? (
        <div className="mt-2 flex items-center gap-2 rounded-md bg-brand-50 px-2 py-1.5 text-xs">
          <Paperclip className="h-3.5 w-3.5 shrink-0 text-ink-500" />
          <span className="min-w-0 flex-1 truncate font-medium text-ink-900" title={file.name}>
            {file.name}
          </span>
          <button
            type="button"
            onClick={onClear}
            disabled={uploading}
            className="rounded p-0.5 text-ink-500 hover:bg-ink-200 hover:text-ink-900 disabled:opacity-40"
            aria-label={`Remove ${label} file`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : savedUrl === true ? (
        <p className="mt-2 flex items-center gap-2 rounded-md bg-green-50 px-2 py-1.5 text-xs font-medium text-green-800">
          <FileText className="h-3.5 w-3.5 shrink-0" /> Uploaded
        </p>
      ) : savedUrl ? (
        <a
          href={savedUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-2 flex items-center gap-2 rounded-md bg-green-50 px-2 py-1.5 text-xs font-medium text-green-800 hover:underline"
          title={fileNameFromUrl(savedUrl)}
        >
          <FileText className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Uploaded · view</span>
        </a>
      ) : (
        <p className="mt-2 text-xs text-ink-400">No file</p>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          onPick(e.target.files?.[0] || null);
          e.target.value = "";
        }}
      />
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="btn-outline flex-1 py-1.5 text-xs"
        >
          <Paperclip className="h-3.5 w-3.5" /> {file ? "Change" : savedUrl ? "Replace" : "Choose file"}
        </button>
        {/* Uploads just this document, straight away */}
        <button
          type="button"
          onClick={onUpload}
          disabled={!file || uploading}
          title={file ? `Upload ${label}` : "Choose a file first"}
          className="btn-primary flex-1 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-40"
        >
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          {uploading ? "Uploading…" : "Upload"}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
};

const ImportDetails = () => {
  const { poId } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const poNumber = state?.poNumber;

  const [recordId, setRecordId] = useState(null); // set after the first save
  const [loading, setLoading] = useState(!!poId);
  const [values, setValues] = useState(EMPTY_VALUES);
  const [files, setFiles] = useState({}); // newly picked files, by doc key
  const [savedDocs, setSavedDocs] = useState({}); // URLs already on the server, by doc key
  const [fileErrors, setFileErrors] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState({}); // doc key -> true while it uploads

  // Keep the record's id from the API so the next save / upload updates the same record
  const rememberRecord = (data) => {
    if (data?.id) setRecordId(data.id);
    if (data) {
      setSavedDocs((prev) => ({
        ...prev,
        ...Object.fromEntries(DOC_KEYS.filter((k) => data[k]).map((k) => [k, data[k]])),
      }));
    }
  };

  // Opened for a PO: load its saved import details, if any (404 = none yet)
  useEffect(() => {
    if (!poId) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const res = await Api.get(`${IMPORT_DETAILS_URL}/${poId}`);
        const data = res?.data?.data;
        if (cancelled || !data) return;
        setValues(
          Object.fromEntries(
            FIELDS.map(([key, , kind]) => {
              const v = data[key];
              if (v === null || v === undefined) return [key, ""];
              return [key, kind === "datetime" ? toDateTimeInput(v) : String(v)];
            }),
          ),
        );
        rememberRecord(data);
      } catch (error) {
        if (error?.response?.status !== 404) console.error("Error loading import details:", error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [poId]);

  const resetForm = () => {
    setRecordId(null);
    setValues(EMPTY_VALUES);
    setFiles({});
    setSavedDocs({});
    setFileErrors({});
    setFieldErrors({});
  };

  const setValue = (key, kind) => (e) => {
    const v = e.target.value;
    if (kind === "int" && !/^\d*$/.test(v)) return;
    if (kind === "decimal" && !/^\d*\.?\d{0,2}$/.test(v)) return;
    setValues((prev) => ({ ...prev, [key]: v }));
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: "" } : prev));
  };

  const pickFile = (key) => (file) => {
    if (!file) return;
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setFileErrors((prev) => ({ ...prev, [key]: `File must be under ${MAX_FILE_MB} MB` }));
      return;
    }
    if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.name)) {
      setFileErrors((prev) => ({ ...prev, [key]: "Only PDF or image files" }));
      return;
    }
    setFiles((prev) => ({ ...prev, [key]: file }));
    setFileErrors((prev) => ({ ...prev, [key]: "" }));
  };

  const clearFile = (key) => () =>
    setFiles((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const validate = () => {
    const errs = {};
    if (values.quantity !== "" && !(Number(values.quantity) >= 0)) errs.quantity = "Enter a whole number";
    ["bcd_amount", "gst_amount", "sws_amount"].forEach((k) => {
      if (values[k] !== "" && isNaN(Number(values[k]))) errs[k] = "Enter an amount";
    });
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // Upload one document on its own (same endpoint, only this file is sent)
  const uploadDoc = (key) => async () => {
    const file = files[key];
    if (!file) return;
    setUploadingKey((prev) => ({ ...prev, [key]: true }));
    setFileErrors((prev) => ({ ...prev, [key]: "" }));
    try {
      const formData = new FormData();
      if (recordId) formData.append("id", recordId);
      if (poId) formData.append("purchase_order_id", poId);
      formData.append(key, file);
      const res = await Api.post(IMPORT_DETAILS_URL, formData);
      const data = res?.data?.data;
      rememberRecord(data);
      setSavedDocs((prev) => ({ ...prev, [key]: data?.[key] || prev[key] || true }));
      setFiles((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } catch (error) {
      console.error(`Error uploading ${key}:`, error);
      setFileErrors((prev) => ({
        ...prev,
        [key]: error?.response?.data?.message || "Upload failed. Try again.",
      }));
    } finally {
      setUploadingKey((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const formData = new FormData();
      if (recordId) formData.append("id", recordId);
      if (poId) formData.append("purchase_order_id", poId);
      FIELDS.forEach(([key, , kind]) => {
        const v = String(values[key] ?? "").trim();
        if (v === "") return;
        formData.append(key, kind === "datetime" ? toIsoDateTime(v) : v);
      });
      Object.entries(files).forEach(([key, file]) => formData.append(key, file));

      // Content-Type is left to the browser so it adds the multipart boundary
      const res = await Api.post(IMPORT_DETAILS_URL, formData);
      rememberRecord(res?.data?.data);
      setFiles({});
      alert(res?.data?.message || "Import details saved");
    } catch (error) {
      console.error("Error saving import details:", error);
      alert(error?.response?.data?.message || "Failed to save import details");
    } finally {
      setSaving(false);
    }
  };

  const pendingFiles = Object.keys(files).length;
  const uploadedCount = DOC_KEYS.filter((k) => files[k] || savedDocs[k]).length;

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-[1400px] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            {poId && (
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-700 hover:bg-ink-100"
                aria-label="Back to purchase orders"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-ink-950 sm:text-xl">
                Import Details{poId && ` · PO ${poNumber || poId}`}
              </h1>
              <p className="text-xs text-ink-500">
                {recordId ? "Saved · changes update this entry" : "New entry"} · {uploadedCount}/{DOC_KEYS.length} documents attached
              </p>
            </div>
          </div>
          {/* A PO has one import entry, so "New entry" is only for standalone use */}
          {recordId && !poId && (
            <button type="button" onClick={resetForm} className="btn-outline">
              <Plus className="h-4 w-4" /> New entry
            </button>
          )}
        </div>

        {loading ? (
          <div className="card flex items-center justify-center gap-2 py-16 text-sm text-ink-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading import details…
          </div>
        ) : (
        <>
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
                          className="input resize-y"
                        />
                      ) : (
                        <input
                          id={key}
                          type={kind === "datetime" ? "datetime-local" : "text"}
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

            <section className="card">
              <div className="card-header">
                <h3 className="card-title">Documents</h3>
                <p className="text-xs text-ink-500">PDF or image, up to {MAX_FILE_MB} MB each</p>
              </div>
              <div className="card-body space-y-5">
                {DOC_SECTIONS.map((section) => (
                  <div key={section.title}>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">{section.title}</p>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {section.docs.map(([key, label]) => (
                        <DocSlot
                          key={key}
                          label={label}
                          file={files[key]}
                          savedUrl={savedDocs[key]}
                          error={fileErrors[key]}
                          uploading={!!uploadingKey[key]}
                          onPick={pickFile(key)}
                          onClear={clearFile(key)}
                          onUpload={uploadDoc(key)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <div className="sticky bottom-0 flex items-center justify-between gap-3 rounded-xl border border-ink-200 bg-white/95 px-4 py-3 shadow-pop backdrop-blur">
              <p className="text-xs text-ink-500">
                {pendingFiles > 0
                  ? `${pendingFiles} chosen file(s) not uploaded yet: Save uploads them too`
                  : "All fields are optional"}
              </p>
              <div className="flex gap-2">
                <button type="button" onClick={resetForm} disabled={saving} className="btn-outline">
                  Clear
                </button>
                <button type="button" onClick={handleSave} disabled={saving} className="btn-primary">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {saving ? "Saving…" : "Save Import Details"}
                </button>
              </div>
            </div>
        </>
        )}
      </div>
    </div>
  );
};

export default ImportDetails;
