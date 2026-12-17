import { useEffect, useState } from 'react'

// Like useState, but the value is kept in localStorage as a draft, so a form
// keeps what was typed when the user goes to another page (or reloads) and
// comes back. Resetting the value to its initial state after a successful
// submit overwrites the draft, so no separate clear step is needed.
const PREFIX = 'draft:'

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const read = (storageKey, initialValue) => {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === null) return initialValue
    const parsed = JSON.parse(saved)
    // A form object keeps exactly its current fields: a field added since the
    // draft was saved starts empty, a field since removed is dropped
    if (isPlainObject(initialValue) && Object.keys(initialValue).length && isPlainObject(parsed)) {
      return Object.fromEntries(
        Object.keys(initialValue).map((key) => [key, key in parsed ? parsed[key] : initialValue[key]])
      )
    }
    return parsed
  } catch {
    return initialValue
  }
}

export const useDraftState = (key, initialValue) => {
  const storageKey = PREFIX + key
  const [value, setValue] = useState(() => read(storageKey, initialValue))

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(value))
    } catch {
      // Storage full or blocked: the form still works, only without a draft
    }
  }, [storageKey, value])

  return [value, setValue]
}

export default useDraftState
