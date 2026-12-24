/*
 * templates.js - 拓扑结构模板库
 * 内置星型 / 总线型 / 环形 / 树形 / 网状型 五种经典结构，以及公网+专网+WiFi 混合组网模板。
 * 生成结果全部是普通节点 / 连线 / 区域框，可在画布上自由修改。
 */
(function (global) {
  'use strict';

  var CABLE_COLOR = {
    ethernet: '#2563EB', fiber: '#F59E0B', optical: '#16A34A'
  };

  function builder(uid) {
    var nodes = [], edges = [], zones = [];
    function N(type, cx, cy, label, opts) {
      var def = (global.Shapes && Shapes.getDef(type)) || { w: 112, h: 68, fill: '#E0F2FE', stroke: '#0284C7' };
      var n = {
        id: uid(), type: type,
        x: cx - def.w / 2, y: cy - def.h / 2, w: def.w, h: def.h,
        label: label, fill: def.fill, stroke: def.stroke, border: 2,
        fontSize: def.plain ? 14 : 12, textColor: Shapes.textColor(def.fill), autoText: true,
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
      var meta = global.TuPuMeta && TuPuMeta.scope(scope);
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
      var def = (global.Shapes && Shapes.getDef(type)) || { w: 130, h: 60, fill: '#DBEAFE', stroke: '#2563EB' };
      var n = {
        id: uid(), type: type,
        x: cx - def.w / 2, y: cy - def.h / 2, w: def.w, h: def.h,
        label: label, fill: def.fill, stroke: def.stroke, border: 2,
        fontSize: def.plain ? 14 : 12, textColor: Shapes.textColor(def.fill), autoText: true,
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

  /* ---------------- 思维导图模板（5 种风格） ----------------
   * 参照经典思维导图样式：左右平衡彩色图 / 右侧树状笔记 / 双方案活动图 /
   * 时间线行程图 / 上下组织架构。生成结果均为普通思维导图节点与连线，可自由修改。
   */
  function mindBuilder(uid) {
    var nodes = [], edges = [];
    function N(type, cx, cy, label, parent, opts) {
      var def = (global.Shapes && Shapes.getDef(type)) || { w: 130, h: 46, fill: '#EEF2FF', stroke: '#6366F1' };
      var o = opts || {};
      var w = o.w || def.w, h = o.h || def.h;
      var n = {
        id: uid(), type: type,
        x: Math.round(o.x != null ? o.x : cx - w / 2),
        y: Math.round(o.y != null ? o.y : cy - h / 2),
        w: w, h: h, label: label,
        fill: o.fill || def.fill, stroke: o.stroke || def.stroke, border: 2,
        fontSize: o.fontSize || 13,
        textColor: o.textColor || Shapes.textColor(o.fill || def.fill), autoText: true,
        parent: parent ? parent.id : null,
        branch: o.branch || (parent && parent.branch) || null,
        scope: null, domain: null, layer: null
      };
      nodes.push(n); return n;
    }
    function E(a, b, color, width) {
      edges.push({
        id: uid(), from: a.id, to: b.id, fromPort: null, toPort: null,
        style: 'solid', width: width || 2.5,
        color: color || (b && (b.branch || b.stroke)) || '#6366F1', opacity: 100,
        arrow: 'none', cableType: null, avoid: false, route: null,
        scope: null, domain: null, layer: null, parent: a.id, branch: color || null,
        seqY: null, msgType: 'call', label: '', labelSize: 11, labelColor: '#475569'
      });
    }
    return { nodes: nodes, edges: edges, zones: [], N: N, E: E };
  }

  var mindTemplates = [
    {
      key: 'mind-shopping', module: 'mind', name: '购物清单', group: '思维导图',
      desc: '左右平衡彩色分类：中心主题向两侧展开四大分类，每类带子项',
      build: function (uid) {
        var b = mindBuilder(uid);
        var root = b.N('mroot', 620, 400, '购物清单', null,
          { fill: '#4338CA', stroke: '#3730A3', textColor: '#FFFFFF' });
        var food = b.N('mbranch', 950, 170, '食品', root,
          { fill: '#FBBF24', stroke: '#F59E0B', branch: '#F59E0B', textColor: '#78350F' });
        var sale = b.N('mbranch', 950, 430, '百货', root,
          { fill: '#2563EB', stroke: '#1D4ED8', branch: '#2563EB', textColor: '#FFFFFF' });
        var wear = b.N('mbranch', 290, 170, '服装', root,
          { fill: '#F472B6', stroke: '#EC4899', branch: '#EC4899', textColor: '#FFFFFF' });
        var digi = b.N('mbranch', 290, 430, '数码', root,
          { fill: '#06B6D4', stroke: '#0891B2', branch: '#0891B2', textColor: '#FFFFFF' });
        function leaf(parent, cx, cy, label, color) {
          var n = b.N('mleaf', cx, cy, label, parent); b.E(parent, n, color, 2.2);
        }
        leaf(food, 1170, 80, '饼干', '#F59E0B'); leaf(food, 1170, 140, '水果', '#F59E0B');
        leaf(food, 1170, 200, '零食', '#F59E0B');
        leaf(sale, 1170, 360, '咖啡杯', '#2563EB'); leaf(sale, 1170, 420, '勺子', '#2563EB');
        leaf(sale, 1170, 480, '收纳盒', '#2563EB');
        leaf(wear, 80, 80, '衬衫', '#EC4899'); leaf(wear, 80, 140, '裙子', '#EC4899');
        leaf(wear, 80, 200, '鞋子', '#EC4899');
        leaf(digi, 80, 360, '游戏机', '#0891B2'); leaf(digi, 80, 420, '打印机', '#0891B2');
        leaf(digi, 80, 480, '充电器', '#0891B2');
        b.E(root, food, '#F59E0B', 3); b.E(root, sale, '#2563EB', 3);
        b.E(root, wear, '#EC4899', 3); b.E(root, digi, '#0891B2', 3);
        return b;
      }
    },
    {
      key: 'mind-reading', module: 'mind', name: '读书笔记', group: '思维导图',
      desc: '右侧树状笔记：基本信息 / 作者信息 / 书籍内容 / 读后感四段式',
      build: function (uid) {
        var b = mindBuilder(uid);
        var AMBER = '#F59E0B', PURP = '#8B5CF6';
        var root = b.N('mroot', 170, 330, '读书笔记', null,
          { fill: '#312E81', stroke: '#1E1B4B', textColor: '#FFFFFF' });
        var info = b.N('mbranch', 480, 100, '基本信息', root,
          { fill: '#FDE68A', stroke: AMBER, branch: AMBER, textColor: '#92400E' });
        var author = b.N('mbranch', 480, 230, '作者信息', root,
          { fill: '#EDE9FE', stroke: PURP, branch: PURP, textColor: '#5B21B6' });
        var content = b.N('mbranch', 480, 430, '书籍内容', root,
          { fill: '#FDE68A', stroke: AMBER, branch: AMBER, textColor: '#92400E' });
        var feel = b.N('mbranch', 480, 565, '读后感：', root,
          { w: 240, h: 48, fill: '#EDE9FE', stroke: PURP, branch: PURP, textColor: '#5B21B6' });
        b.E(root, info, AMBER, 3); b.E(root, author, PURP, 3);
        b.E(root, content, AMBER, 3); b.E(root, feel, PURP, 3);
        [['书籍名称：', 60], ['阅读时间：20XX年X月X日', 120]].forEach(function (p) {
          var n = b.N('mleaf', 830, p[1], p[0], info, { w: 220 }); b.E(info, n, AMBER, 2.2);
        });
        [['作者名称：', 180], ['人物经历：', 235], ['主要作品：', 290]].forEach(function (p) {
          var n = b.N('mleaf', 830, p[1], p[0], author, { w: 160 }); b.E(author, n, PURP, 2.2);
        });
        var view = b.N('mbranch', 750, 370, '核心观点', content,
          { fill: '#EDE9FE', stroke: PURP, branch: PURP, textColor: '#5B21B6' });
        var quote = b.N('mbranch', 750, 495, '经典语句', content,
          { fill: '#EDE9FE', stroke: PURP, branch: PURP, textColor: '#5B21B6' });
        b.E(content, view, PURP, 2.6); b.E(content, quote, PURP, 2.6);
        [['第一章：', 320], ['第二章：', 370], ['第三章：', 420]].forEach(function (p) {
          var n = b.N('mleaf', 990, p[1], p[0], view, { w: 130 }); b.E(view, n, PURP, 2);
        });
        [['（1）', 470], ['（2）', 520]].forEach(function (p) {
          var n = b.N('mleaf', 990, p[1], p[0], quote, { w: 90 }); b.E(quote, n, PURP, 2);
        });
        return b;
      }
    },
    {
      key: 'mind-holiday', module: 'mind', name: '节日活动安排', group: '思维导图',
      desc: '深色中心主题 + 双方案对比：方案一 / 方案二各带四项安排',
      build: function (uid) {
        var b = mindBuilder(uid);
        var SKY = '#38BDF8', ORG = '#FB923C';
        var root = b.N('mroot', 210, 320, '节日活动安排', null,
          { w: 190, fill: '#1E293B', stroke: '#0F172A', textColor: '#FFFFFF' });
        var p1 = b.N('mbranch', 590, 170, '方案一', root,
          { fill: '#BAE6FD', stroke: SKY, branch: SKY, textColor: '#0C4A6E' });
        var p2 = b.N('mbranch', 590, 470, '方案二', root,
          { fill: '#FED7AA', stroke: ORG, branch: ORG, textColor: '#7C2D12' });
        b.E(root, p1, SKY, 3); b.E(root, p2, ORG, 3);
        [['活动地点：', 60], ['活动行程：', 120], ['餐饮安排：', 180], ['备注说明：', 240]].forEach(function (p) {
          var n = b.N('mleaf', 930, p[1], p[0], p1, { w: 150 }); b.E(p1, n, SKY, 2.2);
        });
        [['活动地点：', 380], ['活动行程：', 440], ['餐饮安排：', 500], ['备注说明：', 560]].forEach(function (p) {
          var n = b.N('mleaf', 930, p[1], p[0], p2, { w: 150 }); b.E(p2, n, ORG, 2.2);
        });
        return b;
      }
    },
    {
      key: 'mind-travel', module: 'mind', name: '旅行计划', group: '思维导图',
      desc: '时间线风格：日期横向排布，行程子项上下交错展开',
      build: function (uid) {
        var b = mindBuilder(uid);
        var TEAL = '#0D9488';
        var root = b.N('mroot', 180, 300, '旅行计划', null,
          { w: 200, h: 72, fill: '#0D9488', stroke: '#0F766E', textColor: '#FFFFFF' });
        var dates = [
          ['10月1日', 520, '#15803D', '#166534'],
          ['10月2日', 740, '#B91C1C', '#991B1B'],
          ['10月3日', 960, '#1D4ED8', '#1E40AF'],
          ['10月4日', 1180, '#CA8A04', '#A16207'],
          ['10月5日', 1400, '#7E22CE', '#6D28D9']
        ].map(function (p) {
          return b.N('mbranch', p[1], 300, p[0], root,
            { w: 116, h: 42, fill: p[2], stroke: p[3], branch: TEAL, textColor: '#FFFFFF' });
        });
        dates.forEach(function (dn) { b.E(root, dn, TEAL, 3.5); });
        function leaf(parent, cx, cy, label, color) {
          var n = b.N('mleaf', cx, cy, label, parent, { w: 170 }); b.E(parent, n, color, 2.2);
        }
        leaf(dates[0], 520, 130, '1. 高铁站出发', TEAL);
        leaf(dates[0], 520, 180, '2. 到酒店放行李', TEAL);
        leaf(dates[0], 520, 230, '3. 打卡古街', TEAL);
        leaf(dates[1], 740, 420, '1. 博物馆', '#EF4444');
        leaf(dates[1], 740, 470, '2. 小吃街', '#EF4444');
        leaf(dates[1], 740, 520, '3. 音乐喷泉', '#EF4444');
        leaf(dates[2], 960, 160, '1. 漫展', '#3B82F6');
        leaf(dates[2], 960, 210, '2. 步行街', '#3B82F6');
        leaf(dates[3], 1180, 420, '1. 公园', '#F59E0B');
        leaf(dates[3], 1180, 470, '2. 海底捞', '#F59E0B');
        leaf(dates[4], 1400, 160, '1. 游东湖', '#8B5CF6');
        leaf(dates[4], 1400, 210, '2. 卡丁车', '#8B5CF6');
        return b;
      }
    },
    {
      key: 'mind-org', module: 'mind', name: '组织架构', group: '思维导图',
      desc: '自上而下树状架构：董事长 → 总经理 → 五大总监 → 下属部门',
      build: function (uid) {
        var b = mindBuilder(uid);
        var chair = b.N('mroot', 600, 70, '董事长', null,
          { fill: '#4F46E5', stroke: '#4338CA', textColor: '#FFFFFF' });
        var gm = b.N('mbranch', 600, 180, '总经理', chair,
          { fill: '#3B82F6', stroke: '#2563EB', branch: '#2563EB', textColor: '#FFFFFF' });
        b.E(chair, gm, '#4F46E5', 3);
        var dirs = [
          ['销售总监', 160, '#0D9488', '#CCFBF1', '#134E4A'],
          ['财务总监', 380, '#D97706', '#FEF3C7', '#92400E'],
          ['研发总监', 600, '#2563EB', '#DBEAFE', '#1E3A8A'],
          ['营销总监', 820, '#7C3AED', '#EDE9FE', '#4C1D95'],
          ['行政总监', 1040, '#EA580C', '#FFEDD5', '#9A3412']
        ].map(function (p) {
          return b.N('mbranch', p[1], 290, p[0], gm,
            { stroke: p[2], fill: p[3], branch: p[2], textColor: p[4] });
        });
        dirs.forEach(function (dn) { b.E(gm, dn, dn.branch, 2.6); });
        var teams = [
          [['天猫店', 120], ['实体店', 200]],
          [['总公司', 340], ['分公司', 420]],
          [['开发部', 560], ['产品部', 640], ['测试部', 720]],
          [['达人商务部', 790], ['售后服务部', 880]],
          [['人力资源部', 1020]]
        ];
        teams.forEach(function (list, i) {
          list.forEach(function (p) {
            var dn = dirs[i];
            var n = b.N('mleaf', p[1], 420, p[0], dn,
              { w: 64, h: 72, stroke: dn.stroke, branch: dn.branch, textColor: dn.textColor });
            b.E(dn, n, dn.branch, 2.2);
          });
        });
        return b;
      }
    },
    {
      key: 'mind-notes', module: 'mind', name: '课堂笔记', group: '思维导图',
      desc: '章节式课堂笔记：课程信息 + 三章节要点 + 知识点归纳小结',
      build: function (uid) {
        var b = mindBuilder(uid);
        var INK = '#111827';
        var BLUE = '#38BDF8', RED = '#F97316', GREEN = '#84CC16', ROYAL = '#3B82F6', ORG = '#FB923C';
        function line(parent, cx, cy, label, color, w) {
          var n = b.N('mleaf', cx, cy, label, parent, { w: w || 150, fill: '#FFFFFF', stroke: color, textColor: '#334155' });
          b.E(parent, n, color, 2.2);
        }
        var root = b.N('mroot', 120, 300, '课堂笔记', null,
          { w: 160, h: 62, fill: '#FBBF24', stroke: INK, textColor: INK, fontSize: 16 });
        var course = b.N('mbranch', 300, 80, '课程信息', root,
          { fill: '#FFFFFF', stroke: BLUE, branch: BLUE, textColor: '#0284C7' });
        b.E(root, course, INK, 2.5);
        line(course, 600, 50, '课程名称：', BLUE);
        line(course, 600, 105, '指导老师：', BLUE);
        var ch1 = b.N('mbranch', 300, 210, '① 章节一', root,
          { fill: '#FFFFFF', stroke: RED, branch: RED, textColor: '#EA580C' });
        b.E(root, ch1, INK, 2.5);
        line(ch1, 560, 165, '标题一', RED);
        line(ch1, 560, 210, '标题二', RED);
        line(ch1, 560, 255, '重点', RED);
        line(ch1, 560, 300, '难点', RED);
        // 标题一 → 知识点1/2 → 小结（归纳）
        var t1 = b.nodes.filter(function (n) { return n.label === '标题一'; })[0];
        var k1 = b.N('mleaf', 760, 130, '知识点1', t1, { w: 110, fill: '#FFFFFF', stroke: INK, textColor: '#111827' });
        var k2 = b.N('mleaf', 760, 175, '知识点2', t1, { w: 110, fill: '#FFFFFF', stroke: INK, textColor: '#111827' });
        b.E(t1, k1, INK, 2); b.E(t1, k2, INK, 2);
        var sum = b.N('mleaf', 900, 215, '小结', k2,
          { w: 80, h: 42, fill: ORG, stroke: '#EA580C', branch: ORG, textColor: '#FFFFFF' });
        b.E(k2, sum, ORG, 2.4); b.E(k1, sum, ORG, 2);
        var ch2 = b.N('mbranch', 300, 430, '② 章节二', root,
          { fill: '#FFFFFF', stroke: GREEN, branch: GREEN, textColor: '#4D7C0F' });
        b.E(root, ch2, INK, 2.5);
        line(ch2, 560, 405, '标题一', GREEN);
        line(ch2, 560, 450, '标题二', GREEN);
        var ch3 = b.N('mbranch', 300, 550, '③ 章节三', root,
          { fill: '#FFFFFF', stroke: ROYAL, branch: ROYAL, textColor: '#1D4ED8' });
        b.E(root, ch3, INK, 2.5);
        line(ch3, 560, 525, '标题一', ROYAL);
        line(ch3, 560, 570, '……', ROYAL);
        return b;
      }
    }
  ];

  global.TuPuTemplates = {
    list: templates.concat(mindTemplates),
    byKey: function (key) {
      for (var i = 0; i < templates.length; i++) if (templates[i].key === key) return templates[i];
      for (var j = 0; j < mindTemplates.length; j++) if (mindTemplates[j].key === key) return mindTemplates[j];
      return null;
    },
    byModule: function (module) {
      var all = templates.concat(mindTemplates);
      return all.filter(function (t) { return (t.module || 'topology') === module; });
    }
  };
})(window);
