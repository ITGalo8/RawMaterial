import Api from '../../auth/Api'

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
