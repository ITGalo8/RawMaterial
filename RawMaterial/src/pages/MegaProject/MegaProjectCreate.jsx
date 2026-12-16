import React, { useEffect, useState } from 'react'
import Api from '../../auth/Api'
import MultiSelect from '../../components/dropdown/MultiSelect'

const INITIAL_FORM_DATA = {
  name: '',
  capacity: '',
  client: '',
  consultant: '',
  epc: '',
  table_configuration: [],
  plant_capacity_ac: '',
  plant_capacity_dc: '',
  pv_module_datasheet: '',
  site_location: '',
  tilt_angle: '',
}

const MegaProjectCreate = () => {
  const [formData, setFormData] = useState(INITIAL_FORM_DATA)
  const [loading, setLoading] = useState(false)
  const [tableConfigurations, setTableConfigurations] = useState([])
  const [loadingTableConfigurations, setLoadingTableConfigurations] = useState(true)
  const [tableConfigurationError, setTableConfigurationError] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const fetchTableConfigurations = async () => {
      try {
        const response = await Api.get('/v2/mega-project/table-configuration/show')
        const configurations = Array.isArray(response.data)
          ? response.data
          : response.data?.data

        if (!Array.isArray(configurations)) {
          throw new Error('Invalid table configuration response')
        }

        setTableConfigurations(
          configurations
            .filter((configuration) =>
              typeof configuration?.name === 'string' && configuration.name.trim()
            )
            .map((configuration) => ({
              id: configuration.name,
              name: configuration.name,
            }))
        )
      } catch (requestError) {
        setTableConfigurationError(
          requestError.response?.data?.message ||
            requestError.message ||
            'Failed to load table configurations'
        )
      } finally {
        setLoadingTableConfigurations(false)
      }
    }

    fetchTableConfigurations()
  }, [])

  const handleChange = (event) => {
    const { name, value } = event.target
    setFormData((current) => ({ ...current, [name]: value }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    const payload = Object.fromEntries(
      Object.entries(formData).map(([key, value]) => [
        key,
        Array.isArray(value) ? value : value.trim(),
      ])
    )

    const missingField = Object.entries(payload).find(([, value]) =>
      Array.isArray(value) ? value.length === 0 : !value
    )
    if (missingField) {
      setError('All fields are required')
      return
    }

    setLoading(true)
    setError('')
    setMessage('')

    try {
      const response = await Api.post('/v2/mega-project/create', payload)
      setMessage(response.data?.message || 'Mega project created successfully')
      setFormData(INITIAL_FORM_DATA)
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          'Failed to create mega project'
      )
      console.error('Error creating mega project:', requestError)
    } finally {
      setLoading(false)
    }
  }

  const fieldClassName =
    'w-full px-3 py-2 border border-ink-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-400/40'

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-ink-700 mb-1">
              Project Name <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="name"
              name="name"
              value={formData.name}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="capacity" className="block text-sm font-medium text-ink-700 mb-1">
              Capacity <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="capacity"
              name="capacity"
              value={formData.capacity}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="client" className="block text-sm font-medium text-ink-700 mb-1">
              Client <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="client"
              name="client"
              value={formData.client}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="consultant" className="block text-sm font-medium text-ink-700 mb-1">
              Consultant <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="consultant"
              name="consultant"
              value={formData.consultant}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="epc" className="block text-sm font-medium text-ink-700 mb-1">
              EPC <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="epc"
              name="epc"
              value={formData.epc}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <MultiSelect
              lists={tableConfigurations}
              selectedValues={formData.table_configuration}
              setSelectedValues={(selectedValues) =>
                setFormData((current) => ({
                  ...current,
                  table_configuration: selectedValues,
                }))
              }
              label="Table Configuration *"
              placeholder="Select table configurations"
              loadingText={
                loadingTableConfigurations
                  ? 'Loading table configurations...'
                  : tableConfigurationError || 'No table configurations available'
              }
            />
            {tableConfigurationError && (
              <p role="alert" className="mt-1 text-sm text-red-600">
                {tableConfigurationError}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="plant_capacity_ac" className="block text-sm font-medium text-ink-700 mb-1">
              Plant Capacity (AC) <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="plant_capacity_ac"
              name="plant_capacity_ac"
              value={formData.plant_capacity_ac}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="plant_capacity_dc" className="block text-sm font-medium text-ink-700 mb-1">
              Plant Capacity (DC) <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="plant_capacity_dc"
              name="plant_capacity_dc"
              value={formData.plant_capacity_dc}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="tilt_angle" className="block text-sm font-medium text-ink-700 mb-1">
              Tilt Angle <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="tilt_angle"
              name="tilt_angle"
              value={formData.tilt_angle}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="pv_module_datasheet" className="block text-sm font-medium text-ink-700 mb-1">
              PV Module Datasheet <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              id="pv_module_datasheet"
              name="pv_module_datasheet"
              value={formData.pv_module_datasheet}
              onChange={handleChange}
              className={fieldClassName}
              required
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="site_location" className="block text-sm font-medium text-ink-700 mb-1">
              Site Location <span className="text-red-600">*</span>
            </label>
            <textarea
              id="site_location"
              name="site_location"
              value={formData.site_location}
              onChange={handleChange}
              className={`${fieldClassName} min-h-32 resize-y`}
              placeholder="Enter complete site address, district, state, pincode, and other details"
              required
              disabled={loading}
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className={`py-2 px-6 rounded-lg font-medium ${
                loading
                  ? 'bg-ink-400 cursor-not-allowed'
                  : 'bg-brand-400 hover:bg-brand-500 text-dark'
              }`}
            >
              {loading ? 'Creating...' : 'Create Mega Project'}
            </button>
          </div>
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

      </form>
    </div>
  )
}

export default MegaProjectCreate