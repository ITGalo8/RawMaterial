import React, { useCallback, useEffect, useState } from "react";
import SearchableSelect from "../../../../components/dropdown/SearchableSelect";
import { USE_AREA_ADD_ROLES, createItemUseArea, fetchItemUseAreas } from "./itemUseAreaApi";

// Optional "Item use area" dropdown. `value` is the use area's name, because the issue API takes the name, not the id.
const ItemUseAreaField = ({ value, onChange, disabled = false }) => {
  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);
  const [addError, setAddError] = useState("");

  const canAdd = USE_AREA_ADD_ROLES.includes(localStorage.getItem("roleName"));

  const loadAreas = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      setAreas(await fetchItemUseAreas());
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAreas();
  }, [loadAreas]);

  const closeAdd = () => {
    setAdding(false);
    setNewName("");
    setAddError("");
  };

  // The server checks the name (empty, too long, already exists) and its message is shown
  const handleAdd = async () => {
    if (saving) return;
    setSaving(true);
    setAddError("");
    try {
      const created = await createItemUseArea(newName);
      onChange(created?.name || newName.trim());
      closeAdd();
      await loadAreas();
    } catch (err) {
      setAddError(err.message);
    } finally {
      setSaving(false);
    }
  };

  // This field sits inside the issue form: Enter must add the use area, not submit the form
  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAdd();
    } else if (e.key === "Escape") {
      closeAdd();
    }
  };

  const options = areas.map(({ name }) => ({ id: name, name }));
  // Keep the chosen name visible while the list reloads, or if the reload fails
  if (value && !options.some((option) => option.id === value)) options.unshift({ id: value, name: value });

  return (
    <div className="mb-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="font-medium text-ink-700">Item use area</span>
        <div className="flex items-center gap-3 text-sm font-semibold">
          {value && (
            <button
              type="button"
              onClick={() => onChange("")}
              disabled={disabled}
              className="text-ink-600 hover:text-ink-950"
            >
              Clear
            </button>
          )}
          {canAdd && !adding && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              disabled={disabled}
              className="text-brand-700 hover:text-ink-950"
            >
              + Add use area
            </button>
          )}
        </div>
      </div>

      <SearchableSelect
        options={options}
        value={value}
        onChange={onChange}
        loading={loading}
        disabled={disabled}
        placeholder="Select item use area"
        searchPlaceholder="Search use area…"
      />

      {loadError && (
        <p className="mt-1 text-sm text-red-500">
          {loadError}{" "}
          <button type="button" onClick={loadAreas} className="font-semibold underline">
            Retry
          </button>
        </p>
      )}

      {adding && (
        <div className="mt-3 rounded-lg border border-ink-300 bg-brand-50 p-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              autoFocus
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setAddError("");
              }}
              onKeyDown={handleKeyDown}
              disabled={saving}
              aria-label="New use area name"
              placeholder="Use area name, e.g. Assembly"
              className={`input flex-1 ${addError ? "!border-red-500" : ""}`}
            />
            <div className="flex gap-2">
              <button type="button" onClick={handleAdd} disabled={saving} className="btn-primary flex-1 sm:flex-none">
                {saving ? "Adding…" : "Add"}
              </button>
              <button type="button" onClick={closeAdd} disabled={saving} className="btn-outline flex-1 sm:flex-none">
                Cancel
              </button>
            </div>
          </div>
          {addError && <p className="mt-1 text-sm text-red-500">{addError}</p>}
        </div>
      )}
    </div>
  );
};

export default ItemUseAreaField;
