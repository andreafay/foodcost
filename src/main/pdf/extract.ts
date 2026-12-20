// Extract the text layer of a PDF as reading-order lines using pdf.js.
import { createRequire } from 'node:module'
import { dirname } from 'node:path'

interface TextItem {
  str: string
  transform: number[]
  width: number
  height: number
}

/** Group pdf.js text items into lines by their y-coordinate, left to right. */
export function groupIntoLines(items: TextItem[]): string[] {
  const rows: { y: number; h: number; items: TextItem[] }[] = []
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue
    const y = it.transform[5]
    const h = Math.abs(it.height || it.transform[3] || 10)
    const row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, Math.min(r.h, h) * 0.4))
    if (row) row.items.push(it)
    else rows.push({ y, h, items: [it] })
  }
  rows.sort((a, b) => b.y - a.y) // PDF y grows upwards
  return rows
    .map((r) => {
      r.items.sort((a, b) => a.transform[4] - b.transform[4])
      let line = ''
      let prevEnd: number | null = null
      for (const it of r.items) {
        const x = it.transform[4]
        // Items that touch belong to the same word; anything with a gap gets a space.
        const gap = prevEnd == null ? 0 : x - prevEnd
        if (line && gap > 0.8) line += ' '
        line += it.str
        prevEnd = x + it.width
      }
      return line.replace(/\s+/g, ' ').trim()
    })
    .filter(Boolean)
}

export async function extractPdfLines(data: Uint8Array): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  // Forward slashes: pdf.js appends "/<file>" to these, and Windows accepts "/" everywhere.
  const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')).replace(/\\/g, '/')
  const task = pdfjs.getDocument({
    data,
    disableFontFace: true,
    useSystemFonts: false,
    standardFontDataUrl: `${root}/standard_fonts/`,
    cMapUrl: `${root}/cmaps/`,
    cMapPacked: true
  })
  const doc = await task.promise
  const lines: string[] = []
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p)
      const content = await page.getTextContent()
      lines.push(...groupIntoLines(content.items as TextItem[]))
      page.cleanup()
    }
  } finally {
    await task.destroy()
  }
  return lines
}
