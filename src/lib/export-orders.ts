import * as XLSX from 'xlsx'
import type { Order } from '../store/orders'

/**
 * Neutralise spreadsheet formula injection (CWE-1236). Order fields are filled
 * by anonymous visitors, so a value like `=cmd|'/C calc'!A1`, `=WEBSERVICE(...)`
 * or `=HYPERLINK(...)` must never be treated as a live formula when the sheet is
 * opened/imported (Excel-as-CSV, Google Sheets, LibreOffice all evaluate these).
 * Prefixing a single quote forces the cell to be read as literal text.
 */
function safeCell(value: unknown): string {
  const s = value == null ? '' : String(value)
  // Leading formula triggers, with optional whitespace the parser ignores.
  return /^[\s]*[=+\-@\t\r]/.test(s) ? `'${s}` : s
}

export function exportOrdersToExcel(orders: Order[]) {
  const rows = orders.map((o) => ({
    'Order ID': safeCell(o.orderId),
    'Customer Name': safeCell(o.customerName),
    'Customer Email': safeCell(o.customerEmail),
    'Customer Phone': safeCell(o.customerPhone),
    'Products': safeCell(o.products.map((p) => `${p.name} (${p.size}) × ${p.qty}`).join(', ')),
    'Subtotal (Rs)': o.subtotal,
    'Delivery (Rs)': o.delivery,
    'Total (Rs)': o.total,
    'City': safeCell(o.city),
    'Address': safeCell(o.address),
    'Notes': safeCell(o.notes),
    'Date & Time': safeCell(o.dateTime),
  }))

  const ws = XLSX.utils.json_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Orders')

  // Auto-fit column widths
  const colWidths = Object.keys(rows[0] || {}).map((key) => ({
    wch: Math.max(
      key.length,
      ...rows.map((r) => String(r[key as keyof typeof r] ?? '').length),
    ) + 2,
  }))
  ws['!cols'] = colWidths

  XLSX.writeFile(wb, `nana-herbiotics-orders-${new Date().toISOString().slice(0, 10)}.xlsx`)
}
