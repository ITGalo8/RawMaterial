import React, { useState, useCallback, useEffect } from 'react';
import * as XLSX from 'xlsx';
import Api from '../../auth/Api';

// Helper to clean and parse numeric values (removes commas, spaces)
const parseNumericAmount = (value) => {
  if (value === null || value === undefined || value === '') return 0;
  const str = String(value).replace(/,/g, '').trim();
  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
};

// Round to max 2 decimals and avoid floating point noise (18.000000000000004 -> 18)
const roundTo2 = (n) => String(Math.round(n * 100) / 100);

/**
 * Normalize GST Rate to a whole-number percentage string.
 *   Excel shows 18%   (stored as 0.18)  -> "18"
 *   Excel shows 0%    (stored as 0)     -> "0"
 *   Excel shows 18    (plain number)    -> "18"
 *   Text "18%"                          -> "18"
 *
 * @param {*} rawValue       value from sheet_to_json (raw, e.g. 0.18)
 * @param {*} formattedValue value from sheet_to_json with raw:false (what Excel shows, e.g. "18%")
 */
const normalizeGstRate = (rawValue, formattedValue) => {
  // 1) Best source: the text exactly as Excel displays it (e.g. "18%")
  const formattedStr = String(formattedValue ?? '').replace(/,/g, '').trim();
  if (formattedStr.endsWith('%')) {
    const n = parseFloat(formattedStr.replace('%', ''));
    if (!isNaN(n)) return roundTo2(n);
  }

  // 2) Fallback: use the raw value
  if (rawValue === null || rawValue === undefined || rawValue === '') return '';

  const str = String(rawValue).replace(/,/g, '').trim();
  const hasPercentSign = str.endsWith('%');
  const num = parseFloat(str.replace('%', ''));
  if (isNaN(num)) return '';

  // Text like "18%" -> already a whole number
  if (hasPercentSign) return roundTo2(num);

  // Percent-formatted cell read as fraction (0.18 -> 18)
  if (num > 0 && num < 1) return roundTo2(num * 100);

  // Plain number: 18, 0, 5, 12, 28
  return roundTo2(num);
};

const normalizeExpectedDeliveryDate = (value) => {
  if (value === null || value === undefined || value === '') return '';

  // Excel serial date number (e.g. 45900)
  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) return '';
    const mm = String(parsed.m).padStart(2, '0');
    const dd = String(parsed.d).padStart(2, '0');
    return `${parsed.y}-${mm}-${dd}`;
  }

  // JS Date object (if cellDates option is used)
  if (value instanceof Date && !isNaN(value.getTime())) {
    const mm = String(value.getMonth() + 1).padStart(2, '0');
    const dd = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${mm}-${dd}`;
  }

  const str = String(value).trim();
  if (!str) return '';

  // Expected format: mm/dd/yyyy (also tolerate m/d/yyyy)
  const mdy = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const [, m, d, y] = mdy;
    const month = parseInt(m, 10);
    const day = parseInt(d, 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return '';
  }

  // Already in yyyy-mm-dd - accept as-is
  const ymd = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (ymd) {
    const [, y, m, d] = ymd;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  return '';
};

// GST Type options exactly as used by the "Select GST Type" dropdown.
// The form binds by `value` (e.g. "IGST_18"), not by the displayed `label`
// (e.g. "IGST 18%") - so uploads must be mapped from label -> value.
const GST_TYPE_OPTIONS = [
  { value: 'IGST_5', label: 'IGST 5%' },
  { value: 'IGST_12', label: 'IGST 12%' },
  { value: 'IGST_18', label: 'IGST 18%' },
  { value: 'IGST_28', label: 'IGST 28%' },
  { value: 'IGST_EXEMPTED', label: 'IGST Exempted' },
  { value: 'LGST_5', label: 'LGST 5%' },
  { value: 'LGST_12', label: 'LGST 12%' },
  { value: 'LGST_18', label: 'LGST 18%' },
  { value: 'LGST_28', label: 'LGST 28%' },
  { value: 'LGST_EXEMPTED', label: 'LGST Exempted' },
  { value: 'IGST_ITEMWISE', label: 'IGST Itemwise' },
  { value: 'LGST_ITEMWISE', label: 'LGST Itemwise' },
];

const VALID_GST_TYPE_LABELS = GST_TYPE_OPTIONS.map(o => o.label);

// Look up the display label for a stored GST Type value (for previews)
const getGstTypeLabel = (value) =>
  GST_TYPE_OPTIONS.find(o => o.value === value)?.label || value;

// Compare unit names ignoring case and extra spaces ("metric  ton (mt)" == "Metric Ton (MT)")
const unitKey = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

// Row numbers as short ranges: [1,2,3,5,7,8] -> "1-3, 5, 7-8"
const formatRowRanges = (rows) => {
  const sorted = [...new Set(rows)].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(j > i ? `${sorted[i]}-${sorted[j]}` : `${sorted[i]}`);
    i = j;
  }
  return parts;
};

// Closest unit name for a wrong one: "No." -> "Nos", "kgs" -> "Kg", "mtr." -> "Mtr"
const suggestUnit = (raw, names) => {
  const bare = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const r = bare(raw);
  if (!r) return '';
  return (
    names.find((n) => bare(n) === r) ||
    names.find((n) => bare(n).startsWith(r)) ||
    names.find((n) => r.startsWith(bare(n))) ||
    ''
  );
};

const ExcelPurchaseOrderUpload = ({
  onSuccess,
  onClose,
  vendorList,
  companyList,
  warehouseList,
  itemList,
  onAutoFill
}) => {
  const [file, setFile] = useState(null);
  const [previewData, setPreviewData] = useState([]);
  const [step, setStep] = useState(1);
  const [results, setResults] = useState(null);
  const [groupedData, setGroupedData] = useState([]);

  // Valid units come from the unit master; an Excel unit must match one of these names
  const [unitNames, setUnitNames] = useState([]);
  const [unitsStatus, setUnitsStatus] = useState('loading'); // loading | ready | error

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await Api.get('/common/unit/view');
        const names = (res?.data?.data || []).map((u) => String(u?.name ?? '').trim()).filter(Boolean);
        if (cancelled) return;
        setUnitNames(names);
        setUnitsStatus(names.length ? 'ready' : 'error');
      } catch (error) {
        console.error('Error fetching units:', error);
        if (!cancelled) setUnitsStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Excel unit -> the exact name from the unit master, or '' when it doesn't match
  const matchUnit = useCallback(
    (value) => unitNames.find((name) => unitKey(name) === unitKey(value)) || '',
    [unitNames],
  );

  // Download template with multi-item support and other charges columns
  const downloadTemplate = useCallback(() => {
    const template = [
      {
        'PO Reference': 'PO-001',
        'Company Name': 'ABC Corp',
        'Vendor Name': 'Supplier Ltd',
        'GST Type': 'IGST 18%',
        'Currency': 'INR',
        'Exchange Rate': '1.00',
        'Warehouse Name': 'Main Warehouse',
        'Expected Delivery Date': '09/01/2026',
        'Payment Terms': '60 Days Credit',
        'Delivery Terms': 'Immediate',
        'Warranty': '1 Year',
        'Contact Person': 'John Doe',
        'Contact Number': '9876543210',
        'Item Name': 'Panel Main Tube',
        'HSN Code': '12345678',
        'Model Number': 'MODEL001',
        'Unit': 'Kg',
        'Quantity': '100',
        'Rate': '500.00',
        'GST Rate (%)': '18',
        'Item Description': 'High quality raw material',
        'Other Charge Name': 'Freight',
        'Other Charge Amount': '1000'
      },
      {
        'PO Reference': 'PO-001',
        'Company Name': 'ABC Corp',
        'Vendor Name': 'Supplier Ltd',
        'GST Type': 'IGST 18%',
        'Currency': 'INR',
        'Exchange Rate': '1.00',
        'Warehouse Name': 'Main Warehouse',
        'Expected Delivery Date': '09/01/2026',
        'Payment Terms': '60 Days Credit',
        'Delivery Terms': 'Immediate',
        'Warranty': '1 Year',
        'Contact Person': 'John Doe',
        'Contact Number': '9876543210',
        'Item Name': 'Panel Purlin (HDG)',
        'HSN Code': '87654321',
        'Model Number': 'MODEL002',
        'Unit': 'Kg',
        'Quantity': '101',
        'Rate': '500.01',
        'GST Rate (%)': '18',
        'Item Description': 'Premium quality material',
        'Other Charge Name': 'Packaging',
        'Other Charge Amount': '500'
      },
    ];

    const ws = XLSX.utils.json_to_sheet(template);

    // Set column widths
    const colWidths = [
      { wch: 15 }, // PO Reference
      { wch: 20 }, // Company Name
      { wch: 20 }, // Vendor Name
      { wch: 15 }, // GST Type
      { wch: 12 }, // Currency
      { wch: 15 }, // Exchange Rate
      { wch: 20 }, // Warehouse Name
      { wch: 22 }, // Expected Delivery Date
      { wch: 18 }, // Payment Terms
      { wch: 15 }, // Delivery Terms
      { wch: 15 }, // Warranty
      { wch: 18 }, // Contact Person
      { wch: 18 }, // Contact Number
      { wch: 30 }, // Item Name
      { wch: 15 }, // HSN Code
      { wch: 18 }, // Model Number
      { wch: 12 }, // Unit
      { wch: 12 }, // Quantity
      { wch: 15 }, // Rate
      { wch: 15 }, // GST Rate (%)
      { wch: 40 }, // Item Description
      { wch: 30 }, // Other Charge Name
      { wch: 20 }, // Other Charge Amount
    ];

    ws['!cols'] = colWidths;

    // Add a second sheet listing the valid GST Type values, for reference
    const gstTypeSheet = XLSX.utils.aoa_to_sheet([
      ['Valid GST Type Values'],
      ...VALID_GST_TYPE_LABELS.map(t => [t])
    ]);
    gstTypeSheet['!cols'] = [{ wch: 20 }];

    // And a sheet listing the valid Unit values (from the unit master)
    const unitSheet = XLSX.utils.aoa_to_sheet([
      ['Valid Unit Values'],
      ...unitNames.map(u => [u])
    ]);
    unitSheet['!cols'] = [{ wch: 22 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Purchase Orders');
    XLSX.utils.book_append_sheet(wb, gstTypeSheet, 'GST Type Reference');
    XLSX.utils.book_append_sheet(wb, unitSheet, 'Unit Reference');
    XLSX.writeFile(wb, 'purchase_order_template.xlsx');
  }, [unitNames]);

  // Normalize a GST Type input to the internal option value (e.g. "IGST_18").
  // Accepts the display label ("IGST 18%"), the raw value ("IGST_18"), or
  // minor case/spacing variations - matches against both label and value.
  const normalizeGstType = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const collapsed = raw.replace(/\s+/g, ' ').toLowerCase();
    const collapsedNoUnderscore = collapsed.replace(/_/g, ' ');

    const match = GST_TYPE_OPTIONS.find(o => {
      const label = o.label.toLowerCase();
      const val = o.value.toLowerCase().replace(/_/g, ' ');
      return label === collapsed || val === collapsed || val === collapsedNoUnderscore;
    });

    return match ? match.value : '';
  };

  // Read Excel file - ALL fields are now safely converted to String
  const readExcelFile = useCallback((file) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];

        // Raw values (e.g. 18% cell -> 0.18)
        const jsonData = XLSX.utils.sheet_to_json(firstSheet);
        // Formatted values exactly as Excel displays them (e.g. 18% cell -> "18%")
        // Used only for the GST Rate column so 18% stays 18, not 0.18.
        const formattedData = XLSX.utils.sheet_to_json(firstSheet, { raw: false });

        if (jsonData.length === 0) {
          alert('The Excel file is empty');
          return;
        }

        // Validate headers
        const headers = Object.keys(jsonData[0]);

        const requiredHeaders = [
          'Company Name', 'Vendor Name', 'GST Type', 'Item Name',
          'Unit', 'Quantity', 'Rate'
        ];

        const missingHeaders = requiredHeaders.filter(
          header => !headers.some(h => h.trim() === header)
        );

        if (missingHeaders.length > 0) {
          alert(`Missing required columns: ${missingHeaders.join(', ')}`);
          return;
        }

        // Map and validate data - all fields are String() to avoid .trim() errors
        const mappedData = jsonData.map((row, index) => {
          const company = companyList?.find(c =>
            c.companyName?.toLowerCase() === String(row['Company Name'] || '').toLowerCase()
          );
          const vendor = vendorList?.find(v =>
            v.displayName?.toLowerCase() === String(row['Vendor Name'] || '').toLowerCase()
          );
          const warehouse = warehouseList?.find(w =>
            w.label?.toLowerCase() === String(row['Warehouse Name'] || '').toLowerCase()
          );
          const item = itemList?.find(i =>
            i.name?.toLowerCase() === String(row['Item Name'] || '').toLowerCase()
          );

          return {
            rowIndex: index + 2,
            poReference: String(row['PO Reference'] || `PO-${Date.now()}-${index}`),
            companyId: company?.id || '',
            companyName: String(row['Company Name'] || ''),
            vendorId: vendor?.id || '',
            vendorName: String(row['Vendor Name'] || ''),
            gstType: normalizeGstType(row['GST Type']),
            gstTypeRaw: String(row['GST Type'] || ''),
            currency: String(row['Currency'] || 'INR'),
            exchangeRate: String(row['Exchange Rate'] ?? '1.00'),
            warehouseId: warehouse?.value || '',
            warehouseName: String(row['Warehouse Name'] || ''),
            expectedDeliveryDateRaw: String(row['Expected Delivery Date'] || ''),
            expectedDeliveryDate: normalizeExpectedDeliveryDate(row['Expected Delivery Date']),
            paymentTerms: String(row['Payment Terms'] || ''),
            deliveryTerms: String(row['Delivery Terms'] || ''),
            warranty: String(row['Warranty'] || ''),
            contactPerson: String(row['Contact Person'] || ''),
            cellNo: String(row['Contact Number'] || ''),
            itemId: item?.id || '',
            itemName: String(row['Item Name'] || ''),
            hsnCode: String(row['HSN Code'] || ''),
            modelNumber: String(row['Model Number'] || ''),
            // Matched to the unit master's exact name; '' when it isn't a valid unit
            unit: matchUnit(row['Unit']),
            unitRaw: String(row['Unit'] ?? '').trim(),
            // Use ?? so a legitimate numeric 0 doesn't get collapsed to ''
            quantity: String(row['Quantity'] ?? ''),
            rate: String(row['Rate'] ?? ''),
            // 18% in Excel -> "18" (not "0.18"); 0% -> "0"
            gstRate: normalizeGstRate(
              row['GST Rate (%)'],
              formattedData[index]?.['GST Rate (%)']
            ),
            itemDetail: String(row['Item Description'] || ''),
            otherChargeName: String(row['Other Charge Name'] || ''),
            otherChargeAmount: String(row['Other Charge Amount'] ?? ''),
            _raw: row
          };
        });

        // Group by PO Reference
        const grouped = groupByPOReference(mappedData);
        setGroupedData(grouped);
        setPreviewData(mappedData);
        setStep(2);
      } catch (error) {
        console.error('Error reading Excel file:', error);
        alert('Error reading Excel file. Please check the format.');
      }
    };

    reader.readAsArrayBuffer(file);
  }, [companyList, vendorList, warehouseList, itemList, matchUnit]);

  // Handle file upload
  const handleFileUpload = useCallback((event) => {
    const selectedFile = event.target.files[0];
    if (!selectedFile) return;

    const validTypes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv'
    ];

    if (!validTypes.includes(selectedFile.type) && !selectedFile.name.match(/\.(xlsx|xls|csv)$/)) {
      alert('Please upload a valid Excel or CSV file');
      return;
    }

    if (selectedFile.size > 10 * 1024 * 1024) {
      alert('File size should be less than 10MB');
      return;
    }

    // Units are needed to check the Unit column
    if (unitsStatus !== 'ready') {
      alert(
        unitsStatus === 'loading'
          ? 'Units are still loading. Please try again in a moment.'
          : 'Could not load the unit list, so the Unit column cannot be checked. Please reload the page and try again.'
      );
      event.target.value = '';
      return;
    }

    setFile(selectedFile);
    readExcelFile(selectedFile);
  }, [readExcelFile, unitsStatus]);

  // Group data by PO Reference
  const groupByPOReference = (data) => {
    const groups = {};

    data.forEach(row => {
      const key = row.poReference;
      if (!groups[key]) {
        groups[key] = {
          poReference: key,
          rows: [],
          companyId: row.companyId,
          companyName: row.companyName,
          vendorId: row.vendorId,
          vendorName: row.vendorName,
          gstType: row.gstType,
          gstTypeRaw: row.gstTypeRaw,
          currency: row.currency,
          exchangeRate: row.exchangeRate,
          warehouseId: row.warehouseId,
          warehouseName: row.warehouseName,
          expectedDeliveryDate: row.expectedDeliveryDate,
          expectedDeliveryDateRaw: row.expectedDeliveryDateRaw,
          paymentTerms: row.paymentTerms,
          deliveryTerms: row.deliveryTerms,
          warranty: row.warranty,
          contactPerson: row.contactPerson,
          cellNo: row.cellNo,
          otherCharges: [], // will collect unique charges
          isValid: true,
          errors: [],
          rowIssues: []
        };
      }
      groups[key].rows.push(row);

      // Collect other charge if present
      const chargeName = row.otherChargeName?.trim();
      const chargeAmountRaw = row.otherChargeAmount?.trim();
      if (chargeName) {
        // Use helper to parse amount (removes commas, spaces)
        const amount = parseNumericAmount(chargeAmountRaw);
        // Check if this charge name already exists in the group's otherCharges
        const existing = groups[key].otherCharges.find(c => c.name === chargeName);
        if (existing) {
          // Sum amounts if same name
          existing.amount += amount;
        } else {
          groups[key].otherCharges.push({ name: chargeName, amount });
        }
      }
    });

    // Validate each group
    Object.values(groups).forEach(group => {
      const { errors, rowIssues } = validateGroup(group);
      group.errors = errors;
      group.rowIssues = rowIssues;
      group.isValid = errors.length === 0 && rowIssues.length === 0;
    });

    return Object.values(groups);
  };

  // Validate a group (PO)
  const validateGroup = (group) => {
    const errors = [];

    // Check header fields
    if (!group.companyId && !group.companyName) {
      errors.push('Company is required');
    } else if (!group.companyId && group.companyName) {
      errors.push(`Company "${group.companyName}" not found in system`);
    }

    if (!group.vendorId && !group.vendorName) {
      errors.push('Vendor is required');
    } else if (!group.vendorId && group.vendorName) {
      errors.push(`Vendor "${group.vendorName}" not found in system`);
    }

    if (!group.gstTypeRaw) {
      errors.push('GST Type is required');
    } else if (!group.gstType) {
      errors.push(
        `GST Type "${group.gstTypeRaw}" is not valid. Must be one of: ${VALID_GST_TYPE_LABELS.join(', ')}`
      );
    }

    if (!group.expectedDeliveryDateRaw) {
      errors.push('Expected delivery date is required');
    } else if (!group.expectedDeliveryDate) {
      errors.push(
        `Expected Delivery Date "${group.expectedDeliveryDateRaw}" is not a valid date. Use mm/dd/yyyy format`
      );
    }

    // Check items
    if (group.rows.length === 0) {
      errors.push('At least one item is required');
    }

    // Same problem on many rows is reported once, with the list of rows
    const issues = new Map();
    const addIssue = (key, message, rowNo, extra = {}) => {
      if (!issues.has(key)) issues.set(key, { key, message, rows: [], ...extra });
      issues.get(key).rows.push(rowNo);
    };

    // One item may appear only once in a PO: remember the first row of each item
    const firstRowOfItem = new Map();

    group.rows.forEach((row, index) => {
      const rowNo = index + 1;

      const itemKey = row.itemId
        ? `id:${row.itemId}`
        : row.itemName
        ? `name:${String(row.itemName).trim().toLowerCase()}`
        : null;
      if (itemKey) {
        if (firstRowOfItem.has(itemKey)) {
          const label = row.itemName || row.itemId;
          addIssue(
            `dup:${itemKey}`,
            `Item "${label}" is entered more than once (first on row ${firstRowOfItem.get(itemKey)}). Keep it on one row only`,
            rowNo
          );
        } else {
          firstRowOfItem.set(itemKey, rowNo);
        }
      }

      if (!row.itemId && !row.itemName) {
        addIssue('item-missing', 'Item name is missing', rowNo);
      } else if (!row.itemId && row.itemName) {
        addIssue(`item:${row.itemName.toLowerCase()}`, `Item "${row.itemName}" not found in system`, rowNo);
      }

      if (!row.unitRaw) {
        addIssue('unit-missing', 'Unit is missing', rowNo);
      } else if (!row.unit) {
        addIssue(`unit:${unitKey(row.unitRaw)}`, `Unit "${row.unitRaw}" is not a valid unit`, rowNo, {
          badUnit: row.unitRaw,
        });
      }

      // Quantity: must be present and > 0 (a zero-quantity line makes no sense)
      const quantityRaw = String(row.quantity ?? '').trim();
      const quantity = parseNumericAmount(quantityRaw);
      if (!quantityRaw || isNaN(quantity) || quantity <= 0) {
        addIssue('qty', 'Quantity is missing or not more than 0', rowNo);
      }

      // Rate: must be present and >= 0 (0 is a valid rate, e.g. free samples)
      const rateRaw = String(row.rate ?? '').trim();
      const rate = parseNumericAmount(rateRaw);
      if (!rateRaw || isNaN(rate) || rate < 0) {
        addIssue('rate', 'Rate is missing or negative', rowNo);
      }
    });

    return { errors, rowIssues: [...issues.values()] };
  };

  // Every wrong unit in the file (across all POs) with how many rows use it
  const badUnits = (() => {
    const map = new Map();
    previewData.forEach((row) => {
      if (row.unitRaw && !row.unit) {
        const k = unitKey(row.unitRaw);
        if (!map.has(k)) map.set(k, { raw: row.unitRaw, count: 0 });
        map.get(k).count++;
      }
    });
    return [...map.values()];
  })();

  // Chosen replacement per wrong unit; starts at the closest match
  const [unitFixes, setUnitFixes] = useState({});
  const fixFor = (raw) => unitFixes[unitKey(raw)] ?? suggestUnit(raw, unitNames);

  // Replace a wrong unit on every row that uses it, then re-check all POs
  const applyUnitFix = (raw, unitName) => {
    if (!unitName) return;
    const k = unitKey(raw);
    const next = previewData.map((row) =>
      row.unitRaw && !row.unit && unitKey(row.unitRaw) === k ? { ...row, unit: unitName, unitRaw: unitName } : row
    );
    setPreviewData(next);
    setGroupedData(groupByPOReference(next));
  };

  // Auto-fill form with grouped data (single PO with multiple items)
  const autoFillForm = (group) => {
    if (!group || !group.isValid) {
      alert('This PO has validation errors. Please fix them first.');
      return;
    }

    // Build otherCharges array from group.otherCharges
    const otherCharges = group.otherCharges.map((charge, index) => ({
      id: index + 1,
      name: charge.name,
      amount: charge.amount.toString()
    }));

    // Prepare data for auto-fill.
    // Use ?? (not ||) so numeric 0 values are preserved.
    const autoFillData = {
      // Header information
      companyId: group.companyId,
      vendorId: group.vendorId,
      gstType: group.gstType,
      currency: group.currency || 'INR',
      exchangeRate: group.exchangeRate ?? '1.00',
      warehouseId: group.warehouseId,
      expectedDeliveryDate: group.expectedDeliveryDate,
      paymentTerms: group.paymentTerms || '',
      deliveryTerms: group.deliveryTerms || '',
      warranty: group.warranty || '',
      contactPerson: group.contactPerson || '',
      cellNo: group.cellNo || '',
      otherCharges: otherCharges,
      // Items
      // Items stay in Excel row order; the create form numbers them 1, 2, 3... (serial_no)
      items: group.rows.map(row => ({
        id: row.itemId,
        name: row.itemName,
        hsnCode: row.hsnCode ?? '',
        modelNumber: row.modelNumber ?? '',
        unit: row.unit ?? '',
        quantity: row.quantity ?? '',
        rate: row.rate ?? '',
        gstRate: row.gstRate ?? '', // already whole number: "18", "0"
        itemDetail: row.itemDetail ?? '',
      }))
    };

    // Call the onAutoFill callback
    if (onAutoFill) {
      onAutoFill(autoFillData);
    }

    // Close the modal
    onClose();
  };


  // Render upload step
  const renderUploadStep = () => (
    <div>
      {/* <div className="bg-brand-50 border border-brand-300 rounded-lg p-4 mb-6">
        <h3 className="font-semibold text-ink-950 mb-2">📋 Instructions:</h3>
        <ul className="text-sm text-ink-950 list-disc pl-5 space-y-1">
          <li>Supported formats: .xlsx, .xls, .csv</li>
          <li>
            <strong>GST Type</strong> must be one of:{' '}
            {VALID_GST_TYPE_LABELS.join(', ')}
          </li>
          <li><strong>GST Rate (%)</strong> can be entered as 18 or 18% - both are read as 18</li>
          <li><strong>Expected Delivery Date</strong> must be in mm/dd/yyyy format (e.g., 09/01/2026)</li>
          <li><strong>Rate</strong> can be 0 (useful for free samples / warranty replacements)</li>
          <li><strong>Other Charge Name</strong> and <strong>Other Charge Amount</strong>: add multiple charges per PO – rows with the same PO Reference will aggregate charges with the same name (sum amounts)</li>
          <li>Amounts can include commas (e.g., 20,650,000) – they will be automatically removed.</li>
        </ul>
      </div> */}

      <button
        onClick={downloadTemplate}
        className="mb-4 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors flex items-center"
      >
        <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
        Download Template
      </button>

      <div className="border-2 border-dashed border-ink-300 rounded-lg p-8 text-center hover:border-brand-500 transition-colors">
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleFileUpload}
          className="hidden"
          id="excelFileUpload"
        />
        <label htmlFor="excelFileUpload" className="cursor-pointer block">
          <svg className="w-16 h-16 text-ink-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
          </svg>
          <p className="text-ink-600 font-medium">Click to upload or drag and drop</p>
          <p className="text-sm text-ink-400 mt-1">Excel or CSV files only</p>
        </label>
      </div>

      {file && (
        <div className="mt-4 p-3 bg-ink-50 rounded-lg flex items-center justify-between">
          <div className="flex items-center">
            <svg className="w-6 h-6 text-green-600 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div>
              <p className="text-sm font-medium text-ink-700">{file.name}</p>
              <p className="text-xs text-ink-500">{(file.size / 1024).toFixed(2)} KB</p>
            </div>
          </div>
          <button
            onClick={() => {
              setFile(null);
              setPreviewData([]);
              setGroupedData([]);
            }}
            className="text-red-600 hover:text-red-800"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );

  // Render preview step
  const renderPreviewStep = () => (
    <div>
      <div className="flex justify-between items-center mb-4">
        <div>
          <h3 className="text-lg font-semibold text-ink-800">
            Preview Data ({groupedData.length} PO(s), {previewData.length} items)
          </h3>
          <p className="text-sm text-ink-500">
            Review the data. Click "Auto-fill Form" to fill the form with selected PO data.
          </p>
        </div>
      </div>

      {badUnits.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">
            {badUnits.length} unit(s) in this file are not in the unit list
          </p>
          <p className="mb-3 text-xs text-amber-800">
            Pick the correct unit and click Replace. It changes every row that uses it, so you don't need to upload again.
          </p>
          <div className="space-y-2">
            {badUnits.map(({ raw, count }) => (
              <div key={unitKey(raw)} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded bg-white px-2 py-1 font-mono font-semibold text-red-700 ring-1 ring-red-200">
                  {raw}
                </span>
                <span className="text-xs text-ink-500">{count} row(s) →</span>
                <select
                  value={fixFor(raw)}
                  onChange={(e) => setUnitFixes((prev) => ({ ...prev, [unitKey(raw)]: e.target.value }))}
                  className="input h-8 w-48 py-0 text-sm"
                  aria-label={`Replacement for unit ${raw}`}
                >
                  <option value="">Select unit</option>
                  {unitNames.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => applyUnitFix(raw, fixFor(raw))}
                  disabled={!fixFor(raw)}
                  className="h-8 rounded bg-ink-950 px-3 text-xs font-semibold text-white hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Replace
                </button>
              </div>
            ))}
          </div>
          <details className="mt-3 text-xs text-amber-900">
            <summary className="cursor-pointer font-semibold">Valid units</summary>
            <p className="mt-1">{unitNames.join(', ')}</p>
          </details>
        </div>
      )}

      {/* Grouped PO Cards */}
      <div className="space-y-6 max-h-96 overflow-y-auto">
        {groupedData.map((group, index) => (
          <div key={index} className={`border rounded-lg p-4 ${group.isValid ? 'border-ink-200' : 'border-red-300 bg-red-50'}`}>
            <div className="flex justify-between items-start mb-3">
              <div>
                <h4 className="font-semibold text-ink-800">
                  PO: {group.poReference}
                </h4>
                <p className="text-sm text-ink-500">
                  {group.rows.length} item(s) |
                  Company: {group.companyName || '⚠️'} |
                  Vendor: {group.vendorName || '⚠️'} |
                  GST Type: {group.gstType ? getGstTypeLabel(group.gstType) : (group.gstTypeRaw || '⚠️')}
                  {group.otherCharges.length > 0 && (
                    <span className="ml-2 text-brand-700">
                      | Other Charges: {group.otherCharges.map(c => `${c.name}(${c.amount})`).join(', ')}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex space-x-2">
                {group.isValid ? (
                  <span className="px-2 py-1 text-xs font-medium bg-green-100 text-green-800 rounded-full">
                    Valid
                  </span>
                ) : (
                  <span className="px-2 py-1 text-xs font-medium bg-red-100 text-red-800 rounded-full">
                    Invalid
                  </span>
                )}
                {group.isValid && (
                  <button
                    onClick={() => autoFillForm(group)}
                    className="px-3 py-1 text-sm bg-ink-950 text-white rounded hover:bg-ink-800 transition-colors"
                  >
                    Auto-fill Form
                  </button>
                )}
              </div>
            </div>

            {!group.isValid && (
              <div className="mb-3 rounded border border-red-200 bg-white p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-red-700">
                  {group.errors.length + group.rowIssues.length} problem(s) to fix
                </p>
                <ul className="space-y-1.5">
                  {group.errors.map((error, idx) => (
                    <li key={`h${idx}`} className="text-xs text-red-700">• {error}</li>
                  ))}
                  {group.rowIssues.map((issue) => {
                    const ranges = formatRowRanges(issue.rows);
                    const shown = ranges.slice(0, 12);
                    return (
                      <li key={issue.key} className="text-xs text-red-700">
                        <span className="font-semibold">• {issue.message}</span>
                        <span className="ml-1.5 rounded bg-red-100 px-1.5 py-0.5 font-semibold tabular-nums">
                          {issue.rows.length} row(s)
                        </span>
                        <span className="ml-1.5 text-red-600" title={ranges.join(', ')}>
                          Rows {shown.join(', ')}
                          {ranges.length > shown.length && ` … +${ranges.length - shown.length} more`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-ink-200 text-sm">
                <thead className="bg-ink-50">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-medium text-ink-500 uppercase">#</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-ink-500 uppercase">Item</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-ink-500 uppercase">HSN</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-ink-500 uppercase">Qty</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-ink-500 uppercase">Rate</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-ink-500 uppercase">Unit</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-ink-500 uppercase">GST %</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-ink-200">
                  {group.rows.map((row, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 whitespace-nowrap text-ink-500">{idx + 1}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-ink-900">{row.itemName}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-ink-500">{row.hsnCode || '-'}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-ink-900">{row.quantity}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-ink-900">{row.rate}</td>
                      <td
                        className={`px-3 py-2 whitespace-nowrap ${row.unit ? 'text-ink-500' : 'font-semibold text-red-600'}`}
                        title={row.unit ? undefined : 'Not a valid unit'}
                      >
                        {row.unit || row.unitRaw || '—'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-ink-900">
                        {row.gstRate !== '' ? `${row.gstRate}%` : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 p-4 bg-ink-50 rounded-lg">
        <p className="text-sm text-ink-600">
          <span className="font-semibold">Summary:</span>{' '}
          {groupedData.filter(g => g.isValid).length} valid PO(s),
          {groupedData.filter(g => !g.isValid).length} invalid PO(s),
          Total items: {previewData.length}
        </p>
      </div>
    </div>
  );

  // Render success step
  const renderSuccessStep = () => (
    <div className="text-center py-8">
      <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
        <svg className="w-10 h-10 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        </svg>
      </div>
      <h3 className="text-2xl font-bold text-ink-800 mb-2">Upload Complete!</h3>
      <div className="grid grid-cols-3 gap-4 max-w-md mx-auto mb-6">
        <div className="bg-ink-50 p-4 rounded-lg">
          <p className="text-2xl font-bold text-ink-800">{results?.total || 0}</p>
          <p className="text-sm text-ink-500">Total POs</p>
        </div>
        <div className="bg-green-50 p-4 rounded-lg">
          <p className="text-2xl font-bold text-green-600">{results?.successful || 0}</p>
          <p className="text-sm text-green-600">Successful</p>
        </div>
        <div className="bg-red-50 p-4 rounded-lg">
          <p className="text-2xl font-bold text-red-600">{results?.failed || 0}</p>
          <p className="text-sm text-red-600">Failed</p>
        </div>
      </div>

      {results?.failedGroups?.length > 0 && (
        <div className="mb-6 text-left">
          <h4 className="font-semibold text-red-800 mb-2">Failed POs:</h4>
          <div className="max-h-40 overflow-y-auto bg-red-50 p-4 rounded-lg border border-red-200">
            {results.failedGroups.map((failed, index) => (
              <div key={index} className="text-sm text-red-700 mb-1">
                {failed.poReference}: {failed.error}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex justify-center space-x-3">
        <button
          onClick={() => {
            setStep(1);
            setFile(null);
            setPreviewData([]);
            setGroupedData([]);
            setResults(null);
          }}
          className="px-6 py-2 bg-ink-200 text-ink-700 rounded-lg hover:bg-ink-300 transition-colors"
        >
          Upload More
        </button>
        <button
          onClick={() => {
            onSuccess?.(results);
            onClose();
          }}
          className="px-6 py-2 bg-ink-950 text-white rounded-lg hover:bg-ink-800 transition-colors"
        >
          Done
        </button>
      </div>
    </div>
  );

  return (
    <div className="bg-white rounded-xl shadow-card p-6 max-w-6xl w-full max-h-[90vh] overflow-y-auto">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold text-ink-800 flex items-center">
          <svg className="w-6 h-6 mr-2 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          Bulk Upload Purchase Orders
        </h2>
        {step !== 4 && (
          <button
            onClick={onClose}
            className="text-ink-400 hover:text-ink-600 transition-colors"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {/* Progress Steps */}
      <div className="mb-6">
        <div className="flex items-center justify-between">
          {[
            { step: 1, label: 'Upload' },
            { step: 2, label: 'Preview' },
            { step: 3, label: 'Processing' },
            { step: 4, label: 'Complete' }
          ].map((item, index) => (
            <React.Fragment key={item.step}>
              <div className="flex flex-col items-center">
                <div className={`
                  w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium
                  ${step === item.step ? 'bg-ink-950 text-white' :
                    step > item.step ? 'bg-green-500 text-white' :
                    'bg-ink-200 text-ink-600'}
                `}>
                  {step > item.step ? '✓' : item.step}
                </div>
                <span className={`text-xs mt-1 ${step === item.step ? 'font-medium text-brand-700' : 'text-ink-500'}`}>
                  {item.label}
                </span>
              </div>
              {index < 3 && (
                <div className={`flex-1 h-0.5 ${step > index + 1 ? 'bg-green-500' : 'bg-ink-300'}`} />
              )}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Step Content */}
      {step === 1 && renderUploadStep()}
      {step === 2 && renderPreviewStep()}
      {step === 3 && (
        <div className="text-center py-8">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-brand-500 mx-auto mb-4" />
          <p className="text-ink-700 font-medium">Processing purchase orders...</p>
          <p className="text-sm text-ink-500 mt-2">Please wait</p>
        </div>
      )}
      {step === 4 && renderSuccessStep()}
    </div>
  );
};

export default ExcelPurchaseOrderUpload;