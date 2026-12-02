import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MdAdd, MdClose, MdDelete, MdEdit, MdSearch } from "react-icons/md";
import { useUser } from "../../Context/UserContext";
import { useDebounce } from "../../hooks/UseDebounce";
import SearchableSelect from "../../components/dropdown/SearchableSelect";
import {
  createEquipment,
  deleteEquipment,
  getEquipment,
  listContractors,
  listEquipment,
  updateEquipment,
} from "./contractorApi";
import {
  CONTACT_RE,
  DELETE_ROLES,
  MANAGE_ROLES,
  PAGE_SIZES,
  formatDateTime,
  isTokenExpired,
} from "./helpers";
import { DeleteConfirmModal, ErrorBox, PaginationFooter, Spinner } from "./shared";

// Form state uses the API's own keys so create/update payloads need no mapping
const EMPTY_FORM = {
  contractor_id: "",
  name: "",
  equipment_number: "",
  rate: "",
  usage_location: "",
  used_by: "",
  local_in_charge: "",
  local_in_charge_contact: "",
  hq_in_charge: "",
  hq_in_charge_contact: "",
};
const REQUIRED_TEXT = ["name", "equipment_number"];
const OPTIONAL_TEXT = ["usage_location", "used_by", "local_in_charge", "hq_in_charge"];
const CONTACT_FIELDS = ["local_in_charge_contact", "hq_in_charge_contact"];

const formatRate = (n) =>
  n == null || Number.isNaN(Number(n))
    ? "—"
    : `₹${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const digits = (v) => String(v ?? "").replace(/\D/g, "");

const validate = (form) => {
  const e = {};
  if (!form.contractor_id) e.contractor_id = "Please select a contractor.";
  if (!form.name.trim()) e.name = "Equipment name is required.";
  if (!form.equipment_number.trim()) e.equipment_number = "Equipment number is required.";
  const rate = String(form.rate).trim();
  if (rate === "") e.rate = "Rate is required.";
  else if (Number.isNaN(Number(rate))) e.rate = "Rate must be a number.";
  else if (Number(rate) < 0) e.rate = "Rate cannot be negative.";
  CONTACT_FIELDS.forEach((k) => {
    const d = digits(form[k]);
    if (d && !CONTACT_RE.test(d)) e[k] = "Must be 10 digits without spaces.";
  });
  return e;
};

// Normalised value of each field as it would be sent to the API
const normalise = (form) => {
  const out = {
    contractor_id: form.contractor_id,
    name: form.name.trim(),
    equipment_number: form.equipment_number.trim(),
    rate: Number(String(form.rate).trim()),
  };
  OPTIONAL_TEXT.forEach((k) => (out[k] = String(form[k] ?? "").trim()));
  CONTACT_FIELDS.forEach((k) => (out[k] = digits(form[k])));
  return out;
};

const toForm = (eq) => {
  const f = { ...EMPTY_FORM };
  Object.keys(EMPTY_FORM).forEach((k) => (f[k] = eq[k] == null ? "" : String(eq[k])));
  return f;
};

const Field = ({ id, label, required, error, help, children }) => (
  <div>
    <label htmlFor={id} className={`label ${required ? "label-required" : ""}`}>
      {label}
    </label>
    {children}
    {error ? <p className="error-text">{error}</p> : help ? <p className="help-text">{help}</p> : null}
  </div>
);

const EquipmentFormModal = ({
  mode,
  equipmentId,
  defaultContractorId,
  contractorOptions,
  contractorsLoading,
  onClose,
  onSaved,
  onAuthExpired,
}) => {
  const isEdit = mode === "edit";
  const [form, setForm] = useState({ ...EMPTY_FORM, contractor_id: defaultContractorId || "" });
  const [original, setOriginal] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isEdit) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await getEquipment(equipmentId);
        if (cancelled) return;
        setOriginal(normalise(toForm(data)));
        setForm(toForm(data));
      } catch (err) {
        if (cancelled) return;
        if (isTokenExpired(err)) return onAuthExpired();
        setFormError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEdit, equipmentId, onAuthExpired]);

  const setValue = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
  };
  const bind = (key) => ({
    id: `eq-${key}`,
    value: form[key],
    onChange: (e) => setValue(key, e.target.value),
    disabled: saving,
    className: `input ${errors[key] ? "input-error" : ""}`,
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    const v = validate(form);
    setErrors(v);
    if (Object.keys(v).length) return;

    const next = normalise(form);
    setSaving(true);
    try {
      let saved;
      if (isEdit) {
        // Only changed fields; "" clears an optional field
        const changes = {};
        Object.keys(next).forEach((k) => {
          if (next[k] !== original?.[k]) changes[k] = next[k];
        });
        if (!Object.keys(changes).length) {
          onClose();
          return;
        }
        ({ data: saved } = await updateEquipment(equipmentId, changes));
      } else {
        // On create, leave out empty optional fields
        const payload = {};
        Object.entries(next).forEach(([k, val]) => {
          if (val !== "") payload[k] = val;
        });
        ({ data: saved } = await createEquipment(payload));
      }
      onSaved(saved, isEdit ? "Equipment updated successfully" : "Equipment created successfully");
    } catch (err) {
      if (isTokenExpired(err)) return onAuthExpired();
      if (err.status === 409) setErrors({ equipment_number: err.message });
      else if (err.status === 404 && /contractor/i.test(err.message)) setErrors({ contractor_id: err.message });
      else if (/rate/i.test(err.message) && err.status === 400) setErrors({ rate: err.message });
      else setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="card flex max-h-[92vh] w-full max-w-2xl flex-col">
        <div className="card-header">
          <h2 className="card-title">{isEdit ? "Edit Equipment" : "Add Equipment"}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <MdClose size={20} />
          </button>
        </div>

        {loading ? (
          <div className="card-body py-10">
            <Spinner />
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-col">
            <div className="card-body space-y-5 overflow-y-auto">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field id="eq-contractor" label="Contractor" required error={errors.contractor_id}>
                    <SearchableSelect
                      options={contractorOptions}
                      value={form.contractor_id}
                      onChange={(id) => setValue("contractor_id", id)}
                      loading={contractorsLoading}
                      disabled={saving}
                      invalid={!!errors.contractor_id}
                      placeholder="Select contractor"
                      searchPlaceholder="Search contractors…"
                    />
                  </Field>
                </div>
                <Field id="eq-name" label="Equipment name" required error={errors.name}>
                  <input {...bind("name")} placeholder="e.g. JCB Excavator" autoFocus />
                </Field>
                <Field
                  id="eq-equipment_number"
                  label="Equipment number"
                  required
                  error={errors.equipment_number}
                  help="Registration or serial number. Unique per contractor."
                >
                  <input {...bind("equipment_number")} placeholder="e.g. HR-55-AB-1234" />
                </Field>
                <Field id="eq-rate" label="Rate (₹)" required error={errors.rate}>
                  <input {...bind("rate")} inputMode="decimal" placeholder="e.g. 1850.75" />
                </Field>
                <Field id="eq-usage_location" label="Usage location" error={errors.usage_location}>
                  <input {...bind("usage_location")} placeholder="Site or warehouse" />
                </Field>
                <Field id="eq-used_by" label="Used by" error={errors.used_by}>
                  <input {...bind("used_by")} placeholder="Team using it" />
                </Field>
              </div>

              <div className="grid gap-4 border-t border-ink-200 pt-4 sm:grid-cols-2">
                <Field id="eq-local_in_charge" label="Local in-charge" error={errors.local_in_charge}>
                  <input {...bind("local_in_charge")} placeholder="Name" />
                </Field>
                <Field id="eq-local_in_charge_contact" label="Local in-charge contact" error={errors.local_in_charge_contact}>
                  <input {...bind("local_in_charge_contact")} inputMode="numeric" maxLength={14} placeholder="10-digit number" />
                </Field>
                <Field id="eq-hq_in_charge" label="HQ in-charge" error={errors.hq_in_charge}>
                  <input {...bind("hq_in_charge")} placeholder="Name" />
                </Field>
                <Field id="eq-hq_in_charge_contact" label="HQ in-charge contact" error={errors.hq_in_charge_contact}>
                  <input {...bind("hq_in_charge_contact")} inputMode="numeric" maxLength={14} placeholder="10-digit number" />
                </Field>
              </div>

              {formError && <ErrorBox>{formError}</ErrorBox>}
            </div>

            <div className="card-footer sm:justify-end">
              <button type="button" className="btn-outline" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? "Saving..." : isEdit ? "Save Changes" : "Add Equipment"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

const PersonCell = ({ name, contact }) =>
  name || contact ? (
    <>
      <div>{name || "—"}</div>
      {contact && <div className="text-xs text-ink-500 tabular-nums">{contact}</div>}
    </>
  ) : (
    <span className="text-ink-400">—</span>
  );

const Equipment = () => {
  const { user, logout } = useUser();
  const canManage = MANAGE_ROLES.includes(user?.role);
  const canDelete = DELETE_ROLES.includes(user?.role);
  const showActions = canManage || canDelete;

  // ?contractor_id= lets the Contractors page link straight to one contractor's equipment
  const [searchParams, setSearchParams] = useSearchParams();
  const contractorFilter = searchParams.get("contractor_id") || "";

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 400);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [contractors, setContractors] = useState([]);
  const [contractorsLoading, setContractorsLoading] = useState(true);

  const [formState, setFormState] = useState(null); // { mode: "create" | "edit", id? }
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const handleAuthExpired = useCallback(() => logout(), [logout]);

  // Contractor dropdown is fed by GET /contractor/show?limit=100
  useEffect(() => {
    listContractors({ limit: 100 })
      .then((body) => setContractors(body.data || []))
      .catch((err) => {
        if (isTokenExpired(err)) handleAuthExpired();
      })
      .finally(() => setContractorsLoading(false));
  }, [handleAuthExpired]);

  const contractorOptions = useMemo(
    () => contractors.map((c) => ({ id: c.id, name: c.name, hint: c.contact })),
    [contractors]
  );
  const filterOptions = useMemo(
    () => [{ id: "", name: "All contractors" }, ...contractorOptions],
    [contractorOptions]
  );

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, contractorFilter]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    listEquipment({ page, limit, search: debouncedSearch, contractor_id: contractorFilter })
      .then((body) => {
        if (cancelled) return;
        setRows(body.data || []);
        setPagination(body.pagination || { total: 0, page, limit, totalPages: 0 });
      })
      .catch((err) => {
        if (cancelled) return;
        if (isTokenExpired(err)) return handleAuthExpired();
        setError(err.message);
        setRows([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, limit, debouncedSearch, contractorFilter, reloadKey, handleAuthExpired]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(t);
  }, [notice]);

  const setContractorFilter = (id) => {
    const next = new URLSearchParams(searchParams);
    if (id) next.set("contractor_id", id);
    else next.delete("contractor_id");
    setSearchParams(next, { replace: true });
  };

  const handleSaved = (saved, message) => {
    const isEdit = formState?.mode === "edit";
    setFormState(null);
    setNotice(message);
    const fitsFilter = !contractorFilter || String(saved.contractor_id) === String(contractorFilter);
    if (isEdit) {
      // Patch from the response; drop it if it was reassigned out of the filtered contractor
      if (fitsFilter) setRows((rs) => rs.map((r) => (r.id === saved.id ? saved : r)));
      else setReloadKey((k) => k + 1);
    } else if (page === 1 && !debouncedSearch && fitsFilter) {
      setRows((rs) => [saved, ...rs].slice(0, limit));
      setPagination((p) => {
        const total = p.total + 1;
        return { ...p, total, totalPages: Math.ceil(total / p.limit) };
      });
    } else {
      setReloadKey((k) => k + 1);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError("");
    try {
      const body = await deleteEquipment(toDelete.id);
      setNotice(body.message || "Equipment deleted successfully");
      setToDelete(null);
      if (rows.length === 1 && page > 1) setPage((p) => p - 1);
      else setReloadKey((k) => k + 1);
    } catch (err) {
      if (isTokenExpired(err)) return handleAuthExpired();
      setDeleteError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const { total, totalPages } = pagination;
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const colCount = showActions ? 8 : 7;
  const filteredContractor = contractors.find((c) => String(c.id) === String(contractorFilter));

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Equipment</h1>
          <p className="page-subtitle">
            {total} item{total === 1 ? "" : "s"}
            {filteredContractor ? ` for ${filteredContractor.name}` : ""}
          </p>
        </div>
        {canManage && (
          <button type="button" className="btn-primary" onClick={() => setFormState({ mode: "create" })}>
            <MdAdd size={18} /> Add Equipment
          </button>
        )}
      </div>

      {notice && <div className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{notice}</div>}

      <div className="card">
        <div className="card-header">
          <div className="flex w-full flex-col gap-3 sm:flex-row">
            <div className="relative w-full sm:max-w-sm">
              <MdSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" size={18} />
              <input
                className="input pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, number, location, people"
              />
            </div>
            <div className="w-full sm:max-w-xs">
              <SearchableSelect
                options={filterOptions}
                value={contractorFilter}
                onChange={setContractorFilter}
                loading={contractorsLoading}
                placeholder="All contractors"
                searchPlaceholder="Search contractors…"
              />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 text-sm text-ink-600">
            <span>Rows</span>
            <select
              className="input w-20 py-1.5"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
        </div>

        {error ? (
          <div className="card-body">
            <ErrorBox>{error}</ErrorBox>
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Equipment</th>
                  <th>Contractor</th>
                  <th className="num">Rate</th>
                  <th>Location / Used by</th>
                  <th>Local In-charge</th>
                  <th>HQ In-charge</th>
                  {showActions && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={colCount} className="py-10 text-center">
                      <Spinner />
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={colCount} className="py-10 text-center text-ink-500">
                      {debouncedSearch || contractorFilter ? "No equipment matches these filters." : "No equipment yet."}
                    </td>
                  </tr>
                ) : (
                  rows.map((eq, i) => (
                    <tr key={eq.id}>
                      <td className="text-ink-500 tabular-nums">{from + i}</td>
                      <td>
                        <div className="font-semibold">{eq.name}</div>
                        <div className="text-xs text-ink-500">{eq.equipment_number}</div>
                      </td>
                      <td>
                        <PersonCell name={eq.contractorName} contact={eq.contractorContact} />
                      </td>
                      <td className="num font-semibold">{formatRate(eq.rate)}</td>
                      <td>
                        {eq.usage_location || eq.used_by ? (
                          <>
                            <div>{eq.usage_location || "—"}</div>
                            {eq.used_by && <div className="text-xs text-ink-500">{eq.used_by}</div>}
                          </>
                        ) : (
                          <span className="text-ink-400">—</span>
                        )}
                      </td>
                      <td>
                        <PersonCell name={eq.local_in_charge} contact={eq.local_in_charge_contact} />
                      </td>
                      <td>
                        <PersonCell name={eq.hq_in_charge} contact={eq.hq_in_charge_contact} />
                      </td>
                      {showActions && (
                        <td className="text-right whitespace-nowrap">
                          {canManage && (
                            <button
                              type="button"
                              className="icon-btn"
                              title={`Edit · last updated ${formatDateTime(eq.updated_at)}${eq.updatedByName ? ` by ${eq.updatedByName}` : ""}`}
                              onClick={() => setFormState({ mode: "edit", id: eq.id })}
                            >
                              <MdEdit size={18} />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              className="icon-btn hover:!text-red-600"
                              title="Delete"
                              onClick={() => {
                                setDeleteError("");
                                setToDelete(eq);
                              }}
                            >
                              <MdDelete size={18} />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        <PaginationFooter
          page={page}
          limit={limit}
          total={total}
          totalPages={totalPages}
          loading={loading}
          onPageChange={setPage}
        />
      </div>

      {formState && (
        <EquipmentFormModal
          mode={formState.mode}
          equipmentId={formState.id}
          defaultContractorId={contractorFilter}
          contractorOptions={contractorOptions}
          contractorsLoading={contractorsLoading}
          onClose={() => setFormState(null)}
          onSaved={handleSaved}
          onAuthExpired={handleAuthExpired}
        />
      )}

      {toDelete && (
        <DeleteConfirmModal
          title="Delete equipment?"
          name={`${toDelete.name} (${toDelete.equipment_number})`}
          deleting={deleting}
          error={deleteError}
          onCancel={() => setToDelete(null)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
};

export default Equipment;
