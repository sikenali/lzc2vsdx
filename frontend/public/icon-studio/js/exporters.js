/*
 * exporters.js - 多格式导出引擎
 * 图片：PNG（位图）、SVG（矢量）
 * 可编辑拓扑：Draw.io (.drawio)、GraphML (.graphml)、Visio VDX (.vdx)
 * 备份：JSON（可再导入本工具继续编辑）
 */
(function (global) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { return Math.round((Number(v) || 0) * 10) / 10; }
  function safeName(s) { return String(s || '拓扑图').replace(/[\\/:*?"<>|]/g, '_'); }
  function meta(scope, domain, kind) {
    var m = global.TuPuMeta || { scope: function () { return null; }, domain: function () { return null; } };
    return (kind === 'domain' ? m.domain(scope) : m.scope(scope)) || null;
  }

  // 内嵌图纸数据：以 XML 注释把完整 JSON 塞进 SVG / drawio / GraphML / VDX，
  // 保证这些格式导出后仍能原样导入回本工具（注释对各类软件都是合法的，不影响打开）
  function b64utf8(str) {
    try { return btoa(unescape(encodeURIComponent(String(str)))); } catch (e) { return ''; }
  }
  function payloadComment(doc) {
    var b = b64utf8(JSON.stringify({
      app: 'TopologyStudio', version: 2, module: doc.module, name: doc.name,
      nodes: doc.nodes || [], edges: doc.edges || [], zones: doc.zones || []
    }));
    return b ? '<!--TUOPU-DOC:' + b + '-->\n' : '';
  }

  // 计算包含区域框与节点的整体边界
  function bounds(doc) {
    var items = (doc.zones || []).concat(doc.nodes || []);
    if (!items.length) return { x: 0, y: 0, w: 900, h: 600 };
    var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    items.forEach(function (o) {
      x1 = Math.min(x1, o.x); y1 = Math.min(y1, o.y);
      x2 = Math.max(x2, o.x + o.w); y2 = Math.max(y2, o.y + o.h);
    });
    var pad = 60;
    return { x: x1 - pad, y: y1 - pad, w: (x2 - x1) + pad * 2, h: (y2 - y1) + pad * 2 };
  }

  function dashArray(style) {
    return style === 'dashed' ? '9 6' : (style === 'dotted' ? '1 5' : '');
  }

  // ---------------- JSON ----------------
  function buildJSON(doc) {
    return {
      filename: safeName(doc.name) + '.json',
      content: JSON.stringify({
        app: 'TopologyStudio', version: 2, module: doc.module, name: doc.name,
        nodes: doc.nodes, edges: doc.edges, zones: doc.zones || []
      }, null, 2),
      mime: 'application/json'
    };
  }

  // ---------------- SVG ----------------
  function buildSVG(doc, renderData) {
    var bd = bounds(doc);
    var rd = renderData || { edges: [] };
    var s = '<?xml version="1.0" encoding="UTF-8"?>\n';
    s += payloadComment(doc);
    s += '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
      'width="' + num(bd.w) + '" height="' + num(bd.h) + '" viewBox="' + num(bd.x) + ' ' + num(bd.y) + ' ' + num(bd.w) + ' ' + num(bd.h) + '">\n';
    s += '<rect x="' + num(bd.x) + '" y="' + num(bd.y) + '" width="' + num(bd.w) + '" height="' + num(bd.h) + '" fill="#FFFFFF"/>\n';
    s += '<g font-family="Microsoft YaHei, Segoe UI, Arial, sans-serif">\n';

    // 区域框
    (doc.zones || []).forEach(function (z) {
      var m = meta(z.scope) || { color: z.color || '#16A34A', bg: '#F1F5F9' };
      s += '<rect x="' + num(z.x) + '" y="' + num(z.y) + '" width="' + num(z.w) + '" height="' + num(z.h) +
        '" rx="14" fill="' + (m.bg || '#F1F5F9') + '" fill-opacity="0.35" stroke="' + m.color +
        '" stroke-width="1.5" stroke-dasharray="9 6"/>\n';
      var zt = esc(z.name);
      var tw = String(z.name).length * 14 + 20;
      s += '<rect x="' + num(z.x + 2) + '" y="' + num(z.y - 21) + '" width="' + tw + '" height="19" rx="5" fill="#FFFFFF" stroke="' + m.color + '" stroke-opacity="0.55"/>\n';
      s += '<text x="' + num(z.x + 11) + '" y="' + num(z.y - 7) + '" font-size="12" font-weight="bold" fill="' + m.color + '">' + zt + '</text>\n';
    });

    // 连线（复用画布计算出的路径，含半圆避障）
    rd.edges.forEach(function (e) {
      var dash = dashArray(e.style);
      s += '<path d="' + e.d + '" fill="none" stroke="' + e.color + '" stroke-width="' + e.width +
        '" opacity="' + ((e.opacity == null ? 100 : e.opacity) / 100) + '"' +
        (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>\n';
      if (e.label && e.mid) {
        var w = String(e.label).length * 12 + 16;
        s += '<rect x="' + num(e.mid.x - w / 2) + '" y="' + num(e.mid.y - 11) + '" width="' + w +
          '" height="22" rx="5" fill="#FFFFFF" stroke="#E2E8F0"/>\n';
        s += '<text x="' + num(e.mid.x) + '" y="' + num(e.mid.y + 4) + '" text-anchor="middle" font-size="' +
          (e.labelSize || 11) + '" fill="' + (e.labelColor || '#475569') + '">' + esc(e.label) + '</text>\n';
      }
    });

    // 节点
    (doc.nodes || []).forEach(function (n) {
      var def = (global.Shapes && Shapes.getDef(n.type)) || { labelInside: true, labelY: 0.85 };
      var body = global.Shapes ? Shapes.render(n.type, n.w, n.h, n.fill, n.stroke, n.stroke, n.border) : '';
      var labelY = def.labelInside ? n.h * (def.labelY || 0.85) : n.h + 17;
      s += '<g transform="translate(' + num(n.x) + ',' + num(n.y) + ')">\n' + body + '\n';
      // 与画布一致：长名称按图标宽度折行导出
      var labelMarkup;
      if (global.Shapes && Shapes.labelLines) {
        var maxW = def.labelInside ? Math.max(60, n.w - 10) : Math.max(80, n.w + 24);
        var ll = Shapes.labelLines(n.label, n.fontSize || 12, maxW, labelY, !!(def.labelInside && def.plain));
        labelMarkup = '';
        for (var li = 0; li < ll.lines.length; li++) {
          labelMarkup += '<tspan x="' + num(n.w / 2) + '" y="' + num(ll.y0 + li * ll.lh) + '">' + esc(ll.lines[li]) + '</tspan>';
        }
      } else { labelMarkup = esc(n.label); }
      s += '<text x="' + num(n.w / 2) + '" y="' + num(labelY) + '" text-anchor="middle" font-size="' +
        (n.fontSize || 12) + '" font-weight="600" fill="' + (n.textColor || '#0F172A') + '">' + labelMarkup + '</text>\n';
      var badges = [];
      if (n.scope) { var sm = meta(n.scope); if (sm) badges.push({ t: sm.short, c: sm.color, bg: sm.bg }); }
      if (n.domain) { var dm = meta(n.domain, null, 'domain'); if (dm) badges.push({ t: dm.short, c: dm.color, bg: dm.bg }); }
      badges.forEach(function (b, i) {
        var bw = Math.max(30, b.t.length * 9 + 12), bx = n.w - bw - 4, by = -16 - (badges.length - 1 - i) * 17;
        s += '<rect x="' + num(bx) + '" y="' + num(by) + '" width="' + bw + '" height="15" rx="7" fill="' + b.bg + '" stroke="' + b.c + '"/>\n';
        s += '<text x="' + num(bx + bw / 2) + '" y="' + num(by + 11) + '" text-anchor="middle" font-size="9" font-weight="bold" fill="' + b.c + '">' + esc(b.t) + '</text>\n';
      });
      s += '</g>\n';
    });
    s += '</g>\n</svg>';
    return { filename: safeName(doc.name) + '.svg', content: s, mime: 'image/svg+xml', width: bd.w, height: bd.h };
  }

  // ---------------- 画布级 SVG（保真导出，适用于全部模块） ----------------
  function buildCanvasSVG(doc, canvasEl) {
    if (!canvasEl || !canvasEl.cloneNode) return buildSVG(doc, { edges: (window.TuPuRender || {}).edges || [] });
    var bd = bounds(doc);
    // 时序图消息可能低于节点底部，扩展边界
    if (doc.module === 'sequence') {
      (doc.edges || []).forEach(function (e) {
        if (e.seqY != null) bd.h = Math.max(bd.h, e.seqY + 110 - bd.y);
      });
    }
    var clone = canvasEl.cloneNode(true);
    clone.removeAttribute('id');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', num(bd.w));
    clone.setAttribute('height', num(bd.h));
    clone.setAttribute('viewBox', num(bd.x) + ' ' + num(bd.y) + ' ' + num(bd.w) + ' ' + num(bd.h));
    clone.removeAttribute('style');

    var grid = clone.querySelector('#gridBg');
    if (grid && grid.parentNode) grid.parentNode.removeChild(grid);
    var vp = clone.querySelector('#viewport');
    if (vp) vp.removeAttribute('transform');

    // 移除交互专用元素
    Array.prototype.slice.call(clone.querySelectorAll('.port,.edge-hit,.zone-handle,.preview-line,.preview-zone,.selection-rect,.node-label-hit,.rename-badge'))
      .forEach(function (el) { if (el.parentNode) el.parentNode.removeChild(el); });
    Array.prototype.slice.call(clone.querySelectorAll('.selected')).forEach(function (el) { el.classList.remove('selected'); });
    Array.prototype.slice.call(clone.querySelectorAll('[class]')).forEach(function (el) {
      el.setAttribute('class', String(el.getAttribute('class')).replace(/\bconnecting\b|\bpanning\b|\bdrawing-zone\b|\bactive\b/g, '').trim());
    });

    // 内联必需的文字与生命线样式，保证脱离页面仍正确显示
    var style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent =
      'text{font-family:"Microsoft YaHei","Segoe UI",Arial,sans-serif}' +
      '.node text{font-weight:600}' +
      '.edge-line{fill:none;stroke-linecap:round}' +
      '.edge-label-bg{fill:#FFFFFF;stroke:#E2E8F0;stroke-width:1}' +
      '.edge-label-text{font-weight:500;text-anchor:middle}' +
      '.lifeline path{fill:none;stroke:#94A3B8;stroke-width:1.5;stroke-dasharray:6 5}' +
      '.lifeline rect{fill:#F8FAFC;stroke:#CBD5E1;stroke-width:1.2}' +
      '.lifeline text{font-size:11px;fill:#475569;font-weight:600}' +
      '.zone-title{font-weight:700}.node-badge{font-weight:700}';
    clone.insertBefore(style, clone.firstChild);

    var bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('x', num(bd.x)); bg.setAttribute('y', num(bd.y));
    bg.setAttribute('width', num(bd.w)); bg.setAttribute('height', num(bd.h));
    bg.setAttribute('fill', '#FFFFFF');
    var target = vp || clone;
    target.insertBefore(bg, target.firstChild);

    var xml = new XMLSerializer().serializeToString(clone);
    if (/^<\?xml[^>]*\?>/.test(xml)) xml = xml.replace(/^(<\?xml[^>]*\?>)/, '$1\n' + payloadComment(doc));
    else xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + payloadComment(doc) + xml;
    return {
      filename: safeName(doc.name) + '.svg', content: xml,
      mime: 'image/svg+xml', width: Math.max(1, Math.round(bd.w)), height: Math.max(1, Math.round(bd.h))
    };
  }

  // ---------------- Draw.io (diagrams.net) ----------------
  function drawioShape(n) {
    var styles = ['rounded=1;arcSize=18;', 'rounded=1;arcSize=18;', 'rounded=0;', 'ellipse;', 'shape=rhombus;'];
    var st;
    if (n.type === 'cloud') st = 'ellipse;';
    else if (n.type === 'decision' || n.type === 'connector') st = 'shape=rhombus;';
    else if (n.type === 'database' || n.type === 'data') st = 'shape=cylinder3;boundedLbl=1;';
    else st = 'rounded=1;arcSize=18;';
    var dm = n.domain ? meta(n.domain, null, 'domain') : null;
    if (dm) st += 'strokeColor=' + dm.color + ';fillColor=' + dm.bg + ';';
    else st += 'strokeColor=' + n.stroke + ';fillColor=' + n.fill + ';';
    st += 'fontSize=12;fontStyle=1;html=0;whiteSpace=wrap;';
    return st;
  }
  function buildDrawio(doc) {
    var s = payloadComment(doc) + '<mxfile host="app.diagrams.net" agent="TuoPu Topology Studio" version="21.0.0">\n';
    s += '<diagram id="tuopu-' + Date.now() + '" name="' + esc(doc.name) + '">\n';
    s += '<mxGraphModel dx="1422" dy="798" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1600" pageHeight="1000" math="0" shadow="0">\n<root>\n';
    s += '<mxCell id="0"/>\n<mxCell id="1" parent="0"/>\n';
    (doc.zones || []).forEach(function (z) {
      var m = meta(z.scope) || { color: z.color || '#16A34A', bg: '#F1F5F9' };
      var st = 'rounded=1;arcSize=8;dashed=1;dashPattern=8 8;strokeColor=' + m.color + ';fillColor=' + m.bg +
        ';fillOpacity=30;verticalAlign=top;align=left;spacingLeft=10;spacingTop=4;fontStyle=1;fontSize=14;fontColor=' + m.color + ';html=0;';
      s += '<mxCell id="' + esc(z.id) + '" value="' + esc(z.name) + '" style="' + st + '" vertex="1" parent="1">';
      s += '<mxGeometry x="' + num(z.x) + '" y="' + num(z.y) + '" width="' + num(z.w) + '" height="' + num(z.h) + '" as="geometry"/></mxCell>\n';
    });
    (doc.nodes || []).forEach(function (n) {
      var st = drawioShape(n);
      s += '<mxCell id="' + esc(n.id) + '" value="' + esc(n.label) + '" style="' + st + '" vertex="1" parent="1">';
      s += '<mxGeometry x="' + num(n.x) + '" y="' + num(n.y) + '" width="' + num(n.w) + '" height="' + num(n.h) + '" as="geometry"/></mxCell>\n';
    });
    (doc.edges || []).forEach(function (e) {
      var dash = e.style === 'dashed' ? 'dashPattern=8 8;' : (e.style === 'dotted' ? 'dashPattern=1 5;' : '');
      var dm = e.domain ? meta(e.domain, null, 'domain') : null;
      var color = dm ? dm.color : e.color;
      var st = (doc.module === 'mind')
        ? 'edgeStyle=EntityRelationEdgeStyle;curved=1;rounded=1;endArrow=none;html=0;'
        : 'edgeStyle=OrthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=0;' + dash;
      if (doc.module === 'topology') st += 'endArrow=none;startArrow=none;';
      if (e.route === 'straight') st += 'edgeStyle=none;curved=0;rounded=0;';   // 直线走线
      else if (e.route === 'orthogonal') st += 'edgeStyle=OrthogonalEdgeStyle;curved=0;rounded=0;';   // 90° 直角折线
      st += 'strokeColor=' + color + ';strokeWidth=' + (e.width || 2) + ';fontSize=11;';
      var geo = '<mxGeometry relative="1" as="geometry"';
      if (doc.module === 'sequence' && e.seqY != null) {
        geo += '><Array as="points">';
        var a = null, b = null;
        (doc.nodes || []).forEach(function (n) {
          if (n.id === e.from) a = n;
          if (n.id === e.to) b = n;
        });
        if (a && b) {
          var ax = a.x + a.w / 2, bx = b.x + b.w / 2;
          geo += '<mxPoint x="' + num(Math.min(ax, bx) + Math.abs(ax - bx) / 2) + '" y="' + num(e.seqY) + '"/>';
        }
        geo += '</Array></mxGeometry>';
      } else geo += '/>';
      s += '<mxCell id="' + esc(e.id) + '" value="' + esc(e.label || '') + '" style="' + st + '" edge="1" parent="1" source="' +
        esc(e.from) + '" target="' + esc(e.to) + '">' + geo + '</mxCell>\n';
    });
    s += '</root>\n</mxGraphModel>\n</diagram>\n</mxfile>';
    return { filename: safeName(doc.name) + '.drawio', content: s, mime: 'application/xml' };
  }

  // ---------------- GraphML ----------------
  function buildGraphML(doc) {
    var s = '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n';
    s += payloadComment(doc);
    s += '<graphml xmlns="http://graphml.graphdrawing.org/xmlns" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
      'xsi:schemaLocation="http://graphml.graphdrawing.org/xmlns http://graphml.graphdrawing.org/xmlns/1.0/graphml.xsd">\n';
    [['label', 'node', 'string'], ['shape', 'node', 'string'], ['scope', 'node', 'string'], ['domain', 'node', 'string'],
     ['width', 'edge', 'double'], ['color', 'edge', 'string'], ['cable', 'edge', 'string'], ['domain', 'edge', 'string']]
      .forEach(function (k) {
        s += '<key id="k_' + k[0] + '_' + k[1] + '" for="' + k[1] + '" attr.name="' + k[0] + '" attr.type="' + k[2] + '"/>\n';
      });
    s += '<graph id="G" edgedefault="undirected">\n';
    (doc.nodes || []).forEach(function (n) {
      s += '<node id="' + esc(n.id) + '">';
      s += '<data key="k_label_node">' + esc(n.label) + '</data>';
      s += '<data key="k_shape_node">' + esc(n.type) + '</data>';
      if (n.scope) s += '<data key="k_scope_node">' + esc(n.scope) + '</data>';
      if (n.domain) s += '<data key="k_domain_node">' + esc(n.domain) + '</data>';
      s += '</node>\n';
    });
    (doc.edges || []).forEach(function (e, i) {
      s += '<edge id="' + esc(e.id) + '" source="' + esc(e.from) + '" target="' + esc(e.to) + '">';
      s += '<data key="k_width_edge">' + (e.width || 2) + '</data>';
      s += '<data key="k_color_edge">' + esc(e.color) + '</data>';
      if (e.cableType) s += '<data key="k_cable_edge">' + esc(e.cableType) + '</data>';
      if (e.domain) s += '<data key="k_domain_edge">' + esc(e.domain) + '</data>';
      s += '</edge>\n';
    });
    s += '</graph>\n</graphml>';
    return { filename: safeName(doc.name) + '.graphml', content: s, mime: 'application/xml' };
  }

  // ---------------- Visio VDX (可编辑 XML 图纸) ----------------
  function buildVDX(doc, renderData) {
    var bd = bounds(doc);
    var pageW = (bd.w + 40) / 96, pageH = (bd.h + 40) / 96;
    var ox = bd.x - 20, oy = bd.y - 20;
    function vx(x) { return num(((x - ox) / 96)); }
    function vy(y) { return num(pageH - ((y - oy) / 96)); }
    function cell(n, v) { return '<Cell N="' + n + '" V="' + v + '"/>'; }
    function geomRect(w, h) {
      var hw = num(w / 192), hh = num(h / 192);
      return '<Section N="Geometry" IX="0">' +
        '<Cell N="NoFill" V="0"/><Cell N="NoLine" V="0"/>' +
        '<Cell N="MoveTo" X="' + -hw + '" Y="' + -hh + '"/>' +
        '<Cell N="LineTo" X="' + hw + '" Y="' + -hh + '"/>' +
        '<Cell N="LineTo" X="' + hw + '" Y="' + hh + '"/>' +
        '<Cell N="LineTo" X="' + -hw + '" Y="' + hh + '"/>' +
        '<Cell N="LineTo" X="' + -hw + '" Y="' + -hh + '"/></Section>';
    }
    var sid = 1;
    function shape(o) {
      sid++;
      var s = '<Shape ID="' + sid + '" NameU="Shape.' + sid + '" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">';
      s += cell('PinX', vx(o.cx)) + cell('PinY', vy(o.cy)) + cell('Width', num(o.w / 96)) + cell('Height', num(o.h / 96));
      s += cell('LineColor', o.stroke || '#2563EB') + cell('LineWeight', num((o.lw || 1.5) / 72));
      s += cell('FillForegnd', o.fill || '#FFFFFF') + cell('FillBkgnd', '#FFFFFF');
      s += cell('FillPattern', o.noFill ? '0' : '1');
      s += geomRect(o.w, o.h);
      if (o.text) s += '<Text>' + esc(o.text) + '</Text>';
      s += '</Shape>\n';
      return s;
    }
    var s = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    s += payloadComment(doc);
    s += '<VisioDocument xmlns="http://schemas.microsoft.com/office/visio/2012/main" ' +
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" Version="2012" xml:space="preserve">\n';
    s += '<DocumentSettings><GlueSettings>9</GlueSettings><SnapSettings>65847</SnapSettings><SnapExtensions>31</SnapExtensions>' +
      '<SnapAngles>0;45;90;135;</SnapAngles><ProtectStyles>0</ProtectStyles><ProtectShapes>0</ProtectShapes>' +
      '<ProtectMasters>0</ProtectMasters><ProtectBkgnds>0</ProtectBkgnds><DynamicGridEnabled>1</DynamicGridEnabled>' +
      '<UsePageShapeSheet>0</UsePageShapeSheet></DocumentSettings>\n';
    s += '<Colors/><FaceNames/><Masters/>\n<Pages>\n';
    s += '<Page ID="0" Name="' + esc(doc.name) + '" NameU="Page-1">\n';
    s += '<PageSheet>' + cell('PageWidth', num(pageW)) + cell('PageHeight', num(pageH)) + cell('DrawingScale', '1') +
      cell('Scale', '1') + cell('PageScale', '1') + '</PageSheet>\n';
    s += '<PageContents><Shapes>\n';

    (doc.zones || []).forEach(function (z) {
      var m = meta(z.scope) || { color: z.color || '#16A34A' };
      s += shape({ cx: z.x + z.w / 2, cy: z.y + z.h / 2, w: z.w, h: z.h,
        stroke: m.color, fill: '#F8FAFC', lw: 1, text: z.name });
    });
    (doc.nodes || []).forEach(function (n) {
      var dm = n.domain ? meta(n.domain, null, 'domain') : null;
      s += shape({ cx: n.x + n.w / 2, cy: n.y + n.h / 2, w: n.w, h: n.h,
        stroke: dm ? dm.color : n.stroke, fill: dm ? dm.bg : n.fill,
        lw: n.border || 2, text: n.label });
    });
    // 连线：以两端节点中心绘制可编辑直线段
    (doc.edges || []).forEach(function (e) {
      var a = null, b = null;
      (doc.nodes || []).forEach(function (n) {
        if (n.id === e.from) a = n;
        if (n.id === e.to) b = n;
      });
      if (!a || !b) return;
      var x1 = a.x + a.w / 2, y1 = a.y + a.h / 2, x2 = b.x + b.w / 2, y2 = b.y + b.h / 2;
      var dm = e.domain ? meta(e.domain, null, 'domain') : null;
      sid++;
      s += '<Shape ID="' + sid + '" NameU="Connector.' + sid + '" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">';
      s += cell('PinX', vx(x1)) + cell('PinY', vy(y1)) + cell('Width', '0') + cell('Height', '0');
      s += cell('LineColor', dm ? dm.color : e.color) + cell('LineWeight', num((e.width || 2) / 72));
      s += '<Section N="Geometry" IX="0"><Cell N="NoFill" V="1"/><Cell N="NoLine" V="0"/>';
      s += '<Cell N="MoveTo" X="0" Y="0"/><Cell N="LineTo" X="' + num((x2 - x1) / 96) + '" Y="' + num(-(y2 - y1) / 96) + '"/></Section>';
      if (e.label) s += '<Text>' + esc(e.label) + '</Text>';
      s += '</Shape>\n';
    });
    s += '</Shapes></PageContents>\n</Page>\n</Pages>\n</VisioDocument>';
    return { filename: safeName(doc.name) + '.vdx', content: s, mime: 'application/xml' };
  }

  // ---------------- PNG ----------------
  function rasterizePNG(built, scale, cb) {
    try {
      var blob = new Blob([built.content], { type: 'image/svg+xml;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        try {
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(built.width * scale));
          canvas.height = Math.max(1, Math.round(built.height * scale));
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
          cb(canvas.toDataURL('image/png'));
        } catch (err) { URL.revokeObjectURL(url); cb(null, String(err)); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); cb(null, 'SVG image load failed'); };
      img.src = url;
    } catch (err) { cb(null, String(err)); }
  }

  global.TuPuExporters = {
    buildCanvas: buildCanvasSVG,
    build: function (format, doc, renderData) {
      switch (format) {
        case 'json': return buildJSON(doc);
        case 'svg': return buildSVG(doc, renderData);
        case 'drawio': return buildDrawio(doc);
        case 'graphml': return buildGraphML(doc);
        case 'vdx': return buildVDX(doc, renderData);
        default: return null;
      }
    },
    rasterizePNG: rasterizePNG
  };
})(window);
