import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { extractPdfLines } from '../src/main/pdf/extract'
import { parseInvoiceText } from '../src/main/pdf/parse'

describe('sample invoice PDF', () => {
  it('extracts supplier, date and product lines', async () => {
    const lines = await extractPdfLines(new Uint8Array(readFileSync('samples/fattura-esempio.pdf')))
    const inv = parseInvoiceText(lines)
    expect(inv.supplier).toBe('Rossi Alimentari S.r.l.')
    expect(inv.invoice_date).toBe('2026-12-12')
    expect(inv.lines.map((l) => [l.name, l.qty, l.unit, l.total])).toEqual([
      ['Farina 00', 25, 'kg', 20],
      ['Mozzarella fior di latte', 2.5, 'kg', 24],
      ['Uova fresche cat. A', 30, 'pz', 9.6],
      ['Latte intero', 12, 'l', 13.8],
      ['Passata di pomodoro 700g', 12, 'pz', 13.2]
    ])
  })
})
