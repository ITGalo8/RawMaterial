import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, X } from 'lucide-react'
import AddRawMaterial from '../Purchase/AddRawMaterial'
import { fetchItemList } from './megaProjectApi'

const normalize = (name) => String(name ?? '').trim().toLowerCase()

// "Add Raw Material" button with its popup, for use below an Items dropdown.
// onAdded(itemList, newItem): the refreshed items, and the item just created
// (undefined after a bulk upload).
const AddRawMaterialButton = ({ onAdded, onError, disabled = false }) => {
  const [open, setOpen] = useState(false)

  // createdItem is undefined after a bulk upload: the popup then stays open to
  // show the upload summary.
  const handleSuccess = async (createdItem) => {
    if (createdItem) setOpen(false)
    onError('')

    try {
      const itemList = await fetchItemList()
      const createdId = createdItem?.id ?? createdItem?._id
      const createdName = normalize(createdItem?.name)
      const newItem =
        itemList.find((item) => createdId != null && String(item.id) === String(createdId)) ||
        itemList.find((item) => createdName && normalize(item.name) === createdName)
      onAdded(itemList, newItem)
    } catch (requestError) {
      onError(
        requestError.response?.data?.message ||
          requestError.message ||
          'Raw material was added, but the item list could not be refreshed'
      )
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-brand-400 px-3 py-1.5 text-sm font-medium text-dark hover:bg-brand-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus className="h-4 w-4" />
        Add Raw Material
      </button>

      {/* AddRawMaterial has its own form: the portal keeps it out of the page's
          form in the DOM, and stopPropagation keeps its submit from reaching
          the page's onSubmit (React events bubble through portals). */}
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-ink-950/50 p-4 backdrop-blur-sm"
            onSubmit={(event) => event.stopPropagation()}
            onClick={(event) => {
              if (event.target === event.currentTarget) setOpen(false)
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Add Raw Material"
              className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-pop"
            >
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-lg text-ink-500 hover:bg-ink-100 hover:text-ink-900"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
              <AddRawMaterial onSuccess={handleSuccess} closeModal={() => setOpen(false)} />
            </div>
          </div>,
          document.body
        )}
    </>
  )
}

export default AddRawMaterialButton
