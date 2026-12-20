import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Api } from './api'

const call =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args)

const api: Api = {
  ingredients: {
    list: call('ingredients:list'),
    get: call('ingredients:get'),
    upsert: call('ingredients:upsert'),
    delete: call('ingredients:delete'),
    history: call('ingredients:history')
  },
  recipes: {
    list: call('recipes:list'),
    get: call('recipes:get'),
    save: call('recipes:save'),
    delete: call('recipes:delete'),
    duplicate: call('recipes:duplicate')
  },
  invoice: {
    pick: call('invoice:pick'),
    parse: call('invoice:parse'),
    commit: call('invoice:commit'),
    pathForFile: (file: File) => webUtils.getPathForFile(file)
  },
  settings: { get: call('settings:get'), set: call('settings:set') },
  db: { backup: call('db:backup'), restore: call('db:restore') }
} as Api

contextBridge.exposeInMainWorld('api', api)

// Lets the stylesheet leave room for the macOS traffic lights.
window.addEventListener('DOMContentLoaded', () => {
  document.documentElement.classList.toggle('mac', process.platform === 'darwin')
})
