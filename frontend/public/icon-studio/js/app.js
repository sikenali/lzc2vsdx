/*
 * app.js - 拓扑图 / 业务流程图绘图工具 核心逻辑
 * 原生 JS + SVG，无第三方依赖，可离线双击 index.html 运行。
 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var AUTO_KEY = 'tuopu.autosave.v1';
  var DOCS_KEY = 'tuopu.docs.v1';
  var DEFAULT_KEY = 'tuopu.defaultTemplates.v1';

  // 线缆类型预设：不同线缆使用不同颜色与默认粗细，可在属性面板继续微调
  var CABLES = {
    ethernet: { name: '网线', color: '#2563EB', width: 2 },
    fiber:    { name: '光纤', color: '#F59E0B', width: 3 },
    optical:  { name: '光缆', color: '#16A34A', width: 4 }
  };

  // 五大绘图模块
  var MODULES = {
    topology: { name: '拓扑图', short: '拓扑', desc: '网络设备与链路' },
    flow:     { name: '业务流程图', short: '流程', desc: '业务流程与判断' },
    arch:     { name: '架构图', short: '架构', desc: '系统分层与组件' },
    sequence: { name: '时序图', short: '时序', desc: '对象交互与消息' },
    mind:     { name: '思维导图', short: '导图', desc: '主题发散与层级' }
  };
  var MODULE_KEYS = ['topology', 'flow', 'arch', 'sequence', 'mind'];
  // 思维导图分支配色
  var BRANCH_COLORS = ['#4F46E5', '#0EA5E9', '#16A34A', '#F59E0B', '#DB2777', '#7C3AED'];
  var SEQ_GAP = 52;   // 时序图消息行间距

  // ---------------- 全局状态 ----------------
  var state = {
    activeModule: 'topology',
    work: { topology: null, flow: null, arch: null, sequence: null, mind: null }, // 各模块独立图纸
    docs: [],                                // 已保存的图纸列表
    selection: null,                         // {kind:'node'|'edge'|'zone', id}
    view: { tx: 0, ty: 0, scale: 1 },
    grid: true,
    snap: true,
    avoidCrossings: true,                    // 交叉半圆避障线总开关
    zoneDrawing: false,                      // 区域框绘制工具
    preview: false,                          // 预览模式：锁定画布，仅查看/平移/缩放
    paletteFilter: ''                        // 形状库搜索关键字
  };

  var defaultTemplates = {};                // 各模块默认加载的模板 key
  var confirmCallback = null;               // 自定义二次确认弹窗回调
  var undoStack = [], redoStack = [];
  var drag = null;
  var spacePressed = false;
  var lastHit = { id: null, time: 0 };   // 自行判定双击（pointerdown 的 preventDefault 会吞掉原生 dblclick）
  var DOUBLE_CLICK_MS = 900;             // 兼容手速慢/系统双击间隔调大的情况
  var lastPropUndo = 0;
  var statusTimer = null;

  var svg = $('canvas');
  var viewport = $('viewport');
  var zonesLayer = $('zonesLayer');
  var edgesLayer = $('edgesLayer');
  var nodesLayer = $('nodesLayer');
  var overlayLayer = $('overlayLayer');
  var defs = $('svgDefs');
  var canvasWrap = $('canvasWrap');
  var lifelinesLayer = $('lifelinesLayer');
  var renderCache = { edges: [] };   // 供导出器复用的最新渲染数据

  // ---------------- 工具函数 ----------------
  function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function tint(hex, ratio) {
    var m = /^#([0-9a-fA-F]{6})$/.exec(String(hex || ''));
    if (!m) return '#F8FAFC';
    var out = '#';
    for (var i = 0; i < 3; i++) {
      var v = parseInt(m[1].substr(i * 2, 2), 16);
      out += Math.round(v + (255 - v) * ratio).toString(16).padStart(2, '0');
    }
    return out;
  }
  function deepClone(o) { return JSON.parse(JSON.stringify(o)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function escapeXml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function svgEl(tag, attrs) {
    var e = document.createElementNS(SVG_NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  function activeDoc() { return state.work[state.activeModule]; }
  function nodeById(id) {
    var ns = activeDoc().nodes;
    for (var i = 0; i < ns.length; i++) if (ns[i].id === id) return ns[i];
    return null;
  }
  function edgeById(id) {
    var es = activeDoc().edges;
    for (var i = 0; i < es.length; i++) if (es[i].id === id) return es[i];
    return null;
  }
  function zoneById(id) {
    var zs = activeDoc().zones || [];
    for (var i = 0; i < zs.length; i++) if (zs[i].id === id) return zs[i];
    return null;
  }
  function blankDoc(module, name) {
    return { id: null, module: module, name: name || '未命名图纸', nodes: [], edges: [], zones: [], updatedAt: Date.now() };
  }

  function setStatus(msg) {
    var el = $('canvasStatus');
    el.textContent = msg;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(function () {
      el.textContent = state.selection
        ? (state.selection.kind === 'node' ? '已选中形状' : (state.selection.kind === 'zone' ? '已选中网络区域' : '已选中连线')) + ' · 可编辑右侧属性'
        : '就绪';
    }, 2400);
  }

  // ---------------- 坐标变换 ----------------
  function screenToWorld(clientX, clientY) {
    var r = svg.getBoundingClientRect();
    return {
      x: (clientX - r.left - state.view.tx) / state.view.scale,
      y: (clientY - r.top - state.view.ty) / state.view.scale
    };
  }
  function applyViewport() {
    viewport.setAttribute('transform', 'translate(' + state.view.tx + ',' + state.view.ty + ') scale(' + state.view.scale + ')');
    $('zoomLabel').textContent = Math.round(state.view.scale * 100) + '%';
    // 就地编辑器跟随图标移动，避免缩放/平移后飘到别处
    if (renameState) positionInlineEditor(nodeById(renameState.id));
  }
  function zoomAt(clientX, clientY, factor) {
    var r = svg.getBoundingClientRect();
    var sx = clientX - r.left, sy = clientY - r.top;
    var wx = (sx - state.view.tx) / state.view.scale;
    var wy = (sy - state.view.ty) / state.view.scale;
    var ns = clamp(state.view.scale * factor, 0.25, 3);
    state.view.tx = sx - wx * ns;
    state.view.ty = sy - wy * ns;
    state.view.scale = ns;
    applyViewport();
  }
  function zoomCenter(factor) {
    var r = svg.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
  }
  function zoomFit() {
    var ns = activeDoc().nodes;
    if (!ns.length) { state.view = { tx: 0, ty: 0, scale: 1 }; applyViewport(); return; }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    ns.forEach(function (n) {
      minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.w); maxY = Math.max(maxY, n.y + n.h);
    });
    // 时序图需把消息行与生命线底部纳入视野
    if (state.activeModule === 'sequence') {
      activeDoc().edges.forEach(function (e) {
        if (e.seqY != null) maxY = Math.max(maxY, e.seqY + 60);
      });
      maxY = Math.max(maxY, 600);
    }
    var pad = 80;
    var r = svg.getBoundingClientRect();
    var sc = Math.min((r.width - pad * 2) / (maxX - minX), (r.height - pad * 2) / (maxY - minY), 1.6);
    sc = clamp(sc, 0.25, 2);
    state.view.scale = sc;
    state.view.tx = r.width / 2 - (minX + maxX) / 2 * sc;
    state.view.ty = r.height / 2 - (minY + maxY) / 2 * sc;
    applyViewport();
  }

  // ---------------- 撤销 / 重做 ----------------
  function snapshot() { return deepClone({ nodes: activeDoc().nodes, edges: activeDoc().edges, zones: activeDoc().zones || [] }); }
  function pushUndo() {
    undoStack.push(snapshot());
    if (undoStack.length > 60) undoStack.shift();
    redoStack.length = 0;
  }
  function restore(s) {
    var d = activeDoc();
    d.nodes = s.nodes; d.edges = s.edges; d.zones = s.zones || [];
    if (state.selection) {
      var id = state.selection.id;
      var exists = state.selection.kind === 'node' ? nodeById(id) : (state.selection.kind === 'zone' ? zoneById(id) : edgeById(id));
      if (!exists) state.selection = null;
    }
    renderAll();
    refreshProps();
    saveAutosave();
  }
  function undo() {
    if (!undoStack.length) { setStatus('没有可撤销的操作'); return; }
    redoStack.push(snapshot());
    restore(undoStack.pop());
    setStatus('已撤销');
  }
  function redo() {
    if (!redoStack.length) { setStatus('没有可重做的操作'); return; }
    undoStack.push(snapshot());
    restore(redoStack.pop());
    setStatus('已重做');
  }

  // ---------------- 模型操作 ----------------
  function createNode(type, x, y) {
    var def = Shapes.getDef(type);
    var fill = def.fill;
    return {
      id: uid(), type: type,
      x: x - def.w / 2, y: y - def.h / 2, w: def.w, h: def.h,
      label: def.name, fill: fill, stroke: def.stroke, border: 2,
      fontSize: def.plain ? 14 : 12, textColor: Shapes.textColor(fill), autoText: true,
      scope: null, domain: null, layer: null, parent: null, branch: null
    };
  }
  function addNode(type, x, y, opts) {
    if (state.preview) { setStatus('预览模式下画布已锁定，请先退出预览'); return null; }
    pushUndo();
    var n = createNode(type, x, y);
    opts = opts || {};
    if (opts.label) n.label = opts.label;
    if (opts.fill) {
      n.fill = opts.fill;
      if (opts.stroke) n.stroke = opts.stroke;
      if (n.autoText) n.textColor = Shapes.textColor(n.fill);
    }
    if (opts.x != null) n.x = opts.x;
    if (opts.y != null) n.y = opts.y;
    if (opts.stroke) n.stroke = opts.stroke;
    if (opts.textColor) { n.textColor = opts.textColor; n.autoText = false; }
    if (opts.scope) n.scope = opts.scope;
    if (opts.domain) n.domain = opts.domain;
    if (opts.layer) n.layer = opts.layer;
    if (opts.parent) n.parent = opts.parent;
    if (opts.branch) n.branch = opts.branch;
    activeDoc().nodes.push(n);
    state.selection = { kind: 'node', id: n.id };
    renderAll(); refreshProps(); saveAutosave();
    return n;
  }
  function addEdge(from, to, opts) {
    if (state.preview) { setStatus('预览模式下画布已锁定，请先退出预览'); return null; }
    pushUndo();
    var mod = state.activeModule;
    var isTopo = mod === 'topology';
    var isMind = mod === 'mind';
    var e = {
      id: uid(), from: from, to: to,
      fromPort: null, toPort: null,
      style: 'solid', width: 2, color: isMind ? '#94A3B8' : '#475569', opacity: 100,
      // 拓扑图与思维导图不显示箭头；流程/架构/时序保留方向箭头
      arrow: (isTopo || isMind) ? 'none' : 'end',
      cableType: isTopo ? 'ethernet' : null,   // 网线 / 光纤 / 光缆
      route: 'curve',                          // 走线方式：curve 曲线 / straight 直线 / orthogonal 90°直角折线
      avoid: isTopo,                           // 交叉时半圆避让
      scope: null, domain: null,               // 网络层级 / 组网域
      layer: null,                             // 架构分层
      parent: isMind ? from : null,            // 思维导图的父主题
      branch: null,                            // 思维导图分支配色
      seqY: null,                              // 时序图消息纵向位置
      msgType: 'call',                         // 时序图：call / return / self
      label: '', labelSize: 11, labelColor: '#475569'
    };
    if (isTopo && CABLES.ethernet) { e.color = CABLES.ethernet.color; e.width = CABLES.ethernet.width; }
    if (isMind) { e.width = 2.5; e.color = BRANCH_COLORS[0]; }
    opts = opts || {};
    for (var k in opts) e[k] = opts[k];
    if (mod === 'sequence' && e.seqY == null) {
      e.seqY = nextSeqY();
    }
    activeDoc().edges.push(e);
    if (isMind) mindLayout();
    state.selection = { kind: 'edge', id: e.id };
    renderAll(); refreshProps(); saveAutosave();
    return e;
  }
  function addZone(x, y, w, h) {
    if (state.preview) { setStatus('预览模式下画布已锁定，请先退出预览'); return null; }
    pushUndo();
    var z = {
      id: uid(), name: '局域网 LAN', scope: 'lan', domain: null,
      x: x, y: y, w: w, h: h, color: '#16A34A'
    };
    if (!activeDoc().zones) activeDoc().zones = [];
    activeDoc().zones.push(z);
    state.selection = { kind: 'zone', id: z.id };
    renderAll(); refreshProps(); saveAutosave();
    return z;
  }
  function deleteSelected() {
    if (renameState) commitInlineEdit(true);   // 先关掉改名框：编辑目标可能正是被删节点
    if (!state.selection) { setStatus('请先选中图形'); return; }
    var s = state.selection;
    pushUndo();
    if (s.kind === 'node') {
      // 思维导图只删当前节点：子节点上移一级挂到祖父（删根节点时子节点升级为新根），
      // 对应连线同步改挂到祖父；绝不级联删除整棵子树——避免“删一个图标清空整个画板”
      if (state.activeModule === 'mind') {
        var dead = nodeById(s.id);
        var up = dead ? (dead.parent || null) : null;
        activeDoc().nodes.forEach(function (n) {
          if (n.parent === s.id) n.parent = up;
        });
        if (up) {
          activeDoc().edges.forEach(function (e) {
            if (e.from === s.id && e.parent === s.id) { e.from = up; e.parent = up; }
          });
        } else {
          activeDoc().edges = activeDoc().edges.filter(function (e) {
            return !(e.from === s.id && e.parent === s.id);
          });
        }
      }
      activeDoc().nodes = activeDoc().nodes.filter(function (n) { return n.id !== s.id; });
      activeDoc().edges = activeDoc().edges.filter(function (e) { return e.from !== s.id && e.to !== s.id; });
    } else if (s.kind === 'zone') {
      activeDoc().zones = (activeDoc().zones || []).filter(function (z) { return z.id !== s.id; });
    } else {
      activeDoc().edges = activeDoc().edges.filter(function (e) { return e.id !== s.id; });
    }
    state.selection = null;
    renderAll(); refreshProps(); saveAutosave();
    setStatus('已删除');
  }
  function duplicateSelected() {
    if (!state.selection || state.selection.kind !== 'node') { setStatus('请先选中一个形状'); return; }
    var n = nodeById(state.selection.id);
    if (!n) return;
    pushUndo();
    var c = deepClone(n);
    c.id = uid(); c.x += 24; c.y += 24; c.label = n.label + ' 副本';
    activeDoc().nodes.push(c);
    if (state.activeModule === 'mind') {
      c.parent = n.parent || n.id;
      activeDoc().edges.push({
        id: uid(), from: c.parent, to: c.id,
        fromPort: null, toPort: null, style: 'solid', width: 2.2,
        color: c.branch || '#94A3B8', opacity: 100, arrow: 'none',
        cableType: null, avoid: false, scope: null, domain: null, layer: null,
        parent: c.parent || n.id, branch: c.branch || null,
        seqY: null, msgType: 'call', label: '', labelSize: 11, labelColor: '#475569'
      });
      mindLayout();
    }
    state.selection = { kind: 'node', id: c.id };
    renderAll(); refreshProps(); saveAutosave();
    setStatus('已复制');
  }

  // ---------------- 连线几何 ----------------
  function sidePoint(node, side) {
    var cx = node.x + node.w / 2, cy = node.y + node.h / 2;
    if (side === 'top') return { x: cx, y: node.y };
    if (side === 'bottom') return { x: cx, y: node.y + node.h };
    if (side === 'left') return { x: node.x, y: cy };
    return { x: node.x + node.w, y: cy };
  }
  function chooseSides(a, b) {
    var acx = a.x + a.w / 2, acy = a.y + a.h / 2;
    var bcx = b.x + b.w / 2, bcy = b.y + b.h / 2;
    var dx = bcx - acx, dy = bcy - acy;
    if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? ['right', 'left'] : ['left', 'right'];
    return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom'];
  }
  function offsetPoint(p, side, d) {
    if (side === 'top') return { x: p.x, y: p.y - d };
    if (side === 'bottom') return { x: p.x, y: p.y + d };
    if (side === 'left') return { x: p.x - d, y: p.y };
    return { x: p.x + d, y: p.y };
  }
  function bezierPoint(p0, p1, p2, p3, t) {
    var u = 1 - t;
    return {
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y
    };
  }
  // 计算连线的三次贝塞尔控制点
  function bezierCurve(e) {
    var a = nodeById(e.from), b = nodeById(e.to);
    if (!a || !b) return null;
    var sides = chooseSides(a, b);
    var sa = e.fromPort || sides[0], sb = e.toPort || sides[1];
    var pa = sidePoint(a, sa), pb = sidePoint(b, sb);
    var dist = Math.sqrt(Math.pow(pb.x - pa.x, 2) + Math.pow(pb.y - pa.y, 2));
    var bend = clamp(dist * 0.42, 28, 120);
    return { p0: pa, c1: offsetPoint(pa, sa, bend), c2: offsetPoint(pb, sb, bend), p3: pb, sa: sa, sb: sb };
  }
  // 90° 直角折线：两端端口先沿各自方向出一小段引出线，中间只用水平/垂直段连接，
  // 拐角严格 90°。水平对水平 → 横竖横；垂直对垂直 → 竖横竖；一横一竖 → 单个直角拐。
  function orthPoints(pa, sa, pb, sb, lane) {
    var stub = 24;
    lane = lane || 0;
    function dir(s) {
      return s === 'top' ? { x: 0, y: -1 } : s === 'bottom' ? { x: 0, y: 1 } :
             s === 'left' ? { x: -1, y: 0 } : { x: 1, y: 0 };
    }
    var da = dir(sa), db = dir(sb);
    var p1 = { x: pa.x + da.x * stub, y: pa.y + da.y * stub };
    var p2 = { x: pb.x + db.x * stub, y: pb.y + db.y * stub };
    var pts = [pa, p1];
    var aH = da.y === 0, bH = db.y === 0;
    if (aH && bH) {
      var mx = (p1.x + p2.x) / 2 + lane;
      if (Math.abs(p1.y - p2.y) > 0.5) pts.push({ x: mx, y: p1.y }, { x: mx, y: p2.y });
    } else if (!aH && !bH) {
      var my = (p1.y + p2.y) / 2 + lane;
      if (Math.abs(p1.x - p2.x) > 0.5) pts.push({ x: p1.x, y: my }, { x: p2.x, y: my });
    } else if (aH) {
      if (Math.abs(p1.x - p2.x) > 0.5 && Math.abs(p1.y - p2.y) > 0.5) pts.push({ x: p2.x, y: p1.y });
    } else {
      if (Math.abs(p1.x - p2.x) > 0.5 && Math.abs(p1.y - p2.y) > 0.5) pts.push({ x: p1.x, y: p2.y });
    }
    pts.push(p2, pb);
    var out = [pts[0]];
    for (var i = 1; i < pts.length; i++) {
      var q = pts[i], last = out[out.length - 1];
      if (Math.abs(q.x - last.x) > 0.01 || Math.abs(q.y - last.y) > 0.01) out.push(q);
    }
    // 合并共线点：两端对齐时退化为一条直线段，不留多余拐点
    var fin = [out[0]];
    for (i = 1; i < out.length - 1; i++) {
      var p0 = fin[fin.length - 1], p1 = out[i], p2 = out[i + 1];
      var cross = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
      if (Math.abs(cross) > 0.01) fin.push(p1);
    }
    fin.push(out[out.length - 1]);
    return fin;
  }
  // 折线防重叠布局：同一节点同侧的多条折线端口沿边分散；中间水平/垂直车道若与已布车道
  // 共线且区间相交，则按 12px 步长左右/上下错开，保证平行段不重叠（交叉允许）。
  function orthLayout(recs) {
    var groups = {};
    recs.forEach(function (r) {
      [['a', r.from, r.sa, r.pb], ['b', r.to, r.sb, r.pa]].forEach(function (g) {
        var key = g[1] + '|' + g[2];
        (groups[key] = groups[key] || []).push({ r: r, end: g[0], side: g[2], other: g[3] });
      });
    });
    Object.keys(groups).forEach(function (key) {
      var gs = groups[key];
      if (gs.length < 2) return;
      var node = nodeById(gs[0].r[gs[0].end === 'a' ? 'from' : 'to']);
      if (!node) return;
      var horiz = gs[0].side === 'left' || gs[0].side === 'right';
      var len = horiz ? node.h : node.w;
      gs.sort(function (u, v) {
        var ku = horiz ? u.other.y : u.other.x, kv = horiz ? v.other.y : v.other.x;
        return ku - kv || u.r.idx - v.r.idx;
      });
      var spacing = Math.min(16, Math.max(4, (len - 12) / gs.length));
      gs.forEach(function (g, i) {
        var off = (i - (gs.length - 1) / 2) * spacing;
        var p = g.end === 'a' ? g.r.pa : g.r.pb;
        if (horiz) p.y += off; else p.x += off;
      });
    });
    var lanes = [];
    function laneFree(axis, pos, lo, hi) {
      for (var i = 0; i < lanes.length; i++) {
        var L = lanes[i];
        if (L.axis === axis && Math.abs(L.pos - pos) < 10 && lo < L.hi - 0.5 && hi > L.lo + 0.5) return false;
      }
      return true;
    }
    recs.forEach(function (r) {
      var aH = r.sa === 'left' || r.sa === 'right', bH = r.sb === 'left' || r.sb === 'right';
      var stub = 24;
      var p1x = r.pa.x + (r.sa === 'right' ? stub : r.sa === 'left' ? -stub : 0);
      var p1y = r.pa.y + (r.sa === 'bottom' ? stub : r.sa === 'top' ? -stub : 0);
      var p2x = r.pb.x + (r.sb === 'right' ? stub : r.sb === 'left' ? -stub : 0);
      var p2y = r.pb.y + (r.sb === 'bottom' ? stub : r.sb === 'top' ? -stub : 0);
      var axis, pos, lo, hi;
      if (aH && bH) {
        if (Math.abs(p1y - p2y) <= 0.5) return;
        axis = 'v'; pos = (p1x + p2x) / 2; lo = Math.min(p1y, p2y); hi = Math.max(p1y, p2y);
      } else if (!aH && !bH) {
        if (Math.abs(p1x - p2x) <= 0.5) return;
        axis = 'h'; pos = (p1y + p2y) / 2; lo = Math.min(p1x, p2x); hi = Math.max(p1x, p2x);
      } else return;
      var shift = 0, k = 0;
      while (!laneFree(axis, pos + shift, lo, hi) && k < 40) { k++; shift = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 12; }
      r.lane = shift;
      lanes.push({ axis: axis, pos: pos + shift, lo: lo, hi: hi });
    });
    var map = {};
    recs.forEach(function (r) { map[r.id] = r; });
    return map;
  }
  function sampleCurve(c, n) {
    var pts = [], i;
    for (i = 0; i <= n; i++) pts.push(bezierPoint(c.p0, c.c1, c.c2, c.p3, i / n));
    return pts;
  }
  function polylineCum(pts) {
    var cum = [0], i;
    for (i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.sqrt(Math.pow(pts[i].x - pts[i - 1].x, 2) + Math.pow(pts[i].y - pts[i - 1].y, 2)));
    }
    return cum;
  }
  function pointAt(pts, cum, s) {
    if (s <= 0) return { x: pts[0].x, y: pts[0].y };
    var total = cum[cum.length - 1];
    if (s >= total) return { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y };
    var i = 1;
    while (i < cum.length && cum[i] < s) i++;
    var seg = cum[i] - cum[i - 1] || 1;
    var t = (s - cum[i - 1]) / seg;
    return {
      x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
      y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t
    };
  }
  function segCross(p1, p2, p3, p4) {
    var d1x = p2.x - p1.x, d1y = p2.y - p1.y, d2x = p4.x - p3.x, d2y = p4.y - p3.y;
    var den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-9) return null;
    var ax = p3.x - p1.x, ay = p3.y - p1.y;
    var t = (ax * d2y - ay * d2x) / den, u = (ax * d1y - ay * d1x) / den;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { x: p1.x + t * d1x, y: p1.y + t * d1y, t: t, u: u };
  }
  function bboxOf(pts) {
    var b = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
    pts.forEach(function (p) {
      b.x1 = Math.min(b.x1, p.x); b.y1 = Math.min(b.y1, p.y);
      b.x2 = Math.max(b.x2, p.x); b.y2 = Math.max(b.y2, p.y);
    });
    return b;
  }
  function insideNode(pt, nodes, margin) {
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (pt.x > n.x - margin && pt.x < n.x + n.w + margin && pt.y > n.y - margin && pt.y < n.y + n.h + margin) return true;
    }
    return false;
  }
  function hopRadius(e) { return clamp(8 + (Number(e.width) || 2) * 1.6, 11, 18); }

  // 找出所有交叉点，决定由哪条线做半圆绕行，并换算为沿线弧长位置
  function computeHops(edges, data) {
    var map = {}, i, j;
    edges.forEach(function (e) { map[e.id] = []; });
    // 半圆避障线用于拓扑布线；业务流程图保持常规交叉
    if (!state.avoidCrossings || state.activeModule !== 'topology') return map;
    var nodes = activeDoc().nodes;
    for (i = 0; i < edges.length; i++) {
      for (j = i + 1; j < edges.length; j++) {
        var A = edges[i], B = edges[j], da = data[A.id], db = data[B.id];
        if (!da || !db) continue;
        if (da.straight || db.straight || da.orth || db.orth) continue;   // 直线/直角折线保持笔直与直角，不做半圆绕行
        var aOk = A.avoid !== false, bOk = B.avoid !== false;
        if (!aOk && !bOk) continue;
        // 包围盒快速排除，避免拖拽时逐段比对造成卡顿
        if (da.box.x2 < db.box.x1 - 2 || db.box.x2 < da.box.x1 - 2 ||
            da.box.y2 < db.box.y1 - 2 || db.box.y2 < da.box.y1 - 2) continue;
        var hopper = (aOk && bOk) ? (A.id > B.id ? A : B) : (aOk ? A : B);
        var hits = [];
        for (var s = 0; s < da.pts.length - 1; s++) {
          for (var t = 0; t < db.pts.length - 1; t++) {
            var x = segCross(da.pts[s], da.pts[s + 1], db.pts[t], db.pts[t + 1]);
            if (!x) continue;
            if (insideNode(x, nodes, 10)) continue;   // 忽略节点附近的汇合点
            var lenA = da.cum[s] + x.t * (da.cum[s + 1] - da.cum[s]);
            var lenB = db.cum[t] + x.u * (db.cum[t + 1] - db.cum[t]);
            var pos = hopper === A ? lenA : lenB;
            var dup = false;
            for (var k = 0; k < hits.length; k++) if (Math.abs(hits[k] - pos) < 8) { dup = true; break; }
            if (!dup) hits.push(pos);
          }
        }
        hits.forEach(function (pos) { map[hopper.id].push(pos); });
      }
    }
    // 排序去重，计算绕行方向
    Object.keys(map).forEach(function (id) {
      var e = edgeById(id), d = data[id];
      if (!e || !d) return;
      var r = hopRadius(e), total = d.cum[d.cum.length - 1];
      var arr = map[id].filter(function (s) { return s > r + 4 && s < total - r - 4; }).sort(function (a, b) { return a - b; });
      var out = [];
      arr.forEach(function (s) {
        if (out.length && s - out[out.length - 1].s < r * 2 + 6) return;
        var p1 = pointAt(d.pts, d.cum, Math.max(0, s - 2));
        var p2 = pointAt(d.pts, d.cum, Math.min(total, s + 2));
        var ux = p2.x - p1.x, uy = p2.y - p1.y, len = Math.sqrt(ux * ux + uy * uy) || 1;
        out.push({ s: s, u: { x: ux / len, y: uy / len } });
      });
      map[id] = out;
    });
    return map;
  }
  function fmtN(v) { return Math.round(v * 10) / 10; }

  // 沿采样折线生成路径，并在交叉处插入半圆（A 指令）跨越
  function pathWithHops(d, hops, r) {
    var pts = d.pts, cum = d.cum, total = cum[cum.length - 1];
    var out = 'M ' + fmtN(pts[0].x) + ' ' + fmtN(pts[0].y), idx = 1;
    function emit(target) {
      while (idx < pts.length && cum[idx] <= target + 1e-6) {
        out += ' L ' + fmtN(pts[idx].x) + ' ' + fmtN(pts[idx].y); idx++;
      }
      if (target < total - 1e-6) {
        var p = pointAt(pts, cum, target);
        out += ' L ' + fmtN(p.x) + ' ' + fmtN(p.y);
      }
    }
    hops.forEach(function (h) {
      var a = Math.max(0, h.s - r), b = Math.min(total, h.s + r);
      if (a <= 0 || b >= total) return;
      emit(a);
      var pb = pointAt(pts, cum, b), u = h.u, w = { x: -u.y, y: u.x };
      var sweep = (u.x * w.y - u.y * w.x) < 0 ? 1 : 0;
      out += ' A ' + r + ' ' + r + ' 0 0 ' + sweep + ' ' + fmtN(pb.x) + ' ' + fmtN(pb.y);
      // 跳过被半圆替换掉的采样点，避免绕行后出现回折尖角
      while (idx < pts.length && cum[idx] <= b + 1e-6) idx++;
    });
    while (idx < pts.length) { out += ' L ' + fmtN(pts[idx].x) + ' ' + fmtN(pts[idx].y); idx++; }
    return out;
  }

  function ensureMarker(color, kind) {
    var id = 'mk-' + kind + '-' + String(color).replace(/[^0-9a-zA-Z]/g, '');
    if (!$(id)) {
      var m = svgEl('marker', {
        id: id, viewBox: '0 0 6 6', markerWidth: 6, markerHeight: 6,
        refX: kind === 'end' ? 5.2 : 0.8, refY: 3,
        orient: 'auto', markerUnits: 'strokeWidth'
      });
      var p = svgEl('path', {
        d: kind === 'end' ? 'M0 0 L6 3 L0 6 z' : 'M6 0 L0 3 L6 6 z',
        fill: color
      });
      m.appendChild(p);
      defs.appendChild(m);
    }
    return 'url(#' + id + ')';
  }
  function dashOf(style) {
    if (style === 'dashed') return '9 6';
    if (style === 'dotted') return '1 5';
    return '';
  }

  // ---------------- 渲染 ----------------
  function renderZones() {
    var html = '';
    (activeDoc().zones || []).forEach(function (z) {
      var m = (window.TuPuMeta && TuPuMeta.scope(z.scope)) || { color: z.color || '#16A34A', bg: '#F1F5F9' };
      var zcolor = z.color || m.color;                       // 支持流程图泳道等自定义区域配色
      var zfill = (zcolor === m.color && m.bg) ? m.bg : tint(zcolor, 0.86);
      var sel = state.selection && state.selection.kind === 'zone' && state.selection.id === z.id;
      var dm = z.domain && window.TuPuMeta ? TuPuMeta.domain(z.domain) : null;
      html += '<g class="zone' + (sel ? ' selected' : '') + '" data-id="' + z.id + '">';
      html += '<rect class="zone-box" x="' + z.x + '" y="' + z.y + '" width="' + z.w + '" height="' + z.h +
        '" rx="14" fill="' + zfill + '" fill-opacity="0.38" stroke="' + zcolor +
        '" stroke-width="1.6" stroke-dasharray="9 6"/>';
      var ztitle = escapeXml(z.name) + (dm ? ' · ' + escShort(dm.short) : '');
      var tw = ztitle.replace(/&[^;]+;/g, 'X').length * 14 + 20;
      html += '<rect class="zone-label-bg" x="' + (z.x + 2) + '" y="' + (z.y - 21) + '" width="' + tw +
        '" height="19" rx="5" fill="#FFFFFF" stroke="' + zcolor + '" stroke-opacity="0.55"/>';
      html += '<text class="zone-title" x="' + (z.x + 11) + '" y="' + (z.y - 7) + '" font-size="12" fill="' + zcolor + '">' + ztitle + '</text>';
      if (sel) html += '<circle class="zone-handle" cx="' + (z.x + z.w) + '" cy="' + (z.y + z.h) + '" r="7"/>';
      html += '</g>';
    });
    zonesLayer.innerHTML = html;
  }
  function escShort(s) { return String(s == null ? '' : s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }

  // 名称文字尺寸缓存：key = 字号|文字，值为相对锚点的 bbox 偏移。
  // 命中区只需要在首次出现该名称时测量一次，之后重绘完全不再触发布局，
  // 否则上百个节点每次选中都会卡 200ms 以上。
  var labelMetricCache = Object.create(null);
  function labelMetricKey(fs, label, maxW, center) { return fs + '\u0001' + label + '\u0001' + maxW + '\u0001' + (center ? 1 : 0); }
  function trimMetricCache() {
    var keys = Object.keys(labelMetricCache);
    if (keys.length > 1200) labelMetricCache = Object.create(null);
  }

  function renderNodes() {
    var html = '', metas = [];
    activeDoc().nodes.forEach(function (n) {
      var def = Shapes.getDef(n.type) || { labelInside: true, labelY: 0.9 };
      var body = Shapes.render(n.type, n.w, n.h, n.fill, n.stroke, n.stroke, n.border);
      var labelY = def.labelInside ? n.h * (def.labelY || 0.85) : n.h + 17;
      var tc = n.textColor || Shapes.textColor(n.fill);
      var sel = state.selection && state.selection.kind === 'node' && state.selection.id === n.id;
      // 长名称按图标宽度自动折行：命中区不再横向铺满画布盖住邻居
      var maxW = def.labelInside ? Math.max(60, n.w - 10) : Math.max(80, n.w + 24);
      var center = !!(def.labelInside && def.plain);
      var ll = Shapes.labelLines(n.label, n.fontSize, maxW, labelY, center);
      var labelInner = '';
      for (var li = 0; li < ll.lines.length; li++) {
        labelInner += '<tspan x="' + (n.w / 2) + '" y="' + fmtN(ll.y0 + li * ll.lh) + '">' + escapeXml(ll.lines[li]) + '</tspan>';
      }
      metas.push({ cx: n.w / 2, cy: labelY, fs: n.fontSize, label: n.label, maxW: maxW, center: center });
      html += '<g class="node' + (sel ? ' selected' : '') + '" data-id="' + n.id + '" transform="translate(' + n.x + ',' + n.y + ')">';
      html += '<g class="node-body">' + body;
      html += '<text class="node-label" data-label-hit="1" x="' + (n.w / 2) + '" y="' + labelY + '" text-anchor="middle" font-size="' + n.fontSize + '" fill="' + tc + '">' + labelInner + '</text>';
      html += '</g>';
      // 网络层级 / 组网域 徽章
      var badges = [];
      if (n.scope && window.TuPuMeta) { var sm = TuPuMeta.scope(n.scope); if (sm) badges.push({ t: sm.short, c: sm.color, bg: sm.bg }); }
      if (n.domain && window.TuPuMeta) { var dm = TuPuMeta.domain(n.domain); if (dm) badges.push({ t: dm.short, c: dm.color, bg: dm.bg }); }
      if (n.layer && state.activeModule === 'arch') badges.push({ t: n.layer, c: '#4F46E5', bg: '#EEF2FF' });
      badges.forEach(function (b, i) {
        var bw = Math.max(30, b.t.length * 9 + 12), bx = n.w - bw - 2, by = -16 - (badges.length - 1 - i) * 17;
        html += '<g class="badge" pointer-events="none">';
        html += '<rect x="' + bx + '" y="' + by + '" width="' + bw + '" height="15" rx="7" fill="' + b.bg + '" stroke="' + b.c + '"/>';
        html += '<text class="node-badge" x="' + (bx + bw / 2) + '" y="' + (by + 11) + '" text-anchor="middle" font-size="9" fill="' + b.c + '">' + escShort(b.t) + '</text></g>';
      });
      html += '<circle class="port" data-port="top" cx="' + (n.w / 2) + '" cy="0" r="5.5"/>';
      html += '<circle class="port" data-port="right" cx="' + n.w + '" cy="' + (n.h / 2) + '" r="5.5"/>';
      html += '<circle class="port" data-port="bottom" cx="' + (n.w / 2) + '" cy="' + n.h + '" r="5.5"/>';
      html += '<circle class="port" data-port="left" cx="0" cy="' + (n.h / 2) + '" r="5.5"/>';
      // 选中后右上角出现铅笔按钮：不依赖“点中文字”，任何图标都能一键改名
      if (sel) {
        // 放在左上角：右上角被“网络层级/组网域”徽章占用，容易打架
        var bx = 2, by = -2;
        html += '<g class="rename-badge" data-id="' + n.id + '">';
        html += '<circle cx="' + bx + '" cy="' + by + '" r="9.5"/>';
        html += '<path d="M' + (bx - 4.2) + ' ' + (by + 4.2) +
                ' L' + (bx - 5.4) + ' ' + (by + 1.3) +
                ' L' + (bx + 1.2) + ' ' + (by - 4.6) +
                ' L' + (bx + 4.2) + ' ' + (by - 1.6) +
                ' L' + (bx - 2.3) + ' ' + (by + 4.1) + ' Z"/>';
        html += '</g>';
      }
      html += '</g>';
    });
    nodesLayer.innerHTML = html;

    // 给每个名称文字补一块等大的透明命中区：文字笔画之间的空隙点不到，
    // 补成矩形后整行名称都能点中（单击 / 双击改名都不会“点不中”）
    var labelEls = nodesLayer.querySelectorAll('.node-label'), i, m, key, box;
    for (i = 0; i < labelEls.length; i++) {          // 只测量未缓存的
      m = metas[i];
      if (!m) continue;
      key = labelMetricKey(m.fs, m.label, m.maxW, m.center);
      if (key in labelMetricCache) continue;
      box = null;
      try { box = labelEls[i].getBBox(); } catch (err) { box = null; }
      // 名称被清空时 getBBox 宽高为 0；给一个最小占位尺寸，
      // 保证「名字删光了还能点回去改」。
      labelMetricCache[key] = (box && box.width)
        ? { w: box.width, h: box.height, dx: box.x - m.cx, dy: box.y - m.cy }
        : { w: 64, h: 13, dx: -32, dy: -10 };
    }
    for (i = 0; i < labelEls.length; i++) {          // 批量插入
      m = metas[i];
      if (!m) continue;
      box = labelMetricCache[labelMetricKey(m.fs, m.label, m.maxW, m.center)];
      if (!box) continue;
      labelEls[i].parentNode.insertBefore(svgEl('rect', {
        class: 'node-label-hit', fill: 'transparent', stroke: 'none',
        x: m.cx + box.dx - 7, y: m.cy + box.dy - 3.5,
        // 宽度封顶在图标宽度附近：即使测量异常也不会横向盖住邻图标
        width: Math.max(30, Math.min(box.w, m.maxW + 10) + 14), height: box.h + 7, rx: 4
      }), labelEls[i]);
    }
    trimMetricCache();
  }

  // 时序图：生命线（参与者下方的虚线）
  function renderSequenceLifelines() {
    if (!lifelinesLayer) return;
    if (state.activeModule !== 'sequence') { lifelinesLayer.innerHTML = ''; return; }
    var ns = activeDoc().nodes, bottom = 560, html = '';
    activeDoc().edges.forEach(function (e) { if (e.seqY != null) bottom = Math.max(bottom, e.seqY + 70); });
    ns.forEach(function (n) {
      var cx = n.x + n.w / 2;
      html += '<g class="lifeline" data-id="' + n.id + '">';
      html += '<path d="M ' + fmtN(cx) + ' ' + fmtN(n.y + n.h) + ' L ' + fmtN(cx) + ' ' + fmtN(bottom) + '"/>';
      // 底部的参与者名可点击/可改名：时序图里同一个参与者上下各有一个名字，
      // 用户常常点下面那个，之前完全没反应；长名称同样按宽度折行，卡片随行数加高
      var capLL = Shapes.labelLines(n.label, 11, Math.max(60, n.w - 12), bottom + 19, false);
      var capInner = '';
      for (var ci = 0; ci < capLL.lines.length; ci++) {
        capInner += '<tspan x="' + fmtN(cx) + '" y="' + fmtN(capLL.y0 + ci * capLL.lh) + '">' + escapeXml(capLL.lines[ci]) + '</tspan>';
      }
      html += '<g class="lifeline-cap">';
      html += '<rect x="' + fmtN(cx - n.w / 2) + '" y="' + fmtN(bottom + 4) + '" width="' + n.w + '" height="' + fmtN(22 + (capLL.lines.length - 1) * capLL.lh) + '" rx="7"/>';
      html += '<text x="' + fmtN(cx) + '" y="' + fmtN(bottom + 19) + '" text-anchor="middle">' + capInner + '</text>';
      html += '</g></g>';
    });
    lifelinesLayer.innerHTML = html;
  }

  // 时序图：水平消息箭头（调用 / 返回 / 自调用）
  function renderSequenceEdges() {
    var cache = [], html = '';
    activeDoc().edges.forEach(function (e) {
      var a = nodeById(e.from), b = nodeById(e.to);
      if (!a || !b) return;
      var y = e.seqY == null ? 160 : e.seqY;
      var ax = a.x + a.w / 2, bx = b.x + b.w / 2;
      var type = e.msgType || 'call';
      var d;
      if (type === 'self' || Math.abs(ax - bx) < 4) {
        var side = ax + 46;
        d = 'M ' + fmtN(ax) + ' ' + fmtN(y) + ' L ' + fmtN(side) + ' ' + fmtN(y) +
          ' L ' + fmtN(side) + ' ' + fmtN(y + 26) + ' L ' + fmtN(ax) + ' ' + fmtN(y + 26);
      } else {
        d = 'M ' + fmtN(ax) + ' ' + fmtN(y) + ' L ' + fmtN(bx) + ' ' + fmtN(y);
      }
      var sel = state.selection && state.selection.kind === 'edge' && state.selection.id === e.id;
      var dash = e.style === 'dashed' ? ' stroke-dasharray="9 6"' : (e.style === 'dotted' ? ' stroke-dasharray="1 5"' : '');
      var attrs = 'stroke="' + e.color + '" stroke-width="' + e.width + '" opacity="' + (e.opacity / 100) + '"' + dash +
        ' marker-end="url(#' + ensureMarker(e.color, 'end').replace(/^url\(#|\)/g, '') + ')"';
      html += '<g class="edge seq-edge' + (sel ? ' selected' : '') + '" data-id="' + e.id + '" data-msg="' + type + '">';
      html += '<path class="edge-hit" d="' + d + '"/>';
      html += '<path class="edge-line" fill="none" d="' + d + '" ' + attrs + '/>';
      if (e.label) {
        var mw = String(e.label).length * 12 + 16;
        var mx = (ax + bx) / 2 + (type === 'self' ? 24 : 0);
        html += '<rect class="edge-label-bg" x="' + fmtN(mx - mw / 2) + '" y="' + fmtN(y - 25) + '" width="' + mw + '" height="20" rx="5"/>';
        html += '<text class="edge-label-text" x="' + fmtN(mx) + '" y="' + fmtN(y - 11) + '" font-size="' + (e.labelSize || 11) + '" fill="' + e.labelColor + '">' + escapeXml(e.label) + '</text>';
      }
      html += '</g>';
      cache.push({
        id: e.id, d: d, mid: { x: (ax + bx) / 2, y: y }, color: e.color, width: e.width,
        style: e.style, opacity: e.opacity, label: e.label, labelSize: e.labelSize,
        labelColor: e.labelColor, domain: null, scope: null, msgType: type, seqY: y
      });
    });
    edgesLayer.innerHTML = html;
    renderCache = { edges: cache };
    window.TuPuRender = renderCache;
  }

  // 思维导图：父子主题之间的平滑曲线
  function renderMindEdges() {
    var cache = [], html = '';
    var geo = {}, orthRecs = [];
    activeDoc().edges.forEach(function (e, idx) {
      var a = nodeById(e.from), b = nodeById(e.to);
      if (!a || !b) return;
      // 按相对方位自动选端口（经典思维导图连法）：
      //   子节点在右侧   → 父右边出、子左边进（横向贝塞尔）；
      //   子节点在正下/上方 → 父下边/上边出、子上边/下边进（纵向贝塞尔）。
      // 之前固定「右出左进」，子节点排在父节点正下方时，
      // 连线会向右绕出大圈穿过兄弟节点，表现为“连线显示混乱、不规整”。
      var acx = a.x + a.w / 2, acy = a.y + a.h / 2;
      var bcx = b.x + b.w / 2, bcy = b.y + b.h / 2;
      var vertical = Math.abs(bcy - acy) > Math.abs(bcx - acx);
      var rightward = (bcx - acx) >= 0;
      var downward = (bcy - acy) >= 0;
      var sx, sy, ex, ey, bend;
      if (vertical) {
        sx = acx; sy = downward ? a.y + a.h : a.y;
        ex = bcx; ey = downward ? b.y : b.y + b.h;
        bend = clamp(Math.abs(ey - sy) * 0.55, 32, 130) * (downward ? 1 : -1);
      } else {
        sx = rightward ? a.x + a.w : a.x; sy = acy;
        ex = rightward ? b.x : b.x + b.w; ey = bcy;
        bend = clamp(Math.abs(ex - sx) * 0.55, 32, 130) * (rightward ? 1 : -1);
      }
      geo[e.id] = { sx: sx, sy: sy, ex: ex, ey: ey, bend: bend };
      if (e.route === 'orthogonal') orthRecs.push({ id: e.id, idx: idx, from: e.from, to: e.to,
        pa: { x: sx, y: sy }, pb: { x: ex, y: ey },
        sa: vertical ? (downward ? 'bottom' : 'top') : (rightward ? 'right' : 'left'),
        sb: vertical ? (downward ? 'top' : 'bottom') : (rightward ? 'left' : 'right'), lane: 0 });
    });
    var orth = orthLayout(orthRecs);
    activeDoc().edges.forEach(function (e) {
      var g0 = geo[e.id];
      if (!g0) return;
      var sx = g0.sx, sy = g0.sy, ex = g0.ex, ey = g0.ey, bend = g0.bend;
      var d;
      if (e.route === 'straight') {
        d = 'M ' + fmtN(sx) + ' ' + fmtN(sy) + ' L ' + fmtN(ex) + ' ' + fmtN(ey);
      } else if (e.route === 'orthogonal') {
        var r = orth[e.id];
        var op = orthPoints(r.pa, r.sa, r.pb, r.sb, r.lane);
        d = 'M ' + fmtN(op[0].x) + ' ' + fmtN(op[0].y);
        for (var oi = 1; oi < op.length; oi++) d += ' L ' + fmtN(op[oi].x) + ' ' + fmtN(op[oi].y);
      } else {
        d = 'M ' + fmtN(sx) + ' ' + fmtN(sy) + ' C ' + fmtN(sx + bend) + ' ' + fmtN(sy) +
          ' ' + fmtN(ex - bend) + ' ' + fmtN(ey) + ' ' + fmtN(ex) + ' ' + fmtN(ey);
      }
      var sel = state.selection && state.selection.kind === 'edge' && state.selection.id === e.id;
      html += '<g class="edge mind-edge' + (sel ? ' selected' : '') + '" data-id="' + e.id + '">';
      html += '<path class="edge-hit" d="' + d + '"/>';
      html += '<path class="edge-line" d="' + d + '" stroke="' + e.color + '" stroke-width="' + e.width + '" opacity="' + (e.opacity / 100) + '" fill="none" stroke-linecap="round"/>';
      html += '</g>';
      cache.push({
        id: e.id, d: d, mid: { x: (sx + ex) / 2, y: (sy + ey) / 2 },
        color: e.color, width: e.width, style: e.style, opacity: e.opacity,
        label: e.label, labelSize: e.labelSize, labelColor: e.labelColor,
        domain: null, scope: null, branch: e.branch || null
      });
    });
    edgesLayer.innerHTML = html;
    renderCache = { edges: cache };
    window.TuPuRender = renderCache;
  }

  function renderEdges() {
    // 非时序模块必须清空生命线层：时序图切到思维导图等模块时，
    // 残留的生命线/参与者名会留在画布上（思维导图画板出现时序图问题的根因）
    if (state.activeModule !== 'sequence' && lifelinesLayer) lifelinesLayer.innerHTML = '';
    if (state.activeModule === 'sequence') {
      renderSequenceLifelines();
      renderSequenceEdges();
      return;
    }
    if (state.activeModule === 'mind') {
      renderMindEdges();
      return;
    }
    if (lifelinesLayer) lifelinesLayer.innerHTML = '';
    var edges = activeDoc().edges, data = {}, html = '', cache = [];
    var curves = {}, orthRecs = [];
    edges.forEach(function (e, idx) {
      var c = bezierCurve(e);
      if (!c) return;
      curves[e.id] = c;
      if (e.route === 'orthogonal') orthRecs.push({ id: e.id, idx: idx, from: e.from, to: e.to,
        pa: { x: c.p0.x, y: c.p0.y }, pb: { x: c.p3.x, y: c.p3.y }, sa: c.sa, sb: c.sb, lane: 0 });
    });
    var orth = orthLayout(orthRecs);
    edges.forEach(function (e) {
      var c = curves[e.id];
      if (!c) return;
      // 直线=两端单段；折线=90° 直角曼哈顿布线（端口分散+车道错开防重叠）；曲线=贝塞尔采样
      var pts = e.route === 'straight' ? [c.p0, c.p3]
        : e.route === 'orthogonal' ? orthPoints(orth[e.id].pa, c.sa, orth[e.id].pb, c.sb, orth[e.id].lane)
        : sampleCurve(c, 36);
      data[e.id] = { curve: c, pts: pts, cum: polylineCum(pts), box: bboxOf(pts),
        straight: e.route === 'straight', orth: e.route === 'orthogonal' };
    });
    var hops = computeHops(edges, data);
    edges.forEach(function (e) {
      var d = data[e.id];
      if (!d) return;
      var g;
      if (d.straight || d.orth) {
        var dd = 'M ' + fmtN(d.pts[0].x) + ' ' + fmtN(d.pts[0].y);
        for (var pi = 1; pi < d.pts.length; pi++) dd += ' L ' + fmtN(d.pts[pi].x) + ' ' + fmtN(d.pts[pi].y);
        g = {
          d: dd,
          mid: d.straight
            ? { x: (d.curve.p0.x + d.curve.p3.x) / 2, y: (d.curve.p0.y + d.curve.p3.y) / 2 }
            : pointAt(d.pts, d.cum, d.cum[d.cum.length - 1] / 2)
        };
      } else {
        g = {
          d: pathWithHops(d, hops[e.id] || [], hopRadius(e)),
          mid: bezierPoint(d.curve.p0, d.curve.c1, d.curve.c2, d.curve.p3, 0.5)
        };
      }
      var dash = dashOf(e.style);
      var sel = state.selection && state.selection.kind === 'edge' && state.selection.id === e.id;
      // 拓扑图连线一律不显示箭头；业务流程图按设置显示
      var arrow = state.activeModule === 'topology' ? 'none' : e.arrow;
      var attrs = 'stroke="' + e.color + '" stroke-width="' + e.width + '" opacity="' + (e.opacity / 100) + '"' +
        (dash ? ' stroke-dasharray="' + dash + '"' : '') +
        (e.style === 'dotted' ? ' stroke-linecap="round"' : '') +
        (arrow === 'end' || arrow === 'both' ? ' marker-end="' + ensureMarker(e.color, 'end') + '"' : '') +
        (arrow === 'both' ? ' marker-start="' + ensureMarker(e.color, 'start') + '"' : '');
      cache.push({
        id: e.id, d: g.d, mid: g.mid, color: e.color, width: e.width, style: e.style,
        opacity: e.opacity, label: e.label, labelSize: e.labelSize, labelColor: e.labelColor,
        domain: e.domain || null, scope: e.scope || null
      });
      html += '<g class="edge' + (sel ? ' selected' : '') + '" data-id="' + e.id + '"' +
        (e.cableType ? ' data-cable="' + e.cableType + '"' : '') + ' data-arrow="' + arrow + '"' +
        (e.domain ? ' data-domain="' + e.domain + '"' : '') + '>';
      html += '<path class="edge-hit" d="' + g.d + '"/>';
      html += '<path class="edge-line" fill="none" d="' + g.d + '" ' + attrs + '/>';
      if (e.label) {
        var w = e.label.length * 12 + 16;
        html += '<rect class="edge-label-bg" x="' + (g.mid.x - w / 2) + '" y="' + (g.mid.y - 11) + '" width="' + w + '" height="22" rx="5"/>';
        html += '<text class="edge-label-text" x="' + g.mid.x + '" y="' + (g.mid.y + 4) + '" font-size="' + (e.labelSize || 11) + '" fill="' + (e.labelColor || '#475569') + '">' + escapeXml(e.label) + '</text>';
      }
      html += '</g>';
    });
    edgesLayer.innerHTML = html;
    renderCache = { edges: cache };
    window.TuPuRender = renderCache;
  }

  function renderAll() {
    renderZones();
    renderEdges();
    renderNodes();
    overlayLayer.innerHTML = '';
    $('canvasEmpty').classList.toggle('hide', activeDoc().nodes.length > 0);
  }

  // ---------------- 属性面板 ----------------
  function select(sel) {
    state.selection = sel;
    renderAll();
    refreshProps();
    setStatus(sel ? (sel.kind === 'node' ? '已选中形状 · 点名称文字或按 F2 即可改名' : '已选中连线') + ' · 可编辑右侧属性' : '已取消选中');
  }
  // ---------------- 图标名称：改名对话框 ----------------
  // 说明：改名输入框在页面加载时就存在于 DOM（不是编辑时临时创建），
  // 这样各类中文输入法（微软拼音 / 搜狗 / QQ）都能正常绑定，
  // 避免出现「光标在闪但打不进字」的问题。
  //
  // 彻底重构（v2.0.1）：改名改为「透明遮罩 + 贴图标卡片」的标准模态结构。
  // 旧实现的「300ms 焦点保活轮询 + 主进程 PowerShell/ focus 夺焦 + 点击透传」
  // 在 Windows/Electron 上相互打架，连续改名几个后焦点错乱、卡片卡死，
  // 表现为“改了几个名字后就无法继续修改”。新实现不再抢夺焦点：
  // 输入框用浏览器原生 focus，点遮罩=提交，行为与系统标准对话框一致。
  var renameState = null;
  var renameOpenedAt = 0;          // 刚开框的瞬间吞掉双击第二下的余波点击

  // ---------------- 改名期间窗口聚焦保活（轻量版） ----------------
  // 以管理员身份运行时，Windows 前台/输入法机制经常不把键盘交给本窗口：
  // 卡片能弹出、鼠标正常，但中英文都打不进去。开框时请求一次主进程
  // show()+focus() 把窗口推到前台，是键盘输入能进窗口的前提。
  // 这里只做两件事，不再有旧版的 300ms 轮询抢焦点与 PowerShell 夺焦
  // （那套机制相互打架，是“改几个名字后就失效”的来源）：
  //   1) 开框时立即请求一次前台；
  //   2) 仅当「整个窗口失去 OS 焦点」(document.hasFocus()===false) 时补请求，
  //      最多 4 次；用户主动切走窗口也会被拉回一次，与旧行为一致。
  var renameFocusTimer = null, renameFocusTries = 0;
  var renameDiag = { env: '', elev: '', keys: false, lastKeyAt: 0, thief: '' };   // 屏幕诊断
  function requestWindowFocus() {
    try { if (window.tuopu && window.tuopu.renameFocus) window.tuopu.renameFocus(true); } catch (e) {}
    try { if (!document.hasFocus()) window.focus(); } catch (e) {}
  }
  // 键盘在正常输入（2.5 秒内收到过按键）时，hasFocus 的抖动视为误报：
  // 不亮橙色警示、不触发夺回，避免夺回机制反过来打断正常输入
  function keysFlowing() {
    return renameDiag.keys && (Date.now() - renameDiag.lastKeyAt < 2500);
  }
  function renameDiagText() {
    return '焦点:丢失 · 环境:' + (renameDiag.env || '未知') +
      (renameDiag.elev !== '' ? ' · ' + (renameDiag.elev ? '管理员运行' : '普通权限') : '') +
      ' · 打字测试:' + (renameDiag.keys ? '已收到按键' : '未收到任何按键');
  }
  // 焦点被抢走时收到的 Backspace/Delete 无法触发输入框原生行为，
  // 在这里手动执行等价的文字删除（删选区 / 删光标前 / 删光标后字符），
  // 保证「改名框开着时，删除键永远作用于文字而非画布」。
  function salvageTextKey(input, key) {
    if (!input) return;
    input.focus();
    var v = String(input.value || '');
    var s = input.selectionStart == null ? v.length : input.selectionStart;
    var e = input.selectionEnd == null ? v.length : input.selectionEnd;
    var np = s;
    if (s !== e) { v = v.slice(0, s) + v.slice(e); np = s; }
    else if (key === 'Backspace' && s > 0) { v = v.slice(0, s - 1) + v.slice(s); np = s - 1; }
    else if (key === 'Delete' && e < v.length) { v = v.slice(0, e) + v.slice(e + 1); np = e; }
    else return;   // 无处可删，保持原值与光标
    input.value = v;
    try { input.setSelectionRange(np, np); } catch (err) {}
  }
  // 编辑框失去键盘焦点时给出醒目视觉信号（边框变橙），点一下编辑框会再次发起夺回。
  function updateFocusHint() {
    var modal = $('renameModal');
    if (!modal) return;
    var lost = renameState && !document.hasFocus() && !keysFlowing();
    modal.classList.toggle('no-focus', !!lost);
  }
  function startRenameFocusKeep() {
    stopRenameFocusKeep();
    renameFocusTries = 0;
    renameDiag.keys = false;
    renameDiag.lastKeyAt = 0;
    renameDiag.env = (window.tuopu && window.tuopu.isElevated) ? '独立程序' : '浏览器/IDE预览';
    renameDiag.elev = '';
    if (window.tuopu && window.tuopu.isElevated) {
      window.tuopu.isElevated().then(function (el) { renameDiag.elev = !!el; updateFocusHint(); }).catch(function () {});
    }
    requestWindowFocus();
    var focusWarned = false;
    renameFocusTimer = setInterval(function () {
      if (!renameState) { stopRenameFocusKeep(); return; }
      updateFocusHint();
      if (document.hasFocus() || keysFlowing()) {
        renameFocusTries = 0;
        if (focusWarned) { focusWarned = false; setStatus(''); }   // 焦点恢复，清掉过期警告
        return;
      }
      focusWarned = true;
      if (++renameFocusTries > 30) { stopRenameFocusKeep(); return; }
      requestWindowFocus();
      // 持续丢失时把诊断数据直接放到状态栏：截图即可定位问题层
      if (renameFocusTries === 2 || renameFocusTries % 5 === 0) {
        setStatus('键盘焦点未进入窗口 · 点击编辑框可强制夺回 · ' + renameDiagText() +
          (renameDiag.thief ? ' · 占用者:' + renameDiag.thief : ''));
      }
      // 查出前台焦点被哪个进程占用（决定性诊断）
      if (renameFocusTries === 6 && window.tuopu && window.tuopu.queryForeground) {
        window.tuopu.queryForeground().then(function (info) {
          var parts = String(info || '').split('|');
          var name = parts[0] || '未知';
          var title = (parts[1] || '').slice(0, 18);
          renameDiag.thief = name + (title ? '(' + title + ')' : '');
          setStatus('键盘焦点被「' + renameDiag.thief + '」占用 · 若不是本程序，请退出/结束该软件后重试 · 打字测试:' +
            (renameDiag.keys ? '已收到按键' : '未收到任何按键'));
        }).catch(function () {});
      }
      // 前台是本程序、但文档焦点标志卡死：用临时 iframe 复位 Chromium 焦点状态
      // （经典 workaround：让 iframe 拿走焦点再还给输入框，强制刷新焦点链；
      // 只做一次，不再叠加任何会移动鼠标的注入手段）
      if (renameFocusTries === 9 && renameDiag.thief.indexOf('TuoPu') === 0) {
        try {
          var f = document.createElement('iframe');
          f.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;left:-10px;top:-10px';
          document.body.appendChild(f);
          f.contentWindow.focus();
          setTimeout(function () {
            try { f.remove(); } catch (err) {}
            if (renameState) {
              var ri2 = $('renameInput');
              if (ri2) { ri2.focus({ preventScroll: true }); }
              updateFocusHint();
            }
          }, 60);
        } catch (e) {}
      }
    }, 600);
  }
  function stopRenameFocusKeep() {
    if (renameFocusTimer) { clearInterval(renameFocusTimer); renameFocusTimer = null; }
  }

  function startInlineEdit(nodeId) {
    var n = nodeId ? nodeById(nodeId)
      : (state.selection && state.selection.kind === 'node' ? nodeById(state.selection.id) : null);
    if (!n) { setStatus('请先选中一个图标，再修改名称'); return false; }
    if (state.preview) { setStatus('预览模式下不可编辑，请按 Esc 或点「预览」按钮退出'); return false; }
    if (!state.selection || state.selection.id !== n.id) {
      state.selection = { kind: 'node', id: n.id };
      renderAll(); refreshProps();
    }
    var modal = $('renameModal'), input = $('renameInput');
    if (!modal || !input) return false;
    var same = renameState && renameState.id === n.id;
    if (renameState && !same) commitInlineEdit(false);   // 换目标：先把上一个改名提交
    // 每次开框都是独立会话：清掉上一次的双击时间戳与拖拽态。
    lastHit = { id: null, time: 0 };
    drag = null;
    if (same) { renameOpenedAt = Date.now(); positionInlineEditor(n); focusRenameInput(); startRenameFocusKeep(); return true; }
    renameState = { id: n.id, old: n.label };
    renameOpenedAt = Date.now();
    input.value = n.label;
    var title = $('renameTarget');
    if (title) title.textContent = '修改名称 · ' + (n.label || '未命名');
    modal.style.display = 'block';
    modal.classList.add('open');
    positionInlineEditor(n);
    focusRenameInput();
    startRenameFocusKeep();
    setStatus('正在修改名称：Enter 确认 · Esc 取消 · 点击其他位置自动保存');
    return true;
  }

  // 就地编辑器定位（借鉴 Figma / draw.io）：编辑框直接贴在图标名称的位置，
  // 宽度=名称可用宽度、字号随画布缩放，所见即所得。
  // 之前的「浮动卡片 + 落点评分 + 遮罩 + 点击透传」三大竞态源全部移除：
  // 失焦即提交是浏览器原生行为，点击其他图标=保存当前+编辑下一个，零额外逻辑。
  function positionInlineEditor(n) {
    var modal = $('renameModal');
    if (!modal || !n) return;
    var r = svg.getBoundingClientRect(), sc = state.view.scale;
    var def = (window.Shapes && Shapes.getDef(n.type)) || {};
    var maxW = def.labelInside ? Math.max(60, n.w - 10) : Math.max(80, n.w + 24);
    var center = !!(def.labelInside && def.plain);
    var labelY = def.labelInside ? n.h * (def.labelY || 0.85) : n.h + 17;
    var ll = Shapes.labelLines(n.label || '', n.fontSize, maxW, labelY, center);
    var lines = Math.max(1, ll.lines.length);
    var lh = ll.lh || n.fontSize * 1.25;
    var centerX = n.x + n.w / 2;
    // 文字块视觉中心（节点局部坐标）+ 节点世界坐标 = 画布世界坐标
    var centerY = n.y + ll.y0 + (lines - 1) * lh / 2 - lh * 0.32;
    var wPx = Math.max(90, maxW * sc + 18);
    var hPx = lines * lh * sc + 10;
    var left = r.left + state.view.tx + centerX * sc - wPx / 2;
    var top = r.top + state.view.ty + centerY * sc - hPx / 2;
    // 编辑器不跑出画布可视范围
    var minL = r.left + 4, maxL = Math.max(minL, r.right - wPx - 4);
    var minT = r.top + 4, maxT = Math.max(minT, r.bottom - hPx - 4);
    modal.style.left = Math.round(Math.min(Math.max(minL, left), maxL)) + 'px';
    modal.style.top = Math.round(Math.min(Math.max(minT, top), maxT)) + 'px';
    modal.style.width = Math.round(wPx) + 'px';
    var input = $('renameInput');
    if (input) input.style.fontSize = Math.max(11, Math.round(n.fontSize * sc)) + 'px';
  }

  function focusRenameInput() {
    var input = $('renameInput');
    if (!input) return;
    input.focus();
    input.select();
    // 多补两次：对话框刚显示时部分输入法还没认到焦点。
    // 但如果用户已经主动点到属性面板/其他输入框，就不要再抢回来，
    // 否则会出现「点了侧栏名称框，光标却又跳回改名卡片」的怪现象。
    function refocus() {
      if (!renameState) return;
      if (document.activeElement === input) return;
      var ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' ||
                 ae.tagName === 'SELECT' || ae.isContentEditable)) return;
      input.focus();
    }
    requestAnimationFrame(refocus);
    setTimeout(refocus, 60);
  }

  function closeRenameModal() {
    var modal = $('renameModal');
    if (modal) {
      modal.classList.remove('open');
      modal.classList.remove('no-focus');
      modal.style.display = 'none';
    }
  }

  var renameCommitting = false;   // 提交过程中失焦不再重复触发
  function commitInlineEdit(cancel) {
    var st = renameState;
    if (!st) return;
    renameCommitting = true;
    renameState = null;
    renameOpenedAt = 0;
    stopRenameFocusKeep();
    // 一次编辑=一次独立会话：提交/取消即失效，清空双击判定时间戳与拖拽态，
    // 下一次编辑重新计算，不受本次（或上一次）点击时间影响。
    lastHit = { id: null, time: 0 };
    drag = null;
    var input = $('renameInput');
    var val = cancel ? st.old : String((input && input.value) || '').replace(/\s+/g, ' ').trim();
    // 名称上限 50 字符（含旧数据超长时在此收敛）
    if (!cancel && Array.from(val).length > Shapes.LABEL_MAX) val = Array.from(val).slice(0, Shapes.LABEL_MAX).join('');
    closeRenameModal();
    var n = nodeById(st.id);
    setTimeout(function () { renameCommitting = false; }, 0);
    if (!n) return;
    if (cancel || !val || val === n.label) { if (cancel) setStatus('已取消改名'); return; }
    pushUndo();
    n.label = val;
    renderAll(); refreshProps(); saveAutosave();
    setStatus('名称已修改为「' + val + '」');
  }

  function isRenaming() { return !!renameState; }

  function refreshProps() {
    var s = state.selection;
    var empty = $('propsEmpty'), body = $('propsBody');
    $('selTypeHint').textContent = '未选中';
    if (!s) {
      empty.style.display = 'flex'; body.style.display = 'none';
      // 未选中时重置所有模块相关分区，避免跨模块残留
      ['secCable', 'secNetwork', 'secZoneStyle', 'secMessage', 'secMind', 'secArch'].forEach(function (id) {
        if ($(id)) $(id).style.display = 'none';
      });
      $('arrowWrap').style.display = 'block';
      return;
    }
    empty.style.display = 'none'; body.style.display = 'block';

    if (s.kind === 'zone') {
      var z = zoneById(s.id);
      if (!z) { select(null); return; }
      $('selTypeHint').textContent = '网络区域';
      $('secNodeStyle').style.display = 'none';
      $('secLineStyle').style.display = 'none';
      ['secCable', 'secNetwork', 'secMessage', 'secMind', 'secArch'].forEach(function (id) {
        if ($(id)) $(id).style.display = 'none';
      });
      $('secZoneStyle').style.display = 'block';
      $('arrowWrap').style.display = 'block';
      $('propZoneName').value = z.name || '';
      setActiveButton('zoneScopeGrid', 'data-scope', z.scope || 'lan');
      return;
    }

    var obj = s.kind === 'node' ? nodeById(s.id) : edgeById(s.id);
    if (!obj) { select(null); return; }
    $('selTypeHint').textContent = s.kind === 'node' ? (Shapes.getDef(obj.type) || {}).name || '形状' : '连线';

    var isNode = s.kind === 'node';
    if ($('secLabelTitle')) $('secLabelTitle').textContent = isNode ? '图标名称' : '连线说明';
    var mod = state.activeModule;
    var isTopoLine = !isNode && mod === 'topology';
    var isSeqLine = !isNode && mod === 'sequence';
    var isMind = mod === 'mind';
    $('secNodeStyle').style.display = isNode ? 'block' : 'none';
    $('secLineStyle').style.display = isNode ? 'none' : 'block';
    // 线缆类型（网线/光纤/光缆）：拓扑 / 流程 / 架构 的连线均可用
    $('secCable').style.display = (!isNode && (mod === 'topology' || mod === 'flow' || mod === 'arch')) ? 'block' : 'none';
    if ($('chkAvoidRow')) $('chkAvoidRow').style.display = isTopoLine ? '' : 'none';   // 半圆避让仅拓扑布线有意义
    if ($('routeWrap')) $('routeWrap').style.display = (!isNode && mod !== 'sequence') ? 'block' : 'none';
    $('arrowWrap').style.display = (isTopoLine || isMind) ? 'none' : 'block';
    $('secNetwork').style.display = mod === 'topology' ? 'block' : 'none';
    $('secZoneStyle').style.display = 'none';
    $('secMessage').style.display = isSeqLine ? 'block' : 'none';
    $('secMind').style.display = isMind ? 'block' : 'none';
    $('secArch').style.display = (isNode && mod === 'arch') ? 'block' : 'none';
    setActiveButton('scopeGrid', 'data-scope', obj.scope || '');
    setActiveButton('domainGrid', 'data-domain', obj.domain || '');
    setActiveButton('branchGrid', 'data-branch', obj.branch || '');
    setActiveButton('msgTypeGrid', 'data-msg', obj.msgType || 'call');
    if ($('propSeqY')) $('propSeqY').value = isSeqLine && obj.seqY != null ? obj.seqY : 160;
    if ($('propArchLayer')) {
      var opts = '<option value="">不指定</option>';
      (activeDoc().zones || []).forEach(function (z) {
        opts += '<option value="' + escapeXml(z.name) + '"' + (obj.layer === z.name ? ' selected' : '') + '>' + escapeXml(z.name) + '</option>';
      });
      if (obj.layer && (activeDoc().zones || []).every(function (z) { return z.name !== obj.layer; })) {
        opts += '<option value="' + escapeXml(obj.layer) + '" selected>' + escapeXml(obj.layer) + '</option>';
      }
      $('propArchLayer').innerHTML = opts;
    }

    $('propLabel').value = obj.label || '';
    $('propFontSize').value = isNode ? obj.fontSize : (obj.labelSize || 11);
    $('propTextColor').value = isNode ? obj.textColor : (obj.labelColor || '#475569');

    if (isNode) {
      $('propFill').value = obj.fill;
      $('propStroke').value = obj.stroke;
      $('propNodeBorder').value = obj.border;
      $('propNodeBorderVal').textContent = obj.border + 'px';
    } else {
      $('propLineColor').value = obj.color;
      $('propWidth').value = obj.width;
      $('propWidthVal').textContent = obj.width + 'px';
      $('propOpacity').value = obj.opacity;
      $('propOpacityVal').textContent = obj.opacity + '%';
      setActiveButton('lineStyleGrid', 'data-style', obj.style);
      setActiveButton('cableTypeGrid', 'data-cable', obj.cableType || '');
      if ($('routeGrid')) setActiveButton('routeGrid', 'data-route', obj.route === 'straight' ? 'straight' : obj.route === 'orthogonal' ? 'orthogonal' : 'curve');
      $('chkAvoid').checked = obj.avoid !== false;
      setActiveButton('arrowGrid', 'data-arrow', isTopoLine ? 'none' : obj.arrow);
    }
  }
  function setActiveButton(containerId, attr, value) {
    var btns = $(containerId).querySelectorAll('button');
    btns.forEach(function (b) { b.classList.toggle('active', b.getAttribute(attr) === value); });
  }
  function propUndo() {
    var now = Date.now();
    if (now - lastPropUndo > 600) { pushUndo(); lastPropUndo = now; }
  }
  function currentObj() {
    if (!state.selection) return null;
    return state.selection.kind === 'node' ? nodeById(state.selection.id) : edgeById(state.selection.id);
  }
  function afterPropChange() { renderAll(); saveAutosave(); }

  // ---------------- 持久化 ----------------
  function loadDefaults() {
    try { defaultTemplates = JSON.parse(localStorage.getItem(DEFAULT_KEY) || '{}') || {}; }
    catch (e) { defaultTemplates = {}; }
    if (typeof defaultTemplates !== 'object' || !defaultTemplates) defaultTemplates = {};
  }
  function saveDefaults() {
    try { localStorage.setItem(DEFAULT_KEY, JSON.stringify(defaultTemplates)); } catch (e) {}
  }
  function saveAutosave() {
    try {
      var prev = {};
      try { prev = JSON.parse(localStorage.getItem(AUTO_KEY) || '{}'); } catch (e) { prev = {}; }
      var work = {};
      MODULE_KEYS.forEach(function (m) { work[m] = (m === state.activeModule ? activeDoc() : (prev[m] || state.work[m])); });
      localStorage.setItem(AUTO_KEY, JSON.stringify(work));
    } catch (e) { /* 隐私模式下忽略 */ }
  }
  function saveDocs() {
    try { localStorage.setItem(DOCS_KEY, JSON.stringify(state.docs)); } catch (e) {}
  }
  function saveCurrent() {
    var d = activeDoc();
    if (!d.id) d.id = uid();
    d.updatedAt = Date.now();
    var idx = -1;
    state.docs.forEach(function (x, i) { if (x.id === d.id) idx = i; });
    if (idx >= 0) state.docs[idx] = deepClone(d); else state.docs.unshift(deepClone(d));
    saveDocs(); saveAutosave();
    $('docName').textContent = d.name;
    setStatus('已保存「' + d.name + '」');
  }
  // 数据规范化：兼容旧版本或外部导入的图纸，避免字段缺失导致渲染报错
  function normalizeDoc(raw, fallbackModule) {
    var requested = raw && raw.module;
    var module = MODULES[requested] ? requested : (MODULES[fallbackModule] ? fallbackModule : 'topology');
    var doc = blankDoc(module, (raw && raw.name) || '未命名图纸');
    doc.id = (raw && raw.id) || null;
    doc.updatedAt = (raw && raw.updatedAt) || Date.now();
    var nodes = raw && Array.isArray(raw.nodes) ? raw.nodes : [];
    var ids = {};
    doc.nodes = nodes.map(function (n) {
      n = n || {};
      var def = Shapes.getDef(n.type) || Shapes.defs[0];
      var fill = n.fill || def.fill;
      var id = n.id || uid();
      ids[id] = true;
      return {
        id: id, type: def.type,
        x: Number(n.x) || 0, y: Number(n.y) || 0,
        w: Number(n.w) || def.w, h: Number(n.h) || def.h,
        label: n.label == null ? def.name : String(n.label),
        fill: fill, stroke: n.stroke || def.stroke,
        border: n.border == null ? 2 : Number(n.border),
        fontSize: n.fontSize == null ? (def.plain ? 14 : 12) : Number(n.fontSize),
        textColor: n.textColor || Shapes.textColor(fill),
        autoText: n.autoText !== false,
        scope: n.scope || null, domain: n.domain || null,
        layer: n.layer == null ? null : String(n.layer),
        parent: n.parent || null,
        branch: n.branch == null ? null : String(n.branch)
      };
    });
    var edges = raw && Array.isArray(raw.edges) ? raw.edges : [];
    doc.edges = edges.filter(function (e) { return e && ids[e.from] && ids[e.to]; }).map(function (e) {
      var cable = e.cableType && CABLES[e.cableType] ? e.cableType : null;
      var noArrow = (module === 'topology' || module === 'mind');
      return {
        id: e.id || uid(), from: e.from, to: e.to,
        fromPort: e.fromPort || null, toPort: e.toPort || null,
        style: e.style || 'solid', width: e.width == null ? 2 : Number(e.width),
        color: e.color || '#475569', opacity: e.opacity == null ? 100 : Number(e.opacity),
        arrow: noArrow ? 'none' : (e.arrow || 'end'),
        cableType: cable,
        route: e.route === 'straight' ? 'straight' : e.route === 'orthogonal' ? 'orthogonal' : 'curve',
        avoid: e.avoid == null ? (module === 'topology') : !!e.avoid,
        scope: e.scope || null, domain: e.domain || null,
        layer: e.layer == null ? null : String(e.layer),
        parent: e.parent || null,
        branch: e.branch == null ? null : String(e.branch),
        seqY: e.seqY == null ? null : Number(e.seqY),
        msgType: e.msgType === 'return' || e.msgType === 'self' ? e.msgType : 'call',
        label: e.label == null ? '' : String(e.label),
        labelSize: e.labelSize == null ? 11 : Number(e.labelSize),
        labelColor: e.labelColor || '#475569'
      };
    });
    var zones = raw && Array.isArray(raw.zones) ? raw.zones : [];
    doc.zones = zones.filter(function (z) { return z && Number(z.w) > 0 && Number(z.h) > 0; }).map(function (z) {
      var scope = z.scope && window.TuPuMeta && TuPuMeta.scope(z.scope) ? z.scope : 'lan';
      var m = window.TuPuMeta ? TuPuMeta.scope(scope) : null;
      return {
        id: z.id || uid(), name: z.name == null ? '网络区域' : String(z.name),
        scope: scope, domain: z.domain || null,
        x: Number(z.x) || 0, y: Number(z.y) || 0,
        w: Number(z.w) || 200, h: Number(z.h) || 120,
        color: z.color || (m ? m.color : '#16A34A')
      };
    });
    return doc;
  }

  function loadStorage() {
    var auto = null;
    try { auto = JSON.parse(localStorage.getItem(AUTO_KEY) || 'null'); } catch (e) {}
    try { state.docs = JSON.parse(localStorage.getItem(DOCS_KEY) || '[]') || []; } catch (e) { state.docs = []; }
    if (!Array.isArray(state.docs)) state.docs = [];
    state.docs = state.docs.map(function (d) { return normalizeDoc(d); });
    var demos = { topology: demoTopology, flow: demoFlow, arch: demoArch, sequence: demoSequence, mind: demoMind };
    MODULE_KEYS.forEach(function (m) {
      if (auto && auto[m]) { state.work[m] = normalizeDoc(auto[m], m); return; }
      // 无历史数据时按用户设定的默认模板初始化，未设定则使用内置示例
      var tpl = defaultTemplates[m] ? buildTemplateDoc(m, defaultTemplates[m]) : null;
      state.work[m] = tpl || demos[m]();
    });
    saveAutosave();
  }
  function exportJson() {
    var d = activeDoc();
    var out = window.TuPuExporters ? TuPuExporters.build('json', d) : null;
    var content = out ? out.content : JSON.stringify({
      app: 'TopologyStudio', version: 3, module: d.module, name: d.name,
      nodes: d.nodes, edges: d.edges, zones: d.zones || []
    }, null, 2);
    var filename = out ? out.filename : (d.name.replace(/[\\/:*?"<>|]/g, '_') + '.json');
    // 桌面版：使用系统另存为对话框，保证任何环境均可保存
    if (window.tuopu && typeof window.tuopu.saveJson === 'function') {
      window.tuopu.saveJson(filename, content).then(function (saved) {
        setStatus(saved ? '已导出 JSON 文件' : '已取消导出');
      }).catch(function (err) {
        setStatus('导出失败：' + err);
      });
      return;
    }
    // 浏览器版：使用 Blob 下载
    try {
      var blob = new Blob([content], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      setStatus('已导出 JSON 文件');
    } catch (e) {
      setStatus('导出失败：' + e.message);
    }
  }
  function applyImportData(data) {
    if (state.preview) { setStatus('预览模式下画布已锁定，请先退出预览'); return false; }
    if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) throw new Error('格式不正确');
    var doc = normalizeDoc(data, state.activeModule);
    state.work[doc.module] = doc;
    switchModule(doc.module);
    $('docName').textContent = doc.name;
    renderAll(); refreshProps(); saveAutosave();
    if (doc.nodes.length) zoomFit();
    setStatus('导入成功：' + doc.name);
    return doc;
  }
  function importFile(file) {
    var name = file && file.name || '文件';
    var reader = new FileReader();
    reader.onload = function () {
      try {
        if (!window.TuPuImport) throw new Error('导入引擎未加载');
        var res = window.TuPuImport.parse(String(reader.result || ''), name);
        var doc = applyImportData(res.doc);
        setStatus('已导入 ' + String(res.format).toUpperCase() + ' 文件：' + doc.name);
      } catch (e) {
        alert('导入失败（' + name + '）：' + (e && e.message ? e.message : e) +
          '\n\n可导入格式：JSON 备份、SVG、Draw.io、GraphML、Visio VDX（图片除外）');
      }
    };
    reader.onerror = function () { alert('读取文件失败：' + name); };
    reader.readAsText(file, 'utf-8');
  }

  // ---------------- 示例图纸 ----------------
  function demoTopology() {
    var d = blankDoc('topology', '企业网络拓扑示例');
    function N(type, x, y, label, fill, stroke, scope, domain) {
      var n = createNode(type, x, y);
      n.label = label;
      if (fill) { n.fill = fill; n.stroke = stroke || n.stroke; n.textColor = Shapes.textColor(fill); }
      n.scope = scope || null; n.domain = domain || null;
      d.nodes.push(n); return n;
    }
    var cloud = N('cloud', 500, 90, '互联网', '#E0F2FE', '#0284C7', 'wan', 'public');
    var rt = N('router3', 500, 250, '核心路由器', '#FEF3C7', '#D97706', 'man', 'private');
    var fw = N('firewall', 270, 400, '防火墙', '#FEE2E2', '#DC2626', 'man', 'private');
    var sw = N('switch', 730, 400, '接入交换机', '#DCFCE7', '#16A34A', 'lan', 'private');
    var srv = N('server', 270, 560, 'Web 服务器', '#EDE9FE', '#7C3AED', 'lan', 'private');
    var db = N('database', 730, 560, '数据库', '#F3E8FF', '#9333EA', 'lan', 'private');
    // 线缆类型决定颜色与粗细；拓扑连线一律无箭头
    function E(a, b, cable, extra) {
      var p = CABLES[cable] || CABLES.ethernet;
      var e = {
        id: uid(), from: a.id, to: b.id, fromPort: null, toPort: null,
        style: 'solid', width: p.width, color: p.color, opacity: 100,
        arrow: 'none', cableType: cable, avoid: true,
        scope: null, domain: b.domain || null,
        label: '', labelSize: 11, labelColor: '#475569'
      };
      if (extra) for (var k in extra) e[k] = extra[k];
      d.edges.push(e);
    }
    E(cloud, rt, 'fiber', { label: '光纤上联', domain: 'public', scope: 'wan' });
    E(rt, fw, 'ethernet');
    E(rt, sw, 'optical');
    E(fw, srv, 'ethernet');
    E(sw, db, 'optical');
    E(fw, db, 'fiber');     // 与下一条交叉，触发半圆避让
    E(srv, sw, 'ethernet');
    function Z(name, scope, x, y, w, h) {
      var m = TuPuMeta.scope(scope);
      d.zones.push({ id: uid(), name: name, scope: scope, domain: null, x: x, y: y, w: w, h: h, color: m.color });
    }
    Z('广域网接入 · WAN', 'wan', 425, 20, 150, 120);
    Z('城域核心层 · MAN', 'man', 195, 195, 610, 145);
    Z('业务局域网 · LAN', 'lan', 195, 505, 650, 135);
    return d;
  }
  function demoFlow() {
    var d = blankDoc('flow', '审批流程示例');
    function N(type, x, y, label) { var n = createNode(type, x, y); n.label = label; d.nodes.push(n); return n; }
    var s = N('start', 120, 200, '开始');
    var p1 = N('process', 310, 200, '提交申请');
    var dec = N('decision', 520, 200, '审核通过?');
    var yes = N('process', 740, 95, '执行操作');
    var no = N('process', 740, 320, '驳回申请');
    var e1 = N('start', 960, 95, '结束');
    var e2 = N('start', 960, 320, '结束');
    function E(a, b, o) { var e = { id: uid(), from: a.id, to: b.id, fromPort: null, toPort: null, style: 'solid', width: 2, color: '#475569', opacity: 100, arrow: 'end', label: '', labelSize: 11, labelColor: '#475569' }; for (var k in o) e[k] = o[k]; d.edges.push(e); }
    E(s, p1);
    E(p1, dec);
    E(dec, yes, { label: '是', color: '#16A34A' });
    E(dec, no, { label: '否', color: '#DC2626' });
    E(yes, e1, { color: '#16A34A' });
    E(no, e2, { color: '#DC2626' });
    return d;
  }

  // ---------------- 时序图 / 思维导图辅助 ----------------
  function nextSeqY() {
    var max = 130;
    activeDoc().edges.forEach(function (e) { if (e.seqY != null) max = Math.max(max, e.seqY); });
    return max + SEQ_GAP;
  }
  function mindLayout() {
    if (state.activeModule !== 'mind') return;
    var d = activeDoc(), ns = d.nodes;
    if (!ns.length) return;
    var byId = {}, kids = {}, par = {};
    ns.forEach(function (n) { byId[n.id] = n; kids[n.id] = []; par[n.id] = null; });
    ns.forEach(function (n) {
      if (n.parent && byId[n.parent] && n.parent !== n.id) { kids[n.parent].push(n); par[n.id] = n.parent; }
    });
    // 兜底：从形状库拖出再连线创建的节点（以及旧数据）没有 parent 链，只有连线。
    // 若不按连线补齐层级，自动布局会把它们全部当成根，竖排成一列（画板显示混乱的根因）。
    ns.forEach(function (n) {
      if (par[n.id] || n.type === 'mroot') return;
      for (var i = 0; i < d.edges.length; i++) {
        var e = d.edges[i];
        if (e.to !== n.id || !byId[e.from] || e.from === n.id) continue;
        var cur = e.from, cyc = false, guard = 0;
        while (cur && guard++ < 300) { if (cur === n.id) { cyc = true; break; } cur = par[cur] || null; }
        if (cyc) continue;
        kids[e.from].push(n); par[n.id] = e.from; break;
      }
    });
    var roots = ns.filter(function (n) { return !par[n.id]; });
    if (!roots.length) return;
    function count(id) {
      var c = kids[id], t = 0;
      c.forEach(function (k) { t += count(k.id); });
      return c.length ? t : 1;
    }
    var rowH = 62, branchGap = 18, colGap = 150, colStep = 272;
    // 以根为中心左右平衡排布（Xmind 风格）：第一级子主题交替分到右/左侧，
    // 侧向记忆在节点上（_side），后续添加子题/重新布局不再左右乱跳。
    function placeTree(r) {
      var rl = r.x, rr = r.x + r.w;
      function place(n, depth, side, start) {
        var cnt = count(n.id);
        var cy = start + cnt * rowH / 2;
        n.y = Math.round(cy - n.h / 2);
        if (depth > 0) {
          n.x = side > 0 ? Math.round(rr + colGap + (depth - 1) * colStep)
                         : Math.round(rl - colGap - (depth - 1) * colStep - n.w);
        }
        var off = start;
        (kids[n.id] || []).forEach(function (c, i) {
          if (depth === 0) {
            if (!c._side) c._side = (i % 2 === 0 ? 1 : -1);
            place(c, 1, c._side, off);
            off += count(c.id) * rowH + branchGap;
          } else {
            place(c, depth + 1, side, off);
            off += count(c.id) * rowH;
          }
        });
      }
      place(r, 0, 0, r.y + r.h / 2 - count(r.id) * rowH / 2);
      return count(r.id) * rowH + Math.max(0, kids[r.id].length - 1) * branchGap;
    }
    placeTree(roots[0]);
    // 多棵独立树（真·多个根）：归拢为同列竖排，左右平衡各自展开
    var cursor = roots[0].y + roots[0].h / 2 + placeTreeAnchorBottom(roots[0]);
    for (var i = 1; i < roots.length; i++) {
      var r = roots[i];
      r.x = roots[0].x;
      var total = count(r.id) * rowH + Math.max(0, kids[r.id].length - 1) * branchGap;
      r.y = Math.round(cursor + 40 + total / 2 - r.h / 2);
      placeTree(r);
      cursor += 40 + total;
    }
    function placeTreeAnchorBottom(r) {
      return count(r.id) * rowH / 2 + Math.max(0, kids[r.id].length - 1) * branchGap / 2;
    }
  }
  function addMindChild(parentId) {
    var parent = parentId ? nodeById(parentId) : activeDoc().nodes[0];
    if (!parent) { setStatus('请先创建一个中心主题'); return; }
    pushUndo();
    var depth = 0, cur = parent;
    while (cur && cur.parent) { depth++; cur = nodeById(cur.parent); }
    var type = depth === 0 ? 'mbranch' : 'mleaf';
    var def = Shapes.getDef(type);
    var n = createNode(type, 0, 0);
    n.id = uid(); n.type = type; n.w = def.w; n.h = def.h;
    n.label = depth === 0 ? '新分支' : '新主题';
    n.fill = def.fill; n.stroke = def.stroke;
    n.textColor = Shapes.textColor(def.fill);
    n.parent = parent.id;
    n.branch = parent.branch || BRANCH_COLORS[(activeDoc().nodes.length) % BRANCH_COLORS.length];
    if (depth === 0) { n.fill = n.branch; n.stroke = n.branch; n.textColor = '#FFFFFF'; }
    else { n.stroke = n.branch; n.fill = tint(n.branch, .87); n.textColor = Shapes.textColor(n.fill); }
    activeDoc().nodes.push(n);
    var e = {
      id: uid(), from: parent.id, to: n.id, fromPort: null, toPort: null,
      style: 'solid', width: 2.5, color: n.branch, opacity: 100,
      arrow: 'none', cableType: null, avoid: false,
      scope: null, domain: null, layer: null, parent: parent.id, branch: n.branch,
      seqY: null, msgType: 'call', label: '', labelSize: 11, labelColor: '#475569'
    };
    activeDoc().edges.push(e);
    mindLayout();
    state.selection = { kind: 'node', id: n.id };
    renderAll(); refreshProps(); saveAutosave();
    setStatus('已添加主题，可直接编辑文字');
  }
  function addSequenceParticipant() {
    if (state.preview) { setStatus('预览模式下画布已锁定，请先退出预览'); return; }
    pushUndo();
    var ns = activeDoc().nodes;
    var maxX = 180;
    ns.forEach(function (n) { maxX = Math.max(maxX, n.x + n.w / 2); });
    var n = createNode('participant', maxX + 200, 88);
    n.label = '参与者 ' + (ns.length + 1);
    activeDoc().nodes.push(n);
    state.selection = { kind: 'node', id: n.id };
    renderAll(); refreshProps(); saveAutosave();
    setStatus('已添加参与者');
  }
  function addSequenceMessage() {
    var ns = activeDoc().nodes;
    if (ns.length < 2) { setStatus('至少需要两个参与者才能添加消息'); return; }
    var es = activeDoc().edges, from = null, to = null;
    if (state.selection && state.selection.kind === 'node') {
      from = nodeById(state.selection.id);
      if (from) {
        for (var i = 0; i < ns.length; i++) {
          if (ns[i].id !== from.id && ns[i].x > from.x) { to = ns[i]; break; }
        }
        if (!to) to = ns[(ns.indexOf(from) + 1) % ns.length];
      }
    }
    if (!from) { from = ns[0]; to = ns[1]; }
    addEdge(from.id, to.id, { seqY: nextSeqY(), label: '新消息', msgType: 'call' });
    setStatus('已添加消息，可拖动调整位置');
  }

  // ---------------- 示例图纸：架构图 ----------------
  function demoArch() {
    var d = blankDoc('arch', '电商系统架构示例');
    function N(type, cx, cy, label, layer) {
      var n = createNode(type, cx, cy); n.label = label; n.layer = layer || null; d.nodes.push(n); return n;
    }
    function Z(name, x, y, w, h) {
      d.zones.push({ id: uid(), name: name, scope: 'lan', domain: null, x: x, y: y, w: w, h: h, color: '#6366F1' });
    }
    Z('接入层 · Access', 150, 30, 720, 140);
    Z('服务层 · Service', 150, 220, 720, 180);
    Z('数据层 · Data', 150, 450, 720, 150);
    var web = N('web', 260, 100, 'Web / App', '接入层');
    var lb = N('lb', 470, 100, '负载均衡', '接入层');
    var gw = N('gateway', 700, 100, 'API 网关', '接入层');
    var order = N('service', 300, 310, '订单服务', '服务层');
    var user = N('service', 520, 310, '用户服务', '服务层');
    var auth = N('auth', 740, 310, '认证中心', '服务层');
    var mq = N('mq', 260, 520, '消息队列', '数据层');
    var cache = N('cache', 460, 520, 'Redis 缓存', '数据层');
    var db = N('apidb', 680, 520, '业务数据库', '数据层');
    var st = N('storage', 830, 520, '对象存储', '数据层');
    function E(a, b, label, color) {
      d.edges.push({
        id: uid(), from: a.id, to: b.id, fromPort: null, toPort: null,
        style: 'solid', width: 2, color: color || '#64748B', opacity: 100,
        arrow: 'end', cableType: null, avoid: false,
        scope: null, domain: null, layer: null, parent: null, branch: null,
        seqY: null, msgType: 'call', label: label || '', labelSize: 11, labelColor: color || '#475569'
      });
    }
    E(web, lb, 'HTTPS'); E(lb, gw, '转发'); E(gw, order, 'REST'); E(gw, user, 'REST');
    E(gw, auth, '鉴权', '#0D9488'); E(order, mq, '异步消息', '#D97706');
    E(order, cache, '读写缓存', '#EA580C'); E(order, db, 'SQL', '#9333EA');
    E(user, db, 'SQL', '#9333EA'); E(order, st, '文件', '#475569');
    return d;
  }

  // ---------------- 示例图纸：时序图 ----------------
  function demoSequence() {
    var d = blankDoc('sequence', '下单流程时序示例');
    function N(type, cx, label) {
      var n = createNode(type, cx, 60); n.label = label; d.nodes.push(n); return n;
    }
    function E(a, b, label, y, type) {
      d.edges.push({
        id: uid(), from: a.id, to: b.id, fromPort: null, toPort: null,
        style: type === 'return' ? 'dashed' : 'solid',
        width: 2, color: type === 'return' ? '#94A3B8' : '#4F46E5', opacity: 100,
        arrow: 'end', cableType: null, avoid: false,
        scope: null, domain: null, layer: null, parent: null, branch: null,
        seqY: y, msgType: type || 'call', label: label, labelSize: 11,
        labelColor: type === 'return' ? '#64748B' : '#3730A3'
      });
    }
    var u = N('actor', 180, '用户');
    var gw = N('boundary', 390, 'API 网关');
    var svc = N('participant', 600, '订单服务');
    var db = N('seqdb', 810, '数据库');
    E(u, gw, '1. 提交订单', 145, 'call');
    E(gw, svc, '2. 创建订单', 205, 'call');
    E(svc, db, '3. 写入订单', 265, 'call');
    E(db, svc, '4. 写入成功', 325, 'return');
    E(svc, svc, '5. 校验库存', 385, 'self');
    E(svc, gw, '6. 返回结果', 445, 'return');
    E(gw, u, '7. 显示结果', 505, 'return');
    return d;
  }

  // ---------------- 示例图纸：思维导图 ----------------
  function demoMind() {
    var d = blankDoc('mind', '产品发布计划');
    function N(type, cx, cy, label, parent, branch) {
      var n = createNode(type, cx, cy);
      n.label = label; n.parent = parent ? parent.id : null;
      n.branch = branch || null;
      if (type === 'mroot') { n.fill = '#4F46E5'; n.stroke = '#4338CA'; n.textColor = '#FFFFFF'; }
      if (type === 'mbranch' && branch) {
        n.fill = branch; n.stroke = branch; n.textColor = '#FFFFFF';
      }
      if (type === 'mleaf' && branch) {
        n.stroke = branch; n.fill = tint(branch, .87); n.textColor = Shapes.textColor(n.fill);
      }
      d.nodes.push(n); return n;
    }
    var root = N('mroot', 190, 320, '产品发布计划', null, BRANCH_COLORS[0]);
    var colors = [BRANCH_COLORS[1], BRANCH_COLORS[2], BRANCH_COLORS[3]];
    var b1 = N('mbranch', 470, 130, '产品设计', root, colors[0]);
    var b2 = N('mbranch', 470, 320, '技术研发', root, colors[1]);
    var b3 = N('mbranch', 470, 510, '市场推广', root, colors[2]);
    N('mleaf', 760, 90, '需求调研', b1, colors[0]);
    N('mleaf', 760, 160, '原型设计', b1, colors[0]);
    N('mleaf', 760, 270, '前端开发', b2, colors[1]);
    N('mleaf', 760, 330, '后端开发', b2, colors[1]);
    N('mleaf', 760, 390, '联调测试', b2, colors[1]);
    N('mleaf', 760, 480, '宣传物料', b3, colors[2]);
    N('mleaf', 760, 550, '渠道投放', b3, colors[2]);
    d.nodes.forEach(function (n) {
      if (!n.parent) return;
      var p = null;
      d.nodes.forEach(function (x) { if (x.id === n.parent) p = x; });
      if (!p) return;
      d.edges.push({
        id: uid(), from: p.id, to: n.id, fromPort: null, toPort: null,
        style: 'solid', width: n.type === 'mbranch' ? 3 : 2.2,
        color: n.branch || '#94A3B8', opacity: 100,
        arrow: 'none', cableType: null, avoid: false,
        scope: null, domain: null, layer: null, parent: p.id, branch: n.branch,
        seqY: null, msgType: 'call', label: '', labelSize: 11, labelColor: '#475569'
      });
    });
    return d;
  }

  // ---------------- 形状库面板 ----------------
  function tplIcon(key) {
    var h = '<svg viewBox="0 0 40 40" width="40" height="30" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">';
    var c = function (x, y, r) { return '<circle cx="' + x + '" cy="' + y + '" r="' + (r || 3) + '"/>'; };
    var b = '';
    if (key.indexOf('mind-') === 0) {
      var mn = function (x, y) { return '<rect x="' + (x - 4) + '" y="' + (y - 2.5) + '" width="8" height="5" rx="2"/>'; };
      if (key === 'mind-shopping') {
        b = mn(20, 5) + '<path d="M20 8v5M14 13h12l-2 9H16z M14 13l-3 6h6"/>';
      } else if (key === 'mind-reading') {
        b = mn(8, 20) + '<path d="M12 20h6"/>' + mn(22, 12) + mn(22, 27) +
          '<path d="M18 20h4M26 12h4M26 27h4"/>';
      } else if (key === 'mind-holiday') {
        b = mn(6, 20) + '<path d="M10 20h8"/>' + mn(24, 12) + mn(24, 28) +
          '<path d="M20 16l4-4 4 4M20 24l4 4 4-4"/>';
      } else if (key === 'mind-travel') {
        b = mn(6, 20) + '<path d="M10 20h24"/>' + c(16, 20, 2.4) + c(24, 20, 2.4) + c(32, 20, 2.4);
      } else if (key === 'mind-notes') {
        b = '<rect x="10" y="6" width="16" height="24" rx="2"/>' +
          '<path d="M14 12h8M14 17h8M14 22h5"/>' + c(31, 25, 3.5);
      } else {
        b = '<rect x="16" y="4" width="8" height="5" rx="2"/><path d="M20 9v5M20 14l-9 4M20 14l9 4"/>' +
          '<rect x="7" y="18" width="8" height="5" rx="2"/><rect x="25" y="18" width="8" height="5" rx="2"/>' +
          '<path d="M11 23v4M29 23v4M6 30h9M25 30h9"/>';
      }
      return h + b + '</svg>';
    }
    if (key.indexOf('flow-') === 0) {
      var box = function (x, y, w, hh) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + hh + '" rx="2"/>'; };
      var dia = function (x, y) { return '<path d="M' + x + ' ' + (y - 5) + 'l5 5-5 5-5-5z"/>'; };
      if (key === 'flow-simple') {
        b = box(2, 14, 9, 8) + '<path d="M11 18h5"/>' + box(16, 14, 9, 8) + '<path d="M25 18h5"/>' + box(30, 14, 9, 8);
      } else if (key === 'flow-approval') {
        b = box(2, 16, 8, 7) + '<path d="M10 19.5h4"/>' + dia(18, 19.5) +
          '<path d="M23 17l4-5h7M23 22l4 6h7"/>' + box(29, 8, 9, 8) + box(29, 24, 9, 8);
      } else if (key === 'flow-loop') {
        b = box(2, 15, 9, 8) + '<path d="M11 19h4"/>' + dia(19, 19) +
          '<path d="M24 19h5"/>' + box(29, 15, 9, 8) + '<path d="M23 24v6H16v-5"/>';
      } else if (key === 'flow-swimlane') {
        b = '<path d="M3 9h34M3 19h34M3 29h34"/>' + box(8, 5, 9, 7) + dia(24, 19) + box(18, 25, 10, 7);
      } else if (key === 'flow-exception') {
        b = box(2, 16, 8, 7) + '<path d="M10 19.5h4"/>' + dia(18, 19.5) +
          '<path d="M23 17l5-6h9M23 22l5 6h9"/>' + box(30, 7, 9, 8) + box(30, 23, 9, 8);
      } else {
        b = box(2, 16, 8, 7) + '<path d="M10 19.5h4l4-8h6M14 19.5l4 8h6"/>' +
          box(24, 7, 8, 8) + box(24, 23, 8, 8) + '<path d="M32 11h4v17h-4"/>';
      }
      return h + b + '</svg>';
    }
    if (key === 'star') {
      var pts = [[20, 6], [34, 15], [29, 32], [11, 32], [6, 15]];
      pts.forEach(function (p) { b += '<path d="M20 20L' + p[0] + ' ' + p[1] + '"/>' + c(p[0], p[1]); });
      b += '<circle cx="20" cy="20" r="4.5" fill="currentColor" stroke="none"/>';
    } else if (key === 'bus') {
      b = '<path d="M5 20h30"/>' + c(8, 20) + c(16, 20) + c(24, 20) + c(32, 20);
    } else if (key === 'ring') {
      var rp = [[20, 5], [33, 12], [33, 28], [20, 35], [7, 28], [7, 12]];
      b = '<path d="M' + rp.map(function (p) { return p[0] + ' ' + p[1]; }).join('L') + 'L' + rp[0][0] + ' ' + rp[0][1] + '"/>';
      rp.forEach(function (p) { b += c(p[0], p[1], 2.6); });
    } else if (key === 'tree') {
      b = '<path d="M20 8v8M20 16H9v9M20 16h11v9M9 25v5M31 25v5M20 16v15"/>';
      b += c(20, 6, 3.4) + c(9, 28) + c(31, 28) + c(20, 33) + c(9, 33, 2) + c(31, 33, 2);
    } else if (key === 'mesh') {
      var mp = [[8, 10], [20, 8], [32, 10], [8, 30], [20, 32], [32, 30]];
      b = '<path d="M8 10L20 8L32 10M8 30L20 32L32 30M8 10L20 32M32 10L20 32M20 8L8 30M20 8L32 30"/>';
      mp.forEach(function (p) { b += c(p[0], p[1], 2.8); });
    } else {
      b = '<path d="M20 6v7M20 13l-9 8M20 13l9 8M11 21v10M29 21v10"/>' + c(20, 5, 3.4) + c(20, 14, 3) +
        c(9, 22, 2.8) + c(31, 22, 2.8) + c(9, 33) + c(31, 33);
    }
    return h + b + '</svg>';
  }
  // 形状库图标懒绘制：只画进入视口（含 260px 预取）的图标
  var paletteIO = null;

  function palettePaint(item) {
    var skel = item.querySelector('.palette-skel');
    if (!skel) return;
    var type = item.getAttribute('data-type');
    var def = Shapes.getDef(type);
    if (!def) return;
    var w = +item.getAttribute('data-w') || def.w;
    var hh = +item.getAttribute('data-h') || def.h;
    var h = Math.round(84 * hh / w);
    var fill = item.getAttribute('data-fill') || def.fill;
    var stroke = item.getAttribute('data-stroke') || def.stroke;
    var wrap = document.createElement('span');
    wrap.style.display = 'contents';
    wrap.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + hh + '" width="84" height="' + h + '">' +
      Shapes.render(type, w, hh, fill, stroke, stroke) + '</svg>';
    if (wrap.firstChild) skel.parentNode.replaceChild(wrap.firstChild, skel);
  }

  function paletteObserve(item) {
    if (!('IntersectionObserver' in window)) { palettePaint(item); return; }
    if (!paletteIO) {
      paletteIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          paletteIO.unobserve(en.target);
          palettePaint(en.target);
        });
      }, { root: $('palette'), rootMargin: '260px 0px' });
    }
    paletteIO.observe(item);
  }

  function renderPalette() {
    var tbox = $('templateBox');
    var tplModule = state.activeModule;
    var showTpl = (tplModule === 'topology' || tplModule === 'flow' || tplModule === 'mind');
    if (tbox) tbox.style.display = showTpl ? 'block' : 'none';
    if (tbox && window.TuPuTemplates && showTpl) {
      var list = TuPuTemplates.byModule(tplModule);
      var defKey = defaultTemplates[tplModule];
      var title = $('templateTitleText');
      if (title) title.textContent = (tplModule === 'flow' ? '业务流程图模板'
        : tplModule === 'mind' ? '思维导图模板' : '拓扑结构模板');
      var thtml = '';
      list.forEach(function (t) {
        var isDef = t.key === defKey;
        thtml += '<div class="template-item' + (isDef ? ' is-default' : '') + '" data-template="' + t.key + '" title="' + escShort(t.desc) + '">' +
          '<button class="tpl-star' + (isDef ? ' active' : '') + '" data-default="' + t.key + '" title="' + (isDef ? '取消默认模板' : '设为默认模板') + '">' + (isDef ? '★' : '☆') + '</button>' +
          tplIcon(t.key) + '<span>' + escShort(t.name) + '</span>' +
          (isDef ? '<em>默认</em>' : '') + '</div>';
      });
      $('templateList').innerHTML = thtml;
      $('templateList').querySelectorAll('.template-item').forEach(function (item) {
        item.addEventListener('click', function (e) {
          if (e.target.closest && e.target.closest('.tpl-star')) return;
          applyTemplate(item.getAttribute('data-template'));
        });
      });
      $('templateList').querySelectorAll('.tpl-star').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          var key = btn.getAttribute('data-default');
          setDefaultTemplate(tplModule, defaultTemplates[tplModule] === key ? null : key);
        });
      });
    }
    var q = String(state.paletteFilter || '').trim().toLowerCase();
    var defsList = Shapes.defs.filter(function (d) {
      if (d.module !== state.activeModule) return false;
      if (!q) return true;
      return (d.name + ' ' + d.type + ' ' + d.cat).toLowerCase().indexOf(q) >= 0;
    });
    var groups = [];
    defsList.forEach(function (d) {
      var g = groups.filter(function (x) { return x.name === d.cat; })[0];
      if (!g) { g = { name: d.cat, items: [] }; groups.push(g); }
      g.items.push(d);
    });
    var html = '';
    groups.forEach(function (g) {
      html += '<div class="palette-group"><div class="palette-group-title">' + escapeXml(g.name) + '</div><div class="palette-items">';
      g.items.forEach(function (d) {
        var h = Math.round(84 * d.h / d.w);
        html += '<div class="palette-item" draggable="true" data-type="' + d.type + '"' +
          ' data-w="' + d.w + '" data-h="' + d.h + '" data-fill="' + escapeXml(d.fill) + '" data-stroke="' + escapeXml(d.stroke) + '"' +
          ' title="' + escapeXml(d.name) + '">';
        // 图标先占位，滚动/可见时才真正绘制（48 个写实图标同时构建会明显拖慢首屏）
        html += '<span class="palette-skel" style="width:84px;height:' + h + 'px"></span>';
        html += '<span>' + escapeXml(d.name) + '</span></div>';
      });
      html += '</div></div>';
    });
    var box = $('palette');
    if (paletteIO) { paletteIO.disconnect(); paletteIO = null; }
    if (!defsList.length) {
      html = '<div class="palette-empty">没有匹配「' + escapeXml(state.paletteFilter) + '」的图标<br>试试「交换 / 摄像 / 服务器 / 路由」</div>';
    }
    box.innerHTML = html;
    box.querySelectorAll('.palette-item').forEach(function (item) {
      var type = item.getAttribute('data-type');
      paletteObserve(item);
      item.addEventListener('dragstart', function (e) {
        e.dataTransfer.setData('text/plain', type);
        e.dataTransfer.effectAllowed = 'copy';
      });
      item.addEventListener('click', function () {
        var r = svg.getBoundingClientRect();
        var p = screenToWorld(r.left + r.width / 2, r.top + r.height / 2);
        addNode(type, p.x, p.y);
        setStatus('已添加：' + (Shapes.getDef(type) || {}).name);
      });
    });
    $('paletteHint').textContent = (MODULES[state.activeModule] || {}).desc || '形状库';
  }

  function updateContextTools() {
    var mod = state.activeModule;
    var zoneBtn = $('btnZone');
    if (zoneBtn) {
      var showZone = (mod === 'topology' || mod === 'arch');
      zoneBtn.style.display = showZone ? 'flex' : 'none';
      zoneBtn.title = mod === 'arch' ? '添加架构分层框' : '添加网络区域框（局域网/城域网/广域网）';
    }
    var avoidBtn = $('btnAvoid');
    if (avoidBtn) avoidBtn.style.display = mod === 'topology' ? 'flex' : 'none';
    var map = {
      btnAddParticipant: mod === 'sequence',
      btnAddMessage: mod === 'sequence',
      btnAddChild: mod === 'mind',
      btnAutoLayout: mod === 'mind'
    };
    Object.keys(map).forEach(function (id) { if ($(id)) $(id).style.display = map[id] ? 'flex' : 'none'; });
    var legend = $('canvasLegend');
    if (legend) legend.style.display = mod === 'topology' ? 'block' : 'none';
    document.body.setAttribute('data-module', mod);
  }
  function switchModule(module) {
    if (!MODULES[module]) return;
    if (state.activeModule === module) return;
    state.activeModule = module;
    state.selection = null;
    state.zoneDrawing = false;
    canvasWrap.classList.remove('drawing-zone');
    undoStack.length = 0; redoStack.length = 0;
    document.querySelectorAll('.module-tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-module') === module);
    });
    $('docName').textContent = activeDoc().name;
    state.paletteFilter = '';
    if ($('paletteSearch')) $('paletteSearch').value = '';
    renderPalette(); updateContextTools(); renderAll(); refreshProps(); saveAutosave();
    if (activeDoc().nodes.length) zoomFit();
    setStatus('已切换到' + MODULES[module].name + '模块');
  }

  // ---------------- 模板（拓扑图 / 业务流程图） ----------------
  function buildTemplateDoc(module, key) {
    if (!window.TuPuTemplates) return null;
    var t = TuPuTemplates.byKey(key);
    if (!t || (t.module || 'topology') !== module) return null;
    var built = t.build(uid);
    var d = blankDoc(module, t.name);
    d.nodes = built.nodes || [];
    d.edges = built.edges || [];
    d.zones = built.zones || [];
    return d;
  }
  function applyTemplate(key) {
    if (state.preview) { setStatus('预览模式下画布已锁定，请先退出预览'); return; }
    var t = window.TuPuTemplates ? TuPuTemplates.byKey(key) : null;
    if (!t) return;
    var module = t.module || 'topology';
    if (state.activeModule !== module) switchModule(module);
    // 必须用应用内确认弹窗：Electron 原生 confirm() 弹窗关闭后会把文档层
    // 键盘焦点卡死（之后所有模块的改名框都打不了字），严禁再使用原生弹窗。
    if (activeDoc().nodes.length) {
      showConfirm('应用模板', '应用「<b>' + escapeXml(t.name) + '</b>」将替换当前画布内容，确定继续吗？',
        '应用模板', function () { doApplyTemplate(key, module); });
      return;
    }
    doApplyTemplate(key, module);
  }
  function doApplyTemplate(key, module) {
    var t = window.TuPuTemplates ? TuPuTemplates.byKey(key) : null;
    if (!t) return;
    pushUndo();
    var d = buildTemplateDoc(module, key);
    if (!d) return;
    state.work[module] = d;
    state.selection = null;
    $('docName').textContent = d.name;
    renderPalette(); renderAll(); refreshProps(); saveAutosave();
    if (d.nodes.length) zoomFit();
    setStatus('已应用模板：' + t.name + '，可继续修改');
  }
  function setDefaultTemplate(module, key) {
    if (!MODULES[module] || !window.TuPuTemplates) return;
    if (key && !TuPuTemplates.byKey(key)) return;
    if (key) defaultTemplates[module] = key; else delete defaultTemplates[module];
    saveDefaults();
    renderPalette();
    var t = key ? TuPuTemplates.byKey(key) : null;
    setStatus(t ? ('已将「' + t.name + '」设为' + MODULES[module].name + '默认模板')
                : ('已取消' + MODULES[module].name + '默认模板'));
  }

  // ---------------- 一键清空（二次确认） ----------------
  function showConfirm(title, message, yesText, callback) {
    $('confirmTitle').textContent = title;
    $('confirmMessage').innerHTML = message;
    $('confirmYes').textContent = yesText || '确认';
    confirmCallback = callback;
    $('confirmModal').style.display = 'flex';
  }
  function closeConfirm() {
    $('confirmModal').style.display = 'none';
    confirmCallback = null;
  }

  // ---------------- 通用输入弹窗 ----------------
  // Electron 渲染进程不支持 window.prompt（调用直接抛错），
  // 图纸重命名等需要输入的场景统一走这个弹窗。
  var promptCallback = null;
  function showPrompt(title, value, callback) {
    $('promptTitle').textContent = title || '请输入';
    var i = $('promptInput');
    i.value = value || '';
    promptCallback = callback;
    $('promptModal').style.display = 'flex';
    setTimeout(function () { i.focus(); i.select(); }, 0);
  }
  function closePrompt() {
    $('promptModal').style.display = 'none';
    promptCallback = null;
  }
  function submitPrompt() {
    var cb = promptCallback, v = $('promptInput').value;
    closePrompt();
    if (cb) cb(v);
  }
  function clearCanvas() {
    if (renameState) commitInlineEdit(true);   // 清空前关闭改名框，防止残留框继续抢键盘
    pushUndo();
    var d = activeDoc();
    d.nodes = []; d.edges = []; d.zones = [];
    state.selection = null;
    state.zoneDrawing = false;
    canvasWrap.classList.remove('drawing-zone');
    $('docName').textContent = d.name;
    renderAll(); refreshProps(); saveAutosave();
    setStatus('已清空当前画布（可用撤销恢复）');
  }
  function requestClear() {
    var d = activeDoc();
    var zn = (d.zones || []).length;
    var total = d.nodes.length + d.edges.length + zn;
    if (!total) { setStatus('当前画布已经是空的'); return; }
    showConfirm('清空画布 · 二次确认',
      '即将清空 <b>' + escapeXml(MODULES[state.activeModule].name) + '</b> 模块当前画布中的全部内容：' +
      '<span class="confirm-count">' + d.nodes.length + '</span> 个图形、' +
      '<span class="confirm-count">' + d.edges.length + '</span> 条连线、' +
      '<span class="confirm-count">' + zn + '</span> 个区域。<br><br>' +
      '清空后可通过「撤销」恢复，确定继续吗？',
      '确认清空', clearCanvas);
  }

  // ---------------- 导出 ----------------
  function downloadText(filename, content, mime) {
    if (window.tuopu && typeof window.tuopu.saveJson === 'function') {
      window.tuopu.saveJson(filename, content).then(function (saved) {
        setStatus(saved ? '已导出：' + filename : '已取消导出');
      }).catch(function (err) { setStatus('导出失败：' + err); });
      return;
    }
    try {
      var blob = new Blob([content], { type: mime || 'text/plain' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      setStatus('已导出：' + filename);
    } catch (e) { setStatus('导出失败：' + e.message); }
  }
  function doExport(format) {
    if (!window.TuPuExporters) { setStatus('导出组件未加载'); return; }
    var doc = activeDoc();
    if (format === 'png') {
      var built = TuPuExporters.buildCanvas
        ? TuPuExporters.buildCanvas(doc, $('canvas'))
        : TuPuExporters.build('svg', doc, window.TuPuRender);
      TuPuExporters.rasterizePNG(built, 2, function (dataUrl, err) {
        if (!dataUrl) { setStatus('PNG 导出失败：' + (err || '未知错误')); return; }
        var name = doc.name.replace(/[\\/:*?"<>|]/g, '_') + '.png';
        if (window.tuopu && typeof window.tuopu.saveBinary === 'function') {
          window.tuopu.saveBinary(name, dataUrl).then(function (saved) {
            setStatus(saved ? '已导出：' + name : '已取消导出');
          }).catch(function (e) { setStatus('导出失败：' + e); });
        } else {
          var a = document.createElement('a');
          a.href = dataUrl; a.download = name;
          document.body.appendChild(a); a.click(); document.body.removeChild(a);
          setStatus('已导出：' + name);
        }
      });
      return;
    }
    var out = (format === 'svg' && TuPuExporters.buildCanvas)
      ? TuPuExporters.buildCanvas(doc, $('canvas'))
      : TuPuExporters.build(format, doc, window.TuPuRender);
    if (!out) { setStatus('不支持的导出格式'); return; }
    downloadText(out.filename, out.content, out.mime);
  }

  // ---------------- 图标右键菜单 ----------------
  function closeCtxMenu() {
    var m = $('ctxMenu');
    if (m && m.style.display !== 'none') m.style.display = 'none';
  }
  function openCtxMenu(clientX, clientY) {
    var m = $('ctxMenu');
    if (!m) return;
    m.style.display = 'block';
    var w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.round(Math.min(clientX, window.innerWidth - w - 8)) + 'px';
    m.style.top = Math.round(Math.min(clientY, window.innerHeight - h - 8)) + 'px';
  }

  function setZoneTool(on) {
    state.zoneDrawing = !!on;
    canvasWrap.classList.toggle('drawing-zone', state.zoneDrawing);
    $('btnZone').classList.toggle('active', state.zoneDrawing);
  }

  // ---------------- 预览模式（编辑 / 预览双模式） ----------------
  // 预览：锁定画布图元（节点/连线/区域不可点选、不可拖动、不可改名），
  // 保留平移、缩放与查看，适合汇报演示与审阅标注场景。
  function setPreviewMode(on) {
    state.preview = !!on;
    if (state.preview) {
      if (renameState) commitInlineEdit(false);
      select(null);
      closeCtxMenu();
      if (state.zoneDrawing) setZoneTool(false);
    }
    canvasWrap.classList.toggle('preview-mode', state.preview);
    if ($('btnPreviewMode')) $('btnPreviewMode').classList.toggle('active', state.preview);
    setStatus(state.preview
      ? '预览模式：画布已锁定，仅可查看、平移与缩放（Esc 或再点「预览」退出）'
      : '已退出预览模式，画布恢复编辑');
  }

  // ---------------- 指针交互 ----------------
  // 图标本体优先于他人名称：长名称命中区（横向或折行向下延伸）盖住别的图标本体时，
  // 点在该处应按“点中被盖的图标”处理，而不是点开名称主人的改名框。
  // 这是“前几个能改名、后面的改不了”的最后一道兜底（命中优先级与绘制顺序无关）。
  function preferBodyTarget(target, clientX, clientY) {
    if (!target || !target.closest) return target;
    if (!target.closest('.node-label,.node-label-hit')) return target;
    var ownEl = target.closest('.node');
    var ownId = ownEl ? ownEl.getAttribute('data-id') : null;
    var wp = screenToWorld(clientX, clientY);
    var ns = activeDoc().nodes;
    for (var i = 0; i < ns.length; i++) {
      var n = ns[i];
      if (n.id === ownId) continue;
      if (wp.x >= n.x && wp.x <= n.x + n.w && wp.y >= n.y && wp.y <= n.y + n.h) {
        var body = nodesLayer.querySelector('.node[data-id="' + n.id + '"] .node-body');
        if (body) return body;
        break;
      }
    }
    return target;
  }

  function onPointerDown(e) {
    if (e.button === 2) return;

    // 画布交互时让属性面板里的输入框失焦：否则焦点仍在 INPUT/TEXTAREA 上，
    // 全局键盘快捷键（Delete/Ctrl+Z/F2）会被 typing 判断全部吞掉
    var target = e.target;
    var cardEl = $('renameModal');

    // 改名卡片开着时点到别处：先把已输入的名称提交（不丢字），再继续这次点击。
    // 卡片不是模态遮罩，所以永远不会出现“第二下点击把框关掉”。
    if (renameState && !(cardEl && cardEl.contains(target))) {
      commitInlineEdit(false);
      var reHit = document.elementFromPoint(e.clientX, e.clientY);
      if (reHit) target = reHit;
      target = preferBodyTarget(target, e.clientX, e.clientY);
      var cNode = target.closest ? target.closest('.node') : null;
      var cEdge = target.closest ? target.closest('.edge') : null;
      var cLabel = target.closest ? target.closest('.node-label,.node-label-hit') : null;
      if (cNode && cLabel) {
        // 点名称（含正在改的那个）= 新开/继续该名称的编辑会话，保持卡片不闪断
        e.preventDefault();
        var lid = cNode.getAttribute('data-id'), ln = nodeById(lid);
        if (ln) {
          var lp = screenToWorld(e.clientX, e.clientY);
          select({ kind: 'node', id: lid });
          drag = { type: 'label-tap', id: lid, sx: e.clientX, sy: e.clientY, dx: lp.x - ln.x, dy: lp.y - ln.y };
        }
        return;
      }
      // 点本体/连线：提交上一次改名后，这一下要计入双击判定。
      // 以前这里直接清掉 lastHit，导致“改完 A 后直接双击 B”时，
      // B 的第一下只用来关 A、第二下只记成首次点击，B 的框要再点两下才出来。
      // 这就是“前两三个能改，后面双击没反应”的主要来源。
      if (cNode || cEdge) {
        var hitId2 = cNode ? cNode.getAttribute('data-id') : cEdge.getAttribute('data-id');
        select({ kind: cNode ? 'node' : 'edge', id: hitId2 });
        lastHit = { id: hitId2, time: Date.now() };
        return;
      }
      select(null);
      lastHit = { id: null, time: 0 };
      return;
    }
    target = preferBodyTarget(target, e.clientX, e.clientY);

    var ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA') &&
        !(cardEl && cardEl.contains(ae))) ae.blur();
    var portEl = target.closest ? target.closest('.port') : null;
    var nodeEl = target.closest ? target.closest('.node') : null;
    var edgeEl = target.closest ? target.closest('.edge') : null;
    var handleEl = target.closest ? target.closest('.zone-handle') : null;
    var zoneEl = target.closest ? target.closest('.zone') : null;

    // 选中图标右上角的铅笔按钮 → 直接改名（不依赖能否点中文字）
    var badgeEl = target.closest ? target.closest('.rename-badge') : null;
    if (badgeEl && nodeEl) {
      e.preventDefault();
      lastHit = { id: null, time: 0 };
      startInlineEdit(badgeEl.getAttribute('data-id'));
      return;
    }

    // 时序图底部的参与者名：点一下也能改名（等同点顶部图标的名称）
    var capEl = target.closest ? target.closest('.lifeline-cap') : null;
    if (capEl) {
      var lifeG = capEl.closest ? capEl.closest('.lifeline') : null;
      var capId = lifeG ? lifeG.getAttribute('data-id') : null;
      var capNode = capId ? nodeById(capId) : null;
      if (capNode) {
        e.preventDefault();
        lastHit = { id: null, time: 0 };
        var cp = screenToWorld(e.clientX, e.clientY);
        select({ kind: 'node', id: capId });
        drag = { type: 'label-tap', id: capId, sx: e.clientX, sy: e.clientY,
                 dx: cp.x - capNode.x, dy: cp.y - capNode.y };
        return;
      }
    }

    // 单击图标名称（文字或透明命中区）→ 改名。
    // 注意：这里先记录一次“按下”，抬起时若没有移动才弹框，
    // 这样“按住名称拖动图标”仍然可用，不会一按就弹框打断拖拽。
    if (target.closest && target.closest('.node-label,.node-label-hit') && nodeEl) {
      e.preventDefault();
      lastHit = { id: null, time: 0 };
      var lid = nodeEl.getAttribute('data-id'), ln = nodeById(lid);
      if (!ln) return;
      var lp = screenToWorld(e.clientX, e.clientY);
      select({ kind: 'node', id: lid });
      drag = { type: 'label-tap', id: lid, sx: e.clientX, sy: e.clientY, dx: lp.x - ln.x, dy: lp.y - ln.y };
      return;
    }

    // 区域框绘制工具
    if (state.zoneDrawing) {
      e.preventDefault();
      var dw = screenToWorld(e.clientX, e.clientY);
      var previewZone = svgEl('rect', {
        class: 'preview-zone', x: dw.x, y: dw.y, width: 0, height: 0,
        fill: 'rgba(79,70,229,.08)', stroke: '#4F46E5', 'stroke-width': 2, 'stroke-dasharray': '8 6'
      });
      overlayLayer.appendChild(previewZone);
      drag = { type: 'zone-draw', sx: dw.x, sy: dw.y, preview: previewZone };
      return;
    }

    // 双击图标/连线：pointerdown 上的 preventDefault 会抑制原生 click/dblclick，
    // 因此这里按「同一目标 + 420ms 内二次按下」自行判定双击。
    var hitEl = nodeEl || edgeEl;
    var hitId = hitEl ? hitEl.getAttribute('data-id') : null;
    var now = Date.now();
    var isDouble = !!hitId && lastHit.id === hitId && (now - lastHit.time) < DOUBLE_CLICK_MS;
    lastHit = { id: hitId, time: now };
    if (isDouble) {
      e.preventDefault();
      // 延迟到 pointerup 再打开改名框：若期间发生拖动，则按拖拽处理，不弹编辑框
      var nb = nodeEl ? nodeById(hitId) : null;
      var wp = screenToWorld(e.clientX, e.clientY);
      select({ kind: nodeEl ? 'node' : 'edge', id: hitId });
      drag = {
        type: 'dbl-tap', id: hitId, kind: nodeEl ? 'node' : 'edge',
        sx: e.clientX, sy: e.clientY,
        dx: nb ? wp.x - nb.x : 0, dy: nb ? wp.y - nb.y : 0
      };
      return;
    }

    // 区域缩放 / 拖动
    if (handleEl && zoneEl) {
      e.preventDefault();
      var zid = zoneEl.getAttribute('data-id'), zr = zoneById(zid);
      if (!zr) return;
      if (!state.selection || state.selection.kind !== 'zone' || state.selection.id !== zid) select({ kind: 'zone', id: zid });
      var rw = screenToWorld(e.clientX, e.clientY);
      drag = { type: 'zone-resize', id: zid, sx: rw.x, sy: rw.y, w0: zr.w, h0: zr.h, moved: false };
      return;
    }
    if (zoneEl) {
      e.preventDefault();
      var zid2 = zoneEl.getAttribute('data-id'), zm = zoneById(zid2);
      if (!zm) return;
      if (!state.selection || state.selection.kind !== 'zone' || state.selection.id !== zid2) select({ kind: 'zone', id: zid2 });
      var mw = screenToWorld(e.clientX, e.clientY);
      drag = { type: 'zone-move', id: zid2, dx: mw.x - zm.x, dy: mw.y - zm.y, moved: false };
      return;
    }

    // 连接：从连接点拖出
    if (portEl && nodeEl) {
      e.preventDefault();
      var nid = nodeEl.getAttribute('data-id');
      var side = portEl.getAttribute('data-port');
      var n = nodeById(nid);
      if (!n) return;
      var start = sidePoint(n, side);
      var preview = svgEl('path', { class: 'preview-line', d: 'M ' + start.x + ' ' + start.y + ' L ' + start.x + ' ' + start.y });
      overlayLayer.appendChild(preview);
      portEl.classList.add('port-active');
      drag = { type: 'connect', from: nid, fromPort: side, start: start, preview: preview, portEl: portEl };
      canvasWrap.classList.add('connecting');
      setStatus('拖到目标形状以创建连线…');
      return;
    }

    // 拖动节点
    if (nodeEl) {
      e.preventDefault();
      var id = nodeEl.getAttribute('data-id');
      var node = nodeById(id);
      if (!node) return;
      var w = screenToWorld(e.clientX, e.clientY);
      select({ kind: 'node', id: id });
      drag = { type: 'node', id: id, dx: w.x - node.x, dy: w.y - node.y, moved: false };
      return;
    }

    // 时序图消息：可上下拖动调整发生顺序
    if (edgeEl && state.activeModule === 'sequence') {
      e.preventDefault();
      var eid = edgeEl.getAttribute('data-id'), ed = edgeById(eid);
      if (!ed) return;
      select({ kind: 'edge', id: eid });
      drag = {
        type: 'seq-message', id: eid,
        startY: screenToWorld(e.clientX, e.clientY).y,
        y0: ed.seqY == null ? 160 : ed.seqY, moved: false
      };
      return;
    }

    // 选中连线
    if (edgeEl) {
      e.preventDefault();
      select({ kind: 'edge', id: edgeEl.getAttribute('data-id') });
      return;
    }

    // 空白区域：平移
    select(null);
    drag = { type: 'pan', sx: e.clientX, sy: e.clientY, tx: state.view.tx, ty: state.view.ty };
    canvasWrap.classList.add('panning');
  }

  function onPointerMove(e) {
    if (!drag) return;
    // 双击（或按下名称）后若指针开始移动，转为正常的节点拖拽
    if (drag.type === 'dbl-tap' || drag.type === 'label-tap') {
      if (drag.type === 'dbl-tap' && drag.kind !== 'node') return;
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 4) return;
      drag = { type: 'node', id: drag.id, dx: drag.dx, dy: drag.dy, moved: false };
    }
    if (drag.type === 'node') {
      var n = nodeById(drag.id);
      if (!n) return;
      var w = screenToWorld(e.clientX, e.clientY);
      var nx = w.x - drag.dx, ny = w.y - drag.dy;
      if (state.snap) { nx = Math.round(nx / 10) * 10; ny = Math.round(ny / 10) * 10; }
      if (nx === n.x && ny === n.y) return;
      if (!drag.moved) { pushUndo(); drag.moved = true; }
      n.x = nx; n.y = ny;
      var g = nodesLayer.querySelector('[data-id="' + n.id + '"]');
      if (g) g.setAttribute('transform', 'translate(' + n.x + ',' + n.y + ')');
      renderEdges();
    } else if (drag.type === 'zone-draw') {
      var zw = screenToWorld(e.clientX, e.clientY);
      drag.preview.setAttribute('x', Math.min(drag.sx, zw.x));
      drag.preview.setAttribute('y', Math.min(drag.sy, zw.y));
      drag.preview.setAttribute('width', Math.abs(zw.x - drag.sx));
      drag.preview.setAttribute('height', Math.abs(zw.y - drag.sy));
    } else if (drag.type === 'zone-move') {
      var zm = zoneById(drag.id); if (!zm) return;
      var mw = screenToWorld(e.clientX, e.clientY);
      var nx = state.snap ? Math.round((mw.x - drag.dx) / 10) * 10 : mw.x - drag.dx;
      var ny = state.snap ? Math.round((mw.y - drag.dy) / 10) * 10 : mw.y - drag.dy;
      if (nx === zm.x && ny === zm.y) return;
      if (!drag.moved) { pushUndo(); drag.moved = true; }
      zm.x = nx; zm.y = ny;
      renderZones();
    } else if (drag.type === 'zone-resize') {
      var zr = zoneById(drag.id); if (!zr) return;
      var rw = screenToWorld(e.clientX, e.clientY);
      var nw = Math.max(120, drag.w0 + rw.x - drag.sx);
      var nh = Math.max(90, drag.h0 + rw.y - drag.sy);
      if (nw === zr.w && nh === zr.h) return;
      if (!drag.moved) { pushUndo(); drag.moved = true; }
      zr.w = nw; zr.h = nh;
      renderZones();
    } else if (drag.type === 'seq-message') {
      var ed = edgeById(drag.id); if (!ed) return;
      var wy = screenToWorld(e.clientX, e.clientY).y;
      var raw = drag.y0 + wy - drag.startY;
      var ny = Math.max(110, state.snap ? Math.round(raw / 10) * 10 : Math.round(raw));
      if (ny === ed.seqY) return;
      if (!drag.moved) { pushUndo(); drag.moved = true; }
      ed.seqY = ny;
      if ($('propSeqY')) $('propSeqY').value = ny;
      renderSequenceLifelines(); renderSequenceEdges();
    } else if (drag.type === 'connect') {
      var p = screenToWorld(e.clientX, e.clientY);
      drag.preview.setAttribute('d', 'M ' + drag.start.x + ' ' + drag.start.y + ' L ' + p.x + ' ' + p.y);
    } else if (drag.type === 'pan') {
      state.view.tx = drag.tx + (e.clientX - drag.sx);
      state.view.ty = drag.ty + (e.clientY - drag.sy);
      applyViewport();
    }
  }

  function onPointerUp(e) {
    if (!drag) return;
    if (drag.type === 'label-tap') {
      var ltap = drag;
      drag = null;
      startInlineEdit(ltap.id);
      return;
    }
    if (drag.type === 'dbl-tap') {
      var tap = drag;
      drag = null;
      if (tap.kind === 'node') startInlineEdit(tap.id);
      else {
        select({ kind: 'edge', id: tap.id });
        $('propLabel').focus(); $('propLabel').select();
      }
      return;
    }
    if (drag.type === 'zone-draw') {
      var zw = screenToWorld(e.clientX, e.clientY);
      var x = Math.min(drag.sx, zw.x), y = Math.min(drag.sy, zw.y);
      var ww = Math.abs(zw.x - drag.sx), hh = Math.abs(zw.y - drag.sy);
      if (drag.preview.parentNode) drag.preview.parentNode.removeChild(drag.preview);
      setZoneTool(false);
      if (ww >= 80 && hh >= 60) {
        addZone(x, y, ww, hh);
        setStatus('已添加网络区域框');
      } else setStatus('区域太小，已取消');
    } else if ((drag.type === 'zone-move' || drag.type === 'zone-resize') && drag.moved) {
      saveAutosave();
    } else if (drag.type === 'connect') {
      var el = document.elementFromPoint(e.clientX, e.clientY);
      var targetNode = el && el.closest ? el.closest('.node') : null;
      var targetPort = el && el.closest ? el.closest('.port') : null;
      if (targetNode) {
        var toId = targetNode.getAttribute('data-id');
        var allowSelf = state.activeModule === 'sequence';   // 时序图支持自调用消息
        if (toId !== drag.from || allowSelf) {
          var opts = {
            fromPort: drag.fromPort,
            toPort: targetPort ? targetPort.getAttribute('data-port') : null
          };
          if (state.activeModule === 'sequence') {
            opts.seqY = nextSeqY();
            opts.msgType = toId === drag.from ? 'self' : 'call';
            opts.label = toId === drag.from ? '自调用' : '新消息';
          }
          if (state.activeModule === 'mind') {
            opts.parent = drag.from;
            var pn = nodeById(drag.from);
            opts.branch = pn ? pn.branch : BRANCH_COLORS[0];
            opts.color = opts.branch || BRANCH_COLORS[0];
          }
          addEdge(drag.from, toId, opts);
          setStatus(state.activeModule === 'mind' ? '已建立主题层级' : '连线已创建');
        } else setStatus('不能连接到自身');
      } else setStatus('未连接到任何形状');
      if (drag.preview.parentNode) drag.preview.parentNode.removeChild(drag.preview);
      if (drag.portEl) drag.portEl.classList.remove('port-active');
      canvasWrap.classList.remove('connecting');
    } else if ((drag.type === 'seq-message' || drag.type === 'node') && drag.moved) {
      saveAutosave();
    }
    canvasWrap.classList.remove('panning');
    drag = null;
  }

  // ---------------- 图纸管理弹窗 ----------------
  function openDocModal() {
    var list = $('docList');
    var docs = state.docs.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    if (!docs.length) {
      list.innerHTML = '<div style="text-align:center;color:#94A3B8;padding:36px 0;font-size:12px">暂无已保存的图纸，点击「保存」创建第一张</div>';
    } else {
      var html = '';
      docs.forEach(function (d) {
        var current = activeDoc().id && d.id === activeDoc().id;
        html += '<div class="doc-item' + (current ? ' current' : '') + '" data-id="' + d.id + '">';
        html += '<div class="doc-item-icon"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 3h9l5 5v13H5z" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M14 3v5h5" fill="none" stroke="currentColor" stroke-width="1.7"/></svg></div>';
        html += '<div class="doc-item-info"><div class="doc-item-name">' + escapeXml(d.name) + (current ? ' · 当前' : '') + '</div>';
        html += '<div class="doc-item-meta">' + ((MODULES[d.module] || {}).name || '图纸') + ' · ' + (d.nodes || []).length + ' 个形状 · ' + fmtTime(d.updatedAt) + '</div></div>';
        html += '<button class="doc-item-del" data-act="rename" title="重命名">✎</button>';
        html += '<button class="doc-item-del" data-act="delete" title="删除">✕</button>';
        html += '</div>';
      });
      list.innerHTML = html;
      list.querySelectorAll('.doc-item').forEach(function (item) {
        var id = item.getAttribute('data-id');
        item.addEventListener('click', function (e) {
          var act = e.target.getAttribute && e.target.getAttribute('data-act');
          if (act === 'delete') {
            e.stopPropagation();
            // 原生 confirm 会卡死文档层键盘焦点，改用应用内确认弹窗
            showConfirm('删除图纸', '确定删除这张图纸？此操作<b>不可恢复</b>。', '确认删除', function () {
              state.docs = state.docs.filter(function (d) { return d.id !== id; });
              saveDocs(); openDocModal(); setStatus('图纸已删除');
            });
            return;
          }
          if (act === 'rename') {
            e.stopPropagation();
            var d = state.docs.filter(function (x) { return x.id === id; })[0];
            // Electron 不支持 window.prompt，改用自定义输入弹窗
            showPrompt('重命名图纸', d.name, function (name) {
              if (name && name.trim()) {
                d.name = name.trim(); d.updatedAt = Date.now();
                if (activeDoc().id === id) { activeDoc().name = d.name; $('docName').textContent = d.name; }
                saveDocs(); saveAutosave(); openDocModal();
              }
            });
            return;
          }
          var doc = state.docs.filter(function (d) { return d.id === id; })[0];
          if (doc) {
            state.work[doc.module] = deepClone(doc);
            undoStack.length = 0; redoStack.length = 0;
            switchModule(doc.module);
            state.selection = null;
            $('docName').textContent = doc.name;
            renderAll(); refreshProps(); saveAutosave();
            $('docModal').style.display = 'none';
            setStatus('已打开：' + doc.name);
          }
        });
      });
    }
    $('docModal').style.display = 'flex';
  }
  function fmtTime(ts) {
    var d = new Date(ts || Date.now());
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  // ---------------- 事件绑定 ----------------
  function bindEvents() {
    document.querySelectorAll('.module-tab').forEach(function (b) {
      b.addEventListener('click', function () { switchModule(b.getAttribute('data-module')); });
    });

    $('btnNew').addEventListener('click', function () {
      // 同 applyTemplate：禁用原生 confirm（关闭后文档层键盘焦点会卡死）
      if (activeDoc().nodes.length) {
        showConfirm('新建图纸', '新建图纸将<b>清空当前画布</b>，确定继续吗？', '新建图纸', function () {
          doNewDoc();
        });
        return;
      }
      doNewDoc();
    });

    function doNewDoc() {
      pushUndo();
      var defKey = defaultTemplates[state.activeModule];
      var d = (defKey && buildTemplateDoc(state.activeModule, defKey)) || blankDoc(state.activeModule, '未命名图纸');
      if (defKey && d) d.name = '未命名图纸 · ' + d.name;
      state.work[state.activeModule] = d;
      state.selection = null;
      $('docName').textContent = d.name;
      renderAll(); refreshProps(); saveAutosave();
      if (d.nodes.length) zoomFit();
      setStatus(defKey && d ? '已按默认模板新建，可继续修改' : '已新建图纸');
    }
    $('btnSave').addEventListener('click', saveCurrent);
    $('btnExport').addEventListener('click', function (e) {
      e.stopPropagation();
      $('exportMenu').classList.toggle('open');
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('.export-wrap')) $('exportMenu').classList.remove('open');
    });
    $('exportMenu').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-format]');
      if (!b) return;
      $('exportMenu').classList.remove('open');
      doExport(b.getAttribute('data-format'));
    });
    $('btnImport').addEventListener('click', function () { $('fileInput').click(); });

    // 右键菜单
    if ($('ctxMenu')) {
      $('ctxMenu').addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      $('ctxMenu').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button[data-act]') : null;
        if (!b) return;
        var act = b.getAttribute('data-act');
        closeCtxMenu();
        if (act === 'rename') startInlineEdit();
        else if (act === 'duplicate') duplicateSelected();
        else if (act === 'delete') deleteSelected();
      });
      window.addEventListener('pointerdown', function (e) {
        var m = $('ctxMenu');
        if (!m || m.style.display === 'none') return;
        if (!m.contains(e.target)) closeCtxMenu();
      }, true);
      window.addEventListener('blur', closeCtxMenu);
    }
    // 就地改名编辑器：编辑框失焦 = 自动保存（浏览器原生行为，零竞争）。
    // 点击画布上的其他图标 → 失焦提交 + 该次点击正常生效（选中/继续改名）。
    // 编辑框内点击由浏览器原生处理落光标，不需要任何拦截。
    if ($('renameInput')) {
      var riComposing = false, riComposeEnd = 0;
      $('renameInput').addEventListener('blur', function () {
        if (renameCommitting) return;            // Enter/Esc 提交引发的失焦，勿重复
        if (renameState) commitInlineEdit(false);
      });
      // 点击编辑框且焦点未进窗口时：温和地再请求一次聚焦
      $('renameInput').addEventListener('pointerdown', function () {
        if (renameState && !document.hasFocus() && !keysFlowing()) requestWindowFocus();
      });
      // 不再用 maxlength 硬挡插入（满 50 字且光标在末尾时会一个字都打不进）；
      // 上限改由提交时收敛。满长时聚焦自动全选，保证接着打字是"替换"而非"追加被挡"。
      $('renameInput').addEventListener('focus', function () {
        if (Array.from(this.value).length >= Shapes.LABEL_MAX) this.select();
      });
      $('renameInput').addEventListener('compositionstart', function () { riComposing = true; });
      // 粘贴按钮：键盘焦点被系统抢占时的保底输入（无需打字）
      // pointerdown 上 preventDefault，避免点击按钮导致编辑框失焦被提交
      if ($('renamePaste')) {
        $('renamePaste').addEventListener('pointerdown', function (e) { e.preventDefault(); });
        $('renamePaste').addEventListener('click', function () {
          if (!window.tuopu || !window.tuopu.readClipboard || !renameState) return;
          window.tuopu.readClipboard().then(function (t) {
            if (!t) { setStatus('剪贴板是空的：先在其他地方复制名称文本，再点粘贴'); return; }
            var i = $('renameInput');
            var s = i.selectionStart == null ? i.value.length : i.selectionStart;
            var e2 = i.selectionEnd == null ? i.value.length : i.selectionEnd;
            i.value = i.value.slice(0, s) + t + i.value.slice(e2);
            var pos = s + t.length;
            try { i.setSelectionRange(pos, pos); } catch (err) {}
            i.focus();
            i.dispatchEvent(new Event('input', { bubbles: true }));
          }).catch(function () {});
        });
      }
      $('renameInput').addEventListener('compositionend', function () {
        riComposing = false; riComposeEnd = Date.now();
      });
      $('renameInput').addEventListener('keydown', function (ev) {
        // 诊断：只要收到任何按键，说明键盘已进窗口（问题在输入法/处理层）
        if (ev.key && ev.key !== 'Escape' && ev.key !== 'Enter' && ev.key !== 'Tab') {
          renameDiag.keys = true;
          renameDiag.lastKeyAt = Date.now();
        }
        if (ev.isComposing || ev.keyCode === 229 || riComposing) return;
        if (ev.key === 'Enter' && Date.now() - riComposeEnd < 60) { ev.preventDefault(); return; }
        if (ev.key === 'Enter') { ev.preventDefault(); commitInlineEdit(false); }
        else if (ev.key === 'Escape') { ev.preventDefault(); commitInlineEdit(true); }
        ev.stopPropagation();
      });
    }
    window.addEventListener('blur', function () {
      updateFocusHint();
      if (!renameState) return;
      // 失焦后延迟确认一次：立即夺回会与系统/其他窗口形成焦点振荡
      // （表现为“偶尔能编辑几个，其他都不能”），这里只温和补救。
      setTimeout(function () {
        if (renameState && !document.hasFocus()) requestWindowFocus();
      }, 700);
    });
    window.addEventListener('focus', function () {
      updateFocusHint();
      if (!renameState) return;
      // 只回焦点、不重新全选：保住已输入的内容，光标放到末尾接着打
      var ri = $('renameInput');
      var ae = document.activeElement;
      if (ri && ae !== ri && !(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' ||
          ae.tagName === 'SELECT' || ae.isContentEditable))) {
        ri.focus();
        var len = ri.value.length;
        try { ri.setSelectionRange(len, len); } catch (e) {}
      }
    });
    $('fileInput').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) importFile(e.target.files[0]);
      e.target.value = '';
    });
    $('btnHelp').addEventListener('click', function () { $('helpModal').style.display = 'flex'; });
    $('helpModalClose').addEventListener('click', function () { $('helpModal').style.display = 'none'; });
    $('helpModal').addEventListener('click', function (e) { if (e.target === $('helpModal')) $('helpModal').style.display = 'none'; });
    $('docName').addEventListener('click', openDocModal);
    $('docModalClose').addEventListener('click', function () { $('docModal').style.display = 'none'; });
    $('docModal').addEventListener('click', function (e) { if (e.target === $('docModal')) $('docModal').style.display = 'none'; });
    $('btnDocNew').addEventListener('click', function () { $('btnNew').click(); $('docModal').style.display = 'none'; });

    $('btnClear').addEventListener('click', requestClear);
    $('confirmClose').addEventListener('click', closeConfirm);
    $('confirmCancel').addEventListener('click', closeConfirm);
    $('confirmYes').addEventListener('click', function () {
      var cb = confirmCallback;
      closeConfirm();
      if (cb) cb();
    });
    $('confirmModal').addEventListener('click', function (e) {
      if (e.target === $('confirmModal')) closeConfirm();
    });

    // 输入弹窗（图纸重命名等）
    if ($('promptModal')) {
      $('promptClose').addEventListener('click', closePrompt);
      $('promptCancel').addEventListener('click', closePrompt);
      $('promptYes').addEventListener('click', submitPrompt);
      $('promptModal').addEventListener('click', function (e) {
        if (e.target === $('promptModal')) closePrompt();
      });
      $('promptInput').addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); submitPrompt(); }
        else if (e.key === 'Escape') { e.preventDefault(); closePrompt(); }
      });
    }

    $('btnUndo').addEventListener('click', undo);
    $('btnRedo').addEventListener('click', redo);
    $('btnDelete').addEventListener('click', deleteSelected);
    if ($('btnPreviewMode')) $('btnPreviewMode').addEventListener('click', function () {
      setPreviewMode(!state.preview);
    });
    $('btnDuplicate').addEventListener('click', duplicateSelected);
    $('btnDeleteSelected').addEventListener('click', deleteSelected);
    if ($('btnRename')) $('btnRename').addEventListener('click', function () { startInlineEdit(); });
    if ($('btnRenameInline')) $('btnRenameInline').addEventListener('click', function () { startInlineEdit(); });
    if ($('paletteSearch')) $('paletteSearch').addEventListener('input', function (e) {
      state.paletteFilter = e.target.value;
      renderPalette();
    });
    $('btnZoomIn').addEventListener('click', function () { zoomCenter(1.2); });
    $('btnZoomOut').addEventListener('click', function () { zoomCenter(1 / 1.2); });
    $('btnZoomFit').addEventListener('click', zoomFit);
    $('btnGrid').addEventListener('click', function () {
      state.grid = !state.grid;
      canvasWrap.classList.toggle('grid-off', !state.grid);
      $('btnGrid').classList.toggle('active', state.grid);
    });
    $('btnAvoid').addEventListener('click', function () {
      state.avoidCrossings = !state.avoidCrossings;
      $('btnAvoid').classList.toggle('active', state.avoidCrossings);
      renderEdges();
      setStatus(state.avoidCrossings ? '已开启交叉避障线（半圆绕行）' : '已关闭交叉避障线');
    });
    $('chkSnap').addEventListener('change', function (e) { state.snap = e.target.checked; });
    $('btnZone').addEventListener('click', function () {
      if (state.preview) { setStatus('预览模式下不可绘制，请先退出预览'); return; }
      setZoneTool(!state.zoneDrawing);
      setStatus(state.zoneDrawing
        ? (state.activeModule === 'arch' ? '在画布上拖拽绘制架构分层框…' : '在画布上拖拽绘制网络区域框…')
        : '已退出绘制');
    });
    if ($('btnAddParticipant')) $('btnAddParticipant').addEventListener('click', addSequenceParticipant);
    if ($('btnAddMessage')) $('btnAddMessage').addEventListener('click', addSequenceMessage);
    if ($('btnAddChild')) $('btnAddChild').addEventListener('click', function () {
      addMindChild(state.selection && state.selection.kind === 'node' ? state.selection.id : null);
    });
    if ($('btnAutoLayout')) $('btnAutoLayout').addEventListener('click', function () {
      pushUndo(); mindLayout(); renderAll(); saveAutosave(); setStatus('已自动整理主题布局');
    });
    if ($('btnAddChildProp')) $('btnAddChildProp').addEventListener('click', function () {
      addMindChild(state.selection && state.selection.kind === 'node' ? state.selection.id : null);
    });

    // 属性面板
    $('scopeGrid').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var o = currentObj(); if (!o || state.selection.kind === 'edge' && state.activeModule === 'flow') return;
      propUndo(); o.scope = b.getAttribute('data-scope') || null;
      setActiveButton('scopeGrid', 'data-scope', o.scope || '');
      afterPropChange();
      var m = o.scope && TuPuMeta.scope(o.scope);
      setStatus(m ? '已设为：' + m.name : '已清除网络层级');
    });
    $('domainGrid').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var o = currentObj(); if (!o) return;
      propUndo(); o.domain = b.getAttribute('data-domain') || null;
      setActiveButton('domainGrid', 'data-domain', o.domain || '');
      afterPropChange();
      var m = o.domain && TuPuMeta.domain(o.domain);
      setStatus(m ? '已设为：' + m.name : '已清除组网域');
    });
    $('zoneScopeGrid').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || state.selection.kind !== 'zone') return;
      var z = zoneById(state.selection.id); if (!z) return;
      propUndo(); z.scope = b.getAttribute('data-scope') || 'lan';
      z.color = (TuPuMeta.scope(z.scope) || {}).color || z.color;
      setActiveButton('zoneScopeGrid', 'data-scope', z.scope);
      renderZones(); saveAutosave();
      setStatus('区域层级：' + (TuPuMeta.scope(z.scope) || {}).name);
    });
    $('propZoneName').addEventListener('input', function (e) {
      if (state.selection.kind !== 'zone') return;
      var z = zoneById(state.selection.id); if (!z) return;
      propUndo(); z.name = e.target.value; renderZones(); saveAutosave();
    });
    $('propLabel').addEventListener('focus', function () {
      if (renameState) commitInlineEdit(false);
      // 名称已满上限时聚焦自动全选：否则光标落在末尾，再打字会被上限挡住（"打不进字"）
      if (Array.from(this.value).length >= Shapes.LABEL_MAX) this.select();
    });
    $('propLabel').addEventListener('input', function (e) {
      var o = currentObj(); if (!o) return; propUndo();
      var v = e.target.value;
      if (Array.from(v).length > Shapes.LABEL_MAX) { v = Array.from(v).slice(0, Shapes.LABEL_MAX).join(''); e.target.value = v; }
      o.label = v; afterPropChange();
    });
    $('propFontSize').addEventListener('input', function (e) {
      var o = currentObj(); if (!o) return; propUndo();
      if (state.selection.kind === 'node') o.fontSize = +e.target.value; else o.labelSize = +e.target.value;
      afterPropChange();
    });
    $('propTextColor').addEventListener('input', function (e) {
      var o = currentObj(); if (!o) return; propUndo();
      if (state.selection.kind === 'node') { o.textColor = e.target.value; o.autoText = false; } else o.labelColor = e.target.value;
      afterPropChange();
    });
    $('propFill').addEventListener('input', function (e) {
      var o = currentObj(); if (!o) return; propUndo(); o.fill = e.target.value;
      if (o.autoText) o.textColor = Shapes.textColor(o.fill);
      $('propTextColor').value = o.textColor;
      afterPropChange();
    });
    $('propStroke').addEventListener('input', function (e) {
      var o = currentObj(); if (!o) return; propUndo(); o.stroke = e.target.value; afterPropChange();
    });
    $('propNodeBorder').addEventListener('input', function (e) {
      var o = currentObj(); if (!o) return; propUndo(); o.border = +e.target.value;
      $('propNodeBorderVal').textContent = o.border + 'px';
      // 边框粗细通过节点渲染体现：更新形状 stroke-width
      afterPropChange();
    });
    $('propWidth').addEventListener('input', function (e) {
      var o = currentObj(); if (!o) return; propUndo(); o.width = +e.target.value;
      $('propWidthVal').textContent = o.width + 'px'; afterPropChange();
    });
    $('propLineColor').addEventListener('input', function (e) {
      var o = currentObj(); if (!o) return; propUndo(); o.color = e.target.value; afterPropChange();
    });
    $('propOpacity').addEventListener('input', function (e) {
      var o = currentObj(); if (!o) return; propUndo(); o.opacity = +e.target.value;
      $('propOpacityVal').textContent = o.opacity + '%'; afterPropChange();
    });
    $('lineStyleGrid').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var o = currentObj(); if (!o) return; propUndo(); o.style = b.getAttribute('data-style');
      setActiveButton('lineStyleGrid', 'data-style', o.style); afterPropChange();
    });
    if ($('routeGrid')) $('routeGrid').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var o = currentObj(); if (!o || state.selection.kind !== 'edge') return; propUndo();
      o.route = b.getAttribute('data-route') === 'straight' ? 'straight'
        : b.getAttribute('data-route') === 'orthogonal' ? 'orthogonal' : 'curve';
      setActiveButton('routeGrid', 'data-route', o.route); afterPropChange();
      setStatus(o.route === 'straight' ? '已切换为直线连接' : o.route === 'orthogonal' ? '已切换为 90° 直角折线' : '已切换为曲线连接');
    });
    $('arrowGrid').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var o = currentObj(); if (!o) return; propUndo(); o.arrow = b.getAttribute('data-arrow');
      setActiveButton('arrowGrid', 'data-arrow', o.arrow); afterPropChange();
    });
    $('cableTypeGrid').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var o = currentObj(); if (!o || state.selection.kind !== 'edge') return;
      propUndo();
      var type = b.getAttribute('data-cable');
      o.cableType = type;
      var preset = CABLES[type];
      if (preset) { o.color = preset.color; o.width = preset.width; }
      $('propLineColor').value = o.color;
      $('propWidth').value = o.width;
      $('propWidthVal').textContent = o.width + 'px';
      setActiveButton('cableTypeGrid', 'data-cable', type);
      afterPropChange();
      setStatus(preset ? '已应用线缆：' + preset.name : '已取消线缆类型');
    });
    $('chkAvoid').addEventListener('change', function (e) {
      var o = currentObj(); if (!o || state.selection.kind !== 'edge') return;
      propUndo(); o.avoid = e.target.checked; afterPropChange();
      setStatus(o.avoid ? '已开启该线交叉避让' : '已关闭该线交叉避让');
    });
    if ($('msgTypeGrid')) $('msgTypeGrid').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var o = currentObj(); if (!o || state.selection.kind !== 'edge') return;
      propUndo(); o.msgType = b.getAttribute('data-msg') || 'call';
      if (o.msgType === 'return') { o.style = 'dashed'; o.color = o.color === '#4F46E5' ? '#94A3B8' : o.color; }
      else if (o.msgType === 'call') { o.style = 'solid'; }
      setActiveButton('msgTypeGrid', 'data-msg', o.msgType);
      afterPropChange();
      setStatus('消息类型：' + (o.msgType === 'self' ? '自调用' : (o.msgType === 'return' ? '返回' : '调用')));
    });
    if ($('propSeqY')) $('propSeqY').addEventListener('input', function (e) {
      var o = currentObj(); if (!o || state.selection.kind !== 'edge') return;
      propUndo(); o.seqY = Math.max(110, +e.target.value || 160);
      renderSequenceLifelines(); renderSequenceEdges(); saveAutosave();
    });
    if ($('branchGrid')) $('branchGrid').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var o = currentObj(); if (!o) return;
      propUndo(); o.branch = b.getAttribute('data-branch') || BRANCH_COLORS[0];
      if (state.selection.kind === 'node' && state.activeModule === 'mind') {
        var def = Shapes.getDef(o.type);
        var isBranch = def && (def.name === '分支主题' || def.name === '中心主题');
        if (isBranch) { o.fill = o.branch; o.stroke = o.branch; o.textColor = '#FFFFFF'; }
        else { o.stroke = o.branch; o.fill = tint(o.branch, .87); o.textColor = Shapes.textColor(o.fill); }
      }
      activeDoc().edges.forEach(function (ed) {
        if (ed.to === (state.selection.kind === 'node' ? o.id : null)) {
          ed.color = o.branch; ed.branch = o.branch;
        }
      });
      setActiveButton('branchGrid', 'data-branch', o.branch);
      afterPropChange();
      setStatus('已设置分支配色');
    });
    if ($('propArchLayer')) $('propArchLayer').addEventListener('change', function (e) {
      var o = currentObj(); if (!o || state.selection.kind !== 'node') return;
      propUndo(); o.layer = e.target.value || null; afterPropChange();
      setStatus(o.layer ? '已归入：' + o.layer : '已清除分层');
    });

    // 画布事件
    // 刚弹出改名框的 350ms 内，双击的第二下会落到画布上；此时若按普通
    // “点别处先提交”处理，框会被瞬间关掉（表现为“双击只闪一下，改不了”）。
    // 这里吞掉这段余波（与遮罩上的同类守卫互为备份）。
    svg.addEventListener('pointerdown', function (e) {
      if (renameState && Date.now() - renameOpenedAt < 350 && e.target && e.target.closest) {
        var justOpened = e.target.closest('.node');
        if (justOpened && justOpened.getAttribute('data-id') === renameState.id) {
          if (e.preventDefault) e.preventDefault();
          return;   // 只吞“刚改名那个图标”上的双击余波，不挡点到别的图标/空白
        }
      }
      onPointerDown(e);
    });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    svg.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      if (state.preview) return;
      var t = e.target.closest ? e.target.closest('.node') : null;
      if (!t) { closeCtxMenu(); return; }
      var nid = t.getAttribute('data-id');
      if (!state.selection || state.selection.kind !== 'node' || state.selection.id !== nid) {
        select({ kind: 'node', id: nid });
      }
      openCtxMenu(e.clientX, e.clientY);
    });
    svg.addEventListener('dblclick', function (e) {
      var t = preferBodyTarget(e.target, e.clientX, e.clientY);
      var nodeEl = t.closest ? t.closest('.node') : null;
      var edgeEl = t.closest ? t.closest('.edge') : null;
      if (nodeEl) { startInlineEdit(nodeEl.getAttribute('data-id')); return; }
      if (edgeEl) {
        select({ kind: 'edge', id: edgeEl.getAttribute('data-id') });
        $('propLabel').focus(); $('propLabel').select();
      }
    });
    svg.addEventListener('wheel', function (e) {
      // 编辑改名时缩放/平移会使编辑框错位：先保存再继续（专业工具的通用做法）
      if (renameState) commitInlineEdit(false);
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.1 : 1 / 1.1); }
      else { state.view.tx -= e.deltaX; state.view.ty -= e.deltaY; applyViewport(); }
    }, { passive: false });
    // 窗口尺寸变化同样会让编辑框错位：先保存
    window.addEventListener('resize', function () {
      if (renameState) commitInlineEdit(false);
    });

    canvasWrap.addEventListener('dragover', function (e) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    canvasWrap.addEventListener('drop', function (e) {
      e.preventDefault();
      var type = e.dataTransfer.getData('text/plain');
      if (!Shapes.getDef(type)) return;
      var p = screenToWorld(e.clientX, e.clientY);
      addNode(type, p.x, p.y);
      setStatus('已添加：' + Shapes.getDef(type).name);
    });

    // 键盘
    window.addEventListener('keydown', function (e) {
      var t = e.target;
      if (e.key === 'Escape') closeCtxMenu();
      // 改名框开着但焦点被抢走时，把按键捞回编辑框，保证「输入一定生效」
      var otherField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
      if (renameState && t !== $('renameInput') && !otherField) {
        if (e.key === 'Enter') { e.preventDefault(); commitInlineEdit(false); return; }
        if (e.key === 'Escape') { e.preventDefault(); commitInlineEdit(true); return; }
        // Delete/Backspace 同样捞回编辑框（就地删除文字），
        // 绝不能落到画布快捷键上——否则会误删正在改名的图标，
        // 且残留的改名框会让整个画板的删除/清空看似失灵。
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          var ri2 = $('renameInput');
          if (ri2) salvageTextKey(ri2, e.key);
          return;
        }
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          var ri = $('renameInput');
          if (ri) { ri.focus(); }
          return;
        }
      }
      var typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
      if (e.code === 'Space' && !typing) { spacePressed = true; e.preventDefault(); }
      if (typing) return;
      var k = e.key.toLowerCase();
      // 预览模式：屏蔽一切编辑快捷键；Esc 退出预览；Ctrl+S 仍可保存
      if (state.preview) {
        if (e.key === 'Escape') { e.preventDefault(); setPreviewMode(false); }
        else if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); saveCurrent(); }
        else if (e.key === 'F2' || e.key === 'Enter' || e.key === 'Delete' || e.key === 'Backspace' ||
                 ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y' || k === 'd'))) { e.preventDefault(); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); }
      else if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); duplicateSelected(); }
      else if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); saveCurrent(); }
      else if (e.key === 'F2') { e.preventDefault(); startInlineEdit(); }
      else if (e.key === 'Enter' && state.selection && state.selection.kind === 'node') { e.preventDefault(); startInlineEdit(); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); }
      else if (e.key === 'Escape') {
        if ($('confirmModal').style.display === 'flex') closeConfirm();
        else if (state.zoneDrawing) { setZoneTool(false); setStatus('已退出区域绘制'); }
        else select(null);
      }
    });
    window.addEventListener('keyup', function (e) { if (e.code === 'Space') spacePressed = false; });
    window.addEventListener('beforeunload', saveAutosave);
  }

  // 供自动化测试与外部集成使用的只读/操作入口
  window.TuPuApp = {
    applyTemplate: applyTemplate,
    export: doExport,
    getDoc: activeDoc,
    getState: function () { return state; },
    switchModule: switchModule,
    importData: applyImportData,
    exportData: function (format) {
      var d = activeDoc();
      return window.TuPuExporters ? TuPuExporters.build(format, d, window.TuPuRender) : null;
    },
    addNode: addNode,
    addEdge: addEdge,
    addZone: addZone,
    select: select,
    deleteSelected: deleteSelected,
    undo: undo,
    redo: redo,
    addMindChild: addMindChild,
    mindLayout: mindLayout,
    addSequenceParticipant: addSequenceParticipant,
    addSequenceMessage: addSequenceMessage,
    rename: startInlineEdit,
    commitRename: commitInlineEdit,
    clearCanvas: clearCanvas,
    requestClear: requestClear,
    setDefaultTemplate: setDefaultTemplate,
    getDefaultTemplate: function (module) { return defaultTemplates[module] || null; },
    showConfirm: showConfirm,
    closeConfirm: closeConfirm,
    modules: MODULES
  };

  // ---------------- 启动 ----------------
  function init() {
    var T = [], tPrev = performance.now();
    function lap(name) {
      var now = performance.now();
      T.push([name, +(now - tPrev).toFixed(1), +now.toFixed(1)]);
      tPrev = now;
    }
    loadDefaults();
    loadStorage();          lap('loadStorage');
    renderPalette();        lap('renderPalette');
    updateContextTools();
    $('docName').textContent = activeDoc().name;
    applyViewport();
    renderAll();            lap('renderAll');
    // 首次打开或恢复图纸时自动适应窗口，避免内容超出可视区域
    if (activeDoc().nodes.length) zoomFit();
    lap('zoomFit');
    refreshProps();
    bindEvents();           lap('bindEvents');
    window.__initTiming = T;
    // 支持 ?module=arch / #mind 等直接打开指定模块
    var m = '';
    try { m = new URLSearchParams(location.search).get('module') || ''; } catch (e) {}
    m = m || location.hash.replace('#', '');
    if (MODULES[m]) switchModule(m);
    // C2VSDX「图标绘制」标签联动：主壳底部 6 分类 postMessage 进来 → 切 TuoPu 模块 + 按需套模板。
    // 无 template 时仅切模块（保留该模块已有画布/示例），不清空。
    window.addEventListener('message', function (e) {
      var d = e.data;
      if (!d || d.type !== 'c2vsdx:switch') return;
      if (MODULE_KEYS.indexOf(d.module) >= 0) switchModule(d.module);
      if (d.template) applyTemplate(d.template);
    });
    checkElevation();
  }

  // 提权运行时第三方输入法无法输入中文，给出可操作的提示
  function checkElevation() {
    try {
      if (window.tuopu && typeof window.tuopu.isElevated === 'function') {
        window.tuopu.isElevated().then(function (v) {
          if (v && $('elevTip')) $('elevTip').style.display = 'flex';
        }).catch(function () {});
      }
    } catch (e) { /* ignore */ }
    if ($('elevTipClose')) $('elevTipClose').addEventListener('click', function () {
      $('elevTip').style.display = 'none';
    });
  }
  init();
})();
