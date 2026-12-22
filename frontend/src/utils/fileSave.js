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

export function saveText(filename, text, mime = 'application/json') {
  saveBlob(filename, new Blob([text], { type: mime }))
}

export function dataUrlToBlob(dataUrl) {
  return fetch(dataUrl).then((r) => r.blob())
}
