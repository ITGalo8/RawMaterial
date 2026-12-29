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

// The API returns at most 100 rows per page and accepts at most 500 items per request
const MAX_PAGE_SIZE = 100
export const MAX_ITEMS_PER_REQUEST = 500

// Every row of a paginated list endpoint, page by page (for dropdowns)
const fetchAllPages = async (url, invalidMessage) => {
  const all = []
  let totalPages = 1
  for (let page = 1; page <= totalPages; page += 1) {
    const response = await Api.get(url, { params: { page, limit: MAX_PAGE_SIZE } })
    const rows = Array.isArray(response.data) ? response.data : response.data?.data
    if (!Array.isArray(rows)) throw new Error(invalidMessage)
    all.push(...rows)
    totalPages = Number(response.data?.pagination?.totalPages) || 1
  }
  return all
}

// GET /v2/mega-project/show — page, limit (max 100), search and sortOrder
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
export const fetchAllMegaProjects = () =>
  fetchAllPages('/v2/mega-project/show', 'Invalid mega projects response')

// Every PV module, page by page (for dropdowns)
export const fetchAllPvModules = () =>
  fetchAllPages('/v2/mega-project/pv-module/show', 'Invalid PV module response')

// GET /v2/mega-project/table-configuration/show -> every configuration as the API returns it
export const fetchTableConfigurationList = async () => {
  const list = await fetchAllPages(
    '/v2/mega-project/table-configuration/show',
    'Invalid table configuration response'
  )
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
