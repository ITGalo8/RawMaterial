import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MdAdd, MdArrowBack, MdDeleteOutline, MdVideocam, MdWarningAmber } from "react-icons/md";
import Api from "../../auth/Api";
import { useUser } from "../../Context/UserContext";
import SearchableSelect from "../../components/dropdown/SearchableSelect";
import CameraCapture, { canUseLiveCamera } from "../../components/camera/CameraCapture";
import { compressVideo, MAX_VIDEO_BYTES } from "../../utils/compressVideo";
import { getUserWarehouseId } from "../../utils/warehouse";
import { createIssueRequest, listEquipment, listIssueRequests, uploadFile } from "./contractorApi";
import { formatQty, isTokenExpired } from "./helpers";
import { ErrorBox } from "./shared";

const REQUESTS_PATH = "/issue-requests";

let lineSeq = 0;
const newLine = () => ({ key: ++lineSeq, rawMaterialId: "", quantity: "" });

const formatSize = (b) =>
  b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(2)} MB` : `${(b / 1024).toFixed(0)} KB`;

// Warehouse list may repeat an item; merge by id and sum the stock
const normaliseMaterials = (payload) => {
  const list = Array.isArray(payload) ? payload : payload?.data;
  const map = new Map();
  (Array.isArray(list) ? list : []).forEach((x) => {
    const id = x.id ?? x._id;
    if (id == null || !x.name) return;
    const stock = Number(x.stock) || 0;
    const existing = map.get(id);
    if (existing) existing.stock += stock;
    else map.set(id, { id, name: x.name, unit: x.unit || "", stock });
  });
  return [...map.values()];
};

const IssueToEquipment = () => {
  const navigate = useNavigate();
  const { logout } = useUser();
  const handleAuthExpired = useCallback(() => logout(), [logout]);
  const hasWarehouse = !!getUserWarehouseId();

  const [equipment, setEquipment] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [pendingByMaterial, setPendingByMaterial] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [equipmentId, setEquipmentId] = useState("");
  const [lines, setLines] = useState([newLine()]);
  const [issuedToName, setIssuedToName] = useState("");
  const [department, setDepartment] = useState("");
  const [remarks, setRemarks] = useState("");

  const [videoFile, setVideoFile] = useState(null);
  const [videoPreview, setVideoPreview] = useState(null);
  const [videoCompressing, setVideoCompressing] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoJobRef = useRef(0);
  const videoFallbackRef = useRef(null);

  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [eqRes, matRes, pendingRes] = await Promise.all([
          listEquipment({ limit: 100 }),
          Api.get("/store-keeper/getWarehouseRawMaterialList"),
          // A Pending request reserves nothing, so show what is already waiting per material
          listIssueRequests({ status: "Pending", limit: 100 }).catch(() => ({ data: [] })),
        ]);
        if (cancelled) return;
        setEquipment(eqRes.data || []);
        setMaterials(normaliseMaterials(matRes.data));
        const pending = {};
        (pendingRes.data || []).forEach((r) =>
          (r.rawMaterialIssued || []).forEach((l) => {
            pending[l.rawMaterialId] = (pending[l.rawMaterialId] || 0) + (Number(l.quantity) || 0);
          })
        );
        setPendingByMaterial(pending);
      } catch (err) {
        if (cancelled) return;
        if (isTokenExpired(err)) return handleAuthExpired();
        setLoadError(err?.response?.data?.message || err.message || "Failed to load equipment and materials");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [handleAuthExpired]);

  useEffect(() => {
    if (!videoFile) {
      setVideoPreview(null);
      return;
    }
    const url = URL.createObjectURL(videoFile);
    setVideoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  const equipmentOptions = useMemo(
    () =>
      equipment.map((e) => ({
        id: e.id,
        name: `${e.name} · ${e.equipment_number}`,
        hint: e.contractorName || undefined,
      })),
    [equipment]
  );
  const materialById = useMemo(() => new Map(materials.map((m) => [String(m.id), m])), [materials]);
  const selectedEquipment = equipment.find((e) => String(e.id) === String(equipmentId));

  // Each material may appear on one line only (the server would merge duplicates anyway)
  const optionsForLine = (line) => {
    const taken = new Set(lines.filter((l) => l.key !== line.key && l.rawMaterialId).map((l) => String(l.rawMaterialId)));
    return materials
      .filter((m) => !taken.has(String(m.id)))
      .map((m) => {
        const pending = pendingByMaterial[m.id] || 0;
        return {
          id: m.id,
          name: m.name,
          hint: `${formatQty(m.stock)} ${m.unit}${pending ? ` · ${formatQty(pending)} pending` : ""}`.trim(),
        };
      });
  };

  const updateLine = (key, patch) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setErrors((e) => ({ ...e, [`line-${key}`]: undefined, lines: undefined }));
  };
  const removeLine = (key) => setLines((ls) => (ls.length === 1 ? [newLine()] : ls.filter((l) => l.key !== key)));

  // ---- Video (optional handover clip) ----
  const processVideo = async (selected) => {
    if (!selected) return;
    if (!selected.type.startsWith("video/")) {
      setErrors((e) => ({ ...e, video: "Please record a video" }));
      return;
    }
    const jobId = ++videoJobRef.current;
    setErrors((e) => ({ ...e, video: undefined }));
    setVideoFile(null);
    if (selected.size <= MAX_VIDEO_BYTES) {
      setVideoFile(selected);
      return;
    }
    setVideoCompressing(true);
    setVideoProgress(0);
    try {
      const compressed = await compressVideo(selected, {
        onProgress: (p) => jobId === videoJobRef.current && setVideoProgress(p),
      });
      if (jobId === videoJobRef.current) setVideoFile(compressed);
    } catch (err) {
      if (jobId === videoJobRef.current) setErrors((e) => ({ ...e, video: err.message || "Video compression failed" }));
    } finally {
      if (jobId === videoJobRef.current) setVideoCompressing(false);
    }
  };
  const openCamera = () => {
    if (canUseLiveCamera()) setCameraOpen(true);
    else videoFallbackRef.current?.click();
  };
  const removeVideo = () => {
    videoJobRef.current++;
    setVideoFile(null);
    setVideoCompressing(false);
    setVideoProgress(0);
  };

  // ---- Submit ----
  const validate = () => {
    const e = {};
    if (!equipmentId) e.equipment = "Please select the equipment.";
    const filled = lines.filter((l) => l.rawMaterialId || String(l.quantity).trim());
    if (filled.length === 0) e.lines = "Add at least one material.";
    filled.forEach((l) => {
      if (!l.rawMaterialId) e[`line-${l.key}`] = "Select a material.";
      else if (!(Number(l.quantity) > 0)) e[`line-${l.key}`] = "Quantity must be above zero.";
    });
    if (videoCompressing) e.video = "Please wait, the video is still compressing.";
    return e;
  };

  const handleSubmit = async (ev) => {
    ev.preventDefault();
    setFormError("");
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length) return;

    setSubmitting(true);
    try {
      const proofVideo = videoFile ? await uploadFile(videoFile) : undefined;
      const body = await createIssueRequest({
        equipmentId,
        lines: lines.filter((l) => l.rawMaterialId),
        issuedToName,
        department,
        remarks,
        proofVideo,
      });
      navigate(REQUESTS_PATH, {
        state: {
          message: `Request raised for ${selectedEquipment?.name || "equipment"} — waiting for approval.`,
          highlightId: body?.data?.id,
        },
      });
    } catch (err) {
      if (isTokenExpired(err)) return handleAuthExpired();
      // 409 = not enough stock right now; 400 = e.g. no warehouse assigned
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="page-narrow">
        <div className="card card-body flex justify-center py-16">
          <div className="h-10 w-10 rounded-full border-4 border-ink-200 border-t-brand-400 animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="page-narrow">
      <div className="page-header">
        <div>
          <h1 className="page-title">Issue to Equipment</h1>
          <p className="page-subtitle">
            Raise a material issue against a piece of equipment. Stock is deducted only once Purchase or Admin approves it.
          </p>
        </div>
        <Link to={REQUESTS_PATH} className="btn-outline">
          <MdArrowBack size={16} /> My requests
        </Link>
      </div>

      {!hasWarehouse && (
        <ErrorBox>No warehouse is assigned to your login, so requests will be refused. Please contact the admin.</ErrorBox>
      )}
      {loadError && <ErrorBox>{loadError}</ErrorBox>}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {/* 1. Equipment */}
        <div className="card">
          <div className="card-header">
            <div className="flex items-center gap-3">
              <span className="step-badge">1</span>
              <h2 className="card-title">Equipment</h2>
            </div>
          </div>
          <div className="card-body space-y-3">
            <SearchableSelect
              options={equipmentOptions}
              value={equipmentId}
              onChange={(id) => {
                setEquipmentId(id);
                setErrors((e) => ({ ...e, equipment: undefined }));
              }}
              invalid={!!errors.equipment}
              disabled={submitting}
              placeholder="Select equipment"
              searchPlaceholder="Search name or number…"
            />
            {errors.equipment && <p className="error-text">{errors.equipment}</p>}
            {selectedEquipment && (
              <div className="grid gap-2 rounded-lg bg-ink-50 p-3 text-sm sm:grid-cols-3">
                <div>
                  <div className="text-xs text-ink-500">Contractor</div>
                  <div className="font-medium">{selectedEquipment.contractorName || "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-ink-500">Location</div>
                  <div className="font-medium">{selectedEquipment.usage_location || "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-ink-500">Local in-charge</div>
                  <div className="font-medium">{selectedEquipment.local_in_charge || "—"}</div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 2. Materials */}
        <div className="card">
          <div className="card-header">
            <div className="flex items-center gap-3">
              <span className="step-badge">2</span>
              <div>
                <h2 className="card-title">Materials</h2>
                <p className="card-subtitle">Hint shows stock in your warehouse and quantity already waiting in pending requests.</p>
              </div>
            </div>
          </div>
          <div className="card-body space-y-3">
            {lines.map((line, idx) => {
              const m = materialById.get(String(line.rawMaterialId));
              const qty = Number(line.quantity) || 0;
              const free = m ? m.stock - (pendingByMaterial[m.id] || 0) : null;
              const overStock = m && qty > m.stock;
              const overFree = m && !overStock && qty > free;
              return (
                <div key={line.key} className="rounded-lg border border-ink-200 p-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    <span className="hidden pt-2 text-xs font-semibold text-ink-400 sm:block">{idx + 1}</span>
                    <div className="min-w-0 flex-1">
                      <SearchableSelect
                        options={optionsForLine(line)}
                        value={line.rawMaterialId}
                        onChange={(id) => updateLine(line.key, { rawMaterialId: id })}
                        invalid={!!errors[`line-${line.key}`] && !line.rawMaterialId}
                        disabled={submitting}
                        placeholder="Select material"
                        searchPlaceholder="Search materials…"
                      />
                    </div>
                    <div className="flex items-center gap-2 sm:w-48">
                      <input
                        className={`input ${errors[`line-${line.key}`] && line.rawMaterialId ? "input-error" : ""}`}
                        inputMode="decimal"
                        placeholder="Qty"
                        value={line.quantity}
                        disabled={submitting}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === "" || /^\d*\.?\d*$/.test(v)) updateLine(line.key, { quantity: v });
                        }}
                      />
                      <span className="w-10 shrink-0 text-sm text-ink-500">{m?.unit || ""}</span>
                      <button
                        type="button"
                        className="icon-btn hover:!text-red-600"
                        title="Remove line"
                        onClick={() => removeLine(line.key)}
                        disabled={submitting}
                      >
                        <MdDeleteOutline size={18} />
                      </button>
                    </div>
                  </div>
                  {errors[`line-${line.key}`] && <p className="error-text">{errors[`line-${line.key}`]}</p>}
                  {overStock && (
                    <p className="mt-1 flex items-center gap-1 text-xs font-medium text-red-600">
                      <MdWarningAmber /> Only {formatQty(m.stock)} {m.unit} in stock — the server will refuse this.
                    </p>
                  )}
                  {overFree && (
                    <p className="mt-1 flex items-center gap-1 text-xs font-medium text-orange-700">
                      <MdWarningAmber /> {formatQty(pendingByMaterial[m.id])} {m.unit} is already waiting in other requests; approval may fail.
                    </p>
                  )}
                </div>
              );
            })}
            {errors.lines && <p className="error-text">{errors.lines}</p>}
            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={() => setLines((ls) => [...ls, newLine()])}
              disabled={submitting || lines.length >= materials.length}
            >
              <MdAdd size={16} /> Add material
            </button>
          </div>
        </div>

        {/* 3. Handover details */}
        <div className="card">
          <div className="card-header">
            <div className="flex items-center gap-3">
              <span className="step-badge">3</span>
              <h2 className="card-title">Handover details</h2>
            </div>
            <span className="text-xs text-ink-500">All optional</span>
          </div>
          <div className="card-body space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="iss-to" className="label">Issued to</label>
                <input id="iss-to" className="input" value={issuedToName} onChange={(e) => setIssuedToName(e.target.value)} placeholder="Person collecting it" disabled={submitting} />
              </div>
              <div>
                <label htmlFor="iss-dept" className="label">Department</label>
                <input id="iss-dept" className="input" value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="e.g. Civil" disabled={submitting} />
              </div>
            </div>
            <div>
              <label htmlFor="iss-remarks" className="label">Remarks</label>
              <textarea id="iss-remarks" className="input" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Any note for the approver" disabled={submitting} />
            </div>

            <div>
              <span className="label">Handover video</span>
              <CameraCapture
                open={cameraOpen}
                mode="video"
                maxBytes={MAX_VIDEO_BYTES}
                maxSeconds={60}
                onCapture={(f) => {
                  setCameraOpen(false);
                  processVideo(f);
                }}
                onClose={() => setCameraOpen(false)}
              />
              <input
                ref={videoFallbackRef}
                type="file"
                accept="video/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  processVideo(f);
                }}
              />
              {videoCompressing ? (
                <div className="rounded-lg border border-brand-300 bg-brand-50 p-3 text-sm">
                  <div className="flex justify-between font-medium text-ink-700">
                    <span>Compressing video…</span>
                    <span className="tabular-nums">{videoProgress}%</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-200">
                    <div className="h-full bg-brand-500 transition-[width]" style={{ width: `${videoProgress}%` }} />
                  </div>
                  <button type="button" className="btn-ghost btn-sm mt-2" onClick={removeVideo}>Cancel</button>
                </div>
              ) : videoFile ? (
                <div className="flex flex-col gap-3 rounded-lg border border-green-300 bg-green-50 p-3 sm:flex-row sm:items-center">
                  {videoPreview && (
                    <video src={videoPreview} controls playsInline className="h-36 w-full rounded-lg bg-ink-950 object-cover sm:h-20 sm:w-28" />
                  )}
                  <div className="flex-1 text-sm">
                    <div className="font-medium text-green-700">Video ready</div>
                    <div className="text-xs text-ink-500">{formatSize(videoFile.size)}</div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" className="btn-outline btn-sm" onClick={openCamera} disabled={submitting}>Retake</button>
                    <button type="button" className="btn-outline btn-sm !border-red-300 !text-red-600" onClick={removeVideo} disabled={submitting}>Remove</button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openCamera}
                  disabled={submitting}
                  className="flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed border-ink-300 bg-ink-50 px-4 py-4 text-center transition hover:border-brand-400 hover:bg-brand-50"
                >
                  <MdVideocam className="mb-1 h-7 w-7 text-ink-400" />
                  <span className="text-sm font-medium text-brand-700">Tap to record video</span>
                  <span className="mt-0.5 text-xs text-ink-500">Optional · up to 60 seconds</span>
                </button>
              )}
              {errors.video && <p className="error-text">{errors.video}</p>}
            </div>
          </div>
        </div>

        {formError && <ErrorBox>{formError}</ErrorBox>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Link to={REQUESTS_PATH} className="btn-outline">Cancel</Link>
          <button type="submit" className="btn-primary btn-lg" disabled={submitting || videoCompressing}>
            {submitting ? "Submitting…" : "Submit for approval"}
          </button>
        </div>
      </form>
    </div>
  );
};

export default IssueToEquipment;
