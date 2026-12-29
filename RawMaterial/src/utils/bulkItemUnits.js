// Checks the units in a bulk item file (CSV / Excel) against the unit list
// before it is uploaded.
const normalize = (value) => String(value ?? '').trim().toLowerCase()

const UNIT_COLUMNS = [
  { key: 'unit', label: 'Base Unit', required: true },
  { key: 'conversionunit', label: 'Conversion Unit', required: false },
]

// Returns { errors: [{ row, name, message }], file }.
// Upper/lower case is ignored when matching ("KG" = "Kg"). Matched units are
// rewritten to the list's spelling, so `file` is a corrected copy when needed
// and the original file otherwise.
export const checkBulkItemUnits = async (file, unitNames) => {
  const XLSX = await import('xlsx')
  const extension = file.name.split('.').pop().toLowerCase()
  const isCsv = extension === 'csv'

  // raw keeps CSV values as typed (an HSN code keeps its leading zeros)
  const workbook = isCsv
    ? XLSX.read(await file.text(), { type: 'string', raw: true })
    : XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet?.['!ref']) return { errors: [{ message: 'The file is empty' }], file }

  const range = XLSX.utils.decode_range(sheet['!ref'])
  const cellAt = (r, c) => sheet[XLSX.utils.encode_cell({ r, c })]
  const headerRow = range.s.r

  const columnOf = {}
  for (let c = range.s.c; c <= range.e.c; c += 1) {
    const header = normalize(cellAt(headerRow, c)?.v)
    if (header && !(header in columnOf)) columnOf[header] = c
  }
  if (!('unit' in columnOf)) {
    return { errors: [{ message: 'Column "unit" was not found in the first row' }], file }
  }

  const unitByName = new Map(unitNames.map((name) => [normalize(name), name]))
  const errors = []
  let itemCount = 0
  let changed = false

  for (let r = headerRow + 1; r <= range.e.r; r += 1) {
    let blank = true
    for (let c = range.s.c; c <= range.e.c && blank; c += 1) {
      if (normalize(cellAt(r, c)?.v)) blank = false
    }
    if (blank) continue
    itemCount += 1

    const name = 'name' in columnOf ? String(cellAt(r, columnOf.name)?.v ?? '').trim() : ''
    UNIT_COLUMNS.forEach(({ key, label, required }) => {
      if (!(key in columnOf)) return
      const cell = cellAt(r, columnOf[key])
      const value = String(cell?.v ?? '').trim()
      if (!value) {
        if (required) errors.push({ row: r + 1, name, message: `${label} is empty` })
        return
      }
      const match = unitByName.get(normalize(value))
      if (!match) {
        errors.push({ row: r + 1, name, message: `${label} "${value}" is not in the unit list` })
      } else if (cell.v !== match) {
        sheet[XLSX.utils.encode_cell({ r, c: columnOf[key] })] = { t: 's', v: match }
        changed = true
      }
    })
  }

  if (itemCount === 0) return { errors: [{ message: 'The file has no items' }], file }
  if (errors.length > 0 || !changed) return { errors, file }

  const content = isCsv
    ? XLSX.utils.sheet_to_csv(sheet)
    : XLSX.write(workbook, { type: 'array', bookType: extension === 'xls' ? 'biff8' : 'xlsx' })
  return { errors, file: new File([content], file.name, { type: file.type }) }
}
