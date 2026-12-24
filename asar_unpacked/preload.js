/* preload.js - 向渲染进程暴露安全的系统能力 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tuopu', {
  saveJson: (filename, content) => ipcRenderer.invoke('save-json', { filename, content }),
  saveBinary: (filename, dataUrl) => ipcRenderer.invoke('save-binary', { filename, dataUrl }),
  // 是否以管理员权限运行：提权进程里搜狗/QQ 等第三方输入法无法输入中文
  isElevated: () => ipcRenderer.invoke('is-elevated'),
  // 读取剪贴板文本：键盘焦点被系统抢占时的保底输入手段（📋 按钮）
  readClipboard: () => ipcRenderer.invoke('read-clipboard'),
  // 查询当前持有前台焦点的进程（诊断键盘焦点被谁抢走）
  queryForeground: () => ipcRenderer.invoke('query-foreground'),
  // 改名会话期间的标准窗口聚焦（show + focus + webContents.focus）
  renameFocus: (on) => ipcRenderer.send('tuopu-rename-focus', !!on)
});
