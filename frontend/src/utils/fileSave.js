// fileSave.js - 浏览器/Electron 通用保存：Blob + <a download>。
// Electron 的 will-download 会拦截并按扩展名弹出系统另存为；浏览器直接下载。

export function saveBlob(filename, blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

// 从 Content-Disposition 解析下载文件名（后端决定 .vsdx / .vdx）。
// 支持 filename*=UTF-8''... 与 filename="..." 两种形式。
export function filenameFromDisposition(disposition, fallback = 'diagram') {
  if (!disposition) return fallback
  const star = disposition.match(/filename\*=UTF-8''([^;]+)/i)
  if (star) {
    try { return decodeURIComponent(star[1].replace(/^"|"$/g, '')) } catch { /* fallthrough */ }
  }
  const plain = disposition.match(/filename="?([^";]+)"?/i)
  if (plain) return plain[1].trim()
  return fallback
}

// 便捷：fetch Response → 解析 Content-Disposition 文件名并保存为 Blob。
export async function saveResponseBlob(response, fallback = 'diagram') {
  const blob = await response.blob()
  saveBlob(filenameFromDisposition(response.headers.get('content-disposition'), fallback), blob)
}

export function saveText(filename, text, mime = 'application/json') {
  saveBlob(filename, new Blob([text], { type: mime }))
}

export function dataUrlToBlob(dataUrl) {
  return fetch(dataUrl).then((r) => r.blob())
}
