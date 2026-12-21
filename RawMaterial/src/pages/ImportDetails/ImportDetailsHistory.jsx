import React, { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FilePlus2,
  FileText,
  History,
  Loader2,
  Pencil,
  RefreshCw,
} from "lucide-react";
import Api from "../../auth/Api";
import { toFileUrl } from "../Contractor/helpers";
import { formatInr, formatInrShort } from "./amount";

// Lists the import details records (one per bill of entry) of one PO
const historyUrl = (poId) => `/v2/purchase/purchase-orders/${poId}/import-details`;

// Document fields, grouped as in the API guide (names spelled exactly as the API sends them)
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
    thirdPartyOnly: true,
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
const THIRD_PARTY_DOC_KEYS = DOC_SECTIONS.filter((s) => s.thirdPartyOnly).flatMap((s) => s.docs.map(([k]) => k));

const isBlank = (v) => v === null || v === undefined || String(v).trim() === "";

// Dates come as "2027-01-31T00:00:00.000Z": show the calendar date as sent, without a timezone shift
const formatDate = (v) => {
  if (isBlank(v)) return "—";
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
};

const formatDateTime = (v) => {
  if (isBlank(v)) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? String(v)
    : d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
};

// Amounts may come as strings ("345423"); show them with Indian digit grouping
const formatAmount = (v) => (isBlank(v) ? "—" : formatInr(v));

// Amount cell: short form (₹ 34.54 Cr / ₹ 3.45 Lakh / ₹ 1.25 Thousand) with the exact figure below
const AmountCell = ({ value }) => {
  if (isBlank(value)) return "—";
  const exact = formatInr(value);
  const short = formatInrShort(value);
  return (
    <div className="text-right">
      <div className="font-semibold tabular-nums text-ink-950">{short || exact}</div>
      {short && short !== exact && <div className="text-[11px] tabular-nums text-ink-500">{exact}</div>}
    </div>
  );
};

const formatValue = (v, kind) => {
  if (kind === "date") return formatDate(v);
  if (kind === "amount") return formatAmount(v);
  return isBlank(v) ? "—" : String(v);
};

// Accepts a bare array, { data: [...] }, or { data: { rows | items | importDetails: [...] } }
const toList = (payload) => {
  const candidates = [payload, payload?.data, payload?.data?.rows, payload?.data?.items, payload?.data?.importDetails];
  return candidates.find(Array.isArray) || [];
};

// Table columns, one row per bill of entry: [header, render(record), extra cell class]
const isThirdPartyRecord = (record) => THIRD_PARTY_DOC_KEYS.some((k) => record[k]);
const recordDocKeys = (record) =>
  DOC_SECTIONS.filter((s) => !s.thirdPartyOnly || isThirdPartyRecord(record)).flatMap((s) => s.docs.map(([k]) => k));
const recordContainers = (record) => (Array.isArray(record.container_details) ? record.container_details : []);

const COLUMNS = [
  ["BOE No", (r) => <span className="font-bold text-ink-950">{formatValue(r.boe_no)}</span>],
  ["BOE Date", (r) => formatDate(r.boe_date)],
  [
    "Import Type",
    (r) =>
      isThirdPartyRecord(r) ? <span className="badge-purple">Third Party</span> : <span className="badge-gray">Direct</span>,
  ],
  ["Commercial Invoice No", (r) => formatValue(r.commercial_invoice_no)],
  ["Invoice Date", (r) => formatDate(r.commercial_invoice_date)],
  ["Quantity", (r) => formatValue(r.quantity), "text-right tabular-nums"],
  ["Unit", (r) => formatValue(r.unit)],
  ["HBL No", (r) => formatValue(r.hbl_no)],
  ["HBL Date", (r) => formatDate(r.hbl_date)],
  ["MBL No", (r) => formatValue(r.mbl_no)],
  ["MBL Date", (r) => formatDate(r.mbl_date)],
  ["Assessable Value", (r) => <AmountCell value={r.ass_value} />, "text-right"],
  ["BCD Amount", (r) => <AmountCell value={r.bcd_amount} />, "text-right"],
  ["GST Amount", (r) => <AmountCell value={r.gst_amount} />, "text-right"],
  ["SWS Amount", (r) => <AmountCell value={r.sws_amount} />, "text-right"],
  ["E-Way Bill No", (r) => formatValue(r.e_way_bill)],
  ["Containers", (r) => recordContainers(r).length, "text-center tabular-nums"],
  [
    "Documents",
    (r) => {
      const keys = recordDocKeys(r);
      return `${keys.filter((k) => r[k]).length}/${keys.length}`;
    },
    "text-center tabular-nums",
  ],
  ["Created By", (r) => r.created_by_user?.name || "—"],
];
// expand + select + # + data columns
const TOTAL_COLUMNS = COLUMNS.length + 3;

// ---------- One bill of entry: a table row, plus a details row when opened ----------
const RecordRow = ({ record, index, expanded, onToggle, selected, onSelect }) => {
  const containers = recordContainers(record);
  const isThirdParty = isThirdPartyRecord(record);
  const docSections = DOC_SECTIONS.filter((s) => !s.thirdPartyOnly || isThirdParty);
  const docKeys = recordDocKeys(record);
  const docCount = docKeys.filter((k) => record[k]).length;
  const rowBg = selected ? "bg-brand-50" : "bg-white group-hover:bg-ink-50";

  return (
    <>
      <tr onClick={onSelect} className="group cursor-pointer">
        <td className={`sticky left-0 z-10 px-2 py-2.5 ${rowBg}`}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            className="rounded p-1 text-ink-500 hover:bg-ink-200 hover:text-ink-900"
            aria-expanded={expanded}
            aria-label={expanded ? "Hide details" : "Show containers and documents"}
            title={expanded ? "Hide details" : "Show containers and documents"}
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>
        </td>
        <td className={`px-2 py-2.5 ${rowBg}`}>
          <input
            type="radio"
            name="import_detail"
            checked={selected}
            onChange={onSelect}
            onClick={(e) => e.stopPropagation()}
            className="h-4 w-4 accent-ink-950"
            aria-label={`Select BOE ${record.boe_no}`}
          />
        </td>
        <td className={`px-3 py-2.5 text-ink-500 ${rowBg}`}>{index + 1}</td>
        {COLUMNS.map(([header, render, cls]) => (
          <td key={header} className={`whitespace-nowrap px-3 py-2.5 text-ink-900 ${cls || ""} ${rowBg}`}>
            {render(record)}
          </td>
        ))}
      </tr>

      {expanded && (
        <tr>
          <td colSpan={TOTAL_COLUMNS} className="border-t border-ink-100 bg-ink-50/60 p-0">
            {/* Sticky so the details stay in view while the wide table is scrolled sideways */}
            <div className="sticky left-0 max-w-[calc(100vw-3rem)] space-y-4 px-4 py-4 lg:max-w-[1340px]">
              <div className="grid gap-4 lg:grid-cols-3">
                {/* Commodity description */}
                <div className="rounded-lg border border-ink-200 bg-white p-3">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-500">Commodity Description</p>
                  <p className="whitespace-pre-line break-words text-sm text-ink-900">
                    {formatValue(record.commodity_discription)}
                  </p>
                </div>

                {/* Containers */}
                <div className="rounded-lg border border-ink-200 bg-white p-3 lg:col-span-2">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">
                    Containers ({containers.length})
                  </p>
                  {containers.length === 0 ? (
                    <p className="text-sm text-ink-400">No containers</p>
                  ) : (
                    <table className="w-full max-w-xl text-sm">
                      <thead className="text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500">
                        <tr>
                          <th className="py-1.5 pr-4">#</th>
                          <th className="py-1.5 pr-4">Container No</th>
                          <th className="py-1.5">Seal No</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ink-100">
                        {containers.map((c, i) => (
                          <tr key={i}>
                            <td className="py-1.5 pr-4 text-ink-500">{i + 1}</td>
                            <td className="py-1.5 pr-4 font-semibold text-ink-950">{formatValue(c?.container_no)}</td>
                            <td className="py-1.5 font-semibold text-ink-950">{formatValue(c?.seal_no)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Documents */}
              <div className="rounded-lg border border-ink-200 bg-white p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">
                  Documents ({docCount}/{docKeys.length})
                </p>
                <div className="space-y-3">
                  {docSections.map((section) => (
                    <div key={section.title}>
                      <p className="mb-1.5 text-[11px] font-semibold text-ink-600">
                        <FileText className="mr-1 inline h-3.5 w-3.5" />
                        {section.title}
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        {section.docs.map(([key, label]) => {
                          const url = toFileUrl(record[key]);
                          return url ? (
                            <a
                              key={key}
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              title={record[key]}
                              className="flex items-center gap-2 rounded-md border border-green-200 bg-green-50 px-2.5 py-2 text-xs font-medium text-green-800 hover:bg-green-100"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-green-600" />
                              <span className="min-w-0 flex-1 truncate">{label}</span>
                              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                            </a>
                          ) : (
                            <div
                              key={key}
                              className="flex items-center gap-2 rounded-md border border-dashed border-ink-200 bg-white px-2.5 py-2 text-xs text-ink-400"
                            >
                              <span className="min-w-0 flex-1 truncate">{label}</span>
                              <span>Not uploaded</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {(record.updated_by_user || record.updated_by) && (
                <p className="text-xs text-ink-500">
                  Last updated by{" "}
                  <span className="font-semibold text-ink-800">{record.updated_by_user?.name || "—"}</span> on{" "}
                  {formatDateTime(record.updated_at)}
                </p>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
};

// /import-details/:poId -> the PO's import details history, with
// "Add Import Details" (add a new bill of entry) and "Update Details" (edit the selected record)
const ImportDetailsHistory = () => {
  const { poId } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const poNumber = state?.poNumber;

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [expanded, setExpanded] = useState({}); // record id -> open
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await Api.get(historyUrl(poId));
        if (cancelled) return;
        const list = toList(res?.data).filter((r) => r?.id != null);
        setRecords(list);
        // With a single record it is selected for Update Details
        if (list.length === 1) setSelectedId(list[0].id);
      } catch (err) {
        console.error("Error fetching import details history:", err);
        if (!cancelled) setError(err?.response?.data?.message || "Failed to load import details history");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [poId, reloadKey]);

  const selectedRecord = records.find((r) => String(r.id) === String(selectedId)) || null;
  const allExpanded = records.length > 0 && records.every((r) => expanded[r.id]);

  const openNew = () => navigate(`/import-details/${poId}/new`, { state: { poNumber } });
  const openUpdate = (record = selectedRecord) => {
    if (!record?.id) return;
    navigate(`/import-details/${poId}/edit`, { state: { poNumber, record } });
  };

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-[1400px] space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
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
              <h1 className="text-lg font-bold text-ink-950 sm:text-xl">Import Details History · PO {poNumber || poId}</h1>
              <p className="text-xs text-ink-500">
                One record per bill of entry (BOE)
                {!loading && !error && <> · {records.length} record(s)</>}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={openNew} className="btn-primary">
              <FilePlus2 className="h-4 w-4" /> Add Import Details
            </button>
            <button
              type="button"
              onClick={() => openUpdate()}
              disabled={!selectedRecord}
              title={selectedRecord ? `Update BOE ${selectedRecord.boe_no}` : "Select a bill of entry below first"}
              className="btn-dark"
            >
              <Pencil className="h-4 w-4" /> Update Details
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink-950">
            <History className="h-4 w-4 text-ink-500" /> History
            {selectedRecord && <span className="badge-dark">Selected: BOE {selectedRecord.boe_no}</span>}
          </h3>
          <div className="flex gap-2">
            {records.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setExpanded(allExpanded ? {} : Object.fromEntries(records.map((r) => [r.id, true])))
                }
                className="btn-outline px-3 py-1.5 text-xs"
              >
                {allExpanded ? "Collapse all" : "Expand all"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              className="btn-outline px-3 py-1.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>
        </div>

        {loading && records.length === 0 ? (
          <div className="card flex items-center justify-center gap-2 py-12 text-sm text-ink-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading history…
          </div>
        ) : error ? (
          <div className="card px-4 py-10 text-center text-sm text-red-600">{error}</div>
        ) : records.length === 0 ? (
          <div className="card py-12 text-center text-sm text-ink-500">
            No import details saved for this PO yet. Click <span className="font-semibold">Add Import Details</span> to add
            the first bill of entry.
          </div>
        ) : (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-ink-950 text-left text-[11px] font-semibold uppercase tracking-wider text-brand-400">
                  <tr>
                    <th className="sticky left-0 z-10 w-10 bg-ink-950 px-2 py-3" aria-label="Details" />
                    <th className="w-10 px-2 py-3" aria-label="Select" />
                    <th className="px-3 py-3">#</th>
                    {COLUMNS.map(([header, , cls]) => (
                      <th key={header} className={`whitespace-nowrap px-3 py-3 ${cls || ""}`}>
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {records.map((record, index) => (
                    <RecordRow
                      key={record.id}
                      record={record}
                      index={index}
                      expanded={!!expanded[record.id]}
                      onToggle={() => setExpanded((prev) => ({ ...prev, [record.id]: !prev[record.id] }))}
                      selected={String(record.id) === String(selectedId)}
                      onSelect={() => setSelectedId(record.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-ink-100 px-4 py-2 text-xs text-ink-500">
              Click a row to select it for <span className="font-semibold">Update Details</span> · use the arrow to see
              its containers and documents · scroll sideways for more columns
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default ImportDetailsHistory;
