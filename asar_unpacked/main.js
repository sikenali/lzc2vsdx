/*
 * main.js - Electron 主进程
 * 直接加载本地文件，保留系统另存为能力与完整本地存储。
 */
const { app, BrowserWindow, Menu, shell, ipcMain, dialog, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;

// 启动耗时诊断：--perf 时把各阶段时间写入 userData/perf.json
const PERF = process.argv.indexOf('--perf') !== -1 || process.env.TP_PERF === '1';
const T0 = Date.now();
const perfMarks = [];
function mark(name) { if (PERF) perfMarks.push([name, Date.now() - T0]); }
async function flushPerf() {
  if (!PERF) return;
  var paint = null;
  try {
    paint = await mainWindow.webContents.executeJavaScript(`(function(){
      var nav = performance.getEntriesByType('navigation')[0] || {};
      var fcp = (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime;
      return {
        domContentLoaded: Math.round(nav.domContentLoadedEventEnd || 0),
        loadEvent: Math.round(nav.loadEventEnd || 0),
        firstPaint: Math.round(fcp || 0),
        now: Math.round(performance.now())
      };
    })()`);
  } catch (e) {}
  try {
    fs.writeFileSync(path.join(app.getPath('userData'), 'perf.json'),
      JSON.stringify({ t0: T0, total: Date.now() - T0, marks: perfMarks, paint: paint }, null, 2), 'utf8');
  } catch (e) {}
}
mark('main-loaded');

// 关键修复：部分 Windows 机器上（安全软件注入 / 受限作业对象等环境），
// Chromium 渲染沙箱初始化失败会让渲染进程直接崩溃（exitCode 0x7003），
// 表现为：窗口画面还在、但界面完全无响应——改名框弹出后打不上字。
// 本应用只加载本地文件、nodeIntegration=false、contextIsolation=true，
// 不加载任何远程内容，关闭渲染沙箱是安全可接受的兼容性取舍。
app.commandLine.appendSwitch('no-sandbox');

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 980,
    minWidth: 960,
    minHeight: 620,
    title: 'Topology Studio · 拓扑/流程/架构/时序/导图',
    backgroundColor: '#F1F5F9',
    show: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
      spellcheck: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  // 窗口获得前台时停止任务栏闪烁，并确保文档层同步拿到焦点
  mainWindow.on('focus', () => {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.flashFrame(false);
        mainWindow.webContents.focus();
      }
    } catch (e) { /* ignore */ }
  });

  Menu.setApplicationMenu(null);
  mark('window-created');

  // 自动化验收模式：--qa 加载测试页，将结果写入文件后退出。
  // 窗口默认隐藏：QA 与用户正在使用的程序并行运行时，
  // 弹出的测试窗口会抢走前台焦点，干扰改名等键盘操作。
  if (process.argv.indexOf('--qa') !== -1) {
    mainWindow.hide();
    mainWindow.loadFile(path.join(__dirname, 'app', '_qa', '_qa.html'), { hash: 'noexport' });
    setTimeout(async () => {
      let text = 'NO_RESULT';
      try {
        text = await mainWindow.webContents.executeJavaScript(
          "document.getElementById('QA_RESULT') ? document.getElementById('QA_RESULT').textContent : 'NO_RESULT'"
        );
      } catch (err) {
        text = 'QA_ERROR:' + String(err);
      }
      // 真实输入探针：把窗口短暂显示出来，用 sendInputEvent 发送系统级
      // 鼠标双击与真实键盘输入（走真实焦点管线），验证各模块改名端到端可用。
      // mind-tpl 场景完整复刻用户操作链：真实点击模板项 → 应用内确认 → 双击改名。
      try { text += ' || ' + await realInputProbe('topology', 'router'); } catch (err) { text += ' || REALINPUT-topology:EXCEPTION:' + String(err).slice(0, 80); }
      try { text += ' || ' + await realInputProbe('mind', 'mroot'); } catch (err) { text += ' || REALINPUT-mind:EXCEPTION:' + String(err).slice(0, 80); }
      try { text += ' || ' + await realInputProbe('mind', null, 'mind-shopping'); } catch (err) { text += ' || REALINPUT-mind-tpl:EXCEPTION:' + String(err).slice(0, 80); }
      try { mainWindow.hide(); } catch (e) {}
      fs.writeFileSync(path.join(app.getPath('userData'), 'qa-result.txt'), text, 'utf8');
      app.quit();
    }, 20000);

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    async function realInputProbe(module, type, tpl) {
      const wc = mainWindow.webContents;
      mainWindow.show();
      mainWindow.focus();
      await sleep(500);
      async function rectOf(sel) {
        const r = await wc.executeJavaScript('(function(){' +
          'var qr = document.getElementById("QA_RESULT"); if (qr) qr.style.display = "none";' +
          'var el = document.querySelector(' + JSON.stringify(sel) + ');' +
          'if (!el) return "null";' +
          'var b = el.getBoundingClientRect();' +
          'return JSON.stringify({ x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) });' +
        '})()');
        return r === 'null' ? null : JSON.parse(r);
      }
      async function realClick(x, y) {
        wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
        wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
        await sleep(120);
      }
      // 准备：切模块 + 清画布
      await wc.executeJavaScript('(function(){' +
        "window.TuPuApp.switchModule('" + module + "');" +
        'window.TuPuApp.clearCanvas();' +
      '})()');
      let targetId = null;
      if (tpl) {
        // 完整复刻用户操作链：真实点击模板项 →（弹应用内确认）→ 真实点击「确认」
        const tr = await rectOf('#templateList .template-item[data-template="' + tpl + '"]');
        if (!tr) return 'REALINPUT-' + module + '-tpl:TPL-NOT-FOUND';
        await realClick(tr.x, tr.y);
        await sleep(350);
        const cr = await rectOf('#confirmYes');
        if (cr) { await realClick(cr.x, cr.y); await sleep(450); }
        targetId = await wc.executeJavaScript('(function(){' +
          'var n = window.TuPuApp.getDoc().nodes.filter(function (x) { return x.label === "食品"; })[0];' +
          'return n ? n.id : "";' +
        '})()');
        if (!targetId) return 'REALINPUT-' + module + '-tpl:TPL-NODE-NOT-FOUND';
      } else {
        targetId = await wc.executeJavaScript("window.TuPuApp.addNode('" + type + "', 400, 300, { label: '原名' }).id");
      }
      const p = await rectOf('#nodesLayer .node[data-id="' + targetId + '"]');
      if (!p) return 'REALINPUT-' + module + ':PREP-FAIL';
      async function doubleClick(x, y) {
        wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
        wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
        await sleep(80);
        wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 2 });
        wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 2 });
        await sleep(350);
      }
      await doubleClick(p.x, p.y);
      const opened = await wc.executeJavaScript(
        "(function(){var m=document.getElementById('renameModal');return !!m && m.style.display==='block';})()"
      );
      if (!opened) return 'REALINPUT-' + module + (tpl ? '-tpl' : '') + ':OPEN-FAIL';
      wc.sendInputEvent({ type: 'char', keyCode: 'X' });
      await sleep(120);
      const typed = await wc.executeJavaScript("document.getElementById('renameInput').value");
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
      wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
      await sleep(250);
      const label = await wc.executeJavaScript(`(function(){
        var d = window.TuPuApp.getDoc();
        var n = d.nodes.filter(function (x) { return x.id === '${targetId}'; })[0];
        return n ? n.label : 'null';
      })()`);
      return 'REALINPUT-' + module + (tpl ? '-tpl' : '') + ':open=Y,type=' + JSON.stringify(typed) + ',commit=' + JSON.stringify(label);
    }
  } else {
    mainWindow.loadFile(path.join(__dirname, 'app', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.once('did-finish-load', () => mark('did-finish-load'));

  // 兜底：万一渲染进程仍意外崩溃（不同机器环境差异），自动重载页面，
  // 避免用户面对一个“画面还在但完全无响应”的僵尸窗口。
  let crashReloads = 0;
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    if (!mainWindow || details.reason === 'clean-exit') return;
    if (crashReloads < 2) {
      crashReloads++;
      setTimeout(() => { if (mainWindow) mainWindow.webContents.reload(); }, 300);
    } else {
      dialog.showErrorBox('TuoPu 运行异常',
        '界面渲染进程多次崩溃。请尝试关闭安全软件后重新启动，或联系开发者。\n详情: ' + JSON.stringify(details));
    }
  });
  mainWindow.once('ready-to-show', () => mark('ready-to-show'));
  mark('load-file-called');

  mainWindow.on('closed', () => { mainWindow = null; });
}

// 是否以管理员身份运行（提权后第三方输入法无法输入中文，需要提示用户）
let isElevated = false;
try {
  const whoamiExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'whoami.exe');
  const groups = require('child_process')
    .execSync('"' + whoamiExe + '" /groups', { windowsHide: true, timeout: 3000 }).toString();
  isElevated = groups.indexOf('S-1-16-12288') !== -1;   // High Mandatory Level = 已提权
} catch (e) { isElevated = false; }
ipcMain.handle('is-elevated', () => isElevated);
// 读取剪贴板文本：键盘焦点被系统抢占时的保底输入手段（点按钮粘贴，无需打字）
ipcMain.handle('read-clipboard', () => {
  try { return clipboard.readText() || ''; } catch (e) { return ''; }
});
// 查询当前持有前台焦点的进程（诊断键盘焦点被谁占用）
// 返回 "进程名|窗口标题"
const FG_QUERY_PS = [
  'Add-Type -Name FQ -Namespace W2 -MemberDefinition @\'',
  '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);',
  '\'@',
  '$h = [W2.FQ]::GetForegroundWindow(); $pid2 = 0',
  '[W2.FQ]::GetWindowThreadProcessId($h, [ref]$pid2) | Out-Null',
  '$p = Get-Process -Id $pid2 -ErrorAction SilentlyContinue',
  'if ($p) { Write-Output ($p.ProcessName + "|" + $p.MainWindowTitle) } else { Write-Output "unknown|" }'
].join('\r\n');
let fgQueryPsPath = null;
ipcMain.handle('query-foreground', () => new Promise((resolve) => {
  try {
    if (!fgQueryPsPath) {
      fgQueryPsPath = path.join(require('os').tmpdir(), 'tuopu-fg-query.ps1');
      require('fs').writeFileSync(fgQueryPsPath, FG_QUERY_PS, 'utf8');
    }
    const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    require('child_process').exec(
      '"' + psExe + '" -NoProfile -ExecutionPolicy Bypass -File "' + fgQueryPsPath + '"',
      { windowsHide: true, timeout: 3000 },
      (err, stdout) => {
        resolve(String(stdout || '').trim() || 'unknown|');
      });
  } catch (e) { resolve('unknown|'); }
}));

// 改名期间的窗口聚焦：只做最标准的 show + focus + webContents.focus。
// 历史上尝试过的置顶闪烁 / PowerShell AttachThreadInput / ALT 键注入 /
// SendInput 注入点击 / 隐藏显示窗口等激进夺回手段已全部移除——
// 它们在目标机器上没能修复焦点问题，反而造成「鼠标乱跳」「焦点振荡」，
// 与其继续对抗系统，不如诚实提示 + 提供 📋 粘贴按钮兜底。
ipcMain.on('tuopu-rename-focus', (event, on) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    if (on) {
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.focus();
    }
  } catch (e) { /* ignore */ }
});

// 系统另存为对话框（导出 JSON）
ipcMain.handle('save-json', async (event, data) => {
  try {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出图纸',
      defaultPath: data.filename,
      filters: [{ name: 'JSON 图纸文件', extensions: ['json'] }, { name: '所有文件', extensions: ['*'] }]
    });
    if (result.canceled || !result.filePath) return false;
    fs.writeFileSync(result.filePath, data.content, 'utf8');
    return true;
  } catch (err) {
    throw new Error(String(err && err.message || err));
  }
});

// 二进制文件另存为（PNG 等 data URL）
ipcMain.handle('save-binary', async (event, data) => {
  try {
    var m = /^data:([^;]+);base64,(.*)$/.exec(data.dataUrl || '');
    if (!m) throw new Error('invalid data url');
    var buf = Buffer.from(m[2], 'base64');
    var ext = (data.filename.split('.').pop() || 'png').toLowerCase();
    var result = await dialog.showSaveDialog(mainWindow, {
      title: '导出文件',
      defaultPath: data.filename,
      filters: [{ name: ext.toUpperCase() + ' 文件', extensions: [ext] }, { name: '所有文件', extensions: ['*'] }]
    });
    if (result.canceled || !result.filePath) return false;
    fs.writeFileSync(result.filePath, buf);
    return true;
  } catch (err) {
    throw new Error(String(err && err.message || err));
  }
});

// 单实例锁：重复启动时聚焦已有窗口而不是开出第二个实例。
// 多个实例并存时焦点保活会互相打架，造成“焦点被抢/打不进字”的假象。
// --qa 自动化模式豁免（QA 需要在应用运行时并行跑测试实例）。
const isQAMode = process.argv.includes('--qa');
if (!isQAMode) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) { app.quit(); } else {
    app.on('second-instance', function () {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    });
  }
}
app.on('ready', function () { mark('app-ready'); createWindow(); });

if (PERF) setTimeout(flushPerf, 6000);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
