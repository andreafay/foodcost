import { app, BrowserWindow, Menu, nativeTheme, shell } from 'electron'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openDatabase } from './db/schema'
import { Repo } from './db/repo'
import { registerIpc } from './ipc'

const here = fileURLToPath(new URL('.', import.meta.url))

// Matches --bg in styles.css, so there is no flash of the wrong color on open.
const windowBackground = () => (nativeTheme.shouldUseDarkColors ? '#1b1918' : '#f6f4f1')

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Food Cost',
    backgroundColor: windowBackground(),
    // On macOS the sidebar runs to the top of the window, under the traffic lights.
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 18, y: 18 } }
      : // Windows/Linux: no English File/Edit/View menu bar (copy/paste shortcuts still work).
        { autoHideMenuBar: true }),
    webPreferences: {
      preload: join(here, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // ESM preload scripts need the sandbox off; the renderer still has no Node access.
      sandbox: false
    }
  })
  win.once('ready-to-show', () => win.show())
  const onTheme = () => win.setBackgroundColor(windowBackground())
  nativeTheme.on('updated', onTheme)
  win.on('closed', () => nativeTheme.off('updated', onTheme))
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(here, '../renderer/index.html'))
}

// One window per database: a second launch (common on Windows) focuses the open one.
const isFirstInstance = app.requestSingleInstanceLock()
if (!isFirstInstance) app.quit()
app.on('second-instance', () => {
  const win = BrowserWindow.getAllWindows()[0]
  if (win) {
    if (win.isMinimized()) win.restore()
    win.focus()
  }
})

app.whenReady().then(() => {
  if (!isFirstInstance) return
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
  const file = process.env.FOODCOST_DB ?? join(app.getPath('userData'), 'foodcost.db')
  const db = openDatabase(file)
  const handle = { db, repo: new Repo(db), file }
  registerIpc(handle)
  app.on('will-quit', () => handle.db.close())

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
