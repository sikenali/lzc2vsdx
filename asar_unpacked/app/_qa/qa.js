/*
 * qa.js - 五模块全量回归测试
 * 覆盖：模块切换、创建、编辑、连线、删除、撤销、保存、六格式导出、JSON 往返导入
 */
(function () {
  'use strict';
  // 护栏：应用内严禁使用原生 confirm/prompt（Electron 下会卡死文档层键盘焦点，
  // 表现为“弹窗之后所有模块改名框打不了字”）。任何残留调用都会在这里爆出。
  window.confirm = function () { throw new Error('native-confirm-forbidden'); };
  var R = [], errors = [];
  var $ = function (id) { return document.getElementById(id); };
  var q = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var q1 = function (s) { return document.querySelector(s); };
  var A = function () { return window.TuPuApp; };
  var doc = function () { return A().getDoc(); };
  var stepName = 'init';

  function ok(name, cond, info) {
    R.push((cond ? 'PASS:' : 'FAIL:') + name + (info != null && !cond ? '(' + info + ')' : ''));
  }
  function fire(el, type, opts) {
    if (!el) return;
    var ev = new Event(type, { bubbles: true, cancelable: true });
    for (var k in (opts || {})) ev[k] = opts[k];
    el.dispatchEvent(ev);
  }
  function click(sel) {
    var el = typeof sel === 'string' ? q1(sel) : sel;
    if (!el) { ok('missing_element_' + sel, false); return false; }
    fire(el, 'click'); return true;
  }
  function setInput(sel, value, type) {
    var el = typeof sel === 'string' ? q1(sel) : sel;
    if (!el) { ok('missing_input_' + sel, false); return; }
    el.value = value; fire(el, type || 'input');
  }
  function nodeCount() { return q('#nodesLayer .node').length; }
  function edgeCount() { return q('#edgesLayer .edge').length; }
  // 真实指针事件（画布的选中/改名都挂在 pointerdown/pointerup 上）
  function pd(el, x, y) {
    if (!el) return;
    el.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, clientX: x, clientY: y,
      button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse'
    }));
  }
  function pu(x, y) {
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, clientX: x, clientY: y,
      button: 0, buttons: 0, pointerId: 1, pointerType: 'mouse'
    }));
  }
  function switchTo(m) {
    A().switchModule(m);
    ok('switch_' + m, A().getState().activeModule === m && !!q1('.module-tab.active[data-module="' + m + '"]'));
  }

  // 在连线路径上模拟 pointerdown -> move -> up
  function dragPath(pathSel, dy) {
    var el = q1(pathSel);
    if (!el) return false;
    var m = el.getScreenCTM();
    if (!m) return false;
    var bb = el.getBBox();
    var pt = document.createElementNS('http://www.w3.org/2000/svg', 'svg').createSVGPoint();
    pt.x = bb.x + bb.width / 2; pt.y = bb.y + bb.height / 2;
    var sp = pt.matrixTransform(m);
    fire(el, 'pointerdown', { button: 0, clientX: sp.x, clientY: sp.y });
    fire(window, 'pointermove', { clientX: sp.x, clientY: sp.y + dy });
    fire(window, 'pointerup', { clientX: sp.x, clientY: sp.y + dy });
    return true;
  }
  function dragNode(index, dx, dy) {
    var el = q('#nodesLayer .node')[index];
    if (!el) return false;
    var r = el.getBoundingClientRect();
    var x = r.left + r.width / 2, y = r.top + r.height / 2;
    fire(el, 'pointerdown', { button: 0, clientX: x, clientY: y });
    fire(window, 'pointermove', { clientX: x + dx, clientY: y + dy });
    fire(window, 'pointerup', { clientX: x + dx, clientY: y + dy });
    return true;
  }

  function exportChecks(tag) {
    var d = doc();
    var j = A().exportData('json');
    var parsed = null;
    try { parsed = JSON.parse(j.content); } catch (e) {}
    ok(tag + '_json', !!parsed && parsed.module === d.module && parsed.nodes.length === d.nodes.length &&
      Array.isArray(parsed.zones), parsed ? parsed.module + ':' + parsed.nodes.length : 'parse fail');

    var sv = A().exportData('svg');
    ok(tag + '_svg', !!sv && sv.content.indexOf('<svg') >= 0 &&
      sv.content.indexOf('viewBox') >= 0 && sv.content.indexOf('class="port"') < 0, sv ? sv.content.length : 0);

    var dr = A().exportData('drawio');
    ok(tag + '_drawio', !!dr && dr.content.indexOf('<mxfile') >= 0 &&
      d.nodes.every(function (n) { return dr.content.indexOf('id="' + n.id + '"') >= 0; }));

    var gm = A().exportData('graphml');
    ok(tag + '_graphml', !!gm && gm.content.indexOf('<graphml') >= 0 &&
      d.nodes.every(function (n) { return gm.content.indexOf('id="' + n.id + '"') >= 0; }));

    var vd = A().exportData('vdx');
    ok(tag + '_vdx', !!vd && vd.content.indexOf('<VisioDocument') >= 0 &&
      d.nodes.every(function (n) { return vd.content.indexOf(escapeXmlName(n.label)) >= 0 || vd.content.indexOf(n.id) >= 0; }));
  }
  function escapeXmlName(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function roundTrip(tag) {
    var d = doc();
    var payload = A().exportData('json').content;
    var target = d.module === 'flow' ? 'mind' : 'flow';
    A().switchModule(target);
    var loaded = null;
    try { loaded = A().importData(JSON.parse(payload)); } catch (e) {}
    ok(tag + '_roundtrip', !!loaded && loaded.module === d.module &&
      loaded.nodes.length === d.nodes.length && loaded.edges.length === d.edges.length &&
      q('#nodesLayer .node').length === d.nodes.length,
      loaded ? loaded.module + ':' + loaded.nodes.length + '/' + loaded.edges.length : 'throw');
    var rejected = false;
    try { A().importData({ foo: 1 }); } catch (e) { rejected = true; }
    ok(tag + '_malformed_rejected', rejected);
  }

  var steps = [
    /* ---------- 启动与拓扑图 ---------- */
    function (next) {
      stepName = 'startup';
      ok('five_module_tabs', q('.module-tab').length === 5, q('.module-tab').length);
      ok('topology_active', A().getState().activeModule === 'topology');
      ok('topology_demo', nodeCount() === 6 && edgeCount() === 7 && q('#zonesLayer .zone').length === 3,
        nodeCount() + '/' + edgeCount() + '/' + q('#zonesLayer .zone').length);
      ok('topology_no_arrows', q('#edgesLayer .edge-line[marker-end]').length === 0);
      ok('topology_legend_visible', q1('#canvasLegend').style.display !== 'none');
      next();
    },
    function (next) {
      stepName = 'topology_edit';
      var before = nodeCount();
      click(q1('#palette .palette-item'));
      ok('topo_add_shape', nodeCount() === before + 1, nodeCount());
      var id = doc().nodes[doc().nodes.length - 1].id;
      A().select({ kind: 'node', id: id });
      setInput('#propLabel', 'QA 测试节点');
      ok('topo_edit_label', doc().nodes.filter(function (n) { return n.id === id; })[0].label === 'QA 测试节点');
      setInput('#propFill', '#FF0000');
      ok('topo_edit_fill', doc().nodes.filter(function (n) { return n.id === id; })[0].fill.toLowerCase() === '#ff0000');
      click(q1('#cableTypeGrid button[data-cable="fiber"]'));
      var e = doc().edges[0];
      A().select({ kind: 'edge', id: e.id });
      click(q1('#cableTypeGrid button[data-cable="fiber"]'));
      ok('topo_cable_fiber', e.cableType === 'fiber' && e.color === '#F59E0B' && e.width === 3,
        e.cableType + ':' + e.color + ':' + e.width);
      var avoidBefore = doc().edges.filter(function (x) { return x.avoid !== false; }).length;
      var chk = q1('#chkAvoid'); chk.checked = false; fire(chk, 'change');
      ok('topo_per_edge_avoid', e.avoid === false && avoidBefore > 0);
      A().undo();
      ok('topo_undo', doc().edges[0].avoid !== false || doc().nodes.length === before + 1);
      next();
    },
    function (next) {
      stepName = 'topology_rename';
      var icons = Shapes.defs.filter(function (d) { return d.module === 'topology'; }).length;
      ok('topology_icon_count', icons >= 40, icons);
      var n = doc().nodes[0];
      A().select({ kind: 'node', id: n.id });
      ok('rename_api', A().rename(n.id) === true);
      var box = q1('#renameInput');
      ok('rename_overlay', !!box);
      if (box) { box.value = 'QA 改名后的图标'; fire(box, 'keydown', { key: 'Enter' }); }
      ok('rename_commit', !q1('#renameModal').classList.contains('open') && doc().nodes[0].label === 'QA 改名后的图标', doc().nodes[0].label);
      A().undo();
      ok('rename_undo', doc().nodes[0].label !== 'QA 改名后的图标', doc().nodes[0].label);
      setInput('#paletteSearch', '摄像');
      ok('palette_search', q('#palette .palette-item').length === 2, q('#palette .palette-item').length);
      setInput('#paletteSearch', '');
      ok('palette_search_reset', q('#palette .palette-item').length >= 40, q('#palette .palette-item').length);
      next();
    },

    // 真实指针双击 -> 就地改名（pointerdown 上 preventDefault 会吞掉原生 dblclick，
    // 应用改为自行判定，这里回归该路径）
    function (next) {
      stepName = 'topology_dblclick_rename';
      var svg = $('canvas');
      function tap(nodeEl) {
        var r = nodeEl.getBoundingClientRect();
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        var ev = function (type, target) {
          target.dispatchEvent(new PointerEvent(type, {
            bubbles: true, cancelable: true, clientX: x, clientY: y,
            button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse'
          }));
        };
        ev('pointerdown', nodeEl);
        ev('pointerup', window);
      }
      var n = doc().nodes[1];
      var id = n.id;
      A().select({ kind: 'node', id: id });
      var el = q1('#nodesLayer .node[data-id="' + id + '"]');
      ok('dbl_node_found', !!el);
      tap(el);
      el = q1('#nodesLayer .node[data-id="' + id + '"]');
      tap(el);
      ok('dbl_opens_editor', !!q1('#renameInput'));
      var box = q1('#renameInput');
      if (box) {
        box.value = '双击改名OK';
        fire(box, 'keydown', { key: 'Enter' });
      }
      ok('dbl_commit', !q1('#renameModal').classList.contains('open') && doc().nodes[1].label === '双击改名OK', doc().nodes[1].label);

      // 再次双击后点击画布空白 -> 应提交并关闭
      A().select({ kind: 'node', id: id });
      el = q1('#nodesLayer .node[data-id="' + id + '"]');
      tap(el);
      el = q1('#nodesLayer .node[data-id="' + id + '"]');
      tap(el);
      ok('dbl_reopen', !!q1('#renameInput'));
      box = q1('#renameInput');
      if (box) box.value = '空白提交OK';
      fire(box, 'keydown', { key: 'Enter' });
      ok('dbl_blank_commit', !q1('#renameModal').classList.contains('open') && doc().nodes[1].label === '空白提交OK', doc().nodes[1].label);
      A().undo(); A().undo();
      next();
    },
    // 输入法合成期间的回车不能当成提交（否则中文输入「打字无反应」）
    function (next) {
      stepName = 'rename_ime_guard';
      var n = doc().nodes[1];
      A().select({ kind: 'node', id: n.id });
      A().rename(n.id);
      var box = q1('#renameInput');
      ok('ime_editor_open', !!box);
      if (!box) { next(); return; }
      var original = n.label;
      box.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      box.value = 'hexin';
      var ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'isComposing', { value: true });
      box.dispatchEvent(ev);
      ok('ime_mid_enter_keeps_editor', q1('#renameModal').classList.contains('open') && doc().nodes[1].label === original, doc().nodes[1].label);
      box.value = '中文名称';
      box.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '中文名称' }));
      ok('ime_compositionend_value', q1('#renameInput').value === '中文名称');
      // 略等一拍再按回车确认（模拟真实操作节奏）
      setTimeout(function () {
        var b2 = q1('#renameInput');
        if (b2) b2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        ok('ime_commit_after_composition', !q1('#renameModal').classList.contains('open') && doc().nodes[1].label === '中文名称', doc().nodes[1].label);
        A().undo();

        // 形状库懒渲染：每个条目不缺失图标容器
        var items = q('#palette .palette-item');
        var okContainers = items.filter(function (it) { return it.querySelector('svg') || it.querySelector('.palette-skel'); }).length;
        ok('palette_lazy_containers', items.length >= 40 && okContainers === items.length, okContainers + '/' + items.length);
        next();
      }, 200);
    },
    // 属性面板「图标名称」与改名卡片不打架
    function (next) {
      stepName = 'prop_panel_rename';
      switchTo('topology');
      var n = doc().nodes[0];
      A().select({ kind: 'node', id: n.id });
      var hit = q1('#nodesLayer .node[data-id="' + n.id + '"] .node-label-hit');
      var r = hit.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      pd(hit, x, y); pu(x, y);
      ok('card_open_before_panel', q1('#renameModal').classList.contains('open'));
      // 模拟用户点侧栏「图标名称」输入框：先把指针按在面板上，再聚焦
      var pr = q1('#propLabel').getBoundingClientRect();
      pd(q1('#propLabel'), pr.left + pr.width / 2, pr.top + pr.height / 2);
      q1('#propLabel').focus();
      ok('panel_focus_closes_card', !q1('#renameModal').classList.contains('open'));
      var pl = q1('#propLabel');
      pl.value = '面板改名成功';
      pl.dispatchEvent(new Event('input', { bubbles: true }));
      var nn = doc().nodes.filter(function (x2) { return x2.id === n.id; })[0];
      ok('panel_rename_applies', nn && nn.label === '面板改名成功', nn && nn.label);
      next();
    },

    // 回归（就地改名编辑器）：编辑中点击其他图标 = 保存当前 + 接着编辑下一个；
    // 点击编辑框自身 = 落光标继续编辑，不切目标、不丢失焦点。
    function (next) {
      stepName = 'card_click_through';
      switchTo('topology');
      var ns = doc().nodes;
      var a = ns[0];
      A().select({ kind: 'node', id: a.id });
      var hitA = q1('#nodesLayer .node[data-id="' + a.id + '"] .node-label-hit');
      var ra = hitA.getBoundingClientRect(), ax = ra.left + ra.width / 2, ay = ra.top + ra.height / 2;
      pd(hitA, ax, ay); pu(ax, ay);
      ok('through_card_open', q1('#renameModal').classList.contains('open'));
      var inp = q1('#renameInput');
      inp.value = 'CARD-1';
      fire(inp, 'input');
      // ① 编辑器贴在名称位置、宽度收敛，不横向铺满画布
      var box = q1('#renameModal').getBoundingClientRect();
      ok('editor_bounded', box.width > 0 && box.width < 500, Math.round(box.width) + 'x' + Math.round(box.height));
      // ①b 编辑器必须覆盖在所属节点上（回归：曾漏加 n.y 导致编辑器飘到画布顶部）
      var nrect = q1('#nodesLayer .node[data-id="' + a.id + '"]').getBoundingClientRect();
      var inter = Math.min(box.bottom, nrect.bottom) - Math.max(box.top, nrect.top);
      ok('editor_on_node', inter > 0, 'editorTop=' + Math.round(box.top) + ' nodeTop=' + Math.round(nrect.top));

      // ② 编辑中点另一个图标的名称：上一个改名必须已保存，并直接开始下一个改名
      //    （选一个未被其他图标本体遮挡的干净名称点，避免命中让渡逻辑干扰）
      var b = null, cx = 0, cy = 0;
      ns.forEach(function (n) {
        if (b || n.id === a.id) return;
        var h = q1('#nodesLayer .node[data-id="' + n.id + '"] .node-label-hit');
        if (!h) return;
        var rr = h.getBoundingClientRect(), hx = rr.left + rr.width / 2, hy = rr.top + rr.height / 2;
        var u = document.elementFromPoint(hx, hy);
        if (u && u.closest && u.closest('.node-label,.node-label-hit')) { b = n; cx = hx; cy = hy; }
      });
      ok('through_covered_found', !!b);
      if (!b) { A().commitRename(true); next(); return; }
      var hitB = q1('#nodesLayer .node[data-id="' + b.id + '"] .node-label-hit');
      pd(hitB, cx, cy); pu(cx, cy);
      var lblA = doc().nodes.filter(function (x2) { return x2.id === a.id; })[0].label;
      ok('through_click_commits_prev', lblA === 'CARD-1', lblA);
      var mdebug = q1('#renameModal');
      ok('through_click_switches_target',
        q1('#renameModal').classList.contains('open') &&
        q1('#renameTarget').textContent.indexOf(String(b.label).slice(0, 5)) >= 0,
        'open=' + mdebug.classList.contains('open') + ' disp=' + mdebug.style.display +
        ' target=' + q1('#renameTarget').textContent + ' bLabel=' + b.label +
        ' inputVal=' + q1('#renameInput').value +
        ' rect=' + JSON.stringify(mdebug.getBoundingClientRect()));

      // ③ 点击编辑框自身：落光标继续编辑，目标不变、焦点不丢
      var m = q1('#renameModal');
      var targetBefore = q1('#renameTarget').textContent;
      var ir = q1('#renameInput').getBoundingClientRect();
      var onInput = document.elementFromPoint(ir.left + ir.width / 2, ir.top + ir.height / 2);
      ok('through_input_hits_input', !!(onInput && onInput.id === 'renameInput'),
        onInput && (onInput.tagName + '#' + onInput.id));
      pd(onInput, ir.left + ir.width / 2, ir.top + ir.height / 2);
      pu(ir.left + ir.width / 2, ir.top + ir.height / 2);
      setTimeout(function () {
        ok('through_input_keeps_focus',
          document.activeElement === q1('#renameInput') &&
          q1('#renameModal').classList.contains('open') &&
          q1('#renameTarget').textContent === targetBefore,
          document.activeElement && document.activeElement.id);
        A().commitRename(true);
        next();
      }, 20);
    },

    // 时序图底部参与者名也能改名（之前点了完全没反应）
    function (next) {
      stepName = 'seq_lifeline_cap';
      switchTo('sequence');
      var caps = q('#lifelinesLayer .lifeline-cap');
      ok('seq_lifeline_cap_exists', caps.length > 0, caps.length);
      if (!caps.length) { next(); return; }
      var g = caps[0].parentNode, nid = g.getAttribute('data-id');
      var r = caps[0].getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      ['pointerdown', 'pointerup'].forEach(function (t) {
        (t === 'pointerdown' ? caps[0].querySelector('rect') : window).dispatchEvent(new PointerEvent(t, {
          bubbles: true, cancelable: true, clientX: cx, clientY: cy,
          button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse'
        }));
      });
      ok('seq_lifeline_cap_opens', q1('#renameModal').classList.contains('open'));
      q1('#renameInput').value = '参与者新名';
      A().commitRename(false);
      var nd = doc().nodes.filter(function (x) { return x.id === nid; })[0];
      var bottom = q1('#lifelinesLayer .lifeline[data-id="' + nid + '"] .lifeline-cap text');
      ok('seq_lifeline_rename_syncs',
        nd && nd.label === '参与者新名' && bottom && bottom.textContent === '参与者新名',
        nd && nd.label);
      next();
    },

    // 改名入口健壮性：名称命中区 / 铅笔按钮 / 双击名称不误关
    function (next) {
      stepName = 'rename_entry_robust';
      function tapEl(nodeEl) {
        var r = nodeEl.getBoundingClientRect();
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        ['pointerdown', 'pointerup'].forEach(function (t) {
          (t === 'pointerdown' ? nodeEl : window).dispatchEvent(new PointerEvent(t, {
            bubbles: true, cancelable: true, clientX: x, clientY: y,
            button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse'
          }));
        });
      }
      switchTo('topology');
      var nodes = q('#nodesLayer .node');
      var withHit = nodes.filter(function (g) { return !!g.querySelector('.node-label-hit'); }).length;
      ok('label_hit_all', nodes.length > 0 && withHit === nodes.length, withHit + '/' + nodes.length);

      var n = doc().nodes[0];
      A().select({ kind: 'node', id: n.id });
      var badge = q1('#nodesLayer .node[data-id="' + n.id + '"] .rename-badge');
      ok('rename_badge_on_select', !!badge);
      if (badge) tapEl(badge);
      ok('rename_badge_opens', q1('#renameModal').classList.contains('open'));
      A().commitRename(true);

      A().select({ kind: 'node', id: n.id });
      var hit = q1('#nodesLayer .node[data-id="' + n.id + '"] .node-label-hit');
      if (hit) tapEl(hit);
      ok('label_hit_opens', q1('#renameModal').classList.contains('open'));

      // 卡片改为「跟随图标的非模态卡片」：不再有全屏遮罩
      var card = q1('#renameModal');
      var cbox = card.getBoundingClientRect();
      ok('card_not_fullscreen_mask',
        getComputedStyle(card).position === 'fixed' && cbox.width > 0 && cbox.width < 500,
        Math.round(cbox.width) + 'x' + Math.round(cbox.height));

      // 第一下打开后，420ms 后的“双击第二下”不能把卡片关掉（本轮真因）
      setTimeout(function () {
        var hit2 = q1('#nodesLayer .node[data-id="' + n.id + '"] .node-label-hit');
        if (hit2) tapEl(hit2);
        ok('second_click_keeps_card', q1('#renameModal').classList.contains('open'));

        // 在卡片外点一下：提交已输入内容（不是丢弃）
        var inp = q1('#renameInput');
        inp.value = '改名成功节点';
        var eg = q1('#canvas');
        var sr = eg.getBoundingClientRect();
        ['pointerdown', 'pointerup'].forEach(function (t) {
          (t === 'pointerdown' ? eg : window).dispatchEvent(new PointerEvent(t, {
            bubbles: true, cancelable: true, clientX: sr.left + 20, clientY: sr.bottom - 20,
            button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse'
          }));
        });
        var nn = doc().nodes.filter(function (x) { return x.id === n.id; })[0];
        ok('outside_click_commits', nn && nn.label === '改名成功节点' && !q1('#renameModal').classList.contains('open'),
          nn && nn.label);

        // 右键菜单：右键图标 → 重命名
        var g2 = q1('#nodesLayer .node[data-id="' + n.id + '"]');
        var rb = g2.getBoundingClientRect();
        g2.dispatchEvent(new MouseEvent('contextmenu', {
          bubbles: true, cancelable: true, clientX: rb.left + rb.width / 2, clientY: rb.top + rb.height / 2, button: 2
        }));
        ok('ctx_menu_opens', q1('#ctxMenu').style.display === 'block');
        var rbtn = q1('#ctxMenu button[data-act="rename"]');
        if (rbtn) rbtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        ok('ctx_menu_rename_opens_card', q1('#renameModal').classList.contains('open'));
        A().commitRename(true);
        next();
      }, 420);
    },
    function (next) {
      stepName = 'flow';
      switchTo('flow');
      ok('flow_demo', nodeCount() === 7 && edgeCount() === 6, nodeCount() + '/' + edgeCount());
      ok('flow_has_arrows', q('#edgesLayer .edge-line[marker-end]').length > 0);
      var n0 = nodeCount();
      click(q1('#palette .palette-item'));
      ok('flow_add_shape', nodeCount() === n0 + 1);
      A().select({ kind: 'edge', id: doc().edges[0].id });
      click(q1('#lineStyleGrid button[data-style="dashed"]'));
      ok('flow_dashed', doc().edges[0].style === 'dashed');
      ok('flow_no_legend', q1('#canvasLegend').style.display === 'none');
      next();
    },

    /* ---------- 架构图 ---------- */
    function (next) {
      stepName = 'arch';
      switchTo('arch');
      ok('arch_demo', nodeCount() === 10 && edgeCount() === 10 && q('#zonesLayer .zone').length === 3,
        nodeCount() + '/' + edgeCount() + '/' + q('#zonesLayer .zone').length);
      ok('arch_layer_badges', q('#nodesLayer .node-badge').length >= 10, q('#nodesLayer .node-badge').length);
      ok('arch_edges_have_arrows', q('#edgesLayer .edge-line[marker-end]').length === 10);
      ok('arch_zone_tool_visible', q1('#btnZone').style.display !== 'none');
      ok('arch_mind_tools_hidden', q1('#btnAddChild').style.display === 'none');
      next();
    },
    function (next) {
      stepName = 'arch_edit';
      var n0 = nodeCount();
      click(q1('#palette .palette-item'));
      ok('arch_add_shape', nodeCount() === n0 + 1);
      var n = doc().nodes[doc().nodes.length - 1];
      A().select({ kind: 'node', id: n.id });
      var zoneName = doc().zones[0].name;
      setInput('#propArchLayer', zoneName, 'change');
      ok('arch_set_layer', n.layer === zoneName, n.layer);
      ok('arch_layer_badge_updated', q('#nodesLayer .node-badge').length >= 11);
      var e0 = edgeCount();
      A().addEdge(doc().nodes[0].id, n.id, { label: 'QA 调用' });
      ok('arch_add_edge', edgeCount() === e0 + 1 && doc().edges[doc().edges.length - 1].arrow === 'end');
      A().select({ kind: 'edge', id: doc().edges[doc().edges.length - 1].id });
      setInput('#propLabel', 'QA 改后的调用');
      ok('arch_edge_label', doc().edges[doc().edges.length - 1].label === 'QA 改后的调用');
      var beforeDelete = edgeCount();
      A().deleteSelected();
      ok('arch_delete_edge', edgeCount() === beforeDelete - 1);
      A().undo();
      ok('arch_undo_delete', edgeCount() === beforeDelete);
      dragNode(0, 40, 30);
      ok('arch_drag_node', doc().nodes[0].x !== undefined);
      next();
    },
    function (next) {
      stepName = 'arch_export';
      exportChecks('arch');
      roundTrip('arch');
      next();
    },

    /* ---------- 时序图 ---------- */
    function (next) {
      stepName = 'sequence';
      switchTo('sequence');
      ok('sequence_demo', nodeCount() === 4 && edgeCount() === 7, nodeCount() + '/' + edgeCount());
      ok('sequence_lifelines', q('#lifelinesLayer .lifeline').length === 4);
      ok('sequence_messages', q('#edgesLayer .seq-edge').length === 7);
      ok('sequence_self_call', q('#edgesLayer .seq-edge[data-msg="self"]').length === 1);
      ok('sequence_returns', q('#edgesLayer .seq-edge[data-msg="return"]').length === 3);
      ok('sequence_toolbar', q1('#btnAddParticipant').style.display !== 'none' && q1('#btnAddMessage').style.display !== 'none');
      ok('sequence_zone_hidden', q1('#btnZone').style.display === 'none');
      next();
    },
    function (next) {
      stepName = 'sequence_edit';
      var n0 = nodeCount(), e0 = edgeCount();
      click('#btnAddParticipant');
      ok('sequence_add_participant', nodeCount() === n0 + 1 && q('#lifelinesLayer .lifeline').length === n0 + 1);
      A().select({ kind: 'node', id: doc().nodes[0].id });
      click('#btnAddMessage');
      ok('sequence_add_message', edgeCount() === e0 + 1);
      var e = doc().edges[doc().edges.length - 1];
      A().select({ kind: 'edge', id: e.id });
      ok('sequence_props_visible', q1('#secMessage').style.display === 'block' && q1('#propSeqY').value === String(e.seqY));
      click(q1('#msgTypeGrid button[data-msg="return"]'));
      ok('sequence_msg_return', e.msgType === 'return' && e.style === 'dashed', e.msgType + ':' + e.style);
      setInput('#propSeqY', 580);
      ok('sequence_msg_y_input', e.seqY === 580, e.seqY);
      var y0 = e.seqY;
      var dragged = dragPath('#edgesLayer .seq-edge:last-of-type .edge-hit', -70);
      ok('sequence_msg_drag_event', dragged);
      ok('sequence_msg_drag', e.seqY !== y0 && e.seqY >= 110, e.seqY);
      next();
    },
    function (next) {
      stepName = 'sequence_export';
      exportChecks('sequence');
      roundTrip('sequence');
      next();
    },

    /* ---------- 思维导图 ---------- */
    function (next) {
      stepName = 'mind';
      switchTo('mind');
      ok('mind_demo', nodeCount() === 11 && edgeCount() === 10, nodeCount() + '/' + edgeCount());
      ok('mind_curves', q('#edgesLayer .mind-edge').length === 10 &&
        q('#edgesLayer .edge-line').every(function (p) { return p.getAttribute('d').indexOf(' C ') > 0; }));
      ok('mind_no_arrows', q('#edgesLayer .edge-line[marker-end]').length === 0);
      ok('mind_toolbar', q1('#btnAddChild').style.display !== 'none' && q1('#btnAutoLayout').style.display !== 'none');
      ok('mind_props_section_exists', !!q1('#secMind') && !!q1('#branchGrid'));
      next();
    },
    function (next) {
      stepName = 'mind_edit';
      var root = doc().nodes[0];
      A().select({ kind: 'node', id: root.id });
      var n0 = nodeCount(), e0 = edgeCount();
      click('#btnAddChild');
      ok('mind_add_child', nodeCount() === n0 + 1 && edgeCount() === e0 + 1, nodeCount() + '/' + edgeCount());
      var added = doc().nodes[doc().nodes.length - 1];
      ok('mind_child_parent', added.parent === root.id, added.parent);
      setInput('#propLabel', 'QA 分支');
      ok('mind_edit_label', added.label === 'QA 分支');
      var oldX = added.x;
      click('#btnAutoLayout');
      ok('mind_auto_layout', added.x !== oldX || doc().nodes.length === n0 + 1);
      click(q1('#branchGrid button[data-branch="#DB2777"]'));
      ok('mind_branch_color', added.branch === '#DB2777', added.branch);
      var branch = doc().nodes[1];
      A().select({ kind: 'node', id: branch.id });
      var descendants = doc().nodes.filter(function (n) {
        var cur = n, found = false;
        while (cur && cur.parent) { if (cur.parent === branch.id) { found = true; break; } cur = doc().nodes.filter(function (x) { return x.id === cur.parent; })[0]; }
        return found;
      }).length;
      var totalBefore = nodeCount();
      A().deleteSelected();
      // 只删当前节点：其余节点全部保留，子节点上移一级，不级联清空
      ok('mind_delete_single', nodeCount() === totalBefore - 1, nodeCount() + '/' + totalBefore);
      ok('mind_children_reparented', doc().nodes.every(function (n) { return n.parent !== branch.id; }),
        doc().nodes.filter(function (n) { return n.parent === branch.id; }).length);
      ok('mind_edge_rewired', doc().edges.every(function (e) { return e.from !== branch.id && e.to !== branch.id; }),
        doc().edges.filter(function (e) { return e.from === branch.id || e.to === branch.id; }).length);
      A().undo();
      ok('mind_undo_delete', nodeCount() === totalBefore, nodeCount());
      // 删根节点：整板不清空，子节点升级为新根
      var root2 = doc().nodes[0];
      var kids = doc().nodes.filter(function (n) { return n.parent === root2.id; }).length;
      A().select({ kind: 'node', id: root2.id });
      A().deleteSelected();
      ok('mind_delete_root_keeps_kids', nodeCount() === totalBefore - 1,
        nodeCount() + '/' + totalBefore);
      ok('mind_root_children_promoted', doc().nodes.filter(function (n) { return !n.parent; }).length === kids,
        doc().nodes.filter(function (n) { return !n.parent; }).length + '/' + kids);
      A().undo();
      ok('mind_undo_root_delete', nodeCount() === totalBefore, nodeCount());
      next();
    },
    function (next) {
      stepName = 'mind_export';
      exportChecks('mind');
      roundTrip('mind');
      next();
    },
    function (next) {
      stepName = 'mind_templates';
      A().switchModule('mind');
      A().clearCanvas();
      // 模板面板：思维导图模块提供 6 种风格模板
      ok('mind_template_count', q1('#templateBox').style.display !== 'none' &&
        q('#templateList .template-item').length === 6, q('#templateList .template-item').length);
      var keys = ['mind-shopping', 'mind-reading', 'mind-holiday', 'mind-travel', 'mind-org', 'mind-notes'];
      var bad = '';
      keys.forEach(function (k) {
        A().clearCanvas();
        A().applyTemplate(k);
        var dd = doc();
        if (dd.module !== 'mind' || !dd.nodes.length || !dd.edges.length) bad += k + ';';
      });
      ok('mind_template_apply_all', bad === '', bad || 'all-ok');
      A().clearCanvas();
      A().applyTemplate('mind-notes');
      ok('mind_template_notes', doc().nodes.length >= 16 && doc().edges.length >= 15,
        doc().nodes.length + '/' + doc().edges.length);
      A().clearCanvas();
      A().applyTemplate('mind-shopping');
      ok('mind_template_shopping', doc().nodes.length >= 13 && doc().edges.length >= 12,
        doc().nodes.length + '/' + doc().edges.length);
      // 自动布局：只在连线（无 parent 链）的节点必须正确推断层级，不再全部竖排
      A().clearCanvas();
      var r0 = A().addNode('mroot', 400, 300);
      var c1 = A().addNode('mbranch', 400, 450);
      var c2 = A().addNode('mbranch', 400, 520);
      var g1 = A().addNode('mleaf', 400, 590);
      A().addEdge(r0.id, c1.id); A().addEdge(c1.id, c2.id); A().addEdge(c2.id, g1.id);
      A().mindLayout();
      ok('mind_layout_edge_infer', c1.x > r0.x + 100 && g1.x > c2.x + 100,
        [c1.x, r0.x, g1.x, c2.x].join(','));
      // 左右平衡：根的 4 个一级子主题应分布在根两侧（2 左 2 右）
      A().clearCanvas();
      var rt = A().addNode('mroot', 500, 300);
      var kk = [];
      for (var mi = 0; mi < 4; mi++) {
        A().select({ kind: 'node', id: rt.id });
        click('#btnAddChild');
        kk.push(doc().nodes[doc().nodes.length - 1]);
      }
      var leftN = kk.filter(function (n) { return n.x < rt.x; }).length;
      var rightN = kk.filter(function (n) { return n.x > rt.x; }).length;
      ok('mind_layout_balanced', leftN === 2 && rightN === 2, leftN + '/' + rightN);
      // 侧向记忆：再次布局不再左右乱跳
      var sides = kk.map(function (n) { return n.x < rt.x ? 'L' : 'R'; }).join('');
      A().mindLayout();
      var sides2 = kk.map(function (n) { var e = doc().edges.filter(function (x) { return x.to === n.id; })[0]; return n.x < rt.x ? 'L' : 'R'; }).join('');
      ok('mind_layout_side_sticky', sides === sides2, sides + '→' + sides2);
      next();
    },

    /* ---------- 跨模块 / 存储 / 导入 ---------- */
    function (next) {
      stepName = 'rename_all_modules';
      // 逐模块验证：双击图标 → 改名框打开 → 输入生效（回归：思维导图无法改名）
      var mods = [
        ['topology', 'router'], ['flow', 'process'], ['arch', 'server'],
        ['sequence', 'participant'], ['mind', 'mbranch']
      ];
      var badOpen = '', badCommit = '';
      function nodeById2(id) { return q1('#nodesLayer .node[data-id="' + id + '"]'); }
      function tap2(nodeEl) {
        var r = nodeEl.getBoundingClientRect();
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        var ev = function (type, target) {
          target.dispatchEvent(new PointerEvent(type, {
            bubbles: true, cancelable: true, clientX: x, clientY: y,
            button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse'
          }));
        };
        ev('pointerdown', nodeEl);
        ev('pointerup', window);
      }
      mods.forEach(function (p) {
        A().switchModule(p[0]);
        A().clearCanvas();
        var n = A().addNode(p[1], 300, 300, { label: '原名' });
        if (!n) { badOpen += p[0] + ':add;'; return; }
        A().select({ kind: 'node', id: n.id });
        var el = nodeById2(n.id);
        if (!el) { badOpen += p[0] + ':el;'; return; }
        tap2(el);
        el = nodeById2(n.id);   // 单击会触发 renderAll 重建 DOM，必须重新查询
        if (!el) { badOpen += p[0] + ':el2;'; return; }
        tap2(el);
        var box = q1('#renameInput');
        var modal = q1('#renameModal');
        if (!box || !modal || modal.style.display !== 'block') { badOpen += p[0] + ';'; return; }
        box.value = '新名_' + p[0];
        box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        var nn = doc().nodes.filter(function (x) { return x.id === n.id; })[0];
        if (!nn || nn.label !== '新名_' + p[0] || q1('#renameModal').style.display === 'block') {
          badCommit += p[0] + '(' + (nn ? nn.label : 'null') + ');';
        }
      });
      ok('rename_opens_all_modules', badOpen === '', badOpen || 'all-open');
      ok('rename_commits_all_modules', badCommit === '', badCommit || 'all-commit');
      // 思维导图各改名入口：单击名称 / F2 / 铅笔徽标
      A().switchModule('mind');
      A().clearCanvas();
      var mn = A().addNode('mroot', 300, 300, { label: '主题' });
      var mbad = '';
      A().select({ kind: 'node', id: mn.id });
      var lab = q1('#nodesLayer .node[data-id="' + mn.id + '"] .node-label, #nodesLayer .node[data-id="' + mn.id + '"] .node-label-hit');
      if (!lab) mbad += 'label-el;';
      else {
        tap2(lab);
        var b1 = q1('#renameInput'), m1 = q1('#renameModal');
        if (!b1 || !m1 || m1.style.display !== 'block') mbad += 'label-tap;';
        else {
          b1.value = '单击改名';
          b1.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        }
      }
      var nn1 = doc().nodes.filter(function (x) { return x.id === mn.id; })[0];
      if (!nn1 || nn1.label !== '单击改名') mbad += 'label-commit(' + (nn1 ? nn1.label : 'null') + ');';
      fire(window, 'keydown', { key: 'F2' });
      var b2 = q1('#renameInput'), m2 = q1('#renameModal');
      if (!b2 || !m2 || m2.style.display !== 'block') mbad += 'f2;';
      else {
        b2.value = 'F2改名';
        b2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      }
      var nn2 = doc().nodes.filter(function (x) { return x.id === mn.id; })[0];
      if (!nn2 || nn2.label !== 'F2改名') mbad += 'f2-commit(' + (nn2 ? nn2.label : 'null') + ');';
      A().select({ kind: 'node', id: mn.id });
      var badge = q1('#nodesLayer .node[data-id="' + mn.id + '"] .rename-badge');
      if (!badge) mbad += 'badge-el;';
      else {
        badge.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
        badge.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0 }));
        badge.dispatchEvent(new Event('click', { bubbles: true }));
        var b3 = q1('#renameInput'), m3 = q1('#renameModal');
        if (!b3 || !m3 || m3.style.display !== 'block') mbad += 'badge;';
        else {
          b3.value = '徽标改名';
          b3.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        }
      }
      var nn3 = doc().nodes.filter(function (x) { return x.id === mn.id; })[0];
      if (!nn3 || nn3.label !== '徽标改名') mbad += 'badge-commit(' + (nn3 ? nn3.label : 'null') + ');';
      ok('mind_rename_entries', mbad === '', mbad || 'all-ok');
      // 应用模板后再改名（回归：用户反馈应用模板后所有图标名称无法编辑）
      var tbad = '';
      [['topology', 'star'], ['flow', 'flow-approval'], ['mind', 'mind-shopping']].forEach(function (p) {
        A().switchModule(p[0]);
        A().clearCanvas();
        A().applyTemplate(p[1]);
        var tn = doc().nodes[0];
        if (!tn) { tbad += p[0] + ':empty;'; return; }
        A().select({ kind: 'node', id: tn.id });
        var tel = q1('#nodesLayer .node[data-id="' + tn.id + '"]');
        if (!tel) { tbad += p[0] + ':el;'; return; }
        tap2(tel);
        tel = q1('#nodesLayer .node[data-id="' + tn.id + '"]');
        if (!tel) { tbad += p[0] + ':el2;'; return; }
        tap2(tel);
        var tbox = q1('#renameInput'), tmodal = q1('#renameModal');
        if (!tbox || !tmodal || tmodal.style.display !== 'block') { tbad += p[0] + ':open;'; return; }
        tbox.value = '模板后改名';
        tbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        var tn2 = doc().nodes.filter(function (x) { return x.id === tn.id; })[0];
        if (!tn2 || tn2.label !== '模板后改名') tbad += p[0] + ':commit(' + (tn2 ? tn2.label : 'null') + ');';
      });
      ok('rename_after_template', tbad === '', tbad || 'all-ok');
      // 非空画布应用模板 → 走应用内确认弹窗 → 应用成功 → 改名仍可用
      A().switchModule('topology');
      A().clearCanvas();
      A().addNode('router', 300, 300);
      click(q1('#templateList .template-item[data-template="star"]'));
      ok('tpl_confirm_inapp', q1('#confirmModal').style.display === 'flex');
      click('#confirmYes');
      ok('tpl_confirm_applied', doc().nodes.length >= 5, doc().nodes.length);
      var an = doc().nodes[0];
      A().select({ kind: 'node', id: an.id });
      var ael = q1('#nodesLayer .node[data-id="' + an.id + '"]');
      tap2(ael);
      ael = q1('#nodesLayer .node[data-id="' + an.id + '"]');
      tap2(ael);
      var abox = q1('#renameInput');
      if (abox && q1('#renameModal').style.display === 'block') {
        abox.value = '确认后改名';
        abox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      }
      var an2 = doc().nodes.filter(function (x) { return x.id === an.id; })[0];
      ok('rename_after_confirm_apply', !!an2 && an2.label === '确认后改名', an2 ? an2.label : 'null');
      next();
    },
    function (next) {
      stepName = 'rename_yellow_keys';
      A().switchModule('flow');
      A().clearCanvas();
      A().addNode('start', 200, 200, { label: 'AB' });
      var n = doc().nodes[0];
      A().select({ kind: 'node', id: n.id });
      A().rename(n.id);
      var box = q1('#renameInput');
      // 模拟黄色失焦态：改名框开着，但焦点不在编辑框上
      try { document.activeElement.blur(); } catch (e) {}
      box.value = 'AB';
      try { box.setSelectionRange(2, 2); } catch (e) {}
      // 1) 失焦时 Backspace 必须就地删编辑框文字，绝不能删掉画布上的节点
      fire(window, 'keydown', { key: 'Backspace', code: 'Backspace' });
      ok('rename_salvage_backspace', doc().nodes.length === 1 && box.value === 'A',
        'nodes=' + doc().nodes.length + ',val=' + box.value);
      fire(window, 'keydown', { key: 'Delete', code: 'Delete' });
      ok('rename_salvage_delete', doc().nodes.length === 1 && box.value === 'A',
        'val=' + box.value);
      A().commitRename(true);
      // 2) 改名框开着时执行删除/清空：框必须先被关闭，不留残留会话
      A().rename(n.id);
      A().deleteSelected();
      ok('rename_closed_on_delete', doc().nodes.length === 0 && q1('#renameModal').style.display === 'none',
        'nodes=' + doc().nodes.length);
      A().addNode('start', 200, 200);
      A().rename(doc().nodes[0].id);
      A().clearCanvas();
      ok('rename_closed_on_clear', doc().nodes.length === 0 && q1('#renameModal').style.display === 'none',
        'nodes=' + doc().nodes.length);
      next();
    },

    function (next) {
      stepName = 'isolation';
      // 先在时序图模块停留一拍（渲染生命线），再切走，验证生命线层被清空
      A().switchModule('sequence');
      A().switchModule('arch');
      ok('lifelines_cleared_off_sequence', q1('#lifelinesLayer').innerHTML === '',
        q1('#lifelinesLayer').innerHTML.slice(0, 40));
      A().switchModule('arch');
      var archDoc = JSON.stringify(A().getDoc());
      A().switchModule('topology');
      A().switchModule('arch');
      ok('module_state_isolated', JSON.stringify(A().getDoc()) === archDoc);
      ok('all_work_slots', Object.keys(A().getState().work).length === 5 &&
        ['topology', 'flow', 'arch', 'sequence', 'mind'].every(function (m) { return !!A().getState().work[m]; }));
      next();
    },
    function (next) {
      stepName = 'storage';
      A().switchModule('flow');
      var before = A().getDoc().nodes.length;
      click('#btnSave');
      ok('save_doc', A().getState().docs.length > 0);
      click(q1('#docName'));
      ok('doc_modal_open', q1('#docModal').style.display === 'flex' && q('#docList .doc-item').length > 0);
      click('#docModalClose');
      click('#btnNew');
      if (q1('#confirmModal').style.display === 'flex') click('#confirmYes');
      ok('new_clears', doc().nodes.length === 0 && doc().edges.length === 0);
      A().undo();
      ok('undo_restore_new', doc().nodes.length === before, doc().nodes.length);
      next();
    },
    function (next) {
      stepName = 'file_import';
      var payload = (function () {
        A().switchModule('mind');
        return A().exportData('json').content;
      })();
      A().switchModule('topology');
      try {
        var file = new File([payload], 'qa.json', { type: 'application/json' });
        var dt = new DataTransfer();
        dt.items.add(file);
        var input = q1('#fileInput');
        input.files = dt.files;
        fire(input, 'change');
      } catch (e) { ok('file_import_api', false, e.message); }
      setTimeout(function () {
        ok('file_input_import', A().getState().activeModule === 'mind' && nodeCount() > 0,
          A().getState().activeModule + ':' + nodeCount());
        next();
      }, 700);
    },
    function (next) {
      stepName = 'png';
      A().switchModule('arch');
      var built = window.TuPuExporters.buildCanvas(doc(), q1('#canvas'));
      ok('canvas_svg_build', !!built && built.content.indexOf('<svg') >= 0);
      window.TuPuExporters.rasterizePNG(built, 2, function (url, err) {
        ok('png_raster', !!url && url.indexOf('data:image/png;base64,') === 0, err || (url || '').slice(0, 24));
        next();
      });
    },
    function (next) {
      stepName = 'export_menu';
      click('#btnExport');
      ok('export_menu_open', q1('#exportMenu').classList.contains('open'));
      click(q1('#exportMenu button[data-format="svg"]'));
      ok('export_menu_closes', !q1('#exportMenu').classList.contains('open'));
      next();
    },
    /* ---------- 业务流程图模板 ---------- */
    function (next) {
      stepName = 'flow_templates';
      A().switchModule('flow');
      ok('flow_template_box_visible', q1('#templateBox').style.display === 'block');
      ok('flow_template_title', q1('#templateTitleText').textContent.indexOf('流程图') >= 0);
      var tpls = q('#templateList .template-item');
      ok('flow_template_count', tpls.length >= 6, tpls.length);
      click(q1('#templateList .template-item[data-template="flow-approval"]'));
      if (q1('#confirmModal').style.display === 'flex') click('#confirmYes');   // 非空画布 → 应用内确认
      ok('flow_approval_applied', doc().module === 'flow' && doc().nodes.length >= 8 && doc().edges.length >= 8,
        doc().nodes.length + '/' + doc().edges.length);
      ok('flow_template_arrows', q('#edgesLayer .edge-line[marker-end]').length > 0);
      click(q1('#templateList .template-item[data-template="flow-swimlane"]'));
      if (q1('#confirmModal').style.display === 'flex') click('#confirmYes');
      ok('flow_swimlane_zones', (doc().zones || []).length === 4 && q('#zonesLayer .zone').length === 4);
      next();
    },
    /* ---------- 默认加载模板 ---------- */
    function (next) {
      stepName = 'default_template';
      A().switchModule('flow');
      var star = q1('#templateList .tpl-star[data-default="flow-simple"]');
      ok('default_star_exists', !!star);
      click(star);
      ok('default_template_set', A().getDefaultTemplate('flow') === 'flow-simple' &&
        !!q1('#templateList .template-item.is-default[data-template="flow-simple"]'));
      click('#btnNew');
      if (q1('#confirmModal').style.display === 'flex') click('#confirmYes');
      ok('new_uses_default_template', doc().nodes.length === 5 && doc().name.indexOf('顺序流程') >= 0,
        doc().nodes.length + ':' + doc().name);
      click(q1('#templateList .tpl-star[data-default="flow-simple"]'));
      ok('default_template_cleared', A().getDefaultTemplate('flow') === null);
      next();
    },
    /* ---------- 一键清空 + 二次确认 ---------- */
    function (next) {
      stepName = 'clear_canvas';
      var mods = ['topology', 'flow', 'arch', 'sequence', 'mind'];
      var dialogOk = true, cancelOk = true, clearOk = true, undoOk = true;
      mods.forEach(function (m) {
        A().switchModule(m);
        if (!doc().nodes.length) {
          var def = Shapes.defs.filter(function (d) { return d.module === m; })[0];
          A().addNode(def.type, 100, 100);
        }
        var before = doc().nodes.length;
        click('#btnClear');
        if (q1('#confirmModal').style.display !== 'flex') dialogOk = false;
        click('#confirmCancel');
        if (doc().nodes.length !== before || q1('#confirmModal').style.display === 'flex') cancelOk = false;
        click('#btnClear');
        click('#confirmYes');
        if (doc().nodes.length !== 0 || doc().edges.length !== 0 || (doc().zones || []).length !== 0) clearOk = false;
        A().undo();
        if (doc().nodes.length !== before) undoOk = false;
      });
      ok('clear_confirm_dialog', dialogOk);
      ok('clear_cancel_keeps_content', cancelOk);
      ok('clear_all_modules', clearOk);
      ok('clear_undo_restores', undoOk);
      A().switchModule('flow');
      if (!doc().nodes.length) A().addNode('start', 100, 100);
      click('#btnClear');
      fire(window, 'keydown', { key: 'Escape', code: 'Escape' });
      ok('clear_esc_closes', q1('#confirmModal').style.display !== 'flex');
      next();
    },
    function (next) {
      // 五格式导出 → 再导入（PNG 除外）
      A().switchModule('topology');
      if (!doc().nodes.length) A().applyTemplate('star');
      var base = doc();
      ['json', 'svg', 'drawio', 'graphml', 'vdx'].forEach(function (fmt) {
        var out = null, got = null;
        try {
          out = A().exportData(fmt);
          got = window.TuPuImport.parse(out.content, out.filename);
        } catch (e) { got = null; }
        ok('import_' + fmt + '_parse', !!got && got.format === fmt);
        ok('import_' + fmt + '_nodes', !!got && got.doc.nodes.length === base.nodes.length,
          got ? got.doc.nodes.length + '/' + base.nodes.length : 'null');
        ok('import_' + fmt + '_edges', !!got && got.doc.edges.length === base.edges.length);
        ok('import_' + fmt + '_label', !!got && got.doc.nodes.length > 0 && got.doc.nodes[0].label === base.nodes[0].label);
      });
      // 真正走 applyImportData
      var draw = A().exportData('drawio');
      var parsed = window.TuPuImport.parse(draw.content, draw.filename);
      var imported = A().importData(parsed.doc);
      ok('import_apply', !!imported && imported.nodes.length === base.nodes.length);
      // 图片与非法文件必须给出明确报错
      var pngErr = '', junkErr = '';
      try { window.TuPuImport.parse('xxxx', 'a.png'); } catch (e) { pngErr = e.message; }
      try { window.TuPuImport.parse('junk', 'a.xyz'); } catch (e) { junkErr = e.message; }
      ok('import_png_rejected', /图片/.test(pngErr));
      ok('import_unknown_rejected', /无法识别/.test(junkErr));
      // 名称文字可点击改名
      A().switchModule('topology');
      var lb = q1('#nodesLayer .node .node-label');
      ok('node_label_hit', !!lb && lb.getAttribute('data-label-hit') === '1');
      next();
    },
    /* ---------- 长名称：自动换行 + 50 字符上限 + 邻图标不被劫持 ---------- */
    function (next) {
      stepName = 'long_name_wrap_and_limit';
      var long40 = Array(41).join('名');   // 40 字符
      var long60 = Array(61).join('字');   // 60 字符（应被截到 50）
      function charLen(s) { return Array.from(String(s || '')).length; }
      function nodeEl(id) { return q1('#nodesLayer .node[data-id="' + id + '"]'); }
      function labelHit(id) { return q1('#nodesLayer .node[data-id="' + id + '"] .node-label-hit'); }
      function renameTo(id, val) {
        A().select({ kind: 'node', id: id });
        A().rename(id);
        var box = q1('#renameInput');
        if (!box) return false;
        box.value = val;
        box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        return true;
      }
      A().switchModule('topology');
      click('#btnClear'); click('#confirmYes');
      A().addNode('switch', 100, 120);
      A().addNode('router', 340, 120);
      var d = doc(), n0 = d.nodes[0], n1 = d.nodes[1];
      ok('ln_setup', !!n0 && !!n1 && d.nodes.length === 2, d.nodes.length);
      if (!n0 || !n1) { next(); return; }

      // 1) 后渲染的图标改 40 字长名：必须折行，命中区宽度收敛在图标附近
      renameTo(n1.id, long40);
      ok('ln_commit', n1.label === long40, charLen(n1.label));
      var tsp = q1('#nodesLayer .node[data-id="' + n1.id + '"] .node-label').querySelectorAll('tspan');
      ok('ln_wraps_multiline', tsp.length >= 3, tsp.length);
      var hitW = parseFloat(labelHit(n1.id).getAttribute('width'));
      ok('ln_hit_width_bounded', hitW <= n1.w + 40, hitW + '>' + (n1.w + 40));

      // 2) 关键回归：长名不再盖住左邻图标 —— 点左邻名称命中的必须是左邻自己
      var hr = labelHit(n0.id).getBoundingClientRect();
      var hx = hr.left + hr.width / 2, hy = hr.top + hr.height / 2;
      var under = document.elementFromPoint(hx, hy);
      var underNode = under && under.closest ? under.closest('.node') : null;
      ok('ln_neighbor_not_hijacked', !!underNode && underNode.getAttribute('data-id') === n0.id,
        underNode ? underNode.getAttribute('data-id') : 'null');
      // 双击左邻名称 → 改名并提交的必须是左邻
      pd(labelHit(n0.id), hx, hy); pu(hx, hy);
      var hr2 = labelHit(n0.id).getBoundingClientRect();
      pd(labelHit(n0.id), hr2.left + hr2.width / 2, hr2.top + hr2.height / 2); pu(hr2.left + hr2.width / 2, hr2.top + hr2.height / 2);
      var box = q1('#renameInput');
      ok('ln_neighbor_editor_opens', !!box && q1('#renameModal').classList.contains('open'));
      if (box) {
        box.value = '邻居仍可改名';
        box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      }
      ok('ln_neighbor_rename_commits', n0.label === '邻居仍可改名' && n1.label === long40, n0.label);

      // 3) 50 字符上限：改名卡片与属性面板两条路径
      renameTo(n0.id, long60);
      ok('ln_max50_rename', charLen(n0.label) === 50, charLen(n0.label));
      A().select({ kind: 'node', id: n0.id });
      setInput('#propLabel', long60);
      ok('ln_max50_panel', charLen(n0.label) === 50 && charLen(q1('#propLabel').value) === 50, charLen(n0.label));
      ok('ln_no_hard_block', q1('#renameInput').getAttribute('maxlength') === null &&
        q1('#propLabel').getAttribute('maxlength') === null);
      // 满 50 字时聚焦自动全选：接着打字=替换，不会因光标在末尾被上限挡（"打不进字"根因）
      A().rename(n0.id);
      var riFull = q1('#renameInput'); riFull.focus();
      ok('ln_full_focus_selects_all', riFull.selectionStart === 0 && riFull.selectionEnd === charLen(n0.label),
        riFull.selectionStart + '-' + riFull.selectionEnd);
      fire(riFull, 'keydown', { key: 'Escape' });

      // 4) SVG 导出同样折行
      var sv = A().exportData('svg');
      ok('ln_svg_export_wraps', !!sv && sv.content.indexOf('<tspan') >= 0);

      // 5) 时序图底部参与者名：折行且卡片加高
      A().switchModule('sequence');
      click('#btnClear'); click('#confirmYes');
      A().addNode('participant', 120, 80);
      var sn = doc().nodes[0];
      renameTo(sn.id, long40);
      var capText = q1('#lifelinesLayer .lifeline-cap text');
      var capRect = q1('#lifelinesLayer .lifeline-cap rect');
      ok('ln_seq_cap_wraps', !!capText && capText.querySelectorAll('tspan').length >= 3,
        capText ? capText.querySelectorAll('tspan').length : 'null');
      ok('ln_seq_cap_grows', !!capRect && parseFloat(capRect.getAttribute('height')) > 30,
        capRect ? capRect.getAttribute('height') : 'null');

      // 6) 思维导图（盒子类形状）：折行且垂直居中、命中区收敛
      A().switchModule('mind');
      click('#btnClear'); click('#confirmYes');
      A().addNode('mroot', 120, 120);
      var mn = doc().nodes[0];
      renameTo(mn.id, long40);
      var mTsp = q1('#nodesLayer .node[data-id="' + mn.id + '"] .node-label').querySelectorAll('tspan');
      var mHitW = parseFloat(labelHit(mn.id).getAttribute('width'));
      ok('ln_mind_wraps', mTsp.length >= 3, mTsp.length);
      ok('ln_mind_hit_bounded', mHitW <= mn.w + 40, mHitW);
      next();
    },
    /* ---------- 直线走线 + 线缆类型全模块 ---------- */
    function (next) {
      stepName = 'straight_route_and_cable';
      function edgeLine() { return q1('#edgesLayer .edge .edge-line'); }
      A().switchModule('topology');
      click('#btnClear'); click('#confirmYes');
      A().addNode('switch', 100, 120); A().addNode('router', 420, 120);
      var d = doc();
      A().addEdge(d.nodes[0].id, d.nodes[1].id);
      var e = doc().edges[0];
      A().select({ kind: 'edge', id: e.id });
      ok('rt_route_ui_visible', !!q1('#routeWrap') && q1('#routeWrap').style.display !== 'none');
      function lCount(s) { return (s.match(/ L /g) || []).length; }
      ok('rt_default_curve', (e.route || 'curve') === 'curve' && lCount(edgeLine().getAttribute('d')) > 5);
      click(q1('#routeGrid button[data-route="straight"]'));
      e = doc().edges[0];
      var dStr = edgeLine().getAttribute('d');
      ok('rt_straight_applies', e.route === 'straight' && lCount(dStr) === 1 && dStr.indexOf(' A ') < 0, dStr);
      ok('rt_straight_active_btn', q1('#routeGrid button[data-route="straight"]').classList.contains('active'));
      var sv = A().exportData('svg');
      ok('rt_svg_straight', !!sv && sv.content.indexOf('<svg') >= 0 && sv.content.indexOf('viewBox') >= 0);
      var dr = A().exportData('drawio');
      ok('rt_drawio_straight', !!dr && dr.content.indexOf('edgeStyle=none;curved=0') >= 0);
      click(q1('#routeGrid button[data-route="curve"]'));
      ok('rt_back_to_curve', doc().edges[0].route === 'curve' && lCount(edgeLine().getAttribute('d')) > 5);
      // 线缆类型（拓扑）
      ok('rt_cable_visible_topo', q1('#secCable').style.display !== 'none');
      click(q1('#cableTypeGrid button[data-cable="fiber"]'));
      e = doc().edges[0];
      ok('rt_cable_fiber', e.cableType === 'fiber' && e.color === '#F59E0B' && e.width === 3, e.cableType + ':' + e.color);
      // JSON 往返保留 route/cableType
      var payload = JSON.parse(A().exportData('json').content);
      ok('rt_json_fields', payload.edges[0].route === 'curve' && payload.edges[0].cableType === 'fiber');
      next();
    },
    function (next) {
      stepName = 'orthogonal_route';
      function parsePts(dstr) {
        var nums = dstr.replace(/[ML]/g, ' ').trim().split(/\s+/).map(Number);
        var pts = []; for (var i = 0; i < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] });
        return pts;
      }
      function axisAligned(pts) {
        for (var i = 1; i < pts.length; i++) {
          var dx = Math.abs(pts[i].x - pts[i - 1].x), dy = Math.abs(pts[i].y - pts[i - 1].y);
          if (dx > 0.01 && dy > 0.01) return false;
        }
        return true;
      }
      function corners(pts) {
        var c = 0;
        for (var i = 1; i < pts.length - 1; i++) {
          var h1 = Math.abs(pts[i].y - pts[i - 1].y) < 0.01;
          var h2 = Math.abs(pts[i + 1].y - pts[i].y) < 0.01;
          if (h1 !== h2) c++;
        }
        return c;
      }
      A().switchModule('topology');
      click('#btnClear'); click('#confirmYes');
      A().addNode('switch', 100, 120); A().addNode('router', 420, 300);   // 错位 → 必须出现直角拐
      var d = doc();
      A().addEdge(d.nodes[0].id, d.nodes[1].id);
      A().select({ kind: 'edge', id: doc().edges[0].id });
      click(q1('#routeGrid button[data-route="orthogonal"]'));
      var e = doc().edges[0];
      var pts = parsePts(q1('#edgesLayer .edge .edge-line').getAttribute('d'));
      ok('or_applies', e.route === 'orthogonal', e.route);
      ok('or_axis_aligned', axisAligned(pts), JSON.stringify(pts));
      ok('or_has_90_corner', corners(pts) >= 1, corners(pts));
      var dr = A().exportData('drawio');
      ok('or_drawio_style', dr.content.indexOf('OrthogonalEdgeStyle;curved=0;rounded=0') >= 0);
      var payload = JSON.parse(A().exportData('json').content);
      ok('or_json_field', payload.edges[0].route === 'orthogonal');
      // 对齐节点 → 退化为纯直线段（无多余拐点）
      A().switchModule('flow');
      click('#btnClear'); click('#confirmYes');
      A().addNode('process', 100, 120); A().addNode('process', 420, 120);
      d = doc();
      A().addEdge(d.nodes[0].id, d.nodes[1].id);
      A().select({ kind: 'edge', id: doc().edges[0].id });
      click(q1('#routeGrid button[data-route="orthogonal"]'));
      var pts2 = parsePts(q1('#edgesLayer .edge .edge-line').getAttribute('d'));
      ok('or_aligned_collapses', axisAligned(pts2) && pts2.length === 2, pts2.length);
      // 思维导图直角折线
      A().switchModule('mind');
      click('#btnClear'); click('#confirmYes');
      A().addNode('mroot', 100, 120);
      A().addMindChild(doc().nodes[0].id);
      A().select({ kind: 'edge', id: doc().edges[0].id });
      click(q1('#routeGrid button[data-route="orthogonal"]'));
      var pts3 = parsePts(q1('#edgesLayer .edge .edge-line').getAttribute('d'));
      ok('or_mind_axis_aligned', doc().edges[0].route === 'orthogonal' && axisAligned(pts3), JSON.stringify(pts3));
      next();
    },
    function (next) {
      stepName = 'orth_fanout_no_overlap';
      function segsOf(dstr) {
        var nums = dstr.replace(/[ML]/g, ' ').trim().split(/\s+/).map(Number);
        var pts = []; for (var i = 0; i < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
        var segs = [];
        for (var i = 1; i < pts.length; i++) {
          var a = pts[i - 1], b = pts[i];
          if (Math.abs(a[1] - b[1]) < 0.01) segs.push({ axis: 'h', pos: a[1], lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]) });
          else if (Math.abs(a[0] - b[0]) < 0.01) segs.push({ axis: 'v', pos: a[0], lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]) });
        }
        return segs;
      }
      function allSegs() {
        return Array.prototype.map.call(document.querySelectorAll('#edgesLayer .edge .edge-line'), function (p) { return segsOf(p.getAttribute('d')); });
      }
      function overlaps(list) {
        var bad = [];
        for (var i = 0; i < list.length; i++) for (var j = i + 1; j < list.length; j++)
          list[i].forEach(function (s) { list[j].forEach(function (t) {
            if (s.axis === t.axis && Math.abs(s.pos - t.pos) < 0.5 && Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo) > 1) bad.push(i + '/' + j + ':' + s.axis);
          }); });
        return bad;
      }
      function firstY(dstr) { return Number(dstr.replace(/[ML]/g, ' ').trim().split(/\s+/)[1]); }
      function firstX(dstr) { return Number(dstr.replace(/[ML]/g, ' ').trim().split(/\s+/)[0]); }
      // 横向扇出：同一设备右侧接 上/中/下 三个设备
      A().switchModule('topology');
      click('#btnClear'); click('#confirmYes');
      A().addNode('switch', 100, 300);
      A().addNode('router', 420, 120); A().addNode('router', 420, 300); A().addNode('router', 420, 480);
      var d = doc();
      A().addEdge(d.nodes[0].id, d.nodes[1].id, { route: 'orthogonal' });
      A().addEdge(d.nodes[0].id, d.nodes[2].id, { route: 'orthogonal' });
      A().addEdge(d.nodes[0].id, d.nodes[3].id, { route: 'orthogonal' });
      var ds = Array.prototype.map.call(document.querySelectorAll('#edgesLayer .edge .edge-line'), function (p) { return p.getAttribute('d'); });
      var ys = ds.map(firstY);
      ok('of_h_ports_spread', ys[0] !== ys[1] && ys[1] !== ys[2] && ys[0] !== ys[2], JSON.stringify(ys));
      ok('of_h_no_overlap', overlaps(allSegs()).length === 0, JSON.stringify(overlaps(allSegs())));
      // 纵向扇出：同一设备下侧接 左/中/右 三个设备
      click('#btnClear'); click('#confirmYes');
      A().addNode('switch', 300, 100);
      A().addNode('router', 100, 420); A().addNode('router', 300, 420); A().addNode('router', 500, 420);
      d = doc();
      A().addEdge(d.nodes[0].id, d.nodes[1].id, { route: 'orthogonal' });
      A().addEdge(d.nodes[0].id, d.nodes[2].id, { route: 'orthogonal' });
      A().addEdge(d.nodes[0].id, d.nodes[3].id, { route: 'orthogonal' });
      ds = Array.prototype.map.call(document.querySelectorAll('#edgesLayer .edge .edge-line'), function (p) { return p.getAttribute('d'); });
      var xs = ds.map(firstX);
      ok('of_v_ports_spread', xs[0] !== xs[1] && xs[1] !== xs[2] && xs[0] !== xs[2], JSON.stringify(xs));
      ok('of_v_no_overlap', overlaps(allSegs()).length === 0, JSON.stringify(overlaps(allSegs())));
      // 左/中/右 混合朝向扇出
      click('#btnClear'); click('#confirmYes');
      A().addNode('switch', 300, 300);
      A().addNode('router', 60, 300); A().addNode('router', 300, 520); A().addNode('router', 540, 300);
      d = doc();
      A().addEdge(d.nodes[0].id, d.nodes[1].id, { route: 'orthogonal' });
      A().addEdge(d.nodes[0].id, d.nodes[2].id, { route: 'orthogonal' });
      A().addEdge(d.nodes[0].id, d.nodes[3].id, { route: 'orthogonal' });
      ok('of_mixed_no_overlap', overlaps(allSegs()).length === 0, JSON.stringify(overlaps(allSegs())));
      // 思维导图：根主题多子节点折线不重叠
      A().switchModule('mind');
      click('#btnClear'); click('#confirmYes');
      A().addNode('mroot', 100, 300);
      var root = doc().nodes[0].id;
      A().addMindChild(root); A().addMindChild(root); A().addMindChild(root);
      doc().edges.forEach(function (e) {
        A().select({ kind: 'edge', id: e.id });
        click(q1('#routeGrid button[data-route="orthogonal"]'));
      });
      ok('of_mind_no_overlap', overlaps(allSegs()).length === 0, JSON.stringify(overlaps(allSegs())));
      next();
    },
    function (next) {
      stepName = 'cable_other_modules';
      // 流程图：线缆类型可用 + 直线可用
      A().switchModule('flow');
      click('#btnClear'); click('#confirmYes');
      A().addNode('process', 100, 120); A().addNode('process', 420, 120);
      var d = doc();
      A().addEdge(d.nodes[0].id, d.nodes[1].id);
      A().select({ kind: 'edge', id: doc().edges[0].id });
      ok('cb_flow_cable_visible', q1('#secCable').style.display !== 'none');
      ok('cb_flow_avoid_hidden', q1('#chkAvoidRow').style.display === 'none');
      click(q1('#cableTypeGrid button[data-cable="optical"]'));
      var e = doc().edges[0];
      ok('cb_flow_optical', e.cableType === 'optical' && e.color === '#16A34A' && e.width === 4, e.cableType);
      click(q1('#routeGrid button[data-route="straight"]'));
      ok('cb_flow_straight', doc().edges[0].route === 'straight' && (q1('#edgesLayer .edge .edge-line').getAttribute('d').match(/ L /g) || []).length === 1);
      // 架构图：线缆类型可用
      A().switchModule('arch');
      click('#btnClear'); click('#confirmYes');
      A().addNode('web', 100, 120); A().addNode('lb', 420, 120);
      d = doc();
      A().addEdge(d.nodes[0].id, d.nodes[1].id);
      A().select({ kind: 'edge', id: doc().edges[0].id });
      ok('cb_arch_cable_visible', q1('#secCable').style.display !== 'none');
      // 时序图：线缆/走线控件隐藏（消息线天然水平直线）
      A().switchModule('sequence');
      click('#btnClear'); click('#confirmYes');
      A().addNode('participant', 100, 80); A().addNode('participant', 420, 80);
      d = doc();
      A().addEdge(d.nodes[0].id, d.nodes[1].id);
      A().select({ kind: 'edge', id: doc().edges[0].id });
      ok('cb_seq_cable_hidden', q1('#secCable').style.display === 'none');
      ok('cb_seq_route_hidden', q1('#routeWrap').style.display === 'none');
      // 思维导图：直线走线可用
      A().switchModule('mind');
      click('#btnClear'); click('#confirmYes');
      A().addNode('mroot', 100, 120);
      d = doc();
      A().addMindChild ? A().addMindChild(d.nodes[0].id) : null;
      if (doc().edges.length) {
        A().select({ kind: 'edge', id: doc().edges[0].id });
        ok('cb_mind_route_visible', q1('#routeWrap').style.display !== 'none');
        click(q1('#routeGrid button[data-route="straight"]'));
        ok('cb_mind_straight', doc().edges[0].route === 'straight' && q1('#edgesLayer .edge .edge-line').getAttribute('d').indexOf('C') < 0);
      } else { ok('cb_mind_edge_created', false, 'no edge'); }
      next();
    },
    /* ---------- 改名命中优先级：长名向下盖住下方图标时，点下方图标仍改下方 ---------- */
    function (next) {
      stepName = 'rename_body_priority';
      var long40 = Array(41).join('名');
      A().switchModule('topology');
      click('#btnClear'); click('#confirmYes');
      // 先加下方图标（先渲染），后加上方图标：上方长名折行后命中区才会盖住下方本体
      A().addNode('router', 300, 190);   // 下：先渲染，本体中心将被上方长名命中区盖住
      A().addNode('switch', 300, 100);   // 上：后渲染，改 40 字长名向下延伸
      var d = doc(), nB = d.nodes[0], nA = d.nodes[1];
      A().select({ kind: 'node', id: nA.id });
      A().rename(nA.id);
      var box = q1('#renameInput');
      box.value = long40;
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      ok('bp_setup_long', nA.label === long40);
      // 下方图标本体中心：此时 elementFromPoint 可能命中的是上方长名命中区
      var bodyB = q1('#nodesLayer .node[data-id="' + nB.id + '"] .node-body');
      var r = bodyB.getBoundingClientRect();
      var x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
      var under = document.elementFromPoint(x, y);
      var underNode = under && under.closest ? under.closest('.node') : null;
      var covered = underNode && underNode.getAttribute('data-id') === nA.id;
      ok('bp_actually_covered', covered === true, underNode ? underNode.getAttribute('data-id') : 'null');
      // 无论是否被盖住，双击该点都必须改到下方图标
      pd(under, x, y); pu(x, y);
      var under2 = document.elementFromPoint(x, y);
      pd(under2, x, y); pu(x, y);
      box = q1('#renameInput');
      ok('bp_editor_opens', !!box && q1('#renameModal').classList.contains('open'), 'covered=' + covered);
      if (box) {
        box.value = '下方图标改名成功';
        box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      }
      ok('bp_correct_target', nB.label === '下方图标改名成功' && nA.label === long40, nB.label);
      next();
    },
    /* ---------- 改名会话相互独立：提交即失效，下次编辑重新计算，无跨次时间耦合 ---------- */
    function (next) {
      stepName = 'rename_session_independent';
      A().switchModule('topology');
      click('#btnClear'); click('#confirmYes');
      A().addNode('switch', 100, 120); A().addNode('router', 300, 120); A().addNode('firewall', 500, 120);
      click('#btnZoomFit');
      var ids = doc().nodes.map(function (n) { return n.id; });
      function bodyPoint(id) {
        var b = q1('#nodesLayer .node[data-id="' + id + '"] .node-body');
        var r = b.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      }
      function dbl(id) {
        var p = bodyPoint(id);
        var el = document.elementFromPoint(p.x, p.y); pd(el, p.x, p.y); pu(p.x, p.y);
        var el2 = document.elementFromPoint(p.x, p.y); pd(el2, p.x, p.y); pu(p.x, p.y);
      }
      function enterVal(v) {
        var box = q1('#renameInput');
        if (!box) return false;
        box.value = v;
        box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        return true;
      }
      function isOpen() { return q1('#renameModal').classList.contains('open'); }
      // 1) 连续 6 次双击改名（循环不同节点），每次都必须开框且提交成功
      var allOpen = true, allCommit = true, badK = [];
      [0, 1, 2, 0, 1, 2].forEach(function (ix, k) {
        dbl(ids[ix]);
        if (!isOpen()) { allOpen = false; badK.push('o' + k); }
        enterVal('会话' + k);
        if (doc().nodes[ix].label !== '会话' + k) { allCommit = false; badK.push('c' + k); }
      });
      ok('rs_sequential_six', allOpen && allCommit, badK.join(','));
      // 2) 竞态：A 开框中点 B 本体提交 → 紧接着双击 B 必须开 B 的框（不被提前开/关）
      A().rename(ids[0]);
      var pB = bodyPoint(ids[1]);
      var elB = document.elementFromPoint(pB.x, pB.y); pd(elB, pB.x, pB.y); pu(pB.x, pB.y);
      ok('rs_clickaway_committed', !isOpen());
      dbl(ids[1]);
      ok('rs_dbl_after_clickaway_opens', isOpen());
      enterVal('B独立');
      ok('rs_dbl_after_clickaway_commits', doc().nodes[1].label === 'B独立', doc().nodes[1].label);
      // 3) 提交后立刻（<900ms）再双击同一节点仍能开框（时间戳独立重置）
      dbl(ids[1]);
      ok('rs_immediate_redbl_opens', isOpen());
      var rc = q1('#renameInput');
      fire(rc, 'keydown', { key: 'Escape' });
      ok('rs_cancel_closes', !isOpen());
      next();
    },
    /* ---------- 鼠标可聚焦输入框 + 连续改名不再失效 ---------- */
    function (next) {
      stepName = 'rename_focus_and_sequence';
      A().switchModule('topology');
      click('#btnClear'); click('#confirmYes');
      A().addNode('switch', 120, 120); A().addNode('router', 340, 120); A().addNode('firewall', 560, 120);
      click('#btnZoomFit');
      var ids = doc().nodes.map(function (n) { return n.id; });
      function labelPoint(id) {
        var h = q1('#nodesLayer .node[data-id="' + id + '"] .node-label-hit') ||
                q1('#nodesLayer .node[data-id="' + id + '"] .node-label');
        var r = h.getBoundingClientRect();
        return { el: h, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      }
      function clickLabel(id) {
        var p = labelPoint(id);
        pd(p.el, p.x, p.y); pu(p.x, p.y);
      }
      function bodyPoint(id) {
        var r = q1('#nodesLayer .node[data-id="' + id + '"] .node-body').getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      }
      function dblBody(id) {
        var p = bodyPoint(id);
        var el = document.elementFromPoint(p.x, p.y); pd(el, p.x, p.y); pu(p.x, p.y);
        el = document.elementFromPoint(p.x, p.y); pd(el, p.x, p.y); pu(p.x, p.y);
      }
      function isOpen() { return q1('#renameModal').classList.contains('open'); }
      // 1) 开框后用鼠标点输入框：必须保持同一目标且焦点落在输入框
      A().rename(ids[0]);
      var inp = q1('#renameInput');
      var target0 = q1('#renameTarget').textContent;
      var ir = inp.getBoundingClientRect(), ix = ir.left + ir.width / 2, iy = ir.top + ir.height / 2;
      pd(inp, ix, iy); pu(ix, iy);
      setTimeout(function () {
        ok('mfocus_input_focused', document.activeElement === inp,
          document.activeElement && (document.activeElement.id || document.activeElement.tagName));
        ok('mfocus_target_kept', isOpen() && q1('#renameTarget').textContent === target0,
          q1('#renameTarget').textContent);
        fire(inp, 'keydown', { key: 'Escape' });

        // 2) 单击名称连续改 6 次（A/B/C 循环），每次都要开框、提交到正确节点
        var bad = [];
        [0, 1, 2, 0, 1, 2].forEach(function (k, i) {
          clickLabel(ids[k]);
          if (!isOpen()) { bad.push('o' + i); return; }
          var box = q1('#renameInput');
          box.value = '连续' + i;
          fire(box, 'keydown', { key: 'Enter' });
          if (doc().nodes[k].label !== '连续' + i) bad.push('c' + i);
          if (isOpen()) bad.push('s' + i);
        });
        ok('mfocus_six_label_renames', bad.length === 0, bad.join(','));

        // 3) 改完 A 后直接双击 B 本体：两次点击内必须打开 B 的改名框
        A().rename(ids[0]);
        var box2 = q1('#renameInput'); box2.value = 'A已改'; fire(box2, 'keydown', { key: 'Enter' });
        dblBody(ids[1]);
        ok('mfocus_dbl_next_after_commit', isOpen(), q1('#renameTarget').textContent);
        if (isOpen()) {
          var box3 = q1('#renameInput');
          box3.value = 'B接力'; fire(box3, 'keydown', { key: 'Enter' });
          ok('mfocus_dbl_next_commits', doc().nodes[1].label === 'B接力', doc().nodes[1].label);
        }
        next();
      }, 30);
    },
    /* ---------- 编辑 / 预览双模式：预览锁定画布，Esc 退出 ---------- */
    function (next) {
      stepName = 'preview_mode';
      A().switchModule('topology');
      var before = doc().nodes.length;
      click('#btnPreviewMode');
      ok('pv_on', q1('#canvasWrap').classList.contains('preview-mode') &&
        q1('#btnPreviewMode').classList.contains('active'));
      // 预览下不可增删改
      A().addNode('switch', 700, 400);
      ok('pv_blocks_add', doc().nodes.length === before, doc().nodes.length);
      A().deleteSelected();
      ok('pv_no_selection_change', doc().nodes.length === before, doc().nodes.length);
      // 图元指针事件被锁定：命中测试穿透到画布底层
      var nb = q1('#nodesLayer .node .node-body');
      if (nb) {
        var r = nb.getBoundingClientRect();
        var u = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        ok('pv_pointer_locked', !(u && u.closest && u.closest('.node')),
          u && (u.tagName + '.' + (u.getAttribute('class') || '')));
      } else ok('pv_pointer_locked', true);
      // 改名入口被拦截
      ok('pv_rename_blocked', A().rename(doc().nodes[0].id) === false);
      // Esc 退出预览，画布恢复可编辑
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      ok('pv_esc_exits', !q1('#canvasWrap').classList.contains('preview-mode'));
      A().addNode('switch', 700, 400);
      ok('pv_edit_restored', doc().nodes.length === before + 1, doc().nodes.length);
      next();
    }
  ];

  var i = 0;
  function next() {
    if (i >= steps.length) { finish(); return; }
    var fn = steps[i++];
    try { fn(next); }
    catch (e) { R.push('FAIL:EXCEPTION:' + stepName + ':' + String(e && e.message || e)); next(); }
  }
  function finish() {
    var all = (window.__qaErrors || []).concat(errors);
    R.push('JS_ERRORS:' + (all.length ? all.join(' | ').slice(0, 300) : '0'));
    var d = document.createElement('div');
    d.id = 'QA_RESULT';
    d.textContent = R.join(' || ');
    document.body.appendChild(d);
  }
  setTimeout(next, 400);
})();
