import React, { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Droplet, Image as ImageIcon, Loader2, RotateCcw, Send, Trash2 } from "lucide-react";
import Api from "../../../../auth/Api";
import CameraCapture, { canUseLiveCamera } from "../../../../components/camera/CameraCapture";
import { apiErrorText } from "../../../../utils/warehouse";
import { useUser } from "../../../../Context/UserContext";

// Backend endpoint that saves one oil entry (JSON body, see buildPayload)
const SAVE_ENDPOINT = "/store-keeper/oil-track";
const UPLOAD_ENDPOINT = "/common/uploadFile";

// Dummy vendor list until the oil vendor API is ready
const DUMMY_VENDORS = [
  "Indian Oil Petrol Pump",
  "Bharat Petroleum Fuel Station",
  "HP Petrol Pump",
  "Shell Fuel Point",
  "Nayara Energy Outlet",
  "Reliance Jio-bp Station",
];

const emptyForm = (issuedBy = "") => ({
  vehicleNumber: "",
  vendorName: "",
  quantity: "",
  issuedBy,
});

const validate = (form, photo) => {
  const errors = {};
  if (!form.vehicleNumber.trim()) errors.vehicleNumber = "Enter the vehicle number";
  if (!form.vendorName.trim()) errors.vendorName = "Enter the vendor name";
  const qty = parseFloat(form.quantity);
  if (!form.quantity || !Number.isFinite(qty) || qty <= 0) errors.quantity = "Enter a quantity greater than 0";
  if (!form.issuedBy.trim()) errors.issuedBy = "Enter who issued the oil";
  if (!photo) errors.photo = "Take or choose a proof photo";
  return errors;
};

const FieldError = ({ text }) => (text ? <p className="mt-1 text-xs font-medium text-red-600">{text}</p> : null);

const OilTrack = () => {
  const { user } = useUser();
  const defaultIssuer = user?.name || "";

  const [form, setForm] = useState(() => emptyForm(defaultIssuer));
  const [errors, setErrors] = useState({});
  // Vendor names are suggestions; any name can still be typed
  const vendors = DUMMY_VENDORS;
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const photoFallbackRef = useRef(null);
  const galleryInputRef = useRef(null);

  // Fill "Issued by" with the logged-in user once it is known
  useEffect(() => {
    if (defaultIssuer) setForm((f) => (f.issuedBy ? f : { ...f, issuedBy: defaultIssuer }));
  }, [defaultIssuer]);


  useEffect(() => {
    if (!photo) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const setField = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setSaved(false);
  };

  const acceptPhoto = (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrors((e) => ({ ...e, photo: "Please choose an image file" }));
      return;
    }
    setPhoto(file);
    setErrors((e) => ({ ...e, photo: undefined }));
    setSaved(false);
  };

  // Live in-page camera; on non-HTTPS sites fall back to the phone's camera app
  const openCamera = () => {
    if (canUseLiveCamera()) setCameraOpen(true);
    else photoFallbackRef.current?.click();
  };

  const openGallery = () => galleryInputRef.current?.click();

  const resetForm = () => {
    setForm(emptyForm(defaultIssuer));
    setPhoto(null);
    setErrors({});
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const found = validate(form, photo);
    setErrors(found);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      const uploadForm = new FormData();
      uploadForm.append("file", photo);
      const uploadRes = await Api.post(UPLOAD_ENDPOINT, uploadForm, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const proofImage = uploadRes?.data?.data?.fileUrl;
      if (!proofImage) throw new Error("Photo upload failed. Please try again.");

      await Api.post(SAVE_ENDPOINT, {
        vehicleNumber: form.vehicleNumber.trim().toUpperCase(),
        vendorName: form.vendorName.trim(),
        quantity: parseFloat(form.quantity),
        issuedBy: form.issuedBy.trim(),
        proof_image: proofImage,
      });

      resetForm();
      setSaved(true);
    } catch (err) {
      console.error("Oil track submit failed:", err);
      alert(apiErrorText(err, "Could not save the oil entry"));
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = (field) => `input ${errors[field] ? "!border-red-400 focus:!ring-red-300" : ""}`;

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="card flex items-center gap-3 p-4 sm:p-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-ink-950">
            <Droplet className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-ink-950">Oil Track</h2>
            <p className="text-sm text-ink-600">Record oil issued to a vehicle, with a proof photo.</p>
          </div>
        </div>

        {saved && (
          <div className="flex items-center gap-2 rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm font-medium text-green-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> Oil entry saved.
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="card">
          <div className="card-body grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="oil-vehicle">
                Vehicle number <span className="text-red-500">*</span>
              </label>
              <input
                id="oil-vehicle"
                type="text"
                className={`${inputClass("vehicleNumber")} uppercase`}
                value={form.vehicleNumber}
                onChange={(e) => setField("vehicleNumber", e.target.value)}
                placeholder="e.g. MP07AB1234"
                maxLength={20}
                autoComplete="off"
              />
              <FieldError text={errors.vehicleNumber} />
            </div>

            <div>
              <label className="label" htmlFor="oil-vendor">
                Vendor name <span className="text-red-500">*</span>
              </label>
              <input
                id="oil-vendor"
                type="text"
                list="oil-vendor-list"
                className={inputClass("vendorName")}
                value={form.vendorName}
                onChange={(e) => setField("vendorName", e.target.value)}
                placeholder="Search or type vendor name"
                autoComplete="off"
              />
              <datalist id="oil-vendor-list">
                {vendors.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <FieldError text={errors.vendorName} />
            </div>

            <div>
              <label className="label" htmlFor="oil-qty">
                Quantity (litres) <span className="text-red-500">*</span>
              </label>
              <input
                id="oil-qty"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                className={`${inputClass("quantity")} tabular-nums`}
                value={form.quantity}
                onChange={(e) => setField("quantity", e.target.value)}
                placeholder="0"
              />
              <FieldError text={errors.quantity} />
            </div>

            <div>
              <label className="label" htmlFor="oil-issuer">
                Issued by <span className="text-red-500">*</span>
              </label>
              <input
                id="oil-issuer"
                type="text"
                className={inputClass("issuedBy")}
                value={form.issuedBy}
                onChange={(e) => setField("issuedBy", e.target.value)}
                placeholder="Name of the person issuing"
              />
              <FieldError text={errors.issuedBy} />
            </div>

            <div className="sm:col-span-2">
              <label className="label">
                Proof photo <span className="text-red-500">*</span>
              </label>
              {!photo ? (
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { onClick: openCamera, Icon: Camera, title: "Take photo", hint: "Opens the camera" },
                    { onClick: openGallery, Icon: ImageIcon, title: "Choose from gallery", hint: "Pick a saved photo" },
                  ].map(({ onClick, Icon, title, hint }) => (
                    <button
                      key={title}
                      type="button"
                      onClick={onClick}
                      className={`flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed px-3 py-6 text-center transition ${
                        errors.photo
                          ? "border-red-400 bg-red-50 hover:bg-red-100"
                          : "border-ink-300 bg-ink-50 hover:border-brand-400 hover:bg-brand-50"
                      }`}
                    >
                      <Icon className={`mb-1 h-7 w-7 ${errors.photo ? "text-red-400" : "text-ink-400"}`} />
                      <span className="text-sm font-medium text-brand-700">{title}</span>
                      <span className="mt-0.5 text-xs text-ink-500">{hint}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-3 rounded-lg border border-green-300 bg-green-50 p-3 sm:flex-row sm:items-center">
                  {photoPreview && (
                    <img
                      src={photoPreview}
                      alt="Oil proof"
                      className="h-40 w-full rounded-lg border border-ink-200 object-cover sm:h-24 sm:w-24"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-sm font-medium text-green-700">
                      <CheckCircle2 className="h-4 w-4 shrink-0" /> Photo added
                    </p>
                    <p className="text-xs text-ink-500">{(photo.size / 1024).toFixed(1)} KB</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={openCamera} className="btn-outline flex-1 px-3 py-2 text-sm sm:flex-none">
                      <RotateCcw className="h-4 w-4" /> Retake
                    </button>
                    <button type="button" onClick={openGallery} className="btn-outline flex-1 px-3 py-2 text-sm sm:flex-none">
                      <ImageIcon className="h-4 w-4" /> Gallery
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhoto(null)}
                      className="btn-outline flex-1 border-red-300 px-3 py-2 text-sm text-red-600 hover:bg-red-50 sm:flex-none"
                    >
                      <Trash2 className="h-4 w-4" /> Remove
                    </button>
                  </div>
                </div>
              )}
              <FieldError text={errors.photo} />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-ink-200 px-4 py-3 sm:px-5">
            <button type="button" onClick={resetForm} disabled={submitting} className="btn-outline">
              Clear
            </button>
            <button type="submit" disabled={submitting} className="btn-primary sm:px-6">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {submitting ? "Saving…" : "Submit"}
            </button>
          </div>
        </form>

        <CameraCapture
          open={cameraOpen}
          mode="photo"
          onCapture={(file) => {
            setCameraOpen(false);
            acceptPhoto(file);
          }}
          onClose={() => setCameraOpen(false)}
        />
        <input
          ref={photoFallbackRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            acceptPhoto(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {/* No capture attribute, so the phone offers its gallery / files */}
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            acceptPhoto(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
};

export default OilTrack;
