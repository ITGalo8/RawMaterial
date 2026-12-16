import React, { useEffect, useMemo, useState } from 'react'
import { HiX, HiCube, HiCollection, HiPuzzle } from 'react-icons/hi'

const show = (value) => (value === null || value === undefined || value === '' ? '—' : value)

const formatDate = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n.toLocaleString('en-IN') : show(value)
}

// Column definitions: [key, label, options]
// options.render(row, ctx) for custom cells, options.align 'right' for numbers
const STRUCTURE_COLUMNS = [
  ['item', 'Item', { render: (r, ctx) => ctx.itemName(r.item_Id), wide: true }],
  ['sectinal_details', 'Sectinal Details'],
  ['item_type', 'Type', { render: (r) => <TypeBadge value={r.item_type} /> }],
  ['grade_of_steel', 'Grade of Steel'],
  ['material', 'Material'],
  ['material_thikness', 'Thickness'],
  ['length', 'Length', { align: 'right' }],
  ['quantity', 'Qty', { align: 'right', render: (r) => num(r.quantity) }],
  ['unit_weight', 'Unit Wt', { align: 'right' }],
  ['component_weight', 'Comp. Wt', { align: 'right' }],
  ['total_weight', 'Total Wt', { align: 'right' }],
  ['total_weight_with_gal', 'Total Wt with GAL', { align: 'right' }],
  ['total_quantity', 'Total Qty', { align: 'right', render: (r) => num(r.total_quantity) }],
  ['total_weight_of_table', 'Wt of Table', { align: 'right' }],
  ['table_config_name', 'Table Config'],
  ['created_at', 'Created', { render: (r) => formatDate(r.created_at), nowrap: true }],
]

const MOUNTING_COLUMNS = [
  ['item', 'Item', { render: (r, ctx) => ctx.itemName(r.item_id), wide: true }],
  ['connection_description', 'Connection Description', { wide: true }],
  ['material_desc', 'Material Description', { wide: true }],
  ['item_length', 'Item Length', { align: 'right' }],
  ['no_of_set_table', 'Sets / Table', { align: 'right', render: (r) => num(r.no_of_set_table) }],
  ['quantity', 'Qty', { align: 'right', render: (r) => num(r.quantity) }],
  ['table_config_name', 'Table Config'],
  ['created_at', 'Created', { render: (r) => formatDate(r.created_at), nowrap: true }],
]

const ID_KEYS = ['item_Id', 'item_id']
const DATE_KEYS = new Set(['created_at', 'updated_at'])
// Internal ids: not shown
const HIDDEN_KEYS = new Set(['id', 'mega_project_id', 'created_by', 'updated_by'])

const prettify = (key) => key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

const genericColumn = (k) => [
  k,
  prettify(k),
  DATE_KEYS.has(k)
    ? { render: (r) => formatDate(r[k]), nowrap: true }
    : { render: (r) => (typeof r[k] === 'object' && r[k] !== null ? JSON.stringify(r[k]) : show(r[k])) },
]

// Known columns first, then every other field the API returned, so nothing is left out
const withAllFields = (base, rows) => {
  const covered = new Set(base.map(([k]) => k))
  const hasItemCol = covered.has('item')
  const extra = []
  rows.forEach((row) =>
    Object.keys(row || {}).forEach((k) => {
      if (covered.has(k) || extra.includes(k) || HIDDEN_KEYS.has(k)) return
      if (hasItemCol && ID_KEYS.includes(k)) return // shown as the item name in the Item column
      extra.push(k)
    })
  )
  return [...base, ...extra.map(genericColumn)]
}

// Common items have no fixed shape yet: item column (if any) plus every field
const buildGenericColumns = (rows) => {
  const hasItem = rows.some((r) => ID_KEYS.some((k) => r?.[k]))
  const base = hasItem
    ? [['item', 'Item', { render: (r, ctx) => ctx.itemName(r.item_Id || r.item_id), wide: true }]]
    : []
  return withAllFields(base, rows)
}

const TypeBadge = ({ value }) => {
  if (!value) return '—'
  const v = String(value).toLowerCase()
  const cls =
    v === 'electrical'
      ? 'bg-blue-100 text-blue-800'
      : v === 'mechanical'
        ? 'bg-brand-100 text-ink-900'
        : 'bg-ink-100 text-ink-800'
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${cls}`}>{v}</span>
}

const cellValue = (row, [key, , opts = {}], ctx) => (opts.render ? opts.render(row, ctx) : show(row[key]))

const ItemsTable = ({ rows, columns, ctx, emptyText }) => {
  if (!rows.length) {
    return <p className="py-12 text-center text-sm text-ink-500">{emptyText}</p>
  }
  return (
    <>
      {/* Desktop / tablet: scrollable table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="table table-compact w-full">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-ink-50">#</th>
              {columns.map(([key, label, opts = {}]) => (
                <th key={key} className={`whitespace-nowrap ${opts.align === 'right' ? '!text-right' : ''}`}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.id || i} className="align-top">
                <td className="sticky left-0 z-10 bg-white text-xs tabular-nums text-ink-400">{i + 1}</td>
                {columns.map((col) => {
                  const [key, , opts = {}] = col
                  return (
                    <td
                      key={key}
                      className={[
                        'text-sm text-ink-800',
                        opts.align === 'right' ? 'text-right tabular-nums' : '',
                        opts.wide ? 'min-w-[12rem]' : 'whitespace-nowrap',
                        opts.nowrap ? 'whitespace-nowrap text-xs text-ink-600' : '',
                        key === 'item' ? 'font-semibold text-ink-950' : '',
                      ].join(' ')}
                    >
                      {cellValue(row, col, ctx)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phone: one card per item */}
      <div className="space-y-3 p-3 md:hidden">
        {rows.map((row, i) => {
          const [first, ...rest] = columns
          return (
            <article key={row.id || i} className="rounded-xl border border-ink-200 bg-white p-3">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-ink-100 text-[10px] font-bold text-ink-600">
                  {i + 1}
                </span>
                <h4 className="font-semibold text-ink-950">{cellValue(row, first, ctx)}</h4>
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-ink-50 p-2.5">
                {rest.map((col) => (
                  <div key={col[0]} className={`min-w-0 ${col[2]?.wide ? 'col-span-2' : ''}`}>
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-ink-400">{col[1]}</dt>
                    <dd className="break-words text-sm font-medium text-ink-900">{cellValue(row, col, ctx)}</dd>
                  </div>
                ))}
              </dl>
            </article>
          )
        })}
      </div>
    </>
  )
}

const ProjectItemsModal = ({ project, itemNames, onClose }) => {
  const tabs = useMemo(() => {
    const list = (key) => (Array.isArray(project?.[key]) ? project[key] : [])
    const common = list('common_items')
    return [
      { key: 'structure', label: 'Structure', icon: HiCube, rows: list('structure_items'), columns: withAllFields(STRUCTURE_COLUMNS, list('structure_items')) },
      { key: 'mounting', label: 'Mounting', icon: HiPuzzle, rows: list('mounting_structure_items'), columns: withAllFields(MOUNTING_COLUMNS, list('mounting_structure_items')) },
      { key: 'common', label: 'Common', icon: HiCollection, rows: common, columns: buildGenericColumns(common) },
    ]
  }, [project])

  // Open on the first tab that has items
  const [active, setActive] = useState(() => (tabs.find((t) => t.rows.length) || tabs[0]).key)

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [onClose])

  if (!project) return null

  const ctx = {
    itemName: (id) => {
      if (!id) return '—'
      const name = itemNames?.[id]
      // Show the id only when the name is unknown, so the row is still identifiable
      return name ? (
        <span>{name}</span>
      ) : (
        <span className="break-all font-mono text-xs text-ink-600" title="Item name not found">{id}</span>
      )
    },
  }
  const tab = tabs.find((t) => t.key === active) || tabs[0]

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/60 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${project.name} items`}
    >
      <div
        className="flex max-h-[95dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-pop sm:max-w-7xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-ink-200 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h3 className="break-words text-base font-bold text-ink-950">{project.name}</h3>
            <p className="text-xs text-ink-500">
              {show(project.client)} · BOM items
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-700 hover:bg-ink-100"
          >
            <HiX className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-ink-200 px-3 sm:px-4" role="tablist">
          {tabs.map((t) => {
            const Icon = t.icon
            const selected = t.key === tab.key
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActive(t.key)}
                className={`-mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition ${
                  selected ? 'border-ink-950 text-ink-950' : 'border-transparent text-ink-500 hover:text-ink-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
                <span
                  className={`rounded-full px-1.5 text-xs tabular-nums ${
                    selected ? 'bg-ink-950 text-brand-400' : 'bg-ink-100 text-ink-600'
                  }`}
                >
                  {t.rows.length}
                </span>
              </button>
            )
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          <ItemsTable
            rows={tab.rows}
            columns={tab.columns}
            ctx={ctx}
            emptyText={`No ${tab.label.toLowerCase()} items for this project.`}
          />
        </div>
      </div>
    </div>
  )
}

export default ProjectItemsModal
