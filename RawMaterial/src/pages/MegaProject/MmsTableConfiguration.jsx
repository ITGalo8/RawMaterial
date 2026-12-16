import React, { useState } from 'react'
import Api from '../../auth/Api'

const MmsTableConfiguration = () => {
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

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
    <div className="p-6 max-w-md mx-auto">
      <form onSubmit={handleSubmit} className="space-y-4">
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
    </div>
  )
}

export default MmsTableConfiguration