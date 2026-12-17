import React from 'react'

// "Draft saved" note plus a button that empties the form (and with it the
// saved draft). Shown only while the form holds something.
const ClearDraftButton = ({ hasDraft, onClear, disabled = false }) => {
  if (!hasDraft) return null

  const handleClick = () => {
    if (window.confirm('Clear this draft? Everything entered in this form will be removed.')) {
      onClear()
    }
  }

  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-ink-500">Draft saved</span>
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Clear Draft
      </button>
    </div>
  )
}

export default ClearDraftButton
