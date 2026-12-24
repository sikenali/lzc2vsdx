// diagramStore.js - 纯前端 localStorage 存储层（自动保存 + 图纸库）。
// 容错：坏 JSON / 缺 storage / 配额抛错均不抛出，降级为 null/[]/false。
// 显式传 null 表示不可用；省略第二参才回退默认 localStorage。

export const AUTOSAVE_KEY = 'c2vsdx.autosave.v1'
export const LIBRARY_KEY = 'c2vsdx.docs.v1'
export const MAX_DOCS = 50
export const MAX_BYTES = 4 * 1024 * 1024
export const DEFAULT_TEMPLATE_KEY = 'c2vsdx.defaultTemplates.v1'

function readDefaultTemplates(storage) {
  if (!storage) return {}
  let raw = null
  try { raw = storage.getItem(DEFAULT_TEMPLATE_KEY) } catch { return {} }
  if (!raw) return {}
  let obj
  try { obj = JSON.parse(raw) } catch { return {} }
  return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {}
}

export function getDefaultTemplate(module, storage) {
  const st = resolveStorage(storage)
  const map = readDefaultTemplates(st)
  const v = map[module]
  return typeof v === 'string' && v ? v : null
}

export function setDefaultTemplate(module, key, storage) {
  const st = resolveStorage(storage)
  if (!st || typeof module !== 'string' || !module) return false
  const map = readDefaultTemplates(st)
  if (key == null || key === '') delete map[module]
  else map[module] = String(key)
  try { st.setItem(DEFAULT_TEMPLATE_KEY, JSON.stringify(map)); return true } catch { return false }
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
 }
}

function resolveStorage(storage) {
  return storage === undefined ? defaultStorage() : storage
}

function byteLen(str) {
  return new TextEncoder().encode(String(str)).length
}

function isValidEntry(e) {
  return !!e && typeof e.id === 'string' && !!e.doc && Array.isArray(e.doc.nodes)
}

function readList(storage) {
  if (!storage) return []
  let raw = null
  try { raw = storage.getItem(LIBRARY_KEY) } catch { return [] }
  if (!raw) return []
  let parsed
  try { parsed = JSON.parse(raw) } catch { return [] }
  if (!Array.isArray(parsed)) return []
  return parsed.filter(isValidEntry)
}

function writeList(storage, list) {
  if (!storage) return false
  try {
    storage.setItem(LIBRARY_KEY, JSON.stringify(list))
    return true
  } catch {
    return false
  }
}

function totalBytes(list) {
  return list.reduce((acc, e) => acc + byteLen(JSON.stringify(e)), 0)
}

function findOldestIndex(list) {
  let idx = 0
  for (let i = 1; i < list.length; i++) {
    const a = Number(list[idx].updatedAt) || 0
    const b = Number(list[i].updatedAt) || 0
    if (b < a) idx = i
  }
  return idx
}

export function loadAutosave(storage) {
  const st = resolveStorage(storage)
  if (!st) return null
  let raw = null
  try { raw = st.getItem(AUTOSAVE_KEY) } catch { return null }
  if (!raw) return null
  let obj
  try { obj = JSON.parse(raw) } catch { return null }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null
  if (!obj.doc || !Array.isArray(obj.doc.nodes)) return null
  return obj
}

export function saveAutosave(entry, storage) {
  const st = resolveStorage(storage)
  if (!st || !entry || !entry.doc || !Array.isArray(entry.doc.nodes)) return false
  let str
  try { str = JSON.stringify(entry) } catch { return false }
  if (byteLen(str) > MAX_BYTES) return false
  try {
    st.setItem(AUTOSAVE_KEY, str)
    return true
  } catch {
    return false
  }
}

export function clearAutosave(storage) {
  const st = resolveStorage(storage)
  if (!st) return false
  try {
    st.removeItem(AUTOSAVE_KEY)
    return true
  } catch {
    return false
 }
}

export function listDocs(storage) {
  const st = resolveStorage(storage)
  const list = readList(st)
  return list
    .map((e, i) => ({ ...e, _i: i }))
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0) || a._i - b._i)
    .map(({ _i, ...e }) => e)
}

export function getDoc(id, storage) {
  if (typeof id !== 'string') return null
  const list = listDocs(storage)
  const hit = list.find((e) => e.id === id)
  return hit || null
}

export function saveDoc(entry, storage) {
  const st = resolveStorage(storage)
  if (!st || !entry || typeof entry.id !== 'string' || !entry.doc || !Array.isArray(entry.doc.nodes)) {
    return { ok: false, dropped: 0 }
  }
  const list = readList(st)
  const idx = list.findIndex((e) => e.id === entry.id)
  if (idx >= 0) list[idx] = entry
  else list.push(entry)
  let dropped = 0
  while ((list.length > MAX_DOCS || totalBytes(list) > MAX_BYTES) && list.length > 1) {
    list.splice(findOldestIndex(list), 1)
    dropped++
  }
  if (list.length === 1 && totalBytes(list) > MAX_BYTES) {
    return { ok: false, dropped: 0 }
  }
  if (!writeList(st, list)) return { ok: false, dropped: 0 }
  return { ok: true, dropped }
}

export function deleteDoc(id, storage) {
  const st = resolveStorage(storage)
  if (!st || typeof id !== 'string') return false
  const list = readList(st)
  const idx = list.findIndex((e) => e.id === id)
  if (idx < 0) return false
  list.splice(idx, 1)
  return writeList(st, list)
}

export function renameDoc(id, newTitle, storage) {
  const st = resolveStorage(storage)
  if (!st || typeof id !== 'string') return false
  const list = readList(st)
  const hit = list.find((e) => e.id === id)
  if (!hit) return false
  const title = String(newTitle ?? '')
  hit.title = title
  if (hit.doc && typeof hit.doc === 'object') hit.doc.name = title
  return writeList(st, list)
}
