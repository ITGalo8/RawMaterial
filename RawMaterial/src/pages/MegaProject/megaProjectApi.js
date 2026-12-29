import Api from '../../auth/Api'
import { toText } from '../../utils/toText'

export { toText }

// Readable text of any error: the API's message with its details, or the error's own message
export const errorText = (requestError, fallback) => {
  const data = requestError?.response?.data
  const main = toText(data?.message) || toText(requestError?.message) || fallback
  const details = (Array.isArray(data?.errors) ? data.errors : [])
    .map(toText)
    .filter((detail) => detail && detail !== main)
  return [main, ...details].join('\n')
}

// GET /v2/mega-project/show — page and limit are required; search and sortOrder are optional.
export const fetchMegaProjectsPage = async ({ page = 1, limit = 10, search = '', sortOrder = '' } = {}) => {
  const params = { page, limit }
  if (search.trim()) params.search = search.trim()
  if (sortOrder) params.sortOrder = sortOrder
  const response = await Api.get('/v2/mega-project/show', { params })
  const data = response?.data?.data
  if (!Array.isArray(data)) throw new Error('Invalid mega projects response')
  return { data, pagination: response.data.pagination || {} }
}

// Every mega project, page by page (for dropdowns)
export const fetchAllMegaProjects = async () => {
  const limit = 100
  const first = await fetchMegaProjectsPage({ page: 1, limit })
  const totalPages = Number(first.pagination.totalPages) || 1
  const all = [...first.data]
  for (let page = 2; page <= totalPages; page += 1) {
    const next = await fetchMegaProjectsPage({ page, limit })
    all.push(...next.data)
  }
  return all
}

// GET /v2/mega-project/table-configuration/show -> the configurations as the API returns them
export const fetchTableConfigurationList = async () => {
  const response = await Api.get('/v2/mega-project/table-configuration/show')
  const list = Array.isArray(response.data) ? response.data : response.data?.data
  if (!Array.isArray(list)) throw new Error('Invalid table configuration response')
  return list.filter((c) => typeof c?.name === 'string' && c.name.trim())
}

// Same list as [{ id, name }] for a dropdown (value = name)
export const fetchTableConfigurations = async () =>
  (await fetchTableConfigurationList()).map((c) => ({ id: c.name, name: c.name }))

// GET /purchase/items -> [{ id, name, ... }]
export const fetchItemList = async () => {
  const response = await Api.get('/purchase/items')
  const itemList = response?.data?.items
  if (!Array.isArray(itemList)) throw new Error('Invalid items response')
  return itemList
}

// GET /purchase/items -> { [itemId]: name }, to show names for item ids in BOM rows
export const fetchItemNameMap = async () => {
  const response = await Api.get('/purchase/items')
  const list = response?.data?.items
  if (!Array.isArray(list)) return {}
  return Object.fromEntries(list.filter((i) => i?.id).map((i) => [i.id, i.name || '']))
}
