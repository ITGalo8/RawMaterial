import React, { useEffect, useRef, useState } from 'react'
import Api from '../../auth/Api'
import { useDraftState } from './useDraftState'
import ClearDraftButton from './ClearDraftButton'
import MultiSelect from '../../components/dropdown/MultiSelect'
import SearchableSelect from '../../components/dropdown/SearchableSelect'
import AddRawMaterialButton from './AddRawMaterialButton'
import { errorText, fetchAllMegaProjects, fetchItemList, fetchTableConfigurations, toText } from './megaProjectApi'

// Per-item fields, in the order they are shown and sent
const ITEM_FIELDS = [
  ['sectinal_details', 'Sectinal Details', 'text'],
  ['grade_of_steel', 'Grade of Steel', 'text'],
  ['material', 'Material', 'text'],
  ['material_thikness', 'Material Thickness', 'text'],
  ['length', 'Length', 'number'],
  ['unit_weight', 'Unit Weight', 'number'],
  ['component_weight', 'Component Weight', 'number'],
  ['total_weight', 'Total Weight', 'number'],
  ['total_weight_with_gal', 'Total Weight with GAL', 'number'],
  ['total_quantity', 'Total Quantity', 'number'],
  ['total_weight_of_table', 'Total Weight of Table', 'number'],
]

const emptyRow = () => ({
  quantity: '',
  item_type: '',
  ...Object.fromEntries(ITEM_FIELDS.map(([name]) => [name, ''])),
})

// Empty values are left out of the request (undefined), so the API reports them as missing
const toNumber = (value) => (String(value ?? '').trim() === '' ? undefined : Number(value))

// One item in the API format: quantity as a number, other values as strings,
// empty fields left out.
const toPayloadItem = (itemId, row) => {
  const out = { item_Id: itemId, quantity: toNumber(row.quantity) }
  ITEM_FIELDS.forEach(([name]) => {
    const value = String(row[name] ?? '').trim()
    if (value !== '') out[name] = value
  })
  out.item_type = String(row.item_type ?? '').trim() || undefined
  return out
}

const MegaProjectStructure = () => {
  const [items, setItems] = useState([])
  const [selectedItemIds, setSelectedItemIds] = useDraftState('mega-project-structure:items', [])
  const [rows, setRows] = useDraftState('mega-project-structure:rows', {}) // itemId -> field values
  const [megaProjects, setMegaProjects] = useState([])
  const [selectedMegaProjectId, setSelectedMegaProjectId] = useDraftState('mega-project-structure:project', '')
  const [tableConfigName, setTableConfigName] = useDraftState('mega-project-structure:table-config', '')
  const [tableConfigQuantity, setTableConfigQuantity] = useDraftState(
    'mega-project-structure:table-config-quantity',
    ''
  )
  const [tableConfigs, setTableConfigs] = useState([])
  const [loadingTableConfigs, setLoadingTableConfigs] = useState(true)
  const [tableConfigError, setTableConfigError] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadingMegaProjects, setLoadingMegaProjects] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [megaProjectError, setMegaProjectError] = useState('')
  const [message, setMessage] = useState('')

  // The draft as it was when the page opened, to check it against the loaded lists
  const draftRef = useRef({
    projectId: selectedMegaProjectId,
    configName: tableConfigName,
    itemIds: selectedItemIds,
  })

  // Every issue shows in an alert, and stays on the page after it is closed
  const showError = (text) => {
    setError(text)
    if (text) window.alert(text)
  }

  const handleItemsChange = (selectedValues) => {
    // Keep values already typed for items that stay selected
    setRows((current) =>
      Object.fromEntries(selectedValues.map((id) => [id, current[id] || emptyRow()]))
    )
    setSelectedItemIds(selectedValues)
  }

  const handleRowChange = (itemId, name, value) => {
    setRows((current) => ({
      ...current,
      [itemId]: { ...(current[itemId] || emptyRow()), [name]: value },
    }))
  }

  // Refresh the list and select the new item so its details can be filled in
  const handleRawMaterialAdded = (itemList, newItem) => {
    setItems(itemList)
    if (!newItem) return
    setSelectedItemIds((current) =>
      current.includes(newItem.id) ? current : [...current, newItem.id]
    )
    setRows((current) => ({ ...current, [newItem.id]: current[newItem.id] || emptyRow() }))
  }

  const hasDraft =
    Boolean(selectedMegaProjectId) ||
    Boolean(tableConfigName) ||
    Boolean(tableConfigQuantity) ||
    selectedItemIds.length > 0

  const clearDraft = () => {
    setSelectedMegaProjectId('')
    setTableConfigName('')
    setTableConfigQuantity('')
    setSelectedItemIds([])
    setRows({})
    setError('')
    setMessage('')
  }

  // Enter in a field must not send an unfinished form (the Add Raw Material popup is not part of this form)
  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && event.target.tagName === 'INPUT' && event.currentTarget.contains(event.target)) {
      event.preventDefault()
    }
  }

  // Scrolling the page over a focused number field must not change its value
  const handleWheel = (event) => {
    if (event.target.type === 'number') event.target.blur()
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')

    // No checks here: the API validates, and its message is shown in an alert
    setSubmitting(true)
    try {
      const payload = {
        mega_project_id: selectedMegaProjectId || undefined,
        table_config_name: tableConfigName || undefined,
        table_config_quantity: toNumber(tableConfigQuantity),
        items: selectedItemIds.map((itemId) => toPayloadItem(itemId, rows[itemId] || emptyRow())),
      }
      const response = await Api.post('/v2/mega-project/structure-item/create', payload)
      setMessage(toText(response.data?.message) || 'Mega project structure added successfully')
      // Clear the form for the next entry
      setSelectedMegaProjectId('')
      setTableConfigName('')
      setTableConfigQuantity('')
      setSelectedItemIds([])
      setRows({})
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (requestError) {
      showError(errorText(requestError, 'Failed to add mega project structure'))
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    let active = true
    const draft = draftRef.current
    const removed = [] // parts of the draft that no longer exist
    // An empty list says nothing about what was deleted
    const isGone = (list, id) => list.length > 0 && !list.some((option) => String(option.id) === String(id))

    // A deleted option looks empty in its dropdown but would still be sent: take it out of the draft
    const showItems = (list) => {
      setItems(list)
      const goneIds = draft.itemIds.filter((id) => isGone(list, id))
      if (!goneIds.length) return
      setSelectedItemIds((current) => current.filter((id) => !goneIds.includes(id)))
      removed.push(`${goneIds.length} item(s)`)
    }
    const showMegaProjects = (list) => {
      setMegaProjects(list)
      if (!draft.projectId || !isGone(list, draft.projectId)) return
      setSelectedMegaProjectId('')
      removed.push('the mega project')
    }
    const showTableConfigs = (list) => {
      setTableConfigs(list)
      if (!draft.configName || !isGone(list, draft.configName)) return
      setTableConfigName('')
      setTableConfigQuantity('')
      removed.push('the table configuration')
    }

    // Loads one list; resolves to its error text, or '' when it loaded
    const load = (request, setList, setListError, setListLoading, label) =>
      request()
        .then((list) => {
          setList(list)
          return ''
        })
        .catch((requestError) => {
          const text = errorText(requestError, 'Please try again')
          setListError(text)
          return `${label} could not be loaded: ${text}`
        })
        .finally(() => setListLoading(false))

    Promise.all([
      load(fetchItemList, showItems, setError, setLoading, 'Items'),
      load(fetchAllMegaProjects, showMegaProjects, setMegaProjectError, setLoadingMegaProjects, 'Mega projects'),
      load(fetchTableConfigurations, showTableConfigs, setTableConfigError, setLoadingTableConfigs, 'Table configurations'),
    ]).then((texts) => {
      // One alert for all of them
      const failed = texts.filter(Boolean)
      if (removed.length) {
        failed.push(`Removed from your saved draft because it no longer exists: ${removed.join(', ')}. Please select again.`)
      }
      if (active && failed.length) window.alert(failed.join('\n'))
    })

    return () => {
      active = false
    }
  }, [setSelectedItemIds, setSelectedMegaProjectId, setTableConfigName, setTableConfigQuantity])

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <form noValidate onSubmit={handleSubmit} onKeyDown={handleKeyDown} onWheel={handleWheel} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {hasDraft && (
          <div className="flex justify-end md:col-span-2">
            <ClearDraftButton hasDraft={hasDraft} onClear={clearDraft} disabled={submitting} />
          </div>
        )}
        <div>
          <label className="block text-sm font-medium text-ink-700 mb-1">
            Mega Project <span className="text-red-600">*</span>
          </label>
          <SearchableSelect
            options={megaProjects}
            value={selectedMegaProjectId}
            onChange={setSelectedMegaProjectId}
            loading={loadingMegaProjects}
            disabled={loadingMegaProjects}
            invalid={Boolean(megaProjectError)}
            placeholder="Select mega project"
            searchPlaceholder="Search mega projects..."
          />
          {megaProjectError && (
            <p role="alert" className="mt-1 text-sm text-red-600">
              {megaProjectError}
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-700 mb-1">
            Table Config Name <span className="text-red-600">*</span>
          </label>
          <SearchableSelect
            options={tableConfigs}
            value={tableConfigName}
            onChange={setTableConfigName}
            loading={loadingTableConfigs}
            disabled={loadingTableConfigs}
            invalid={Boolean(tableConfigError)}
            placeholder="Select table configuration"
            searchPlaceholder="Search table configurations..."
          />
          {tableConfigError && (
            <p role="alert" className="mt-1 text-sm text-red-600">
              {tableConfigError}
            </p>
          )}
        </div>

        {tableConfigName && (
          <div>
            <label htmlFor="table_config_quantity" className="block text-sm font-medium text-ink-700 mb-1">
              Table Config Quantity <span className="text-red-600">*</span>
              <span className="ml-1 font-normal text-ink-500">({tableConfigName})</span>
            </label>
            <input
              id="table_config_quantity"
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              placeholder="Enter quantity"
              value={tableConfigQuantity}
              onChange={(event) => setTableConfigQuantity(event.target.value)}
              className="input w-full"
              disabled={submitting}
            />
          </div>
        )}

        <div className="md:col-span-2">
          <MultiSelect
            lists={items}
            selectedValues={selectedItemIds}
            setSelectedValues={handleItemsChange}
            showSelectedPills={false}
            label="Items *"
            placeholder="Select items"
            searchPlaceholder="Search items..."
            loadingText={loading ? 'Loading items...' : 'No items available'}
          />
          <AddRawMaterialButton
            onAdded={handleRawMaterialAdded}
            onError={showError}
            disabled={submitting}
          />
        </div>

        {selectedItemIds.map((itemId, index) => {
          const item = items.find((option) => option.id === itemId)
          const row = rows[itemId] || emptyRow()
          const fieldId = (name) => `${name}-${itemId}`
          return (
            <fieldset
              key={itemId}
              className="md:col-span-2 rounded-xl border border-ink-200 bg-white p-4"
            >
              <legend className="px-1 text-sm font-semibold text-ink-900">
                {index + 1}. {item?.name || itemId}
              </legend>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label htmlFor={fieldId('quantity')} className="block text-xs font-medium text-ink-700 mb-1">
                    Quantity <span className="text-red-600">*</span>
                  </label>
                  <input
                    id={fieldId('quantity')}
                    type="number"
                    value={row.quantity}
                    onChange={(event) => handleRowChange(itemId, 'quantity', event.target.value)}
                    className="input w-full"
                    min="0"
                    step="any"
                  />
                </div>

                <div>
                  <label htmlFor={fieldId('item_type')} className="block text-xs font-medium text-ink-700 mb-1">
                    Item Type <span className="text-red-600">*</span>
                  </label>
                  <input
                    id={fieldId('item_type')}
                    type="text"
                    value={row.item_type}
                    onChange={(event) => handleRowChange(itemId, 'item_type', event.target.value)}
                    className="input w-full"
                    placeholder="e.g. mechanical"
                  />
                </div>

                {ITEM_FIELDS.map(([name, label, type]) => (
                  <div key={name}>
                    <label htmlFor={fieldId(name)} className="block text-xs font-medium text-ink-700 mb-1">
                      {label}
                    </label>
                    <input
                      id={fieldId(name)}
                      type={type}
                      value={row[name]}
                      onChange={(event) => handleRowChange(itemId, name, event.target.value)}
                      className="input w-full"
                      min={type === 'number' ? '0' : undefined}
                      step={type === 'number' ? 'any' : undefined}
                    />
                  </div>
                ))}
              </div>
            </fieldset>
          )
        })}

        {error && (
          <p role="alert" className="whitespace-pre-line text-sm text-red-600 md:col-span-2">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm text-green-700 md:col-span-2">
            {message}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 md:col-span-2">
          <button
            type="submit"
            disabled={submitting || loading || loadingMegaProjects}
            className={`rounded-lg px-6 py-2 font-medium ${
              submitting || loading || loadingMegaProjects
                ? 'cursor-not-allowed bg-ink-400'
                : 'bg-brand-400 text-dark hover:bg-brand-500'
            }`}
          >
            {submitting ? 'Adding...' : 'Add Mega Project Structure'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default MegaProjectStructure
