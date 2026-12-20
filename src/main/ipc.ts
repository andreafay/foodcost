import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { copyFileSync, readFileSync, rmSync } from 'node:fs'
import { basename } from 'node:path'
import Database from 'better-sqlite3'
import { Repo, UserError } from './db/repo'
import { openDatabase } from './db/schema'
import { extractPdfLines } from './pdf/extract'
import { parseInvoiceText } from './pdf/parse'
import type { IngredientInput, InvoiceCommit, ParsedInvoice, RecipeInput, Result, Settings } from '@shared/types'

interface DbHandle {
  db: Database.Database
  repo: Repo
  file: string
}

/** Wrap a handler so errors reach the renderer as { ok: false, error } with a readable message. */
function handle<A extends unknown[], T>(channel: string, fn: (...args: A) => T | Promise<T>): void {
  ipcMain.handle(channel, async (_e, ...args: unknown[]): Promise<Result<T>> => {
    try {
      return { ok: true, data: await fn(...(args as A)) }
    } catch (err) {
      if (!(err instanceof UserError)) console.error(`[${channel}]`, err)
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, error: msg }
    }
  })
}

async function parsePdfFile(path: string): Promise<ParsedInvoice> {
  const data = new Uint8Array(readFileSync(path))
  let lines: string[]
  try {
    lines = await extractPdfLines(data)
  } catch (err) {
    throw new UserError(`Impossibile leggere il PDF: ${err instanceof Error ? err.message : err}`)
  }
  const parsed = parseInvoiceText(lines)
  return {
    filename: basename(path),
    supplier: parsed.supplier,
    invoice_date: parsed.invoice_date,
    lines: parsed.lines,
    textLineCount: lines.length,
    noText: lines.length === 0
  }
}

export function registerIpc(h: DbHandle): void {
  const r = () => h.repo
  const win = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]

  handle('ingredients:list', () => r().listIngredients())
  handle('ingredients:get', (id: number) => r().getIngredient(id) ?? null)
  handle('ingredients:upsert', (input: IngredientInput) => r().upsertIngredient(input))
  handle('ingredients:delete', (id: number) => r().deleteIngredient(id))
  handle('ingredients:history', (id: number) => r().priceHistory(id))

  handle('recipes:list', () => r().listRecipes())
  handle('recipes:get', (id: number) => r().getRecipe(id) ?? null)
  handle('recipes:save', (input: RecipeInput) => r().saveRecipe(input))
  handle('recipes:delete', (id: number) => r().deleteRecipe(id))
  handle('recipes:duplicate', (id: number) => r().duplicateRecipe(id))

  handle('invoice:pick', async () => {
    const res = await dialog.showOpenDialog(win(), {
      title: 'Seleziona fattura PDF',
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
      properties: ['openFile']
    })
    return res.canceled || !res.filePaths[0] ? null : parsePdfFile(res.filePaths[0])
  })
  handle('invoice:parse', (path: string) => {
    if (!/\.pdf$/i.test(path)) throw new UserError('Il file deve essere un PDF')
    return parsePdfFile(path)
  })
  handle('invoice:commit', (commit: InvoiceCommit) => r().commitInvoice(commit))

  handle('settings:get', () => r().getSettings())
  handle('settings:set', (s: Settings) => r().setSettings(s))

  handle('db:backup', async () => {
    const stamp = new Date().toISOString().slice(0, 10)
    const res = await dialog.showSaveDialog(win(), {
      title: 'Salva backup',
      defaultPath: `foodcost-backup-${stamp}.db`,
      filters: [{ name: 'Database', extensions: ['db'] }]
    })
    if (res.canceled || !res.filePath) return null
    await h.db.backup(res.filePath)
    return res.filePath
  })
  handle('db:restore', async () => {
    const res = await dialog.showOpenDialog(win(), {
      title: 'Ripristina backup',
      filters: [{ name: 'Database', extensions: ['db'] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths[0]) return null
    const src = res.filePaths[0]
    // Validate before replacing the live database.
    try {
      const test = new Database(src, { readonly: true, fileMustExist: true })
      test.prepare('SELECT COUNT(*) FROM ingredients').get()
      test.close()
    } catch {
      throw new UserError('Il file selezionato non è un backup valido')
    }
    const safety = `${h.file}.prima-del-ripristino`
    await h.db.backup(safety)
    h.db.close()
    // Stale WAL files would be replayed onto the restored database.
    for (const ext of ['-wal', '-shm']) rmSync(h.file + ext, { force: true })
    copyFileSync(src, h.file)
    h.db = openDatabase(h.file)
    h.repo = new Repo(h.db)
    return src
  })
  handle('app:version', () => app.getVersion())
}
