/*
 * importers.js - 多格式导入引擎
 * 支持导入本工具导出的全部可编辑格式（PNG/图片除外）：
 *   JSON 备份、SVG 矢量图、Draw.io (.drawio)、GraphML (.graphml)、Visio VDX (.vdx)
 *
 * 原理：导出时把完整图纸 JSON 以 XML 注释 <!--TUOPU-DOC:base64--> 内嵌进文件，
 * 导入时优先取内嵌数据（无损还原）；若文件中没有内嵌数据，再尝试按格式做
 * 通用解析（drawio / graphml 的节点、连线、文本、位置）。
 */
(function (global) {
  'use strict';

  function decodeB64(b64) {
    var s = String(b64 || '').replace(/\s+/g, '');
    if (!s) return '';
    var bin = atob(s);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    // 优先按 UTF-8 解码，失败则回退 latin1
    try {
      if (global.TextDecoder) return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    } catch (e) { /* ignore */ }
    var out = '';
    for (var j = 0; j < bin.length; j++) out += String.fromCharCode(bin.charCodeAt(j));
    try { return decodeURIComponent(escape(out)); } catch (e2) { return out; }
  }

  function sniff(text, filename) {
    var t = String(text || '');
    var head = t.slice(0, 4000);
    if (/<svg[\s>]/i.test(head)) return 'svg';
    if (/<mxfile|<mxGraphModel/i.test(head)) return 'drawio';
    if (/<graphml/i.test(head)) return 'graphml';
    if (/<VisioDocument/i.test(head)) return 'vdx';
    var ext = String(filename || '').toLowerCase().split('.').pop();
    return ext || 'unknown';
  }

  function base64utf8(str) {
    try { return btoa(unescape(encodeURIComponent(String(str)))); } catch (e) { return ''; }
  }

  // ---------- 通用解析：draw.io ----------
  function parseDrawio(text) {
    var xml;
    try { xml = new DOMParser().parseFromString(text, 'text/xml'); } catch (e) { xml = null; }
    if (!xml || xml.querySelector('parsererror')) throw new Error('draw.io 文件解析失败');
    var root = xml.querySelector('mxGraphModel') || xml.documentElement;
    var cells = Array.prototype.slice.call(root.querySelectorAll('mxCell'));
    var nodes = [], edges = [], byId = {};
    var idx = 0;
    cells.forEach(function (c) {
      var id = c.getAttribute('id');
      if (id === '0' || id === '1') return;
      var g = c.querySelector('mxGeometry');
      if (!g) return;
      var label = c.getAttribute('value') || '';
      if (c.getAttribute('vertex') === '1') {
        var n = {
          id: id || ('imp' + (++idx)),
          type: 'server',
          x: Number(g.getAttribute('x')) || 0,
          y: Number(g.getAttribute('y')) || 0,
          w: Number(g.getAttribute('width')) || 124,
          h: Number(g.getAttribute('height')) || 86,
          label: label
        };
        byId[n.id] = n; nodes.push(n);
      } else if (c.getAttribute('edge') === '1') {
        var src = c.getAttribute('source'), tgt = c.getAttribute('target');
        if (src && tgt) {
          edges.push({
            id: id || ('impe' + (++idx)), from: src, to: tgt,
            label: label, style: 'solid', width: 2, color: '#64748B', arrow: 'end'
          });
        }
      }
    });
    // 清理指向不存在节点的连线
    edges = edges.filter(function (e) { return byId[e.from] && byId[e.to]; });
    if (!nodes.length) throw new Error('draw.io 文件中没有找到图形');
    return { name: '导入的 drawio 图纸', module: 'topology', nodes: nodes, edges: edges, zones: [] };
  }

  // ---------- 通用解析：GraphML ----------
  function parseGraphML(text) {
    var xml;
    try { xml = new DOMParser().parseFromString(text, 'text/xml'); } catch (e) { xml = null; }
    if (!xml || xml.querySelector('parsererror')) throw new Error('GraphML 文件解析失败');
    var keyMap = {};
    Array.prototype.slice.call(xml.querySelectorAll('key')).forEach(function (k) {
      keyMap[k.getAttribute('id')] = k.getAttribute('attr.name') || k.getAttribute('id');
    });
    function dataOf(el) {
      var o = {};
      Array.prototype.slice.call(el.querySelectorAll('data')).forEach(function (d) {
        var name = keyMap[d.getAttribute('key')] || d.getAttribute('key');
        o[name] = d.textContent;
      });
      return o;
    }
    var nodes = [], edges = [], byId = {}, idx = 0;
    Array.prototype.slice.call(xml.querySelectorAll('node')).forEach(function (el, i) {
      var d = dataOf(el);
      var n = {
        id: el.getAttribute('id') || ('impn' + (++idx)),
        type: d.shape || 'server',
        x: Number(d.x) || (60 + (i % 6) * 170),
        y: Number(d.y) || (90 + Math.floor(i / 6) * 150),
        w: Number(d.width) || 124, h: Number(d.height) || 86,
        label: d.label || el.getAttribute('id') || '图形'
      };
      byId[n.id] = n; nodes.push(n);
    });
    Array.prototype.slice.call(xml.querySelectorAll('edge')).forEach(function (el, i) {
      var d = dataOf(el);
      var src = el.getAttribute('source'), tgt = el.getAttribute('target');
      if (!src || !tgt) return;
      edges.push({
        id: el.getAttribute('id') || ('impe' + (i + 1)), from: src, to: tgt,
        label: d.label || '', style: 'solid',
        width: Number(d.width) || 2, color: d.color || '#64748B', arrow: 'end'
      });
    });
    edges = edges.filter(function (e) { return byId[e.from] && byId[e.to]; });
    if (!nodes.length) throw new Error('GraphML 文件中没有找到节点');
    return { name: '导入的 GraphML 图纸', module: 'topology', nodes: nodes, edges: edges, zones: [] };
  }

  // ---------- 通用解析：SVG（仅本工具导出、含节点分组的 SVG） ----------
  function parseSVG(text) {
    var xml;
    try { xml = new DOMParser().parseFromString(text, 'text/xml'); } catch (e) { xml = null; }
    if (!xml || xml.querySelector('parsererror')) throw new Error('SVG 文件解析失败');
    var groups = Array.prototype.slice.call(xml.querySelectorAll('g[transform]'));
    var nodes = [], idx = 0;
    groups.forEach(function (g) {
      var m = /translate\(\s*([-\d.]+)[,\s]+([-\d.]+)\s*\)/.exec(g.getAttribute('transform') || '');
      if (!m) return;
      var texts = Array.prototype.slice.call(g.querySelectorAll('text'));
      if (!texts.length) return;
      var label = texts[texts.length - 1].textContent || '';
      if (!label.trim()) return;
      var bb = null;
      try { bb = g.getBBox(); } catch (e) { bb = null; }
      nodes.push({
        id: 'impsvg' + (++idx), type: 'server',
        x: Number(m[1]), y: Number(m[2]),
        w: bb && bb.width > 40 ? Math.round(bb.width) : 124,
        h: bb && bb.height > 30 ? Math.round(bb.height) : 86,
        label: label.trim()
      });
    });
    if (!nodes.length) throw new Error('无法从该 SVG 中还原图形');
    return { name: '导入的 SVG 图纸', module: 'topology', nodes: nodes, edges: [], zones: [] };
  }

  // ---------- 主入口 ----------
  function parse(text, filename) {
    var t = String(text || '').replace(/^\uFEFF/, '').trim();
    if (!t) throw new Error('文件内容为空');

    // 1) JSON 备份
    if (t.charAt(0) === '{' || t.charAt(0) === '[') {
      var obj = JSON.parse(t);
      if (Array.isArray(obj)) obj = obj[0];
      if (!obj || !Array.isArray(obj.nodes)) throw new Error('JSON 中没有 nodes 数组');
      obj.app = obj.app || 'TopologyStudio';
      return { doc: obj, format: 'json' };
    }

    var fmt = sniff(t, filename);

    // 2) 内嵌图纸数据（本工具导出的 SVG / drawio / GraphML / VDX）
    var m = /<!--\s*TUOPU-DOC:([A-Za-z0-9+/=\s]+?)\s*-->/.exec(t);
    if (m) {
      var payload = decodeB64(m[1]);
      var d;
      try { d = JSON.parse(payload); } catch (e) { d = null; }
      if (d && Array.isArray(d.nodes)) return { doc: d, format: fmt };
    }

    // 3) 通用解析
    if (fmt === 'drawio') return { doc: parseDrawio(t), format: fmt };
    if (fmt === 'graphml') return { doc: parseGraphML(t), format: fmt };
    if (fmt === 'svg') return { doc: parseSVG(t), format: fmt };

    if (fmt === 'vdx') {
      throw new Error('该 VDX 文件不含本工具内嵌的图纸数据（可能是旧版导出或其它软件生成），请改用 JSON 备份导入');
    }
    if (fmt === 'png' || fmt === 'jpg' || fmt === 'jpeg' || fmt === 'gif' || fmt === 'webp') {
      throw new Error('图片文件（' + fmt.toUpperCase() + '）不含可编辑图形，请导入 JSON / SVG / drawio / GraphML / VDX');
    }
    throw new Error('无法识别的文件格式，请导入 JSON / SVG / drawio / GraphML / VDX');
  }

  global.TuPuImport = {
    parse: parse,
    encodePayload: function (doc) {
      return '<!--TUOPU-DOC:' + base64utf8(JSON.stringify(doc)) + '-->';
    },
    formats: ['json', 'svg', 'drawio', 'graphml', 'vdx']
  };
})(window);
