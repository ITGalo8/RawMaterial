import React, { useCallback, useEffect, useState } from 'react'
import { HiSearch, HiViewGrid, HiRefresh } from 'react-icons/hi'
import Api from '../../auth/Api'
import { fetchTableConfigurationList } from './megaProjectApi'

const formatDate = (value) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

const MmsTableConfiguration = () => {
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [configs, setConfigs] = useState([])
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [filter, setFilter] = useState('')

  const loadConfigs = useCallback(async () => {
    setListLoading(true)
    setListError('')
    try {
      setConfigs(await fetchTableConfigurationList())
    } catch (requestError) {
      setListError(
        requestError.response?.data?.message ||
          requestError.message ||
          'Failed to load table configurations'
      )
    } finally {
      setListLoading(false)
    }
  }, [])

  useEffect(() => {
    loadConfigs()
  }, [loadConfigs])

  const term = filter.trim().toLowerCase()
  const visibleConfigs = term ? configs.filter((c) => c.name.toLowerCase().includes(term)) : configs

  const handleSubmit = async (event) => {
    event.preventDefault()

    const trimmedName = name.trim().toUpperCase()
    if (!trimmedName) {
      setError('Table configuration name is required')
      return
    }

    setLoading(true)
    setError('')
    setMessage('')

    try {
      const response = await Api.post(
        '/v2/mega-project/table-configuration/create',
        { name: trimmedName }
      )

      setMessage(response.data?.message || 'Table configuration created successfully')
      setName('')
      loadConfigs() // show the new one in the list
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          'Failed to create table configuration'
      )
      console.error('Error creating table configuration:', requestError)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <form onSubmit={handleSubmit} className="card space-y-4 p-4 sm:p-5">
        <div>
          <label
            htmlFor="table-configuration-name"
            className="block text-sm font-medium text-ink-700 mb-1"
          >
            Table Configuration Name *
          </label>
          <input
            type="text"
            id="table-configuration-name"
            value={name}
            onChange={(event) => setName(event.target.value.toUpperCase())}
            className="w-full px-3 py-2 border border-ink-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-400/40"
            placeholder="Enter table configuration name"
            disabled={loading}
            required
          />
        </div>

        {error && (
          <div role="alert" className="p-3 bg-red-50 text-red-700 rounded-lg">
            {error}
          </div>
        )}

        {message && (
          <div role="status" className="p-3 bg-green-50 text-green-700 rounded-lg">
            {message}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className={`w-full py-2 px-4 rounded-lg font-medium ${
            loading
              ? 'bg-ink-400 cursor-not-allowed'
              : 'bg-brand-400 hover:bg-brand-500 text-dark'
          }`}
        >
          {loading ? 'Creating...' : 'Create Table Configuration'}
        </button>
      </form>

      {/* Existing configurations */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-200 px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-950">
            Table Configurations
            <span className="rounded-full bg-ink-100 px-2 text-xs tabular-nums text-ink-700">{configs.length}</span>
          </h2>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:w-56 sm:flex-none">
              <HiSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
              <input
                type="text"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                aria-label="Search table configurations"
                placeholder="Search..."
                className="input w-full py-1.5 pl-9"
              />
            </div>
            <button
              type="button"
              onClick={loadConfigs}
              disabled={listLoading}
              aria-label="Refresh list"
              title="Refresh"
              className="btn-outline px-2.5 py-1.5"
            >
              <HiRefresh className={listLoading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {listError ? (
          <div className="p-8 text-center">
            <p role="alert" className="text-sm font-medium text-red-600">{listError}</p>
            <button type="button" onClick={loadConfigs} className="btn-outline mt-3">Retry</button>
          </div>
        ) : listLoading && configs.length === 0 ? (
          <div className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-2 md:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-ink-100" />
            ))}
          </div>
        ) : visibleConfigs.length === 0 ? (
          <p className="p-8 text-center text-sm text-ink-500">
            {term ? `No configuration matches "${filter.trim()}".` : 'No table configurations yet. Create one above.'}
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-2 md:grid-cols-3">
            {visibleConfigs.map((config, index) => (
              <li
                key={config.id || config.name}
                className="flex items-center gap-3 rounded-lg border border-ink-200 bg-white px-3 py-2.5"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-ink-900">
                  <HiViewGrid className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="break-words font-semibold text-ink-950">{config.name}</div>
                  {formatDate(config.created_at) && (
                    <div className="text-xs text-ink-500">Created {formatDate(config.created_at)}</div>
                  )}
                </div>
                <span className="text-xs tabular-nums text-ink-400">#{index + 1}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export default MmsTableConfiguration