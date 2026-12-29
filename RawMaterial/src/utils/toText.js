// Any API message as text. The API may send a string, a list or an object; React crashes when given an object.
export const toText = (value) => {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) return value.map(toText).filter(Boolean).join('\n')
  if (typeof value !== 'object') return String(value)
  if (value.message) return toText(value.message)
  return Object.entries(value)
    .map(([key, detail]) => `${key}: ${toText(detail)}`)
    .join('\n')
}
