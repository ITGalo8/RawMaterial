import React, { useCallback, useEffect, useState } from "react";
import { MdAdd, MdSearch } from "react-icons/md";
import { useUser } from "../../../../Context/UserContext";
import { formatDateTime } from "../../../Contractor/helpers";
import { ErrorBox, Spinner } from "../../../Contractor/shared";
import { USE_AREA_ADD_ROLES, createItemUseArea, fetchItemUseAreas } from "./itemUseAreaApi";

// Read: Admin, Purchase, Store, Production (enforced by the route). Add: Admin and Store only.
const ItemUseAreas = () => {
  const { user } = useUser();
  const canAdd = USE_AREA_ADD_ROLES.includes(user?.role);

  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [addError, setAddError] = useState("");
  const [notice, setNotice] = useState("");

  const loadAreas = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAreas(await fetchItemUseAreas());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAreas();
  }, [loadAreas]);

  // The server checks the name (empty, too long, already exists) and its message is shown
  const handleAdd = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setAddError("");
    setNotice("");
    try {
      const created = await createItemUseArea(name);
      setNotice(`Use area '${created?.name || name.trim()}' added successfully`);
      setName("");
      setSearch("");
      await loadAreas();
    } catch (err) {
      setAddError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const term = search.trim().toLowerCase();
  const visible = term ? areas.filter((a) => String(a.name ?? "").toLowerCase().includes(term)) : areas;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Item Use Area</h1>
          <p className="page-subtitle">{areas.length} use area{areas.length === 1 ? "" : "s"}</p>
        </div>
      </div>

      {canAdd && (
        <form onSubmit={handleAdd} noValidate className="card">
          <div className="card-body">
            <label htmlFor="use-area-name" className="label label-required">Use Area Name</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="use-area-name"
                className={`input flex-1 ${addError ? "input-error" : ""}`}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setAddError("");
                }}
                placeholder="e.g. Assembly"
                disabled={saving}
              />
              <button type="submit" className="btn-primary" disabled={saving}>
                <MdAdd size={18} /> {saving ? "Adding…" : "Add Use Area"}
              </button>
            </div>
            {addError && <p className="error-text">{addError}</p>}
          </div>
        </form>
      )}

      {notice && <div className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{notice}</div>}

      <div className="card">
        <div className="card-header">
          <div className="relative w-full sm:max-w-sm">
            <MdSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" size={18} />
            <input
              className="input pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search use area"
            />
          </div>
        </div>

        {error ? (
          <div className="card-body space-y-3">
            <ErrorBox>{error}</ErrorBox>
            <button type="button" className="btn-outline" onClick={loadAreas}>Retry</button>
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Name</th>
                  <th>Created by</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center"><Spinner /></td>
                  </tr>
                ) : visible.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-ink-500">
                      {term ? `No use areas match "${search.trim()}".` : "No use areas yet."}
                    </td>
                  </tr>
                ) : (
                  visible.map((area, i) => (
                    <tr key={area.id}>
                      <td className="tabular-nums text-ink-500">{i + 1}</td>
                      <td className="font-semibold">{area.name}</td>
                      <td>{area.created_by?.name || "—"}</td>
                      <td className="whitespace-nowrap">{formatDateTime(area.created_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default ItemUseAreas;
