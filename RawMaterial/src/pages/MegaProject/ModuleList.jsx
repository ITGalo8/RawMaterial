import React, { useCallback, useEffect, useRef, useState } from 'react'
import { HiChip, HiLightningBolt, HiRefresh, HiChevronLeft, HiChevronRight } from 'react-icons/hi'
import Api from '../../auth/Api'

const LIST_LIMIT = 21 // 3 per row

const formatDate = (value) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

const categoryClass = (category) =>
  String(category).toLowerCase() === 'bifacial' ? 'bg-blue-100 text-blue-800' : 'bg-brand-100 text-ink-900'

const MODULE_NAME_OPTIONS = [
  'Mono-PERC',
  'Mono-PERC G2B',
  'Mono-PERC G2G',
  'Mono-PERC G2TB',
  'N-Type TOPCon 10BB',
  'N-Type TOPCon 10BB G2B',
  'N-Type TOPCon 10BB G2G',
  'N-Type TOPCon 16BB G2G',
  'Poly',
]

const WATT_OPTIONS = [
  '550 Wp',
  '545 Wp',
  '540 Wp',
  '630 Wp',
  '625 Wp',
  '575 Wp',
  '595 Wp',
  '530 Wp',
  '535 Wp',
  '585 Wp',
  '590 Wp',
  '410 Wp',
  '640 Wp',
  '650 Wp',
  '570 Wp',
  '500 Wp',
  '520 Wp',
  '525 wp',
  '635 Wp',
  '620 Wp',
  '610 Wp',
  '200W',
  '567 Wp',
  '580Wp',
  '730 Wp',
  '560 Wp',
  '335 Wp',
  '600Wp',
  '450 Wp',
]

const ModuleList = () => {
  const [formData, setFormData] = useState({
    name: '',
    category: '',
    watt: '',
  })
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [moduleNameOpen, setModuleNameOpen] = useState(false)
  const [moduleNameSearch, setModuleNameSearch] = useState('')
  const [wattOpen, setWattOpen] = useState(false)
  const [wattSearch, setWattSearch] = useState('')
  const moduleNameRef = useRef(null)
  const wattRef = useRef(null)

  // ---- Existing PV modules (GET /v2/mega-project/pv-module/show) ----
  const [modules, setModules] = useState([])
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 })
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState('')

  const loadModules = useCallback(async (targetPage) => {
    setListLoading(true)
    setListError('')
    try {
      const response = await Api.get('/v2/mega-project/pv-module/show', {
        params: { page: targetPage, limit: LIST_LIMIT },
      })
      const list = response?.data?.data
      if (!Array.isArray(list)) throw new Error('Invalid PV module response')
      setModules(list)
      const p = response.data.pagination || {}
      setPagination({
        total: Number(p.total) || list.length,
        totalPages: Math.max(1, Number(p.totalPages) || 1),
      })
    } catch (requestError) {
      setListError(
        requestError.response?.data?.message || requestError.message || 'Failed to load PV modules'
      )
    } finally {
      setListLoading(false)
    }
  }, [])

  useEffect(() => {
    loadModules(page)
  }, [page, loadModules])

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (moduleNameRef.current && !moduleNameRef.current.contains(event.target)) {
        setModuleNameOpen(false)
      }
      if (wattRef.current && !wattRef.current.contains(event.target)) {
        setWattOpen(false)
      }
    }

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setModuleNameOpen(false)
        setWattOpen(false)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  const filteredModuleNames = MODULE_NAME_OPTIONS.filter((option) =>
    option.toLowerCase().includes(moduleNameSearch.toLowerCase())
  )

  const filteredWatts = WATT_OPTIONS.filter((option) =>
    option.toLowerCase().includes(wattSearch.toLowerCase())
  )

  const handleChange = (event) => {
    const { name, value } = event.target
    setFormData((current) => ({
      ...current,
      [name]: value,
    }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    const name = formData.name.trim()
    const category = formData.category.trim()
    const watt = formData.watt.trim()

    if (!name || !category || !watt) {
      setError('Name, category, and watt are required')
      return
    }

    setLoading(true)
    setError('')
    setMessage('')

    try {
      const response = await Api.post(
        '/v2/mega-project/pv-module/create',
        { name, category, watt }
      )

      setMessage(response.data?.message || 'PV module created successfully')
      setFormData({ name: '', category: '', watt: '' })
      // Show the new module in the list
      if (page === 1) loadModules(1)
      else setPage(1)
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          'Failed to create PV module'
      )
      console.error('Error creating PV module:', requestError)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <form onSubmit={handleSubmit} className="card space-y-4 p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div ref={moduleNameRef} className="relative">
            <label htmlFor="module-name" className="block text-sm font-medium text-ink-700 mb-1">
              Module Name <span className="text-red-600">*</span>
            </label>
            <button
              type="button"
              id="module-name"
              onClick={() => setModuleNameOpen((current) => !current)}
              className="w-full px-3 py-2 border border-ink-300 rounded-lg text-left focus:outline-none focus:ring-2 focus:ring-brand-400/40"
              disabled={loading}
              aria-haspopup="listbox"
              aria-expanded={moduleNameOpen}
            >
              {formData.name || 'Select module name'}
            </button>

            {moduleNameOpen && (
              <div className="absolute z-20 mt-1 w-full rounded-lg border border-ink-300 bg-white shadow-lg">
                <div className="p-2">
                  <input
                    type="search"
                    value={moduleNameSearch}
                    onChange={(event) => setModuleNameSearch(event.target.value)}
                    className="w-full px-3 py-2 border border-ink-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-400/40"
                    placeholder="Search module name"
                    autoFocus
                  />
                </div>
                <div role="listbox" className="max-h-48 overflow-y-auto border-t border-ink-200">
                  {filteredModuleNames.map((option) => (
                    <button
                      key={option}
                      type="button"
                      role="option"
                      aria-selected={formData.name === option}
                      onClick={() => {
                        setFormData((current) => ({ ...current, name: option }))
                        setModuleNameOpen(false)
                        setModuleNameSearch('')
                      }}
                      className={`block w-full px-3 py-2 text-left text-sm hover:bg-ink-100 ${
                        formData.name === option ? 'bg-brand-100 font-medium' : ''
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                  {filteredModuleNames.length === 0 && (
                    <div className="px-3 py-2 text-sm text-ink-500">No module names found</div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="module-category" className="block text-sm font-medium text-ink-700 mb-1">
              Category <span className="text-red-600">*</span>
            </label>
            <select
              id="module-category"
              name="category"
              value={formData.category}
              onChange={handleChange}
              className="w-full px-3 py-2 border border-ink-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-400/40"
              disabled={loading}
              required
            >
              <option value="">Select category</option>
              <option value="Monofacial">Monofacial</option>
              <option value="Bifacial">Bifacial</option>
            </select>
          </div>

          <div ref={wattRef} className="relative">
            <label htmlFor="module-watt" className="block text-sm font-medium text-ink-700 mb-1">
              Watt <span className="text-red-600">*</span>
            </label>
            <button
              type="button"
              id="module-watt"
              onClick={() => setWattOpen((current) => !current)}
              className="w-full px-3 py-2 border border-ink-300 rounded-lg text-left focus:outline-none focus:ring-2 focus:ring-brand-400/40"
              disabled={loading}
              aria-haspopup="listbox"
              aria-expanded={wattOpen}
            >
              {formData.watt || 'Select watt'}
            </button>

            {wattOpen && (
              <div className="absolute z-20 mt-1 w-full rounded-lg border border-ink-300 bg-white shadow-lg">
                <div className="p-2">
                  <input
                    type="search"
                    value={wattSearch}
                    onChange={(event) => setWattSearch(event.target.value)}
                    className="w-full px-3 py-2 border border-ink-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-400/40"
                    placeholder="Search watt"
                    autoFocus
                  />
                </div>
                <div role="listbox" className="max-h-48 overflow-y-auto border-t border-ink-200">
                  {filteredWatts.map((watt) => (
                    <button
                      key={watt}
                      type="button"
                      role="option"
                      aria-selected={formData.watt === watt}
                      onClick={() => {
                        setFormData((current) => ({ ...current, watt }))
                        setWattOpen(false)
                        setWattSearch('')
                      }}
                      className={`block w-full px-3 py-2 text-left text-sm hover:bg-ink-100 ${
                        formData.watt === watt ? 'bg-brand-100 font-medium' : ''
                      }`}
                    >
                      {watt}
                    </button>
                  ))}
                  {filteredWatts.length === 0 && (
                    <div className="px-3 py-2 text-sm text-ink-500">No watt values found</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3 bg-red-50 text-red-700 rounded-lg whitespace-nowrap overflow-x-auto">
            {error}
          </div>
        )}

        {message && (
          <div role="status" className="p-3 bg-green-50 text-green-700 rounded-lg whitespace-nowrap overflow-x-auto">
            {message}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className={`py-2 px-6 rounded-lg font-medium ${
            loading
              ? 'bg-ink-400 cursor-not-allowed'
              : 'bg-brand-400 hover:bg-brand-500 text-dark'
          }`}
        >
          {loading ? 'Creating...' : 'Create PV Module'}
        </button>
      </form>

      {/* Existing PV modules */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-ink-200 px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-950">
            PV Modules
            <span className="rounded-full bg-ink-100 px-2 text-xs tabular-nums text-ink-700">{pagination.total}</span>
          </h2>
          <button
            type="button"
            onClick={() => loadModules(page)}
            disabled={listLoading}
            aria-label="Refresh list"
            title="Refresh"
            className="btn-outline px-2.5 py-1.5"
          >
            <HiRefresh className={listLoading ? 'animate-spin' : ''} />
          </button>
        </div>

        {listError ? (
          <div className="p-8 text-center">
            <p role="alert" className="text-sm font-medium text-red-600">{listError}</p>
            <button type="button" onClick={() => loadModules(page)} className="btn-outline mt-3">Retry</button>
          </div>
        ) : listLoading && modules.length === 0 ? (
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 md:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-lg bg-ink-100" />
            ))}
          </div>
        ) : modules.length === 0 ? (
          <p className="p-8 text-center text-sm text-ink-500">No PV modules yet. Create one above.</p>
        ) : (
          <ul
            className={`grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 md:grid-cols-3 ${
              listLoading ? 'opacity-60 transition-opacity' : ''
            }`}
          >
            {modules.map((module) => (
              <li key={module.id} className="flex gap-3 rounded-lg border border-ink-200 bg-white p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink-950 text-brand-400">
                  <HiChip className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="break-words font-semibold text-ink-950">{module.name || '—'}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {module.category && (
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${categoryClass(module.category)}`}>
                        {module.category}
                      </span>
                    )}
                    {module.watt && (
                      <span className="inline-flex items-center gap-0.5 rounded-full border border-ink-200 px-2 py-0.5 text-xs font-semibold text-ink-800">
                        <HiLightningBolt className="h-3 w-3 text-brand-500" />
                        {module.watt}
                      </span>
                    )}
                  </div>
                  {formatDate(module.created_at) && (
                    <div className="mt-1.5 text-xs text-ink-500">Created {formatDate(module.created_at)}</div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {!listError && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between gap-2 border-t border-ink-200 px-4 py-3">
            <button
              type="button"
              onClick={() => setPage((current) => current - 1)}
              disabled={page <= 1 || listLoading}
              className="btn-outline px-2.5 py-1.5 text-xs"
            >
              <HiChevronLeft /> Prev
            </button>
            <span className="text-sm text-ink-600">
              Page <b className="text-ink-900">{page}</b> of <b className="text-ink-900">{pagination.totalPages}</b>
            </span>
            <button
              type="button"
              onClick={() => setPage((current) => current + 1)}
              disabled={page >= pagination.totalPages || listLoading}
              className="btn-outline px-2.5 py-1.5 text-xs"
            >
              Next <HiChevronRight />
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

export default ModuleList