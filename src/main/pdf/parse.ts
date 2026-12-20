// Heuristic parser: turns invoice text lines into {name, qty, unit, unitPrice, total}.
// No layout is assumed; the user reviews every row before anything is saved.
import { parseUnit, type Unit } from '@shared/units'
import type { ParsedInvoiceLine } from '@shared/types'

/**
 * Parse a number written the Italian way ("1.234,56", "2,500", "0,8") or with a
 * dot decimal ("4.20"). Returns null if the token is not a number.
 */
export function parseNumber(token: string): number | null {
  const t = token.replace(/[€\s]/g, '').replace(/^EUR/i, '')
  if (!/^-?[\d.,]+$/.test(t) || !/\d/.test(t)) return null
  let normalized: string
  if (t.includes(',')) {
    // Italian: dots are thousands separators, comma is the decimal mark.
    if (!/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/.test(t)) return null
    normalized = t.replace(/\./g, '').replace(',', '.')
  } else if ((t.match(/\./g) ?? []).length > 1) {
    if (!/^-?\d{1,3}(\.\d{3})+$/.test(t)) return null
    normalized = t.replace(/\./g, '')
  } else if (/^-?\d+\.\d{3}$/.test(t)) {
    // "1.250" is most likely 1250 in an Italian document.
    normalized = t.replace('.', '')
  } else {
    normalized = t
  }
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

const SKIP_LINE =
  /^(totale|tot\.|subtotale|imponibile|iva\b|i\.v\.a|importo|pagamento|scadenz|sconto|trasporto|spese|contributo|arrotond|netto a pagare|ns\.|vs\.|codice fiscale|p\.?\s?iva|partita iva|cap\b|tel\b|tel\.|fax\b|e-?mail|iban\b|banca\b|pag\.)/i

/** A leading article code such as "A1234", "000123" or "FR-22". */
function isCode(token: string): boolean {
  if (/^\d{4,}$/.test(token)) return true
  return /^[A-Z0-9][A-Z0-9\-/.]{2,}$/.test(token) && /\d/.test(token) && /[A-Z\-/]/.test(token)
}

interface Token {
  text: string
  /** Was split off the previous token ("700g"), so rejoin without a space. */
  glued?: boolean
  num: number | null
  pct: number | null
  unit: Unit | null
}

function tokenize(line: string): Token[] {
  const out: Token[] = []
  for (const raw of line.split(/\s+/).filter(Boolean)) {
    // Split "25KG" / "2,5kg" into number + unit.
    const m = /^(\d[\d.,]*)([a-zA-Z]{1,3})$/.exec(raw)
    if (m && parseUnit(m[2])) {
      out.push({ text: m[1], num: parseNumber(m[1]), pct: null, unit: null })
      out.push({ text: m[2], num: null, pct: null, unit: parseUnit(m[2]), glued: true })
      continue
    }
    const pctMatch = /^(\d+(?:[.,]\d+)?)%$/.exec(raw)
    out.push({
      text: raw,
      num: pctMatch ? null : parseNumber(raw),
      pct: pctMatch ? Number(pctMatch[1].replace(',', '.')) : null,
      unit: parseUnit(raw)
    })
  }
  return out
}

const close = (a: number, b: number) => b !== 0 && Math.abs(a - b) / Math.abs(b) < 0.02

/** Choose unit price and line total from the numbers after the quantity. */
function pickPrices(
  qty: number,
  prices: number[],
  pcts: number[]
): { unitPrice: number; total: number | null } | null {
  if (prices.length === 0) return null
  if (prices.length === 1) return { unitPrice: prices[0], total: close(qty * prices[0], prices[0]) ? prices[0] : null }
  // A pair where qty × price ≈ total.
  for (let i = 0; i < prices.length; i++)
    for (let j = i + 1; j < prices.length; j++)
      if (close(qty * prices[i], prices[j])) return { unitPrice: prices[i], total: prices[j] }
  // Same with a discount: qty × price × (1 − d%) ≈ total. The discount may be a
  // "10%" token or a bare number between the price and the total.
  const discounts = [...pcts, ...prices.filter((p) => p > 0 && p < 100)]
  for (let i = 0; i < prices.length; i++)
    for (let j = i + 1; j < prices.length; j++)
      for (const d of discounts)
        if (close(qty * prices[i] * (1 - d / 100), prices[j]))
          return { unitPrice: prices[j] / qty, total: prices[j] }
  return { unitPrice: prices[0], total: null }
}

export function parseLine(line: string): ParsedInvoiceLine | null {
  const text = line.trim()
  if (text.length < 4 || SKIP_LINE.test(text)) return null
  const tokens = tokenize(text)

  // The last unit token that has at least one number after it.
  let u = -1
  for (let i = tokens.length - 1; i >= 1; i--) {
    if (tokens[i].unit && tokens.slice(i + 1).some((t) => t.num !== null)) {
      u = i
      break
    }
  }
  if (u < 1) return null

  const after = tokens.slice(u + 1)
  const afterNums = after.filter((t) => t.num !== null).map((t) => t.num as number)
  const pcts = after.filter((t) => t.pct !== null).map((t) => t.pct as number)

  // Two layouts: "Farina 00 25,000 KG 0,80 20,00" (qty, unit) and
  // "Farina 00 KG 25 0,80 20,00" (unit, qty). Prefer the one where qty × price = total.
  type Candidate = { qty: number; nameEnd: number; picked: { unitPrice: number; total: number | null } }
  const candidates: Candidate[] = []
  const before = tokens[u - 1]
  if (before.num !== null && before.num > 0 && u - 1 >= 1 && afterNums.length >= 1) {
    const picked = pickPrices(before.num, afterNums, pcts)
    if (picked) candidates.push({ qty: before.num, nameEnd: u - 1, picked })
  }
  if (afterNums.length >= 2 && afterNums[0] > 0) {
    const picked = pickPrices(afterNums[0], afterNums.slice(1), pcts)
    if (picked) candidates.push({ qty: afterNums[0], nameEnd: u, picked })
  }
  const best = candidates.find((c) => c.picked.total !== null) ?? candidates[0]
  if (!best || !(best.picked.unitPrice > 0)) return null
  const { qty, nameEnd, picked } = best

  const words: string[] = []
  for (const t of tokens.slice(0, nameEnd)) {
    if (t.glued && words.length) words[words.length - 1] += t.text
    else words.push(t.text)
  }
  while (words.length > 1 && isCode(words[0])) words.shift()
  const name = words.join(' ').trim()
  if (!/[a-zA-ZàèéìòùÀÈÉÌÒÙ]{2,}/.test(name)) return null

  return {
    raw: text,
    name,
    qty,
    unit: tokens[u].unit as Unit,
    unitPrice: picked.unitPrice,
    total: picked.total
  }
}

const COMPANY = /\b(s\.?\s?r\.?\s?l\.?s?|s\.?\s?p\.?\s?a\.?|s\.?\s?n\.?\s?c\.?|s\.?\s?a\.?\s?s\.?|soc\.?\s?coop|società)\b/i

export function parseSupplier(lines: string[]): string {
  const head = lines.slice(0, 15)
  const company = head.find((l) => COMPANY.test(l))
  if (company) return company.trim()
  return head.find((l) => /[a-zA-Z]{3,}/.test(l) && !/fattura|documento|pagina/i.test(l))?.trim() ?? ''
}

/** First date in the document (dd/mm/yyyy etc.), preferring one on a "data" line. Returns yyyy-mm-dd. */
export function parseDate(lines: string[]): string {
  const re = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/
  const ordered = [...lines.filter((l) => /data|del\b/i.test(l)), ...lines]
  for (const l of ordered) {
    const m = re.exec(l)
    if (!m) continue
    const d = Number(m[1])
    const mo = Number(m[2])
    let y = Number(m[3])
    if (y < 100) y += 2000
    if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 2000 || y > 2100) continue
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  }
  return ''
}

export function parseInvoiceText(lines: string[]): {
  supplier: string
  invoice_date: string
  lines: ParsedInvoiceLine[]
} {
  const items: ParsedInvoiceLine[] = []
  for (const l of lines) {
    const p = parseLine(l)
    if (p) items.push(p)
  }
  return { supplier: parseSupplier(lines), invoice_date: parseDate(lines), lines: items }
}
