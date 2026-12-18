import React, { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Api from "../../auth/Api";
import SingleSelect from "../../components/dropdown/SingleSelect";

const ReceivedPurchaseStock = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const { selectedOrderDetails } = location?.state || {};

  const [warehouseList, setWarehouseList] = useState([]);
  const [selectedWarehouse, setSelectedWarehouse] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState(""); // New invoice number field

  const [itemInputs, setItemInputs] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [billFile, setBillFile] = useState(null); // Single bill file for entire order
  
  // Filtered items - only show items that are not fully received
  const [filteredItems, setFilteredItems] = useState([]);

  useEffect(() => {
    fetchWarehouses();

    if (selectedOrderDetails?.items) {
      // Filter items where ordered quantity is greater than already received quantity
      // Parse strings to numbers for comparison
      const pendingItems = selectedOrderDetails.items.filter(
        item => {
          const orderedQty = parseFloat(item.quantity) || 0;
          const receivedQty = parseFloat(item.receivedQty) || 0;
          return orderedQty > receivedQty;
        }
      );
      
      setFilteredItems(pendingItems);
      
      // Initialize inputs only for pending items
      const initial = pendingItems.map((item) => {
        const orderedQty = parseFloat(item.quantity) || 0;
        const receivedQty = parseFloat(item.receivedQty) || 0;
        const remainingQty = orderedQty - receivedQty;
        
        return {
          receivedQty: remainingQty.toString(), // Pre-fill with remaining quantity
          goodQty: remainingQty.toString(), // Pre-fill with remaining quantity
          damagedQty: "0",
          remarks: "",
        };
      });
      setItemInputs(initial);
    }
  }, [selectedOrderDetails]);

  const fetchWarehouses = async () => {
    try {
      const res = await Api.get(`/purchase/warehouses`);
      const formatted = res?.data?.data?.map((w) => ({
        label: w.warehouseName,
        value: w._id,
      }));
      setWarehouseList(formatted);
    } catch {
      alert("Error loading warehouses");
    }
  };

  const handleInputChange = (index, field, value) => {
    const updated = [...itemInputs];
    updated[index][field] = value;
    
    if (field === "receivedQty") {
      updated[index].goodQty = value;
    }
    
    setItemInputs(updated);
  };

  const handleBillFileUpload = (file) => {
    setBillFile(file);
  };

  const handleSubmit = async () => {
    try {
      setIsSubmitting(true);
      
      if (!selectedWarehouse) {
        alert("Please select a warehouse");
        setIsSubmitting(false);
        return;
      }
      
      if (filteredItems.length === 0) {
        alert("No items to receive");
        setIsSubmitting(false);
        return;
      }

      // Validate inputs
      const validationErrors = [];
      
      filteredItems.forEach((item, i) => {
        const input = itemInputs[i];
        const orderedQty = parseFloat(item.quantity) || 0;
        const alreadyReceived = parseFloat(item.receivedQty) || 0;
        const remainingQty = orderedQty - alreadyReceived;
        
        const receivedQty = parseFloat(input.receivedQty) || 0;
        const goodQty = parseFloat(input.goodQty) || 0;
        const damagedQty = parseFloat(input.damagedQty) || 0;
        
        if (receivedQty <= 0) {
          validationErrors.push(`Please enter received quantity for ${item.itemName}`);
        }
        
        if (receivedQty > remainingQty) {
          validationErrors.push(`Received quantity for ${item.itemName} cannot exceed remaining quantity (${remainingQty})`);
        }
        
        if (goodQty + damagedQty !== receivedQty) {
          validationErrors.push(`For ${item.itemName}, Good Qty + Damaged Qty must equal Received Qty`);
        }
      });
      
      if (validationErrors.length > 0) {
        alert(validationErrors.join("\n"));
        setIsSubmitting(false);
        return;
      }

      // Prepare items array in the exact format required
      const itemsToSend = filteredItems.map((item, idx) => {
        const receivedQty = parseFloat(itemInputs[idx].receivedQty) || 0;
        const goodQty = parseFloat(itemInputs[idx].goodQty) || 0;
        const damagedQty = parseFloat(itemInputs[idx].damagedQty) || 0;
        
        return {
          purchaseOrderItemId: item.id,
          itemId: item.itemId,
          itemSource: item.itemSource,
          itemName: item.itemName,
          receivedQty: receivedQty,
          goodQty: goodQty,
          damagedQty: damagedQty,
          remarks: itemInputs[idx].remarks || "",
        };
      });

      // Create FormData with exact structure from example
      const formData = new FormData();
      
      // Exactly these 5 fields including invoiceNumber
      formData.append("purchaseOrderId", selectedOrderDetails.id); // Text field
      formData.append("items", JSON.stringify(itemsToSend)); // JSON string field
      formData.append("warehouseId", selectedWarehouse); // Text field
      formData.append("invoiceNumber", invoiceNumber); // New invoice number field
      
      // Single bill file for entire order (optional)
      if (billFile) {
        formData.append("billFile", billFile); // File field
      }

      console.log("FormData contents:");
      formData.forEach((value, key) => {
        console.log(key, typeof value === 'string' ? 'Text' : 'File', value);
      });

      await Api.post(
        "/purchase/purchase-orders/receive",
        formData,
        { 
          headers: { 
            "Content-Type": "multipart/form-data" 
          } 
        }
      );

      alert("Purchase stock received successfully!");
      navigate(-1);
    } catch (error) {
      console.log("Submission error:", error);
      alert(error?.response?.data?.message || "Submission failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    navigate(-1);
  };

  // Calculate remaining quantity for each item
  const calculateRemainingQty = (item) => {
    const orderedQty = parseFloat(item.quantity) || 0;
    const receivedQty = parseFloat(item.receivedQty) || 0;
    return orderedQty - receivedQty;
  };

  // Calculate total pending items count
  const getPendingItemsCount = () => {
    if (!selectedOrderDetails?.items) return 0;
    return selectedOrderDetails.items.filter(item => {
      const orderedQty = parseFloat(item.quantity) || 0;
      const receivedQty = parseFloat(item.receivedQty) || 0;
      return orderedQty > receivedQty;
    }).length;
  };

  // Calculate fully received items count
  const getFullyReceivedItemsCount = () => {
    if (!selectedOrderDetails?.items) return 0;
    return selectedOrderDetails.items.filter(item => {
      const orderedQty = parseFloat(item.quantity) || 0;
      const receivedQty = parseFloat(item.receivedQty) || 0;
      return orderedQty <= receivedQty;
    }).length;
  };

  return (
    <div className="min-h-[60vh] bg-gradient-to-b from-ink-50 to-ink-100 py-4 px-3 sm:py-8 sm:px-5">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-xl shadow-sm border border-ink-200 p-4 sm:p-6 mb-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <p className="text-ink-600 text-sm sm:text-base">
                  Purchase Order: #{selectedOrderDetails?.poNumber || "N/A"}
                </p>
                {getFullyReceivedItemsCount() > 0 && (
                  <span className="text-green-600 font-medium bg-green-50 px-3 py-1 rounded-full text-sm">
                    ✓ {getFullyReceivedItemsCount()} item{getFullyReceivedItemsCount() !== 1 ? 's' : ''} fully received
                  </span>
                )}
                <span className="text-brand-700 font-medium bg-brand-50 px-3 py-1 rounded-full text-sm">
                  ⏳ {getPendingItemsCount()} item{getPendingItemsCount() !== 1 ? 's' : ''} pending
                </span>
              </div>
            </div>
            <button
              onClick={handleCancel}
              className="px-4 py-2 border border-ink-300 rounded-lg text-ink-700 hover:bg-ink-50 transition-colors w-full sm:w-auto text-sm sm:text-base"
            >
              Cancel
            </button>
          </div>

          {/* Order-level information section */}
          <div className="space-y-4 mb-4">
            {/* Warehouse Select */}
            <div className="bg-ink-50 p-4 rounded-lg border border-ink-200">
              <SingleSelect
                label="Select Destination Warehouse"
                lists={warehouseList}
                selectedValue={selectedWarehouse}
                setSelectedValue={setSelectedWarehouse}
                required={true}
              />
            </div>

            {/* Invoice Number Input */}
            <div className="bg-ink-50 p-4 rounded-lg border border-ink-200">
              <label className="block text-sm font-medium text-ink-700 mb-2">
                Invoice Number
                {/* <span className="text-ink-500 font-normal ml-1">(Optional)</span> */}
              </label>
              <input
                type="text"
                className="w-full p-3 border border-ink-300 rounded-lg focus:ring-2 focus:ring-brand-400/40 focus:border-brand-500 transition"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Enter invoice number from supplier"
                maxLength={50}
              />
              <p className="text-xs text-ink-500 mt-1">
                Reference number from the supplier's invoice
              </p>
            </div>

            {/* Single Bill File Upload for entire order */}
            <div className="bg-ink-50 p-4 rounded-lg border border-ink-200">
              <label className="block text-sm font-medium text-ink-700 mb-2">
                Purchase Bill/Invoice Document
                {/* <span className="text-ink-500 font-normal ml-1">(Optional)</span> */}
              </label>
              <div className="flex items-center gap-3">
                <label className="flex-1">
                  <div className="border-2 border-dashed border-ink-300 rounded-lg p-4 text-center cursor-pointer hover:border-brand-400 hover:bg-brand-50 transition-colors">
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      className="hidden"
                      onChange={(e) => handleBillFileUpload(e.target.files[0])}
                    />
                    <div className="text-ink-500">
                      <svg
                        className="mx-auto h-8 w-8 mb-2"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                        />
                      </svg>
                      <p className="text-sm">
                        {billFile
                          ? billFile.name
                          : "Click to upload PDF or image"}
                      </p>
                      <p className="text-xs mt-1">Max 10MB • Single file for entire order</p>
                    </div>
                  </div>
                </label>
                {billFile && (
                  <button
                    type="button"
                    onClick={() => handleBillFileUpload(null)}
                    className="text-red-600 hover:text-red-800 p-2"
                  >
                    Remove
                  </button>
                )}
              </div>
              <p className="text-xs text-ink-500 mt-2">
                Upload the purchase bill or invoice document (optional)
              </p>
            </div>
          </div>
        </div>

        {/* Show message if no items to receive */}
        {filteredItems.length === 0 ? (
          <div className="bg-white rounded-xl shadow-sm border border-ink-200 p-8 text-center">
            <svg className="mx-auto h-12 w-12 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <h3 className="mt-4 text-lg font-medium text-ink-900">All items already received</h3>
            <p className="mt-2 text-ink-600">
              All items in this purchase order have been fully received. No pending items to receive.
            </p>
            <button
              onClick={handleCancel}
              className="mt-6 px-6 py-3 bg-ink-950 text-white rounded-lg hover:bg-ink-800 transition-colors"
            >
              Go Back
            </button>
          </div>
        ) : (
          <>
            {/* Items List */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 mb-8">
              {filteredItems.map((item, index) => {
                const remainingQty = calculateRemainingQty(item);
                const orderedQty = parseFloat(item.quantity) || 0;
                const alreadyReceived = parseFloat(item.receivedQty) || 0;
                
                return (
                  <div
                    key={item.id}
                    className="bg-white rounded-xl shadow-sm border border-ink-200 p-4 sm:p-6 hover:shadow-md transition-shadow"
                  >
                    {/* Item Header */}
                    <div className="mb-4 pb-4 border-b border-ink-100">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <h2 className="text-lg font-semibold text-ink-800 truncate">
                          {item.itemName}
                        </h2>
                        <span className="text-sm text-ink-500 bg-ink-100 px-3 py-1 rounded-full">
                          {item.modelNumber || "N/A"}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-3 mt-3">
                        <div className="bg-brand-50 p-3 rounded-lg">
                          <p className="text-xs text-ink-500">Ordered</p>
                          <p className="text-lg font-semibold text-ink-950">
                            {orderedQty}
                          </p>
                        </div>
                        <div className="bg-green-50 p-3 rounded-lg">
                          <p className="text-xs text-ink-500">Received</p>
                          <p className="text-lg font-semibold text-green-700">
                            {alreadyReceived}
                          </p>
                        </div>
                        <div className="bg-brand-50 p-3 rounded-lg">
                          <p className="text-xs text-ink-500">Remaining</p>
                          <p className="text-lg font-semibold text-brand-700">
                            {remainingQty}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Input Fields */}
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-sm font-medium text-ink-700 mb-1">
                            Received Qty *
                          </label>
                          <input
                            type="text"
                            min="1"
                            max={remainingQty}
                            step="1"
                            className="w-full p-3 border border-ink-300 rounded-lg focus:ring-2 focus:ring-brand-400/40 focus:border-brand-500 transition"
                            value={itemInputs[index]?.receivedQty || ""}
                            onChange={(e) =>
                              handleInputChange(index, "receivedQty", e.target.value)
                            }
                            placeholder="Enter quantity"
                          />
                          <p className="text-xs text-ink-500 mt-1">
                            Max: {remainingQty}
                          </p>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-ink-700 mb-1">
                            Good Qty
                          </label>
                          <input
                            type="text"
                            min="0"
                            max={itemInputs[index]?.receivedQty || remainingQty}
                            step="1"
                            className="w-full p-3 border border-ink-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-green-500 transition"
                            value={itemInputs[index]?.goodQty || ""}
                            onChange={(e) =>
                              handleInputChange(index, "goodQty", e.target.value)
                            }
                            placeholder="Good condition"
                          />
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-ink-700 mb-1">
                            Damaged Qty
                          </label>
                          <input
                            type="text"
                            min="0"
                            max={itemInputs[index]?.receivedQty || remainingQty}
                            step="1"
                            className="w-full p-3 border border-ink-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500 transition"
                            value={itemInputs[index]?.damagedQty || ""}
                            onChange={(e) =>
                              handleInputChange(index, "damagedQty", e.target.value)
                            }
                            placeholder="Damaged items"
                          />
                        </div>
                      </div>

                      {/* Validation message */}
                      {itemInputs[index]?.receivedQty && 
                       itemInputs[index]?.goodQty && 
                       itemInputs[index]?.damagedQty && (
                        <div className={`p-2 rounded-lg text-sm ${
                          (parseFloat(itemInputs[index].goodQty) || 0) + 
                          (parseFloat(itemInputs[index].damagedQty) || 0) === 
                          (parseFloat(itemInputs[index].receivedQty) || 0)
                            ? "bg-green-50 text-green-700"
                            : "bg-red-50 text-red-700"
                        }`}>
                          Good ({itemInputs[index].goodQty}) + Damaged ({itemInputs[index].damagedQty}) = {
                            (parseFloat(itemInputs[index].goodQty) || 0) + 
                            (parseFloat(itemInputs[index].damagedQty) || 0)
                          } | Received: {itemInputs[index].receivedQty}
                        </div>
                      )}

                      <div>
                        <label className="block text-sm font-medium text-ink-700 mb-1">
                          Remarks
                        </label>
                        <textarea
                          className="w-full p-3 border border-ink-300 rounded-lg focus:ring-2 focus:ring-brand-400/40 focus:border-brand-500 transition resize-none"
                          rows="2"
                          value={itemInputs[index]?.remarks || ""}
                          onChange={(e) =>
                            handleInputChange(index, "remarks", e.target.value)
                          }
                          placeholder="Any notes or comments..."
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Submit Button */}
            <div className="sticky bottom-0 bg-white border-t border-ink-200 p-4 -mx-3 sm:mx-0 sm:rounded-xl sm:border sm:shadow-lg">
              <div className="max-w-6xl mx-auto">
                <div className="flex flex-col sm:flex-row justify-end gap-3">
                  <button
                    onClick={handleCancel}
                    className="px-6 py-3 border border-ink-300 rounded-lg text-ink-700 hover:bg-ink-50 transition-colors w-full sm:w-auto order-2 sm:order-1"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSubmit}
                    disabled={isSubmitting || !selectedWarehouse}
                    className="px-6 py-3 bg-ink-950 text-white rounded-lg hover:bg-ink-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors w-full sm:w-auto order-1 sm:order-2"
                  >
                    {isSubmitting ? (
                      <span className="flex items-center justify-center gap-2">
                        <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                            fill="none"
                          />
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                          />
                        </svg>
                        Processing...
                      </span>
                    ) : (
                      "Submit Received Stock"
                    )}
                  </button>
                </div>
                <p className="text-sm text-ink-500 text-center mt-3">
                  Please verify all quantities and invoice number before submission
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ReceivedPurchaseStock;










// import React, { useState, useEffect, useRef } from "react";
// import { useLocation, useNavigate } from "react-router-dom";
// import Api from "../../../../auth/Api";
// import ContainerMultiSelect from "../../../../components/dropdown/ContainerMultiSelect";
// import { getUserWarehouseId, containerListUrl, apiErrorText } from "../../../../utils/warehouse";
// import {
//   ArrowLeft,
//   CheckCircle2,
//   AlertCircle,
//   ChevronDown,
//   FileText,
//   Truck,
//   Upload,
//   Paperclip,
//   X,
//   PackageCheck,
//   Search,
//   ScrollText,
//   Loader2,
//   XCircle,
// } from "lucide-react";
// import {
//   extractDocumentText,
//   documentContainsNumber,
//   documentContainsName,
// } from "../../../../utils/documentNumberMatch";

// const toNum = (value) => parseFloat(value) || 0;

// // Tolerant comparison so decimal quantities (e.g. 0.1 + 0.2) still match
// const qtyEquals = (a, b) => Math.abs(a - b) < 1e-9;

// // With a single container, that container always holds the whole good quantity
// const syncSingleContainer = (input) => {
//   const ids = input.containerIds || [];
//   return ids.length === 1 ? { ...input, containerQty: { [ids[0]]: input.goodQty } } : input;
// };

// const getAssignedQty = (input) =>
//   (input.containerIds || []).reduce((sum, id) => sum + toNum(input.containerQty?.[id]), 0);

// // Good stock must be placed into containers whose quantities add up to goodQty
// const getContainerError = (input) => {
//   const good = toNum(input.goodQty);
//   if (good <= 0) return null;
//   if (!input.containerIds?.length) return "Select a container for the good quantity";
//   const assigned = getAssignedQty(input);
//   if (!qtyEquals(assigned, good)) return `Containers hold ${assigned}, good qty is ${good}`;
//   return null;
// };

// // Accepts { data: [...] } or a bare array; containers may use id or _id
// const normalizeContainers = (payload) => {
//   const list = Array.isArray(payload) ? payload : payload?.data;
//   return (Array.isArray(list) ? list : [])
//     .map((c) => ({ id: c.id ?? c._id, name: c.name }))
//     .filter((c) => c.id != null && c.name);
// };

// // Upload limits enforced by the server: images 2 MB, PDFs 10 MB, one file per field
// const ALLOWED_DOC_EXTS = ["jpeg", "jpg", "png", "pdf"];
// const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
// const MAX_PDF_BYTES = 10 * 1024 * 1024;

// const validateDocFile = (file) => {
//   const ext = (file.name.split(".").pop() || "").toLowerCase();
//   if (!ALLOWED_DOC_EXTS.includes(ext)) return "Only PDF, JPG, JPEG or PNG files are allowed";
//   if (ext === "pdf" && file.size > MAX_PDF_BYTES) return "PDF must be 10 MB or smaller";
//   if (ext !== "pdf" && file.size > MAX_IMAGE_BYTES) return "Image must be 2 MB or smaller";
//   return null;
// };

// // One receiving document (invoice or challan): its number and its file travel together
// const DocumentGroup = ({
//   title,
//   icon: Icon,
//   numberLabel,
//   numberPlaceholder,
//   number,
//   onNumberChange,
//   file,
//   onFileChange,
//   error,
//   numberCheck, // optional: "checking" | "match" | "mismatch" | "unreadable"
// }) => {
//   const hasNumber = !!number.trim();
//   const complete = !!file && hasNumber;
//   const status = complete
//     ? { text: "Complete", cls: "badge-green" }
//     : file && !hasNumber
//     ? { text: "Number missing", cls: "badge-yellow" }
//     : null;

//   return (
//     <div
//       className={`rounded-xl border p-4 ${
//         error ? "border-red-300 bg-red-50/60" : complete ? "border-green-300 bg-green-50/50" : "border-ink-200"
//       }`}
//     >
//       <div className="mb-3 flex items-center justify-between gap-2">
//         <h4 className="flex items-center gap-2 text-sm font-bold text-ink-950">
//           <Icon className="h-4 w-4 text-ink-500" /> {title}
//         </h4>
//         {status && (
//           <span className={status.cls}>
//             {complete && <CheckCircle2 className="h-3.5 w-3.5" />}
//             {status.text}
//           </span>
//         )}
//       </div>

//       <div className="grid gap-3 sm:grid-cols-2">
//         <div>
//           <label className="label">
//             {numberLabel} {file && <span className="text-red-500">*</span>}
//           </label>
//           <input
//             type="text"
//             className={`input ${
//               error || numberCheck === "mismatch" ? "!border-red-400 focus:!ring-red-300" : ""
//             } ${numberCheck === "match" ? "!border-green-500" : ""}`}
//             value={number}
//             onChange={(e) => onNumberChange(e.target.value)}
//             placeholder={numberPlaceholder}
//             maxLength={50}
//           />
//           {numberCheck === "checking" && (
//             <p className="mt-1 flex items-center gap-1 text-xs text-ink-500">
//               <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading {title.toLowerCase()} file…
//             </p>
//           )}
//           {numberCheck === "match" && (
//             <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-green-700">
//               <CheckCircle2 className="h-3.5 w-3.5" /> Matches the {title.toLowerCase()} file
//             </p>
//           )}
//           {numberCheck === "mismatch" && (
//             <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-red-600">
//               <XCircle className="h-3.5 w-3.5" /> Not match: this number is not in the {title.toLowerCase()} file
//             </p>
//           )}
//           {numberCheck === "unreadable" && (
//             <p className="mt-1 flex items-center gap-1 text-xs text-amber-700">
//               <AlertCircle className="h-3.5 w-3.5" /> Could not read the file to check the number
//             </p>
//           )}
//         </div>

//         <div>
//           <label className="label">{title} file</label>
//           {file ? (
//             <div className="flex items-center gap-2 rounded-lg border border-ink-300 bg-white px-3 py-2">
//               <Paperclip className="h-4 w-4 shrink-0 text-ink-500" />
//               <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink-900" title={file.name}>
//                 {file.name}
//               </span>
//               <button
//                 type="button"
//                 onClick={() => onFileChange(null)}
//                 aria-label={`Remove ${title.toLowerCase()} file`}
//                 className="rounded p-1 text-ink-500 hover:bg-red-50 hover:text-red-600"
//               >
//                 <X className="h-4 w-4" />
//               </button>
//             </div>
//           ) : (
//             <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-ink-300 bg-white px-3 py-2 text-sm text-ink-600 transition-colors hover:border-brand-500 hover:bg-brand-50">
//               <Upload className="h-4 w-4 shrink-0" />
//               <span>Upload PDF or image</span>
//               <input
//                 type="file"
//                 accept=".pdf,.jpg,.jpeg,.png"
//                 className="hidden"
//                 onChange={(e) => {
//                   onFileChange(e.target.files[0] || null);
//                   e.target.value = "";
//                 }}
//               />
//             </label>
//           )}
//         </div>
//       </div>

//       {error ? (
//         <p className="mt-2 flex items-start gap-1 text-xs font-semibold text-red-600">
//           <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" /> {error}
//         </p>
//       ) : (
//         <p className="mt-2 text-xs text-ink-500">PDF up to 10 MB · JPG/PNG up to 2 MB</p>
//       )}
//     </div>
//   );
// };

// const ReceivedPurchaseStock = () => {
//   const location = useLocation();
//   const navigate = useNavigate();
//   const { poData } = location?.state || {};
//   const [invoiceNumber, setInvoiceNumber] = useState("");
//   const [itemInputs, setItemInputs] = useState([]);
//   const [isSubmitting, setIsSubmitting] = useState(false);
//   const [billFile, setBillFile] = useState(null);
//   const [challanNumber, setChallanNumber] = useState("");
//   const [challanFile, setChallanFile] = useState(null);
//   const [docErrors, setDocErrors] = useState({ invoice: "", challan: "", general: "" });
//   const documentsRef = useRef(null);
//   const [filteredItems, setFilteredItems] = useState([]);
//   const [fetchVehicle, setFetchVehicle] = useState([]);
//   // Several vehicles can bring one delivery: [{ vehicleId, vehicleNo, partyName }]
//   const [selectedVehicles, setSelectedVehicles] = useState([]);
//   const [userWarehouseId, setUserWarehouseId] = useState(null);
//   const [containers, setContainers] = useState([]);
//   const [containersLoading, setContainersLoading] = useState(true);

//   // Search state
//   const [vehicleSearchTerm, setVehicleSearchTerm] = useState("");
//   const [isVehicleDropdownOpen, setIsVehicleDropdownOpen] = useState(false);
//   const vehicleSearchRef = useRef(null);

//   // Warehouse to Vehicle Warehouse mapping
//   const WAREHOUSE_VEHICLE_MAP = {
//     "697b06b52da83d53d0e30731": "p891225a-af11-11ef-a344-1a2cd4d9c0d8",
//     "67446a8b27dae6f7f4d985dd": "b691221b-af10-11ef-a344-1a2cd4d9c0d1",
//   };

//   // Target warehouses that require vehicle selection
//   const TARGET_WAREHOUSE_IDS = Object.keys(WAREHOUSE_VEHICLE_MAP);

//   // Get the vehicle warehouse ID based on user's warehouse
//   const getVehicleWarehouseId = (warehouseId) => {
//     return WAREHOUSE_VEHICLE_MAP[warehouseId] || null;
//   };

//   // Fetch vehicles from a specific warehouse
//   async function fetchVehiclesForWarehouse(vehicleWarehouseId) {
//     try {
//       const response = await fetch(
//         `https://logistics.umanerp.com/api/vehicleIN/getVehicleSummary?workLocation=${vehicleWarehouseId}`,
//         {
//           method: "post",
//           headers: {
//             "Content-Type": "application/json",
//           },
//         },
//       );
//       const data = await response.json();
//       return data.data || [];
//     } catch (error) {
//       console.error("Error fetching vehicles:", error);
//       return [];
//     }
//   }

//   // Fetch vehicles based on user's warehouse
//   async function fetchVehicles() {
//     try {
//       if (!userWarehouseId) return;

//       const vehicleWarehouseId = getVehicleWarehouseId(userWarehouseId);
//       if (!vehicleWarehouseId) {
//         setFetchVehicle([]);
//         return;
//       }

//       const vehicles = await fetchVehiclesForWarehouse(vehicleWarehouseId);
//       setFetchVehicle(vehicles);
//     } catch (error) {
//       console.error("Error fetching vehicles:", error);
//       setFetchVehicle([]);
//     }
//   }

//   // Get warehouse ID from logged-in user data
//   useEffect(() => {
//     setUserWarehouseId(getUserWarehouseId());
//   }, []);

//   // Fetch vehicles whenever userWarehouseId changes
//   useEffect(() => {
//     if (userWarehouseId && TARGET_WAREHOUSE_IDS.includes(userWarehouseId)) {
//       fetchVehicles();
//     } else {
//       setFetchVehicle([]);
//     }
//   }, [userWarehouseId]);

//   // Load the receiving warehouse's containers for the per-item container dropdown
//   useEffect(() => {
//     if (userWarehouseId === null) {
//       // Wait for the warehouse to be read; stop loading if none is assigned
//       if (!getUserWarehouseId()) setContainersLoading(false);
//       return;
//     }
//     const fetchContainers = async () => {
//       try {
//         setContainersLoading(true);
//         const response = await Api.get(containerListUrl(userWarehouseId));
//         setContainers(normalizeContainers(response.data));
//       } catch (error) {
//         console.error("Error fetching containers:", error);
//         setContainers([]);
//       } finally {
//         setContainersLoading(false);
//       }
//     };
//     fetchContainers();
//   }, [userWarehouseId]);

//   // Initialize items when poData changes
//   useEffect(() => {
//     if (poData?.items) {
//       const pendingItems = poData.items.filter(
//         (item) => toNum(item.quantity) > toNum(item.receivedQty),
//       );

//       setFilteredItems(pendingItems);
//       setItemInputs(
//         pendingItems.map(() => ({
//           receivedQty: "",
//           goodQty: "",
//           damagedQty: "0",
//           remarks: "",
//           containerIds: [],
//           containerQty: {},
//         })),
//       );
//     }
//   }, [poData]);

//   // Handle click outside vehicle dropdown
//   useEffect(() => {
//     const handleClickOutside = (event) => {
//       if (
//         vehicleSearchRef.current &&
//         !vehicleSearchRef.current.contains(event.target)
//       ) {
//         setIsVehicleDropdownOpen(false);
//       }
//     };
//     document.addEventListener("mousedown", handleClickOutside);
//     return () => document.removeEventListener("mousedown", handleClickOutside);
//   }, []);

//   // Filter vehicles based on search term
//   const filteredVehicles = fetchVehicle.filter((vehicle) => {
//     const searchLower = vehicleSearchTerm.toLowerCase();
//     return (
//       vehicle.vehicleNo?.toLowerCase().includes(searchLower) ||
//       vehicle.partyName?.toLowerCase().includes(searchLower) ||
//       vehicle.vehicleId?.toString().toLowerCase().includes(searchLower)
//     );
//   });

//   const isVehicleSelected = (vehicleId) =>
//     selectedVehicles.some((vehicle) => vehicle.vehicleId === vehicleId);

//   const toggleVehicle = (vehicleId, vehicleNo, partyName) => {
//     setSelectedVehicles((current) =>
//       current.some((vehicle) => vehicle.vehicleId === vehicleId)
//         ? current.filter((vehicle) => vehicle.vehicleId !== vehicleId)
//         : [...current, { vehicleId, vehicleNo, partyName }],
//     );
//   };

//   const handleVehicleSearchChange = (e) => {
//     setVehicleSearchTerm(e.target.value);
//     setIsVehicleDropdownOpen(true);
//   };

//   // Read the invoice file once per upload; the typed number is compared against it live
//   const [invoiceFileText, setInvoiceFileText] = useState({ status: "idle", text: "", ocr: false });
//   useEffect(() => {
//     if (!billFile) {
//       setInvoiceFileText({ status: "idle", text: "", ocr: false });
//       return;
//     }
//     let cancelled = false;
//     setInvoiceFileText({ status: "reading", text: "", ocr: false });
//     extractDocumentText(billFile)
//       .then(({ text, ocr }) => {
//         if (!cancelled) setInvoiceFileText({ status: "ready", text, ocr });
//       })
//       .catch((error) => {
//         console.error("Could not read invoice file:", error);
//         if (!cancelled) setInvoiceFileText({ status: "error", text: "", ocr: false });
//       });
//     return () => {
//       cancelled = true;
//     };
//   }, [billFile]);

//   let invoiceNumberCheck;
//   if (billFile && invoiceNumber.trim()) {
//     if (invoiceFileText.status === "reading") invoiceNumberCheck = "checking";
//     else if (invoiceFileText.status === "error") invoiceNumberCheck = "unreadable";
//     else if (invoiceFileText.status === "ready") {
//       invoiceNumberCheck = documentContainsNumber(invoiceFileText.text, invoiceNumber, {
//         ocr: invoiceFileText.ocr,
//       })
//         ? "match"
//         : "mismatch";
//     }
//   }

//   // The PO's vendor should be named on the invoice; checked once the file is read
//   const vendorMismatch =
//     !!billFile &&
//     !!poData?.vendorName &&
//     invoiceFileText.status === "ready" &&
//     !documentContainsName(invoiceFileText.text, poData.vendorName, { ocr: invoiceFileText.ocr });
//   const vendorMatch =
//     !!billFile && !!poData?.vendorName && invoiceFileText.status === "ready" && !vendorMismatch;

//   const clearDocError = (key) =>
//     setDocErrors((prev) => (prev[key] || prev.general ? { ...prev, [key]: "", general: "" } : prev));

//   // Reject a bad file before it is attached, so it never makes a round trip
//   const pickDocFile = (key, setter) => (file) => {
//     if (file) {
//       const fileError = validateDocFile(file);
//       if (fileError) {
//         setDocErrors((prev) => ({ ...prev, [key]: `${file.name}: ${fileError}` }));
//         return;
//       }
//     }
//     setter(file);
//     clearDocError(key);
//   };

//   const handleInputChange = (index, field, value) => {
//     setItemInputs((prev) => {
//       const updated = [...prev];
//       const current = { ...updated[index] };

//       // Keep goodQty in step with receivedQty unless the user changed it
//       if (field === "receivedQty") {
//         const prevReceived = toNum(current.receivedQty);
//         const currentGood = toNum(current.goodQty);
//         if (currentGood === 0 || qtyEquals(currentGood, prevReceived)) {
//           current.goodQty = value;
//         }
//       }

//       current[field] = value;

//       // Keep quantities of still-selected containers; give a newly added
//       // container whatever good quantity is not yet assigned
//       if (field === "containerIds") {
//         const prevQty = current.containerQty || {};
//         const nextQty = {};
//         value.forEach((id) => {
//           nextQty[id] = prevQty[id] ?? "";
//         });
//         const unassigned = toNum(current.goodQty) - getAssignedQty({ containerIds: value, containerQty: nextQty });
//         const added = value.find((id) => !(id in prevQty));
//         if (added && unassigned > 0) nextQty[added] = String(unassigned);
//         current.containerQty = nextQty;
//       }

//       updated[index] = syncSingleContainer(current);
//       return updated;
//     });
//   };

//   const handleContainerQtyChange = (index, containerId, value) => {
//     setItemInputs((prev) => {
//       const updated = [...prev];
//       const current = updated[index];
//       updated[index] = { ...current, containerQty: { ...current.containerQty, [containerId]: value } };
//       return updated;
//     });
//   };

//   // Fill every pending item with its full remaining quantity
//   const fillAllRemaining = () => {
//     setItemInputs((prev) =>
//       prev.map((input, i) => {
//         const remaining = String(calculateRemainingQty(filteredItems[i]));
//         return syncSingleContainer({ ...input, receivedQty: remaining, goodQty: remaining, damagedQty: "0" });
//       }),
//     );
//   };

//   const clearAllQuantities = () => {
//     setItemInputs((prev) =>
//       prev.map((input) =>
//         syncSingleContainer({ ...input, receivedQty: "", goodQty: "", damagedQty: "0", containerQty: {} }),
//       ),
//     );
//   };

//   const getContainerName = (id) => containers.find((c) => c.id === id)?.name ?? String(id);

//   // Backend expects stock as { "<container name>": "<qty>" }
//   const buildStock = (input) =>
//     (input.containerIds || []).reduce((stock, id) => {
//       const qty = toNum(input.containerQty?.[id]);
//       if (qty <= 0) return stock;
//       const name = getContainerName(id);
//       stock[name] = String(toNum(stock[name]) + qty);
//       return stock;
//     }, {});

//   const handleSubmit = async () => {
//     try {
//       setIsSubmitting(true);

//       if (filteredItems.length === 0) {
//         alert("No items to receive");
//         setIsSubmitting(false);
//         return;
//       }

//       const validationErrors = [];
//       const itemsToProcess = [];

//       filteredItems.forEach((item, i) => {
//         const input = itemInputs[i];
//         const remainingQty = calculateRemainingQty(item);

//         const receivedQty = toNum(input.receivedQty);
//         const goodQty = toNum(input.goodQty);
//         const damagedQty = toNum(input.damagedQty);

//         if (receivedQty <= 0) return;

//         if (receivedQty > remainingQty) {
//           validationErrors.push(
//             `Received quantity for ${item.itemName} cannot exceed remaining quantity (${remainingQty})`,
//           );
//         }

//         if (!qtyEquals(goodQty + damagedQty, receivedQty)) {
//           validationErrors.push(
//             `For ${item.itemName}, Good Qty + Damaged Qty must equal Received Qty`,
//           );
//         }

//         const containerError = getContainerError(input);
//         if (containerError) {
//           validationErrors.push(`For ${item.itemName}: ${containerError}`);
//         }

//         itemsToProcess.push({ index: i, item, input });
//       });

//       if (validationErrors.length > 0) {
//         alert(validationErrors.join("\n"));
//         setIsSubmitting(false);
//         return;
//       }

//       if (itemsToProcess.length === 0) {
//         alert("Please enter received quantity for at least one item");
//         setIsSubmitting(false);
//         return;
//       }

//       // Validate vehicle selection for target warehouses
//       if (TARGET_WAREHOUSE_IDS.includes(userWarehouseId) && selectedVehicles.length === 0) {
//         alert("Please select at least one vehicle number");
//         setIsSubmitting(false);
//         return;
//       }

//       // Documents: at least one file, and each file needs its own number
//       const nextDocErrors = { invoice: "", challan: "", general: "" };
//       if (billFile && !invoiceNumber.trim()) {
//         nextDocErrors.invoice = "Enter the invoice number for the attached invoice";
//       }
//       if (challanFile && !challanNumber.trim()) {
//         nextDocErrors.challan = "Enter the challan number for the attached challan";
//       }
//       if (!billFile && !challanFile) {
//         nextDocErrors.general = "Attach an invoice or a challan (or both) to receive this delivery";
//       }
//       if (nextDocErrors.invoice || nextDocErrors.challan || nextDocErrors.general) {
//         setDocErrors(nextDocErrors);
//         documentsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
//         setIsSubmitting(false);
//         return;
//       }

//       const itemsToSend = itemsToProcess.map(({ item, input }) => ({
//         purchaseOrderItemId: item.id,
//         itemId: item.itemId,
//         itemSource: item.itemSource,
//         itemName: item.itemName,
//         goodQty: toNum(input.goodQty),
//         damagedQty: toNum(input.damagedQty),
//         remarks: input.remarks || "",
//         stock: buildStock(input),
//       }));

//       const formData = new FormData();

//       formData.append("purchaseOrderId", poData.id);
//       formData.append("items", JSON.stringify(itemsToSend));
//       // A number without its file is accepted, so send whatever was typed
//       if (invoiceNumber.trim()) formData.append("invoiceNumber", invoiceNumber.trim());
//       if (challanNumber.trim()) formData.append("challanNumber", challanNumber.trim());

//       // Only append vehicle data if warehouse matches
//       if (TARGET_WAREHOUSE_IDS.includes(userWarehouseId)) {
//         // Several vehicles are sent comma-separated in the same fields
//         formData.append("vehicleId", selectedVehicles.map((v) => v.vehicleId).join(","));
//         formData.append("vehicleNumber", selectedVehicles.map((v) => v.vehicleNo).join(", "));
//         const vehicleWarehouseId = getVehicleWarehouseId(userWarehouseId);
//         if (vehicleWarehouseId) {
//           formData.append("vehicleWarehouseId", vehicleWarehouseId);
//         }
//       }

//       if (billFile) formData.append("billFile", billFile);
//       if (challanFile) formData.append("challanFile", challanFile);

//       // Content-Type is left to the browser so it adds the multipart boundary
//       const res = await Api.post("/v2/store-keeper/purchaseOrder/receive", formData);
//       const result = res.data || {};

//       // Receipt saved but warehouse stock update failed: warn, never offer a retry
//       if (result.stockUpdateFailed?.length) {
//         alert(`Warning: ${result.message || "Receipt saved, but the warehouse stock update failed."}`);
//         navigate(-1);
//         return;
//       }

//       const source = result.source || result.data?.source;
//       alert(
//         [
//           result.message || "Purchase stock received successfully!",
//           source?.sourcePoNumber && `Source PO ${source.sourcePoNumber} was also received.`,
//         ]
//           .filter(Boolean)
//           .join("\n"),
//       );
//       navigate(-1);
//     } catch (error) {
//       console.error("Submission error:", error);
//       const status = error?.response?.status;
//       const message = apiErrorText(error, "Submission failed");

//       // Duplicate invoice/challan number: show it against the field to fix.
//       // Files stay attached because the server deleted its copies.
//       if (status === 409 && /^invoice\b/i.test(message)) {
//         setDocErrors({ invoice: message, challan: "", general: "" });
//         documentsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
//         return;
//       }
//       if (status === 409 && /^challan\b/i.test(message)) {
//         setDocErrors({ invoice: "", challan: message, general: "" });
//         documentsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
//         return;
//       }

//       // PO closed or changed by someone else: go back so the list reloads it
//       if (status === 409 && /refresh|PO already/i.test(message)) {
//         alert(`${message}\n\nThe purchase order will be reloaded.`);
//         navigate(-1);
//         return;
//       }

//       alert(message);
//     } finally {
//       setIsSubmitting(false);
//     }
//   };

//   const handleCancel = () => {
//     navigate(-1);
//   };

//   function calculateRemainingQty(item) {
//     return toNum(item.quantity) - toNum(item.receivedQty);
//   }

//   const totalItemsCount = poData?.items?.length || 0;
//   const pendingItemsCount = filteredItems.length;
//   const fullyReceivedItemsCount = totalItemsCount - pendingItemsCount;

//   // Check if vehicle selection should be shown
//   const shouldShowVehicleSelection =
//     userWarehouseId && TARGET_WAREHOUSE_IDS.includes(userWarehouseId);

//   // Per-row validation state for inline feedback
//   const getRowState = (item, index) => {
//     const input = itemInputs[index] || {};
//     const received = toNum(input.receivedQty);
//     if (received <= 0) return { status: "skip" };
//     if (received > calculateRemainingQty(item)) {
//       return { status: "error", message: `Exceeds remaining (${calculateRemainingQty(item)})` };
//     }
//     const sum = toNum(input.goodQty) + toNum(input.damagedQty);
//     if (!qtyEquals(sum, received)) {
//       return { status: "error", message: `Good + Damaged = ${sum}, should be ${received}` };
//     }
//     const containerError = getContainerError(input);
//     if (containerError) return { status: "error", message: containerError };
//     return { status: "ok" };
//   };

//   const rowStates = filteredItems.map((item, i) => getRowState(item, i));
//   const receivingCount = rowStates.filter((s) => s.status !== "skip").length;
//   const errorCount = rowStates.filter((s) => s.status === "error").length;
//   const totals = itemInputs.reduce(
//     (acc, input, i) => {
//       if (rowStates[i]?.status === "skip") return acc;
//       acc.good += toNum(input.goodQty);
//       acc.damaged += toNum(input.damagedQty);
//       return acc;
//     },
//     { good: 0, damaged: 0 },
//   );

//   const invoiceComplete = !!billFile && !!invoiceNumber.trim();
//   const challanComplete = !!challanFile && !!challanNumber.trim();
//   const documentsReady =
//     (invoiceComplete || challanComplete) &&
//     !(billFile && !invoiceNumber.trim()) &&
//     !(challanFile && !challanNumber.trim());

//   const qtyInputClass = (hasError) =>
//     `input text-right tabular-nums ${hasError ? "!border-red-400 focus:!ring-red-300" : ""}`;

//   const renderRowStatus = (state) => {
//     if (state.status === "ok") {
//       return (
//         <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700">
//           <CheckCircle2 className="h-4 w-4" /> Ready
//         </span>
//       );
//     }
//     if (state.status === "error") {
//       return (
//         <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600">
//           <AlertCircle className="h-4 w-4 shrink-0" /> {state.message}
//         </span>
//       );
//     }
//     return <span className="text-xs text-ink-400">Skipped</span>;
//   };

//   const renderItemMeta = (item) =>
//     [item.modelNumber, item.hsnCode && `HSN ${item.hsnCode}`, item.unit]
//       .filter(Boolean)
//       .join(" · ");

//   if (!poData) {
//     return (
//       <div className="p-4 sm:p-6">
//         <div className="card mx-auto max-w-xl p-8 text-center">
//           <p className="font-semibold text-ink-900">No purchase order selected</p>
//           <p className="mt-1 text-sm text-ink-500">
//             Open this page from PO Stock Receiving to receive stock.
//           </p>
//           <button onClick={handleCancel} className="btn-outline mt-4">
//             <ArrowLeft className="h-4 w-4" /> Go back
//           </button>
//         </div>
//       </div>
//     );
//   }

//   return (
//     <div className="p-4 sm:p-6">
//       <div className="mx-auto max-w-[1600px] space-y-5">
//         {/* PO header */}
//         <div
//           className={`card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 ${
//             vendorMismatch ? "!border-red-300 !bg-red-50/60 ring-2 ring-red-200" : ""
//           }`}
//         >
//           <div className="flex min-w-0 items-start gap-3">
//             <button
//               onClick={handleCancel}
//               aria-label="Back"
//               className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink-200 text-ink-600 hover:bg-ink-100"
//             >
//               <ArrowLeft className="h-4 w-4" />
//             </button>
//             <div className="min-w-0">
//               <p className="text-xs font-medium uppercase tracking-wider text-ink-500">
//                 Receiving against
//               </p>
//               <h2 className="break-words text-lg font-bold text-ink-950">
//                 {poData.poNumber || "N/A"}
//               </h2>
//               <p className="break-words text-sm text-ink-600">
//                 {poData.vendorName && (
//                   <span
//                     className={
//                       vendorMismatch
//                         ? "rounded bg-red-100 px-1 font-semibold text-red-700"
//                         : vendorMatch
//                         ? "font-semibold text-green-700"
//                         : ""
//                     }
//                   >
//                     {poData.vendorName}
//                   </span>
//                 )}
//                 {poData.vendorName && poData.companyName && " · "}
//                 {poData.companyName}
//               </p>
//               {vendorMismatch && (
//                 <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-red-600">
//                   <XCircle className="h-3.5 w-3.5 shrink-0" /> Vendor not match: "{poData.vendorName}" is
//                   not found in the invoice file
//                 </p>
//               )}
//               {vendorMatch && (
//                 <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-green-700">
//                   <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Vendor matches the invoice file
//                 </p>
//               )}
//             </div>
//           </div>
//           <div className="flex flex-wrap gap-2">
//             <span className="badge-yellow">
//               {pendingItemsCount} item{pendingItemsCount !== 1 ? "s" : ""} pending
//             </span>
//             {fullyReceivedItemsCount > 0 && (
//               <span className="badge-green">
//                 <CheckCircle2 className="h-3.5 w-3.5" />
//                 {fullyReceivedItemsCount} fully received
//               </span>
//             )}
//           </div>
//         </div>

//         {filteredItems.length === 0 ? (
//           <div className="card py-16 text-center">
//             <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-600">
//               <CheckCircle2 className="h-6 w-6" />
//             </div>
//             <p className="font-semibold text-ink-800">All items already received</p>
//             <p className="text-sm text-ink-500">
//               There's nothing pending to receive on this purchase order.
//             </p>
//             <button onClick={handleCancel} className="btn-dark mt-4">
//               <ArrowLeft className="h-4 w-4" /> Go back
//             </button>
//           </div>
//         ) : (
//           <>
//             {/* Delivery details */}
//             <div className="card">
//               <div className="card-header">
//                 <h3 className="card-title">Delivery details</h3>
//               </div>
//               <div className="card-body space-y-4">
//                 {/* Vehicle selection - only for specific warehouses */}
//                 {shouldShowVehicleSelection && (
//                   <div className="relative lg:max-w-md" ref={vehicleSearchRef}>
//                     <label className="label">
//                       Vehicle numbers <span className="text-red-500">*</span>
//                     </label>
//                     <div className="relative">
//                       <Truck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
//                       <input
//                         type="text"
//                         className="input pl-9 pr-9"
//                         placeholder="Search vehicle or party…"
//                         value={vehicleSearchTerm}
//                         onChange={handleVehicleSearchChange}
//                         onFocus={() => setIsVehicleDropdownOpen(true)}
//                         autoComplete="off"
//                       />
//                       <button
//                         type="button"
//                         aria-label="Toggle vehicle list"
//                         className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-400 hover:text-ink-700"
//                         onClick={() => setIsVehicleDropdownOpen(!isVehicleDropdownOpen)}
//                       >
//                         <ChevronDown
//                           className={`h-4 w-4 transition-transform ${isVehicleDropdownOpen ? "rotate-180" : ""}`}
//                         />
//                       </button>
//                     </div>

//                     {isVehicleDropdownOpen && (
//                       <div className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-ink-200 bg-white py-1 shadow-pop animate-slideDown">
//                         {filteredVehicles.length > 0 ? (
//                           filteredVehicles.map((vehicle) => {
//                             const checked = isVehicleSelected(vehicle.vehicleId);
//                             return (
//                               <button
//                                 type="button"
//                                 key={vehicle.vehicleId}
//                                 role="option"
//                                 aria-selected={checked}
//                                 className={`flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-brand-50 ${
//                                   checked ? "bg-brand-50" : ""
//                                 }`}
//                                 onClick={() =>
//                                   toggleVehicle(
//                                     vehicle.vehicleId,
//                                     vehicle.vehicleNo,
//                                     vehicle.partyName,
//                                   )
//                                 }
//                               >
//                                 <input
//                                   type="checkbox"
//                                   checked={checked}
//                                   readOnly
//                                   tabIndex={-1}
//                                   className="h-4 w-4 flex-none accent-brand-500"
//                                 />
//                                 <span className="min-w-0">
//                                   <span className="block text-sm font-semibold text-ink-900">
//                                     {vehicle.vehicleNo}
//                                   </span>
//                                   <span className="block truncate text-xs text-ink-500">
//                                     {vehicle.partyName}
//                                   </span>
//                                 </span>
//                               </button>
//                             );
//                           })
//                         ) : (
//                           <div className="px-3 py-3 text-sm text-ink-500">
//                             {fetchVehicle.length === 0
//                               ? "No vehicles available for this warehouse"
//                               : "No matching vehicles found"}
//                           </div>
//                         )}
//                       </div>
//                     )}

//                     {selectedVehicles.length > 0 && (
//                       <div className="mt-2 flex flex-wrap gap-1.5">
//                         {selectedVehicles.map((vehicle) => (
//                           <span
//                             key={vehicle.vehicleId}
//                             title={vehicle.partyName}
//                             className="inline-flex items-center gap-1 rounded-md border border-brand-200 bg-brand-50 py-0.5 pl-2 pr-1 text-xs font-semibold uppercase text-ink-900"
//                           >
//                             {vehicle.vehicleNo}
//                             <button
//                               type="button"
//                               aria-label={`Remove ${vehicle.vehicleNo}`}
//                               className="rounded px-1 text-ink-500 hover:bg-brand-100 hover:text-ink-900"
//                               onClick={() =>
//                                 toggleVehicle(vehicle.vehicleId, vehicle.vehicleNo, vehicle.partyName)
//                               }
//                             >
//                               ×
//                             </button>
//                           </span>
//                         ))}
//                       </div>
//                     )}

//                     <p className="mt-1 text-xs text-ink-500">
//                       {selectedVehicles.length > 0 ? (
//                         <span className="font-medium text-green-700">
//                           ✓ {selectedVehicles.length} vehicle(s) selected
//                         </span>
//                       ) : (
//                         `${fetchVehicle.length} vehicle(s) available`
//                       )}
//                     </p>
//                   </div>
//                 )}


//                 <div ref={documentsRef}>
//                   <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
//                     <p className="text-sm font-semibold text-ink-900">
//                       Delivery documents <span className="text-red-500">*</span>
//                     </p>
//                     <p className="text-xs text-ink-500">
//                       Attach an invoice, a challan, or both. Each attached file needs its number.
//                     </p>
//                   </div>
//                   <div className="grid gap-4 lg:grid-cols-2">
//                     <DocumentGroup
//                       title="Invoice"
//                       icon={FileText}
//                       numberLabel="Invoice number"
//                       numberPlaceholder="Supplier's invoice number"
//                       number={invoiceNumber}
//                       onNumberChange={(v) => {
//                         setInvoiceNumber(v);
//                         clearDocError("invoice");
//                       }}
//                       file={billFile}
//                       onFileChange={pickDocFile("invoice", setBillFile)}
//                       error={docErrors.invoice}
//                       numberCheck={invoiceNumberCheck}
//                     />
//                     <DocumentGroup
//                       title="Challan"
//                       icon={ScrollText}
//                       numberLabel="Challan number"
//                       numberPlaceholder="Delivery challan number"
//                       number={challanNumber}
//                       onNumberChange={(v) => {
//                         setChallanNumber(v);
//                         clearDocError("challan");
//                       }}
//                       file={challanFile}
//                       onFileChange={pickDocFile("challan", setChallanFile)}
//                       error={docErrors.challan}
//                     />
//                   </div>
//                   {docErrors.general && (
//                     <p className="mt-2 flex items-center gap-1 text-sm font-semibold text-red-600">
//                       <AlertCircle className="h-4 w-4 shrink-0" /> {docErrors.general}
//                     </p>
//                   )}
//                 </div>
//               </div>
//             </div>

//             {/* Items */}
//             <div className="card overflow-hidden">
//               <div className="flex flex-col gap-2 border-b border-ink-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
//                 <div>
//                   <h3 className="text-base font-bold text-ink-950">Items to receive</h3>
//                   <p className="text-xs text-ink-500">
//                     Enter quantities only for items in this delivery. Leave the rest empty to skip.
//                   </p>
//                 </div>
//                 <div className="flex gap-2">
//                   <button type="button" onClick={fillAllRemaining} className="btn-outline px-3 py-1.5 text-xs">
//                     Fill all remaining
//                   </button>
//                   {receivingCount > 0 && (
//                     <button type="button" onClick={clearAllQuantities} className="btn-outline px-3 py-1.5 text-xs">
//                       Clear
//                     </button>
//                   )}
//                 </div>
//               </div>

//               <div className="divide-y divide-ink-200">
//                 {filteredItems.map((item, index) => {
//                   const input = itemInputs[index] || {};
//                   const remainingQty = calculateRemainingQty(item);
//                   const orderedQty = toNum(item.quantity);
//                   const alreadyReceived = toNum(item.receivedQty);
//                   const state = rowStates[index];
//                   const isError = state.status === "error";
//                   const isReady = state.status === "ok";
//                   const receivedPct = orderedQty > 0 ? Math.min(100, (alreadyReceived / orderedQty) * 100) : 0;
//                   const nowPct =
//                     orderedQty > 0
//                       ? Math.min(100 - receivedPct, (toNum(input.receivedQty) / orderedQty) * 100)
//                       : 0;

//                   return (
//                     <div
//                       key={item.id}
//                       className={`relative grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)] lg:gap-8 ${
//                         isError ? "bg-red-50/70" : isReady ? "bg-green-50/60" : ""
//                       }`}
//                     >
//                       <span
//                         className={`absolute inset-y-0 left-0 w-1 ${
//                           isError ? "bg-red-500" : isReady ? "bg-green-500" : "bg-transparent"
//                         }`}
//                       />

//                       {/* Item info + progress */}
//                       <div className="min-w-0">
//                         <div className="flex items-start gap-3">
//                           <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-950 text-[11px] font-bold text-brand-400">
//                             {index + 1}
//                           </span>
//                           <div className="min-w-0 flex-1">
//                             <div className="break-words text-base font-bold text-ink-950">{item.itemName}</div>
//                             {renderItemMeta(item) && (
//                               <div className="text-xs font-medium text-ink-600">{renderItemMeta(item)}</div>
//                             )}
//                             {/* itemDetail first; fall back to description when itemDetail is empty */}
//                             {(String(item.itemDetail ?? "").trim() || String(item.description ?? "").trim()) ? (
//                               <div className="mt-1 whitespace-pre-line break-words text-xs leading-relaxed text-ink-500">
//                                 {String(item.itemDetail ?? "").trim() || String(item.description ?? "").trim()}
//                               </div>
//                             ) : (
//                               <div className="mt-1 text-xs italic text-ink-400">Description not available</div>
//                             )}
//                           </div>
//                         </div>

//                         <div className="mt-3 grid grid-cols-3 gap-2">
//                           <div className="rounded-lg border border-ink-200 bg-white px-2 py-1.5 text-center">
//                             <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-500">Ordered</div>
//                             <div className="font-bold tabular-nums text-ink-950">{orderedQty}</div>
//                           </div>
//                           <div className="rounded-lg border border-ink-200 bg-white px-2 py-1.5 text-center">
//                             <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-500">Received</div>
//                             <div className="font-bold tabular-nums text-green-700">{alreadyReceived}</div>
//                           </div>
//                           <div className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1.5 text-center">
//                             <div className="text-[10px] font-semibold uppercase tracking-wider text-orange-700">Remaining</div>
//                             <div className="font-bold tabular-nums text-orange-600">{remainingQty}</div>
//                           </div>
//                         </div>

//                         {/* Already received (green) + receiving now (yellow) */}
//                         <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-ink-200">
//                           <div className="h-full bg-green-500" style={{ width: `${receivedPct}%` }} />
//                           <div className="h-full bg-brand-400 transition-all" style={{ width: `${nowPct}%` }} />
//                         </div>
//                       </div>

//                       {/* Entry fields */}
//                       <div className="min-w-0">
//                         <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-[minmax(150px,1fr)_minmax(110px,0.8fr)_minmax(110px,0.8fr)_minmax(200px,1.6fr)]">
//                           <div className="col-span-2 sm:col-span-1">
//                             <label className="label">Receiving now</label>
//                             <div className="relative">
//                               <input
//                                 type="number"
//                                 min="0"
//                                 max={remainingQty}
//                                 step="any"
//                                 className={`${qtyInputClass(isError)} pr-16 font-semibold`}
//                                 value={input.receivedQty || ""}
//                                 onChange={(e) => handleInputChange(index, "receivedQty", e.target.value)}
//                                 placeholder="0"
//                               />
//                               <button
//                                 type="button"
//                                 onClick={() => handleInputChange(index, "receivedQty", String(remainingQty))}
//                                 title="Receive full remaining quantity"
//                                 className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-ink-950 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-brand-400 hover:bg-ink-800"
//                               >
//                                 Max
//                               </button>
//                             </div>
//                           </div>
//                           <div>
//                             <label className="label">Good</label>
//                             <input
//                               type="number"
//                               min="0"
//                               max={remainingQty}
//                               step="any"
//                               className={qtyInputClass(isError)}
//                               value={input.goodQty || ""}
//                               onChange={(e) => handleInputChange(index, "goodQty", e.target.value)}
//                               disabled={!input.receivedQty}
//                               placeholder="0"
//                             />
//                           </div>
//                           <div>
//                             <label className="label">Damaged</label>
//                             <input
//                               type="number"
//                               min="0"
//                               max={remainingQty}
//                               step="any"
//                               className={qtyInputClass(isError)}
//                               value={input.damagedQty || ""}
//                               onChange={(e) => handleInputChange(index, "damagedQty", e.target.value)}
//                               disabled={!input.receivedQty}
//                               placeholder="0"
//                             />
//                           </div>
//                           <div className="col-span-2 sm:col-span-3 xl:col-span-1">
//                             <label className="label">Containers</label>
//                             <ContainerMultiSelect
//                               options={containers}
//                               loading={containersLoading}
//                               value={input.containerIds}
//                               onChange={(ids) => handleInputChange(index, "containerIds", ids)}
//                             />
//                           </div>
//                         </div>

//                         {input.containerIds?.length > 0 && (
//                           <div className="mt-3 rounded-lg border border-ink-300 bg-white p-3">
//                             <div className="mb-2 flex items-center justify-between gap-2 text-xs">
//                               <span className="font-semibold uppercase tracking-wider text-ink-600">
//                                 Good qty by container
//                               </span>
//                               <span
//                                 className={`font-bold tabular-nums ${
//                                   qtyEquals(getAssignedQty(input), toNum(input.goodQty))
//                                     ? "text-green-700"
//                                     : "text-red-600"
//                                 }`}
//                               >
//                                 {getAssignedQty(input)} / {toNum(input.goodQty)}
//                               </span>
//                             </div>
//                             <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
//                               {input.containerIds.map((id) => (
//                                 <div key={id} className="flex items-center gap-2">
//                                   <span className="min-w-0 flex-1 truncate rounded-lg bg-brand-300 px-2 py-2 text-xs font-bold text-ink-950">
//                                     {getContainerName(id)}
//                                   </span>
//                                   <input
//                                     type="number"
//                                     min="0"
//                                     step="any"
//                                     className="input w-28 text-right font-semibold tabular-nums"
//                                     value={input.containerQty?.[id] ?? ""}
//                                     onChange={(e) => handleContainerQtyChange(index, id, e.target.value)}
//                                     disabled={input.containerIds.length === 1}
//                                     title={input.containerIds.length === 1 ? "Matches good qty automatically" : undefined}
//                                     placeholder="0"
//                                   />
//                                 </div>
//                               ))}
//                             </div>
//                           </div>
//                         )}

//                         <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
//                           <div className="min-w-0 flex-1">
//                             <label className="label">Remarks</label>
//                             <input
//                               type="text"
//                               className="input"
//                               value={input.remarks || ""}
//                               onChange={(e) => handleInputChange(index, "remarks", e.target.value)}
//                               placeholder="Optional note for this item"
//                             />
//                           </div>
//                           <div className="sm:w-56 sm:pb-2.5">{renderRowStatus(state)}</div>
//                         </div>
//                       </div>
//                     </div>
//                   );
//                 })}
//               </div>
//             </div>

//             {/* Sticky footer */}
//             <div className="sticky bottom-0 z-20 -mx-4 border-t border-ink-200 bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:shadow-pop">
//               <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
//                 <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
//                   <span className="text-ink-600">
//                     Receiving{" "}
//                     <span className="font-semibold text-ink-950">
//                       {receivingCount} of {pendingItemsCount}
//                     </span>{" "}
//                     items
//                   </span>
//                   {receivingCount > 0 && (
//                     <>
//                       <span className="text-ink-600">
//                         Good <span className="font-semibold tabular-nums text-green-700">{totals.good}</span>
//                       </span>
//                       <span className="text-ink-600">
//                         Damaged <span className="font-semibold tabular-nums text-red-600">{totals.damaged}</span>
//                       </span>
//                     </>
//                   )}
//                   {!documentsReady && (
//                     <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
//                       <Paperclip className="h-4 w-4" /> Add an invoice or challan with its number
//                     </span>
//                   )}
//                   {errorCount > 0 && (
//                     <span className="inline-flex items-center gap-1 font-semibold text-red-600">
//                       <AlertCircle className="h-4 w-4" /> {errorCount} row{errorCount !== 1 ? "s" : ""} need fixing
//                     </span>
//                   )}
//                 </div>
//                 <div className="flex gap-2">
//                   <button type="button" onClick={handleCancel} className="btn-outline flex-1 sm:flex-none">
//                     Cancel
//                   </button>
//                   <button
//                     type="button"
//                     onClick={handleSubmit}
//                     disabled={isSubmitting || !documentsReady}
//                     title={documentsReady ? undefined : "Attach an invoice or a challan with its number"}
//                     className="btn-primary flex-1 sm:flex-none sm:px-6"
//                   >
//                     {isSubmitting ? (
//                       <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink-950/30 border-t-ink-950" />
//                     ) : (
//                       <PackageCheck className="h-4 w-4" />
//                     )}
//                     {isSubmitting ? "Processing…" : "Submit delivery"}
//                   </button>
//                 </div>
//               </div>
//             </div>
//           </>
//         )}
//       </div>
//     </div>
//   );
// };

// export default ReceivedPurchaseStock;
