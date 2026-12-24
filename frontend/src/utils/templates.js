// templates.js - 拓扑/流程模板库（移植自 asar_unpacked/app/js/templates.js，不含思维导图）。
// 生成结果全部是普通 doc 节点/连线/区域框，可在画布上自由修改。
import { scope as metaScope } from './diagramMeta.js'

const SHAPE_DEFS = {
  "router3": {
    "type": "router3",
    "name": "核心路由器",
    "module": "topology",
    "cat": "网络设备",
    "w": 124,
    "h": 86,
    "fill": "#FEF3C7",
    "stroke": "#D97706",
    "labelInside": true,
    "labelY": 0.9
  },
  "cloud": {
    "type": "cloud",
    "name": "云 / 互联网",
    "module": "topology",
    "cat": "云端与广域",
    "w": 128,
    "h": 86,
    "fill": "#E0F2FE",
    "stroke": "#0284C7",
    "labelInside": true,
    "labelY": 0.9
  },
  "firewall": {
    "type": "firewall",
    "name": "防火墙",
    "module": "topology",
    "cat": "网络设备",
    "w": 124,
    "h": 86,
    "fill": "#FEE2E2",
    "stroke": "#DC2626",
    "labelInside": true,
    "labelY": 0.9
  },
  "switch": {
    "type": "switch",
    "name": "接入交换机",
    "module": "topology",
    "cat": "网络设备",
    "w": 124,
    "h": 86,
    "fill": "#DCFCE7",
    "stroke": "#16A34A",
    "labelInside": true,
    "labelY": 0.9
  },
  "server": {
    "type": "server",
    "name": "塔式服务器",
    "module": "topology",
    "cat": "机房与存储",
    "w": 124,
    "h": 88,
    "fill": "#EDE9FE",
    "stroke": "#7C3AED",
    "labelInside": true,
    "labelY": 0.9
  },
  "wifi": {
    "type": "wifi",
    "name": "吸顶无线AP",
    "module": "topology",
    "cat": "网络设备",
    "w": 124,
    "h": 86,
    "fill": "#CFFAFE",
    "stroke": "#0891B2",
    "labelInside": true,
    "labelY": 0.9
  },
  "laptop": {
    "type": "laptop",
    "name": "笔记本电脑",
    "module": "topology",
    "cat": "终端与办公",
    "w": 124,
    "h": 86,
    "fill": "#F1F5F9",
    "stroke": "#475569",
    "labelInside": true,
    "labelY": 0.9
  },
  "phone": {
    "type": "phone",
    "name": "智能手机",
    "module": "topology",
    "cat": "终端与办公",
    "w": 124,
    "h": 86,
    "fill": "#CCFBF1",
    "stroke": "#0D9488",
    "labelInside": true,
    "labelY": 0.9
  },
  "start": {
    "type": "start",
    "name": "开始/结束",
    "module": "flow",
    "cat": "流程节点",
    "w": 120,
    "h": 54,
    "fill": "#DCFCE7",
    "stroke": "#16A34A",
    "labelInside": true,
    "labelY": 0.63,
    "plain": true
  },
  "process": {
    "type": "process",
    "name": "处理",
    "module": "flow",
    "cat": "流程节点",
    "w": 130,
    "h": 60,
    "fill": "#DBEAFE",
    "stroke": "#2563EB",
    "labelInside": true,
    "labelY": 0.62,
    "plain": true
  },
  "decision": {
    "type": "decision",
    "name": "判断",
    "module": "flow",
    "cat": "流程节点",
    "w": 130,
    "h": 78,
    "fill": "#FEF3C7",
    "stroke": "#D97706",
    "labelInside": true,
    "labelY": 0.62,
    "plain": true
  },
  "io": {
    "type": "io",
    "name": "输入/输出",
    "module": "flow",
    "cat": "流程节点",
    "w": 140,
    "h": 60,
    "fill": "#CFFAFE",
    "stroke": "#0891B2",
    "labelInside": true,
    "labelY": 0.62,
    "plain": true
  },
  "data": {
    "type": "data",
    "name": "数据存储",
    "module": "flow",
    "cat": "数据与文档",
    "w": 120,
    "h": 72,
    "fill": "#EDE9FE",
    "stroke": "#7C3AED",
    "labelInside": true,
    "labelY": 0.62,
    "plain": true
  },
  "document": {
    "type": "document",
    "name": "文档",
    "module": "flow",
    "cat": "数据与文档",
    "w": 130,
    "h": 66,
    "fill": "#F1F5F9",
    "stroke": "#475569",
    "labelInside": true,
    "labelY": 0.58,
    "plain": true
  },
  "manual": {
    "type": "manual",
    "name": "手工操作",
    "module": "flow",
    "cat": "辅助节点",
    "w": 130,
    "h": 60,
    "fill": "#F3E8FF",
    "stroke": "#9333EA",
    "labelInside": true,
    "labelY": 0.62,
    "plain": true
  }
}

function textColor(fill) {
  const m = /^#([0-9a-fA-F]{6})$/.exec(String(fill || ''))
  if (!m) return '#0F172A'
  const r = parseInt(m[1].substr(0, 2), 16), g = parseInt(m[1].substr(2, 2),   16), b = parseInt(m[1].substr(4, 2), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) < 150 ? '#FFFFFF' : '#0F172A'
}

  var CABLE_COLOR = {
    ethernet: '#2563EB', fiber: '#F59E0B', optical: '#16A34A'
  };

  function builder(uid) {
    var nodes = [], edges = [], zones = [];
    function N(type, cx, cy, label, opts) {
      var def = (SHAPE_DEFS[type]) || { w: 112, h: 68, fill: '#E0F2FE', stroke: '#0284C7' };
      var n = {
        id: uid(), type: type,
        x: cx - def.w / 2, y: cy - def.h / 2, w: def.w, h: def.h,
        label: label, fill: def.fill, stroke: def.stroke, border: 2,
        fontSize: def.plain ? 14 : 12, textColor: textColor(def.fill), autoText: true,
        scope: null, domain: null
      };
      for (var k in (opts || {})) n[k] = opts[k];
      nodes.push(n);
      return n;
    }
    function E(a, b, opts) {
      var o = opts || {}, cable = o.cableType || 'ethernet';
      var e = {
        id: uid(), from: a.id, to: b.id, fromPort: null, toPort: null,
        style: 'solid', width: cable === 'ethernet' ? 2 : (cable === 'fiber' ? 3 : 4),
        color: CABLE_COLOR[cable] || '#2563EB', opacity: 100,
        arrow: 'none', cableType: cable, avoid: true,
        label: '', labelSize: 11, labelColor: '#475569',
        scope: null, domain: null
      };
      for (var k in o) e[k] = o[k];
      edges.push(e);
      return e;
    }
    function Z(name, scope, x, y, w, h, domain) {
      var meta = metaScope(scope);
      zones.push({
        id: uid(), name: name, scope: scope || 'lan', domain: domain || null,
        x: x, y: y, w: w, h: h, color: meta ? meta.color : '#16A34A'
      });
    }
    return { nodes: nodes, edges: edges, zones: zones, N: N, E: E, Z: Z };
  }

  var templates = [
    {
      key: 'star', name: '星型拓扑', group: '经典结构', desc: '中心设备汇聚所有节点，故障隔离好、易于管理',
      build: function (uid) {
        var b = builder(uid);
        var c = b.N('router3', 560, 300, '中心节点', { scope: 'lan' });
        var pts = [
          ['switch', 560, 65, '交换机'], ['server', 790, 150, '服务器'],
          ['database', 790, 450, '数据库'], ['firewall', 330, 450, '防火墙'],
          ['pc', 330, 150, '终端 PC']
        ];
        pts.forEach(function (p, i) {
          var n = b.N(p[0], p[1], p[2], p[3], { scope: 'lan' });
          b.E(c, n, { cableType: i % 2 ? 'optical' : 'fiber' });
        });
        b.Z('星型局域网 · LAN', 'lan', 215, 0, 690, 610);
        return b;
      }
    },
    {
      key: 'bus', name: '总线型拓扑', group: '经典结构', desc: '所有节点挂接同一条主干链路，布线简单',
      build: function (uid) {
        var b = builder(uid);
        var defs = [
          ['router3', 150, '核心节点'], ['switch', 325, '交换机 A'],
          ['server', 500, '服务器'], ['pc', 675, '终端 PC'],
          ['firewall', 850, '防火墙'], ['printer', 1025, '打印机']
        ];
        var prev = null;
        defs.forEach(function (d, i) {
          var n = b.N(d[0], d[1], 320, d[2], { scope: 'lan' });
          if (prev) b.E(prev, n, { cableType: i % 2 ? 'fiber' : 'ethernet', label: i === 1 ? '主干总线' : '' });
          prev = n;
        });
        b.Z('总线局域网 · LAN', 'lan', 75, 250, 1030, 150);
        return b;
      }
    },
    {
      key: 'ring', name: '环形拓扑', group: '经典结构', desc: '节点首尾相接构成闭环，路径确定、无冲突',
      build: function (uid) {
        var b = builder(uid);
        var types = ['router3', 'switch', 'server', 'firewall', 'switch', 'pc'];
        var labels = [' Ring-1', ' Ring-2', ' Ring-3', ' Ring-4', ' Ring-5', ' Ring-6'];
        var ns = [], cx = 560, cy = 320, r = 225;
        for (var i = 0; i < 6; i++) {
          var a = -Math.PI / 2 + i * Math.PI / 3;
          ns.push(b.N(types[i], cx + r * Math.cos(a), cy + r * Math.sin(a), labels[i], { scope: 'lan' }));
        }
        for (var j = 0; j < 6; j++) b.E(ns[j], ns[(j + 1) % 6], { cableType: j % 2 ? 'fiber' : 'optical' });
        b.Z('环形网络 · LAN', 'lan', 255, 55, 610, 530);
        return b;
      }
    },
    {
      key: 'tree', name: '树形拓扑', group: '经典结构', desc: '层级分明：广域出口 → 城域汇聚 → 局域接入',
      build: function (uid) {
        var b = builder(uid);
        var root = b.N('cloud', 560, 65, '广域出口', { scope: 'wan', domain: 'public' });
        var l2a = b.N('router3', 330, 245, '城域汇聚 A', { scope: 'man' });
        var l2b = b.N('router3', 790, 245, '城域汇聚 B', { scope: 'man' });
        b.E(root, l2a, { cableType: 'fiber', scope: 'wan', label: 'WAN' });
        b.E(root, l2b, { cableType: 'fiber', scope: 'wan', label: 'WAN' });
        var leaves = [
          [l2a, 'switch', 200, '接入交换 A'], [l2a, 'server', 420, '服务器'],
          [l2b, 'switch', 700, '接入交换 B'], [l2b, 'database', 920, '数据库']
        ];
        leaves.forEach(function (x) {
          var n = b.N(x[1], x[2], 445, x[3], { scope: 'lan' });
          b.E(x[0], n, { cableType: 'optical', scope: 'lan' });
        });
        b.Z('广域出口 · WAN', 'wan', 455, 0, 210, 130);
        b.Z('城域汇聚 · MAN', 'man', 215, 180, 690, 135);
        b.Z('局域接入 · LAN', 'lan', 130, 380, 870, 150);
        return b;
      }
    },
    {
      key: 'mesh', name: '网状型拓扑', group: '经典结构', desc: '节点之间多条冗余链路，可靠性最高',
      build: function (uid) {
        var b = builder(uid);
        var pos = [[300, 180], [560, 180], [820, 180], [300, 460], [560, 460], [820, 460]];
        var names = ['核心 A', '核心 B', '核心 C', '汇聚 A', '汇聚 B', '汇聚 C'];
        var ns = pos.map(function (p, i) {
          return b.N(i < 3 ? 'router3' : 'switch', p[0], p[1], names[i], { scope: 'man' });
        });
        [[0, 1], [1, 2], [3, 4], [4, 5], [0, 4], [1, 3], [1, 5], [2, 4], [0, 5]].forEach(function (p, i) {
          b.E(ns[p[0]], ns[p[1]], { cableType: i % 3 === 0 ? 'fiber' : (i % 3 === 1 ? 'optical' : 'ethernet') });
        });
        b.Z('网状核心网络 · MAN', 'man', 215, 100, 700, 450);
        return b;
      }
    },
    {
      key: 'hybrid', name: '混合组网', group: '融合组网', desc: '公网出口 + 专网内网 + WiFi 热点三层混合',
      build: function (uid) {
        var b = builder(uid);
        var cloud = b.N('cloud', 560, 65, '互联网 / 公网', { scope: 'wan', domain: 'public' });
        var fw = b.N('firewall', 560, 225, '边界防火墙', { scope: 'wan', domain: 'private' });
        var sw = b.N('switch', 320, 405, '专网交换机', { scope: 'lan', domain: 'private' });
        var srv = b.N('server', 320, 575, '业务服务器', { scope: 'lan', domain: 'private' });
        var ap = b.N('wifi', 800, 405, 'WiFi 热点', { scope: 'lan', domain: 'wifi' });
        var lap = b.N('laptop', 800, 575, '笔记本', { scope: 'lan', domain: 'wifi' });
        var phone = b.N('phone', 975, 575, '移动设备', { scope: 'lan', domain: 'wifi' });
        b.E(cloud, fw, { cableType: 'fiber', domain: 'public', label: '公网链路' });
        b.E(fw, sw, { cableType: 'fiber', domain: 'private', label: '专线' });
        b.E(sw, srv, { cableType: 'ethernet', domain: 'private' });
        b.E(fw, ap, { cableType: 'optical', domain: 'wifi', label: '无线回传' });
        b.E(ap, lap, { cableType: 'ethernet', domain: 'wifi' });
        b.E(ap, phone, { cableType: 'ethernet', domain: 'wifi' });
        b.Z('公网出口 · WAN', 'wan', 455, 0, 210, 305, 'public');
        b.Z('专网区域 · LAN', 'lan', 195, 335, 410, 315, 'private');
        b.Z('WiFi 覆盖区 · LAN', 'lan', 665, 335, 420, 315, 'wifi');
        return b;
      }
    }
  ];

  // 已有模板均属于拓扑图模块
  templates.forEach(function (t) { if (!t.module) t.module = 'topology'; });

  /* ---------------- 业务流程图模板 ---------------- */
  function flowBuilder(uid) {
    var nodes = [], edges = [], zones = [];
    function N(type, cx, cy, label, opts) {
      var def = (SHAPE_DEFS[type]) || { w: 130, h: 60, fill: '#DBEAFE', stroke: '#2563EB' };
      var n = {
        id: uid(), type: type,
        x: cx - def.w / 2, y: cy - def.h / 2, w: def.w, h: def.h,
        label: label, fill: def.fill, stroke: def.stroke, border: 2,
        fontSize: def.plain ? 14 : 12, textColor: textColor(def.fill), autoText: true,
        scope: null, domain: null
      };
      for (var k in (opts || {})) n[k] = opts[k];
      nodes.push(n);
      return n;
    }
    function E(a, b, opts) {
      var o = opts || {};
      var e = {
        id: uid(), from: a.id, to: b.id, fromPort: null, toPort: null,
        style: o.style || 'solid', width: o.width || 2, color: o.color || '#475569', opacity: 100,
        arrow: o.arrow || 'end', cableType: null, avoid: false,
        label: o.label || '', labelSize: 11, labelColor: o.labelColor || '#64748B',
        scope: null, domain: null
      };
      for (var k in o) e[k] = o[k];
      edges.push(e);
      return e;
    }
    function Z(name, x, y, w, h, color) {
      zones.push({ id: uid(), name: name, scope: 'lan', domain: null, x: x, y: y, w: w, h: h, color: color || '#94A3B8' });
    }
    return { nodes: nodes, edges: edges, zones: zones, N: N, E: E, Z: Z };
  }

  templates.push(
    {
      key: 'flow-simple', module: 'flow', name: '顺序流程', group: '基础流程', desc: '线性顺序执行的业务流程：开始 → 处理 → 结束',
      build: function (uid) {
        var b = flowBuilder(uid);
        var s = b.N('start', 130, 260, '开始');
        var a = b.N('process', 350, 260, '需求确认');
        var c = b.N('process', 570, 260, '方案设计');
        var d = b.N('process', 790, 260, '执行实现');
        var e = b.N('start', 1010, 260, '结束');
        b.E(s, a); b.E(a, c); b.E(c, d); b.E(d, e);
        return b;
      }
    },
    {
      key: 'flow-approval', module: 'flow', name: '审批流程', group: '审批流转', desc: '多级审批与驳回分支，是/否连线用绿红区分',
      build: function (uid) {
        var b = flowBuilder(uid);
        var s = b.N('start', 110, 230, '开始');
        var p = b.N('process', 315, 230, '提交申请');
        var d1 = b.N('decision', 525, 230, '部门审批?');
        var d2 = b.N('decision', 735, 230, '财务审批?');
        var ok = b.N('process', 945, 115, '审批通过');
        var e1 = b.N('start', 1145, 115, '结束');
        var no = b.N('process', 735, 400, '驳回申请');
        var e2 = b.N('start', 945, 400, '结束');
        b.E(s, p);
        b.E(p, d1);
        b.E(d1, d2, { label: '是', color: '#16A34A', labelColor: '#16A34A' });
        b.E(d1, no, { label: '否', color: '#DC2626', labelColor: '#DC2626' });
        b.E(d2, ok, { label: '是', color: '#16A34A', labelColor: '#16A34A' });
        b.E(d2, no, { label: '否', color: '#DC2626', labelColor: '#DC2626' });
        b.E(ok, e1, { color: '#16A34A' });
        b.E(no, e2, { color: '#DC2626' });
        return b;
      }
    },
    {
      key: 'flow-loop', module: 'flow', name: '循环处理', group: '基础流程', desc: '批量循环处理，未完成时回跳继续，完成后汇总结束',
      build: function (uid) {
        var b = flowBuilder(uid);
        var s = b.N('start', 120, 280, '开始');
        var io = b.N('io', 330, 280, '读取待办');
        var p = b.N('process', 545, 280, '处理单条');
        var d = b.N('decision', 760, 280, '还有待办?');
        var sum = b.N('process', 970, 145, '汇总结果');
        var e = b.N('start', 1160, 145, '结束');
        b.E(s, io); b.E(io, p); b.E(p, d);
        b.E(d, p, { label: '是 · 继续', style: 'dashed', color: '#EA580C', labelColor: '#EA580C' });
        b.E(d, sum, { label: '否', color: '#16A34A', labelColor: '#16A34A' });
        b.E(sum, e);
        return b;
      }
    },
    {
      key: 'flow-swimlane', module: 'flow', name: '跨部门协作', group: '协同流程', desc: '泳道式跨部门流转：申请人 → 主管 → 财务 → IT 归档',
      build: function (uid) {
        var b = flowBuilder(uid);
        b.Z('申请人', 70, 60, 1120, 115, '#DBEAFE');
        b.Z('部门主管', 70, 185, 1120, 115, '#DCFCE7');
        b.Z('财务部', 70, 310, 1120, 115, '#FEF3C7');
        b.Z('IT 运维', 70, 435, 1120, 115, '#EDE9FE');
        var a = b.N('start', 250, 118, '提交申请');
        var c = b.N('decision', 500, 243, '主管审批?');
        var d = b.N('process', 760, 368, '财务复核');
        var e = b.N('data', 1000, 493, '系统归档');
        var r = b.N('start', 1000, 243, '驳回');
        b.E(a, c);
        b.E(c, d, { label: '通过', color: '#16A34A', labelColor: '#16A34A' });
        b.E(c, r, { label: '驳回', color: '#DC2626', labelColor: '#DC2626' });
        b.E(d, e);
        return b;
      }
    },
    {
      key: 'flow-exception', module: 'flow', name: '异常处理', group: '审批流转', desc: '正常分支与异常分支分离，含日志记录与告警通知',
      build: function (uid) {
        var b = flowBuilder(uid);
        var s = b.N('start', 120, 270, '开始');
        var p = b.N('process', 330, 270, '业务处理');
        var d = b.N('decision', 545, 270, '发生异常?');
        var log = b.N('document', 765, 135, '记录日志');
        var alarm = b.N('manual', 975, 135, '告警通知');
        var e1 = b.N('start', 1170, 135, '结束');
        var done = b.N('process', 765, 405, '处理结果');
        var e2 = b.N('start', 975, 405, '结束');
        b.E(s, p); b.E(p, d);
        b.E(d, log, { label: '是', color: '#DC2626', labelColor: '#DC2626' });
        b.E(log, alarm, { color: '#DC2626' }); b.E(alarm, e1, { color: '#DC2626' });
        b.E(d, done, { label: '否', color: '#16A34A', labelColor: '#16A34A' });
        b.E(done, e2, { color: '#16A34A' });
        return b;
      }
    },
    {
      key: 'flow-parallel', module: 'flow', name: '并行任务', group: '协同流程', desc: '任务分派后并行执行，汇聚后再统一验收结束',
      build: function (uid) {
        var b = flowBuilder(uid);
        var s = b.N('start', 120, 280, '开始');
        var split = b.N('process', 330, 280, '任务分派');
        var a = b.N('process', 560, 140, '开发实现');
        var c = b.N('process', 560, 420, '测试验证');
        var join = b.N('process', 790, 280, '结果汇聚');
        var check = b.N('decision', 1000, 280, '验收通过?');
        var e = b.N('start', 1200, 280, '结束');
        b.E(s, split);
        b.E(split, a, { label: '分支 A' });
        b.E(split, c, { label: '分支 B' });
        b.E(a, join); b.E(c, join);
        b.E(join, check);
        b.E(check, e, { label: '是', color: '#16A34A', labelColor: '#16A34A' });
        b.E(check, split, { label: '否 · 返工', style: 'dashed', color: '#EA580C', labelColor: '#EA580C' });
        return b;
      }
    }
  );


export const TEMPLATES = templates

export function byKey(key) {
  return TEMPLATES.find((t) => t.key === key) || null
}

export function byKind(kind) {
  return TEMPLATES.filter((t) => (t.module || 'topology') === kind)
}

export function byModule(module) {
  if (module === 'flowchart') return TEMPLATES.slice()
  return []
}

let tplSeq = 0
function defaultUid() {
  tplSeq += 1
  return 'tpl_' + Date.now().toString(36) + '_' + tplSeq
}

export function buildTemplate(key, uidFn) {
  const t = byKey(key)
  if (!t) return null
  const b = t.build(typeof uidFn === 'function' ? uidFn : defaultUid)
  return { nodes: b.nodes, edges: b.edges, zones: b.zones }
}
