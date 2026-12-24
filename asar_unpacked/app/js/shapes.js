/*
 * shapes.js - 图形形状库
 * 拓扑图设备采用「写实插画」方式绘制：金属渐变机身、指示灯、端口、投影等细节，
 * 其余模块保持原有简洁的线框风格。每个形状在局部坐标 (0,0)-(w,h) 内绘制，
 * 由 app.js 通过 <g transform> 定位。
 */
(function (global) {
  'use strict';

  /* =======================================================================
   * 一、通用绘制工具：颜色混合、渐变、基础图元
   * ===================================================================== */

  var seq = 0;
  function gid() { return 'tp' + (++seq).toString(36); }

  function toRgb(hex) {
    var m = /^#([0-9a-fA-F]{6})$/.exec(String(hex || ''));
    if (!m) return { r: 240, g: 244, b: 250 };
    return {
      r: parseInt(m[1].substr(0, 2), 16),
      g: parseInt(m[1].substr(2, 2), 16),
      b: parseInt(m[1].substr(4, 2), 16)
    };
  }
  function hex2(v) { var s = Math.round(v).toString(16); return s.length < 2 ? '0' + s : s; }
  // 颜色混合：t=0 取 a，t=1 取 b
  function mix(a, b, t) {
    if (!/^#([0-9a-fA-F]{6})$/.test(String(b || ''))) b = '#FFFFFF';
    var A = toRgb(a), B = toRgb(b);
    return '#' + hex2(A.r + (B.r - A.r) * t) + hex2(A.g + (B.g - A.g) * t) + hex2(A.b + (B.b - A.b) * t);
  }
  function alpha(hex, a) {
    var c = toRgb(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')';
  }

  // 每次渲染创建一个绘制上下文，收集本次用到的渐变定义
  function newCtx() {
    var ctx = { defs: [], cache: {} };
    ctx.g = function (a, b, dir) {
      var key = a + '|' + b + '|' + (dir || 'v');
      if (ctx.cache[key]) return ctx.cache[key];
      var id = gid();
      var co = dir === 'h' ? 'x1="0" y1="0" x2="1" y2="0"' : 'x1="0" y1="0" x2="0" y2="1"';
      ctx.defs.push('<linearGradient id="' + id + '" ' + co + '>' +
        '<stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient>');
      return (ctx.cache[key] = 'url(#' + id + ')');
    };
    ctx.rg = function (inner, outer) {
      var key = 'r' + inner + outer;
      if (ctx.cache[key]) return ctx.cache[key];
      var id = gid();
      ctx.defs.push('<radialGradient id="' + id + '" cx="0.33" cy="0.26" r="0.86">' +
        '<stop offset="0" stop-color="' + inner + '"/><stop offset="1" stop-color="' + outer + '"/></radialGradient>');
      return (ctx.cache[key] = 'url(#' + id + ')');
    };
    return ctx;
  }

  function rr(x, y, w, h, r, fill, stroke, sw, extra) {
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h +
      '" rx="' + r + '" ry="' + r + '" fill="' + fill + '"' +
      (stroke && stroke !== 'none' ? ' stroke="' + stroke + '" stroke-width="' + (sw == null ? 1 : sw) + '"' : '') +
      (extra ? ' ' + extra : '') + '/>';
  }
  function cir(cx, cy, r, fill, stroke, sw, extra) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill + '"' +
      (stroke && stroke !== 'none' ? ' stroke="' + stroke + '" stroke-width="' + (sw == null ? 1 : sw) + '"' : '') +
      (extra ? ' ' + extra : '') + '/>';
  }
  function ell(cx, cy, rx, ry, fill, stroke, sw, extra) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + fill + '"' +
      (stroke && stroke !== 'none' ? ' stroke="' + stroke + '" stroke-width="' + (sw == null ? 1 : sw) + '"' : '') +
      (extra ? ' ' + extra : '') + '/>';
  }
  function ln(x1, y1, x2, y2, stroke, sw, extra) {
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 +
      '" stroke="' + stroke + '" stroke-width="' + (sw == null ? 1 : sw) + '"' + (extra ? ' ' + extra : '') + '/>';
  }
  function txt(x, y, s, size, fill, anchor, extra) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" fill="' + fill +
      '" font-family="Segoe UI, Arial, sans-serif" text-anchor="' + (anchor || 'middle') + '"' +
      (extra ? ' ' + extra : '') + '>' + s + '</text>';
  }
  function shadow(rx, cy) {
    return '<ellipse cx="0" cy="' + (cy == null ? 27 : cy) + '" rx="' + rx + '" ry="4.2" fill="#0F172A" opacity="0.11"/>' +
      '<ellipse cx="0" cy="' + (cy == null ? 27 : cy) + '" rx="' + (rx * 0.62) + '" ry="2.4" fill="#0F172A" opacity="0.09"/>';
  }
  // 设备指示灯（带高光，模拟真实 LED）
  function led(x, y, color, r) {
    var rr2 = r == null ? 1.15 : r;
    return cir(x, y, rr2, color) +
      cir(x - rr2 * 0.28, y - rr2 * 0.3, rr2 * 0.42, '#FFFFFF', null, 0, 'opacity=".7"');
  }
  // RJ45 网口
  function rj(x, y, ac, on) {
    return rr(x, y, 5.6, 4.8, 0.7, '#0A1220', '#6E7E95', 0.45) +
      '<path d="M' + (x + 1.7) + ' ' + (y + 1.5) + 'h2.2M' + (x + 1.7) + ' ' + (y + 2.7) + 'h2.2" stroke="#9FB0C6" stroke-width="0.45"/>' +
      (on ? cir(x + 2.8, y - 1.3, 0.62, ac) : '');
  }
  // 光模块笼子 SFP
  function sfp(x, y, ac) {
    return rr(x, y, 7, 5.6, 0.6, '#CBD5E1', '#7A8798', 0.5) +
      rr(x + 1.1, y + 1.2, 4.8, 3.2, 0.4, '#111C2B', null, 0) +
      cir(x + 3.5, y - 1.1, 0.6, ac);
  }
  // 1U 机架机身：金属上盖 + 两侧挂耳 + 高光/暗部
  function chassis(c, w, h, opts) {
    opts = opts || {};
    var g = c.g(opts.top || '#6C7B92', opts.bot || '#252F3E');
    var s = '';
    if (opts.ears !== false) {
      var earG = c.g('#B9C5D4', '#7C8A9D');
      s += rr(-w / 2 - 7, -h / 2 + 2, 7, h - 4, 1.4, earG, '#5A6678', 0.6);
      s += rr(w / 2, -h / 2 + 2, 7, h - 4, 1.4, earG, '#5A6678', 0.6);
      s += cir(-w / 2 - 3.5, -h / 2 + 5, 1, '#485467') + cir(w / 2 + 3.5, -h / 2 + 5, 1, '#485467');
      s += cir(-w / 2 - 3.5, h / 2 - 5, 1, '#485467') + cir(w / 2 + 3.5, h / 2 - 5, 1, '#485467');
    }
    s += rr(-w / 2, -h / 2, w, h, 3, g, '#151D28', 0.9);
    s += '<path d="M' + (-w / 2 + 2.5) + ' ' + (-h / 2 + 1.6) + ' H' + (w / 2 - 2.5) +
      '" stroke="#FFFFFF" stroke-opacity=".22" stroke-width="1.4" stroke-linecap="round"/>';
    s += rr(-w / 2 + 2.5, h / 2 - 3.6, w - 5, 2, 1, '#000000', null, 0, 'opacity=".26"');
    return s;
  }

  /* =======================================================================
   * 二、拓扑图写实设备插画
   * 画布坐标：x ∈ [-50, 50]，y ∈ [-31, 31]，地面阴影位于 y≈27
   * ===================================================================== */

  var A = {};

  /* ---------- 网络设备 ---------- */

  // 无线路由器（桌面型）
  A.router = function (c, ac) {
    var body = c.g('#8493A9', '#2E3849');
    return shadow(26, 21) +
      ln(-21, -7, -29, -24, '#39465A', 2.4, 'stroke-linecap="round"') +
      ln(21, -7, 29, -24, '#39465A', 2.4, 'stroke-linecap="round"') +
      cir(-29, -25, 2.1, '#39465A') + cir(29, -25, 2.1, '#39465A') +
      rr(-30, -9, 60, 22, 6, body, '#1B2430', 1) +
      rr(-26.5, -6.6, 53, 4, 2, '#FFFFFF', null, 0, 'opacity=".16"') +
      rr(-27.5, 6.6, 55, 4, 2, '#000000', null, 0, 'opacity=".2"') +
      led(-20.5, 1, '#22C55E') + led(-15, 1, ac) + led(-9.5, 1, '#F59E0B') +
      rj(-25.5, 7, ac, true) + rj(-18, 7, ac) + rj(-10.5, 7, ac) + rj(-3, 7, ac) +
      '<path d="M9 8h13.5M9 10.6h13.5" stroke="#0B1220" stroke-opacity=".55" stroke-width="1.3"/>' +
      ln(25.5, 2, 25.5, 8, '#94A3B8', 1.1);
  };

  // 核心路由器（1U 机架式，双光口上行）
  A.router3 = function (c, ac) {
    var s = shadow(36, 24) + chassis(c, 84, 28, { top: '#6D7C93', bot: '#232D3B' });
    s += sfp(-37, -7, ac) + sfp(-37, 0.5, ac);
    for (var i = 0; i < 7; i++) s += rj(-27 + i * 7, -2, ac, i === 0);
    s += led(-27, 5.5, '#22C55E') + led(-23, 5.5, '#22C55E') + led(-19, 5.5, ac);
    s += '<path d="M8 3h17M8 5.6h17M8 8.2h17" stroke="#0B1220" stroke-opacity=".55" stroke-width="1.2"/>';
    s += txt(0, 11.5, 'CORE ROUTER', 4, '#93A3B8', 'middle', 'letter-spacing=".6"');
    return s;
  };

  // 接入交换机（24 口）
  A.switch = function (c, ac) {
    var s = shadow(34, 22) + chassis(c, 84, 24, { top: '#74839A', bot: '#28323F' });
    for (var i = 0; i < 12; i++) {
      var x = -33 + i * 5.9;
      s += rj(x, -0.5, ac, i % 4 === 0);
    }
    s += led(-33, -6, '#22C55E') + led(-29.5, -6, ac) + led(-26, -6, '#22C55E');
    s += '<path d="M28 -5.5h10" stroke="#0B1220" stroke-opacity=".5" stroke-width="1.2"/>' +
      txt(-6, 8.6, '24-PORT GIGABIT SWITCH', 3.8, '#93A3B8', 'middle', 'letter-spacing=".3"');
    return s;
  };

  // 三层 / 汇聚交换机（光口上联）
  A.switch_l3 = function (c, ac) {
    var s = shadow(34, 22) + chassis(c, 84, 26, { top: '#6F7F97', bot: '#242E3D' });
    for (var i = 0; i < 8; i++) s += rj(-35 + i * 6, -1, ac, i === 0 || i === 1);
    s += sfp(16, -4, ac) + sfp(24, -4, ac) + sfp(32, -4, ac);
    s += led(17, 4.5, '#22C55E') + led(21, 4.5, '#22C55E') + led(25, 4.5, ac) + led(29, 4.5, ac);
    s += txt(24, 11, 'L3 UPLINK', 3.6, '#9AA9BE', 'middle');
    return s;
  };

  // PoE 交换机（供电端口）
  A.switch_poe = function (c, ac) {
    var s = shadow(34, 22) + chassis(c, 84, 24, { top: '#7A7F72', bot: '#2C322C' });
    for (var i = 0; i < 10; i++) {
      var x = -35 + i * 6.2;
      s += rr(x, -0.5, 5.6, 4.8, 0.7, '#171008', '#B07A2A', 0.5) +
        '<path d="M' + (x + 1.7) + ' 1h2.2M' + (x + 1.7) + ' 2.2h2.2" stroke="#E6A94B" stroke-width="0.45"/>' +
        (i % 5 === 0 ? cir(x + 2.8, -1.8, 0.62, '#F59E0B') : '');
    }
    s += '<path d="M33 -8.5l-4.4 6.2h3.3l-2.4 5.2 5.6-6.6h-3.4z" fill="#F59E0B" opacity=".95"/>' +
      txt(-8, 9.2, 'PoE+ 802.3AT', 3.8, '#B9C3B4', 'middle');
    return s;
  };

  // 工业交换机（DIN 导轨、金属外壳）
  A.industrial_switch = function (c, ac) {
    var metal = c.g('#9DA9B6', '#5A6674');
    var s = shadow(24, 25);
    s += rr(16, -20, 8, 40, 2, '#7C8898', '#4B5765', 0.7);            // DIN 卡扣
    s += rr(-26, -19, 46, 38, 3, metal, '#3D4855', 1);                 // 机身
    for (var i = 0; i < 7; i++) s += ln(-22 + i * 6, -16, -22 + i * 6, 14, '#6C7A88', 0.9);  // 散热筋
    s += rr(-24, 16, 20, 8, 1.5, '#2F7A52', '#1C5638', 0.7);           // 端子排
    for (var j = 0; j < 4; j++) s += cir(-21 + j * 5, 20, 1.1, '#B9C6D2');
    s += rj(-2, 8, ac, true) + rj(5, 8, ac) + rj(12, 8, ac);
    s += led(-2, 2.5, '#22C55E') + led(2.5, 2.5, ac) + led(7, 2.5, '#EF4444');
    s += txt(-6, -8, 'INDUSTRIAL', 3.6, '#33404E', 'middle', 'font-weight="700"');
    return s;
  };

  // 防火墙（安全网关一体机）
  A.firewall = function (c, ac) {
    var s = shadow(34, 24) + chassis(c, 82, 28, { top: '#8C6A6A', bot: '#2E2222' });
    // 盾牌
    var shield = 'M-24 -9 L-12 -4 V4 C-12 9 -18 12 -24 14 C-30 12 -36 9 -36 4 V-4 Z';
    s += '<path d="' + shield + '" fill="' + ac + '" opacity=".92"/>' +
      '<path d="M-30 2 l4 4 8 -9" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
    s += rj(-6, -4, ac) + rj(1, -4, ac) + rj(8, -4, ac) + rj(15, -4, ac);
    s += led(-6, 3, '#22C55E') + led(1, 3, ac) + led(8, 3, '#EF4444') + led(15, 3, '#F59E0B');
    s += '<path d="M-6 8h26" stroke="#0B1220" stroke-opacity=".45" stroke-width="1.2"/>';
    s += txt(25, 8, 'FW', 5, '#D8B4B4', 'middle', 'font-weight="700"');
    return s;
  };

  // 入侵防御 / 安全检测
  A.ids = function (c, ac) {
    var s = shadow(34, 24) + chassis(c, 82, 26, { top: '#5E7188', bot: '#1F2937' });
    s += cir(-24, 0, 10, 'none', ac, 1.2, 'opacity=".85"') +
      cir(-24, 0, 6, 'none', ac, 1, 'opacity=".5"') +
      '<path d="M-24 0 L-17 -6" stroke="' + ac + '" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M-24 0 A10 10 0 0 1 -16 5 Z" fill="' + ac + '" opacity=".22"/>' +
      cir(-21, -3, 1, ac);
    s += rj(-6, -4, ac, true) + rj(1, -4, ac) + rj(8, -4, ac) + rj(15, -4, ac);
    s += led(-6, 3, '#22C55E') + led(1, 3, ac) + led(8, 3, '#EF4444') + led(15, 3, '#22C55E');
    s += txt(22, 8.5, 'IPS', 5, '#9CB0C6', 'middle', 'font-weight="700"');
    return s;
  };

  // 负载均衡
  A.lb_topo = function (c, ac) {
    var s = shadow(36, 24) + chassis(c, 84, 28, { top: '#5F7D8C', bot: '#1F2B33' });
    // 一进三出：节点 + 连线的负载分担示意
    s += cir(-31, 0, 3.2, ac, '#FFFFFF', 0.7);
    s += '<path d="M-28 0 H-18 M-18 0 L-9 -8 M-18 0 H-9 M-18 0 L-9 8" fill="none" stroke="' + ac +
      '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';
    s += cir(-7, -8, 2.4, '#0B1220', ac, 0.8) + cir(-7, 0, 2.4, '#0B1220', ac, 0.8) + cir(-7, 8, 2.4, '#0B1220', ac, 0.8);
    s += '<path d="M6 -8h16M6 0h16M6 8h16" stroke="#0B1220" stroke-opacity=".45" stroke-width="1.3"/>';
    s += led(26, -8, '#22C55E', 0.9) + led(26, 0, ac, 0.9) + led(26, 8, '#22C55E', 0.9);
    s += txt(12, -13.5, 'LOAD BALANCER', 3.5, '#9FB4C4', 'middle', 'letter-spacing=".3"');
    return s;
  };

  // 无线控制器 AC
  A.ac = function (c, ac) {
    var s = shadow(34, 24) + chassis(c, 82, 26, { top: '#66808F', bot: '#212C35' });
    s += '<path d="M-28 8 a10 10 0 0 1 20 0" fill="none" stroke="' + ac + '" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M-23 3 a5 5 0 0 1 10 0" fill="none" stroke="' + ac + '" stroke-width="1.6" stroke-linecap="round"/>' +
      cir(-18, 9, 1.6, ac);
    s += '<path d="M-2 9h10M-2 5h10M-2 1h10" stroke="#0B1220" stroke-opacity=".5" stroke-width="1.2"/>';
    s += led(16, -6, '#22C55E') + led(16, -1, '#22C55E') + led(16, 4, ac);
    s += rj(24, -3, ac) + txt(12, 12, 'WLAN AC', 3.8, '#9FB6C6', 'middle');
    return s;
  };

  // 光猫 / ONU
  A.modem = function (c, ac) {
    var body = c.g('#FFFFFF', '#D6E0EC');
    var s = shadow(24, 23);
    s += '<path d="M-38 6 C-32 6 -30 2 -26 2" fill="none" stroke="#22C55E" stroke-width="1.6" stroke-linecap="round"/>' +
      rr(-41, 4.5, 4, 4, 1, '#16A34A', '#0E7A38', 0.5);
    s += rr(-26, -4, 52, 24, 5, body, '#9FB0C4', 1);
    s += rr(-23, -1.5, 46, 3.6, 1.8, '#FFFFFF', null, 0, 'opacity=".85"');
    s += led(-18, 7, '#22C55E') + led(-12, 7, '#22C55E') + led(-6, 7, '#EF4444') + led(0, 7, ac) + led(6, 7, '#F59E0B');
    s += rr(12, 4, 9, 7, 1.2, '#0B1220', '#8A97A6', 0.6) + txt(16.5, 9, 'SC', 2.8, '#9FB0C6');
    s += '<path d="M-19 15h38" stroke="#B7C4D4" stroke-width="1"/>' +
      txt(-8, 19.5, 'GPON ONU', 3.8, '#8C9BAE', 'middle', 'font-weight="700"');
    return s;
  };

  // OLT 光线路终端
  A.olt = function (c, ac) {
    var s = shadow(36, 25) + chassis(c, 86, 30, { top: '#5F7A8C', bot: '#1E2A35' });
    for (var i = 0; i < 8; i++) {
      var x = -38 + i * 7;
      s += rr(x, -6, 5.4, 6.4, 0.8, '#123026', '#2C7A56', 0.5) +
        rr(x + 1.1, -4.7, 3.2, 3.8, 0.4, '#6EE7B7') + cir(x + 2.7, -8, 0.5, '#34D399');
    }
    s += '<path d="M-38 4.5h38" stroke="#0B1220" stroke-opacity=".45" stroke-width="1.2"/>';
    s += led(-36, 9, '#22C55E') + led(-31, 9, '#22C55E') + led(-26, 9, ac);
    s += '<path d="M14 2h20M14 5h20" stroke="#0B1220" stroke-opacity=".5" stroke-width="1.2"/>' +
      txt(26, 9, 'OLT', 4.2, '#A6BCCB', 'middle', 'font-weight="700"');
    return s;
  };

  // 吸顶无线 AP
  A.wifi = function (c, ac) {
    var disc = c.g('#FFFFFF', '#C4D2E2');
    var s = '';
    // 吊顶与安装底座
    s += ln(-46, -27, 46, -27, '#CBD5E1', 2.2, 'opacity=".9"');
    s += rr(-13, -26, 26, 3.5, 1.6, '#B7C4D4', '#93A2B5', 0.5);
    s += ln(0, -22.5, 0, -17, '#9FADBD', 2.4, 'stroke-linecap="round"');
    s += rr(-22, -17, 44, 3, 1.5, c.g('#EDF3F9', '#C2CFDD'), '#A2B0C0', 0.5);
    // 盘面（俯视微透视）
    s += ell(0, -12, 24, 9, disc, '#A2B0C0', 0.9);
    s += ell(0, -12, 19, 6.6, c.g('#FBFDFF', '#D7E2EE'), '#B7C4D3', 0.6);
    s += ell(0, -12, 13, 4.2, 'none', '#C4D1DE', 0.7);
    s += ell(0, -12, 7, 2, 'none', '#CFDAE6', 0.7);
    s += led(0, -12.5, ac, 1.6);
    // 无线信号
    s += '<path d="M-32 -2 a14 14 0 0 1 12 12" fill="none" stroke="' + ac + '" stroke-width="1.6" stroke-linecap="round" opacity=".85"/>' +
      '<path d="M-38 -7 a21 21 0 0 1 18 18" fill="none" stroke="' + ac + '" stroke-width="1.4" stroke-linecap="round" opacity=".45"/>' +
      '<path d="M32 -2 a14 14 0 0 0 -12 12" fill="none" stroke="' + ac + '" stroke-width="1.6" stroke-linecap="round" opacity=".85"/>' +
      '<path d="M38 -7 a21 21 0 0 0 -18 18" fill="none" stroke="' + ac + '" stroke-width="1.4" stroke-linecap="round" opacity=".45"/>';
    return s;
  };

  // 室外 AP / 定向覆盖
  A.ap_outdoor = function (c, ac) {
    var body = c.g('#F2F6FA', '#C0CDDB');
    var s = shadow(22, 26);
    s += rr(-16, -24, 26, 44, 3, body, '#8FA0B3', 1);
    s += rr(-13, -21, 20, 26, 2, '#DCE7F2', '#A8B7C6', 0.7);              // 天线阵面
    for (var i = 1; i < 5; i++) s += ln(-11, -21 + i * 5, 5, -21 + i * 5, '#B6C4D3', 0.8);
    for (var j = 1; j < 4; j++) s += ln(-13 + j * 5, -21, -13 + j * 5, 5, '#B6C4D3', 0.8);
    s += led(1, 10, '#22C55E') + led(6, 10, ac);
    s += rr(-2, 14, 8, 5, 1, '#0B1220', '#8A97A6', 0.5);
    s += '<path d="M-4 20 h12" stroke="#8FA0B3" stroke-width="1.2"/>';
    s += rr(15, -6, 6, 16, 2, '#9AA8B8', '#6C7A8A', 0.7);                  // 抱杆支架
    s += '<path d="M28 -16 a13 13 0 0 1 0 26" fill="none" stroke="' + ac + '" stroke-width="1.4" opacity=".55"/>';
    return s;
  };

  /* ---------- 终端与办公 ---------- */

  A.pc = function (c, ac, fill, stroke) {
    var mon = c.g('#3B4759', '#1B2431');
    var scr = c.g('#2F4B6E', '#0C1B2E');
    var s = shadow(30, 27);
    s += rr(-33, -27, 42, 30, 2.5, mon, '#111A25', 0.9);                   // 显示器外框
    s += rr(-31, -25, 38, 24, 1.5, scr, null, 0);                          // 屏幕
    s += '<path d="M-31 -25 h38 v9 h-38z" fill="#FFFFFF" opacity=".06"/>';
    s += '<path d="M-28 4 v7 h26 v-7" fill="none" stroke="#48566A" stroke-width="3"/>' +
      rr(-24, 11, 32, 3, 1.5, c.g('#6F7E92', '#3E4C5F'), null, 0);
    s += rr(14, -24, 16, 36, 2.5, c.g('#5D6C80', '#28323F'), '#111A25', 0.8); // 主机
    s += rr(16, -21, 12, 3.4, 1.2, '#1A2431', null, 0) + rr(16, -16, 12, 3.4, 1.2, '#1A2431', null, 0);
    s += cir(22, 2, 4.6, 'none', '#94A3B8', 0.9) + cir(22, 14, 3, 'none', '#94A3B8', 0.9);
    s += led(18, 20.5, '#22C55E', 0.9) + led(22, 20.5, ac, 0.9);
    s += rr(-30, 18, 34, 7, 1.5, c.g('#E7EDF5', '#BCC8D6'), '#94A3B8', 0.6); // 键盘
    for (var i = 0; i < 4; i++) s += ln(-27, 20.5 + i * 1.3, -2, 20.5 + i * 1.3, '#AEBBCA', 0.4);
    return s;
  };

  A.workstation = function (c, ac) {
    var mon = c.g('#414E61', '#1C2531');
    var scr = c.g('#2B4668', '#0A1728');
    var s = shadow(32, 27);
    [-27, 3].forEach(function (mx) {
      s += rr(mx, -26, 30, 22, 2, mon, '#111A25', 0.8) +
        rr(mx + 1.6, -24.4, 26.8, 17, 1.2, scr, null, 0) +
        '<path d="M' + (mx + 1.6) + ' -24.4 h26.8 v5 h-26.8z" fill="#FFFFFF" opacity=".06"/>';
    });
    s += '<path d="M-12 -4 v6 h-8 v3 h32 v-3 h-8 v-6" fill="none" stroke="#4B596D" stroke-width="3"/>';
    s += rr(-30, 15, 60, 6, 1.5, c.g('#DCE5F0', '#B3C0CF'), '#94A3B8', 0.6);
    s += led(-38, -8, '#22C55E', 1) + led(-38, -4, ac, 1);
    return s;
  };

  A.laptop = function (c, ac) {
    var scr = c.g('#3C587D', '#0B1A2D');
    var s = shadow(28, 26);
    s += rr(-26, -26, 52, 32, 2.5, c.g('#67768C', '#2B3543'), '#131C27', 1);  // 屏壳
    s += rr(-23.5, -23.5, 47, 27, 1.5, scr, null, 0);
    s += '<path d="M-23.5 -23.5 h47 v6 h-47z" fill="#FFFFFF" opacity=".07"/>';
    s += cir(0, -25.2, 0.9, '#8A97A8');
    // 转轴 + 底座（透视梯形）
    s += '<path d="M-28 6 H28 L34 15 H-34 Z" fill="' + c.g('#D9E2ED', '#A9B6C6') + '" stroke="#7E8B9B" stroke-width="0.8"/>';
    s += '<path d="M-34 15 H34 L32 18 H-32 Z" fill="#93A0B1"/>';
    s += rr(-18, 8.5, 36, 5, 1, '#C3CFDD', null, 0, 'opacity=".85"');
    for (var i = 0; i < 4; i++) s += ln(-26 + i * 13, 16, -24 + i * 13, 16, '#7C8998', 0.4);
    s += rr(-6, 14.6, 12, 1.6, 0.8, '#7C8998', null, 0);
    return s;
  };

  A.tablet = function (c, ac) {
    var s = shadow(19, 26);
    s += rr(-17, -27, 34, 48, 4, c.g('#7A889C', '#2A3442'), '#111A25', 1);
    s += rr(-14.5, -24.5, 29, 41, 2, c.g('#9FD8F7', '#1F5E96'), null, 0);
    s += rr(-14.5, -24.5, 29, 41, 2, '#FFFFFF', null, 0, 'opacity=".08"');
    // 屏幕内容
    s += rr(-11.5, -21, 7, 7, 1.4, '#FFFFFF', null, 0, 'opacity=".55"') +
      rr(-2.5, -21, 7, 7, 1.4, '#FDE68A', null, 0, 'opacity=".75"') +
      rr(6.5, -21, 4.5, 7, 1.4, '#FFFFFF', null, 0, 'opacity=".4"') +
      rr(-11.5, -11, 22.5, 3, 1, '#FFFFFF', null, 0, 'opacity=".45"') +
      rr(-11.5, -6, 16, 3, 1, '#FFFFFF', null, 0, 'opacity=".3"');
    s += cir(0, -26, 0.8, '#8A97A8');
    s += rr(-9, 12, 18, 3.5, 1.7, ac, null, 0, 'opacity=".65"');
    return s;
  };

  A.phone = function (c, ac) {
    var s = shadow(13, 27);
    s += rr(-11, -29, 22, 48, 4.5, c.g('#818FA4', '#1B2430'), '#0D141D', 1);
    s += rr(-9, -26, 18, 38, 2.4, c.g('#8FD0F2', '#0F3B63'), null, 0);
    s += rr(-9, -26, 18, 38, 2.4, '#FFFFFF', null, 0, 'opacity=".08"');
    s += rr(-4, -27.8, 8, 2, 1, '#0D141D', null, 0);
    // 状态栏与图标
    s += rr(-7.5, -23.5, 15, 1.6, 0.8, '#FFFFFF', null, 0, 'opacity=".55"');
    s += rr(-7, -19, 5.5, 5.5, 1.2, '#FFFFFF', null, 0, 'opacity=".5"') +
      rr(0.5, -19, 5.5, 5.5, 1.2, '#FDE68A', null, 0, 'opacity=".7"') +
      rr(-7, -11, 5.5, 5.5, 1.2, '#FFFFFF', null, 0, 'opacity=".35"') +
      rr(0.5, -11, 5.5, 5.5, 1.2, '#FFFFFF', null, 0, 'opacity=".45"');
    s += rr(-4, 17, 8, 1.6, 0.8, '#8A97A8', null, 0);
    s += led(0, 24, ac, 1);
    return s;
  };

  A.printer = function (c, ac) {
    var body = c.g('#F4F7FB', '#C4D1DF');
    var s = shadow(28, 26);
    s += rr(-20, -19, 34, 7, 1, '#FFFFFF', '#A9B7C7', 0.7);                // 进纸
    s += rr(-17, -21, 28, 4, 0.8, '#EDF2F8', null, 0, 'opacity=".9"');
    s += rr(-27, -12, 54, 24, 3.5, body, '#93A2B5', 1);                    // 机身
    s += rr(-24, -9, 48, 4, 2, '#FFFFFF', null, 0, 'opacity=".85"');
    s += rr(-18, -2, 36, 10, 1.5, '#E4EAF2', '#B4C0CF', 0.6);              // 出纸口
    s += rr(-15, 0, 30, 7, 0.8, '#FFFFFF', '#CBD5E1', 0.5);
    s += '<path d="M-12 3h24M-12 5.4h18" stroke="#A9B7C7" stroke-width="0.7"/>';
    s += led(18, -6, '#22C55E', 1) + led(22, -6, ac, 1);
    s += rr(-22, 12, 44, 8, 1.5, c.g('#D6E0EC', '#B2C0D0'), '#93A2B5', 0.6); // 纸盒
    s += '<path d="M-10 16h20" stroke="#94A3B8" stroke-width="1"/>';
    return s;
  };

  A.scanner = function (c, ac) {
    var s = shadow(31, 26);
    // 掀起的盖板
    s += '<g transform="rotate(-9 -32 -6)">' +
      rr(-33, -22, 66, 15, 2.5, c.g('#FBFDFF', '#D2DDEA'), '#8C9BAE', 0.9) +
      rr(-30, -19.5, 60, 10, 1.5, '#E7EEF6', null, 0) +
      '<path d="M-26 -15 h52" stroke="#B7C5D4" stroke-width="0.8"/></g>';
    // 机身与玻璃稿台
    s += rr(-32, -7, 64, 20, 3, c.g('#E9F0F8', '#B3C1D1'), '#8C9BAE', 1);
    s += rr(-27, -4.5, 54, 8, 1, c.g('#CBE4EE', '#8FAFBF'), '#7E96A8', 0.6);
    // 待扫描的文件
    s += rr(-17, -3.6, 26, 6, 0.6, '#FFFFFF', '#CBD5E1', 0.4) +
      '<path d="M-14 -1.5h20M-14 0.3h14" stroke="#B7C5D4" stroke-width="0.5"/>';
    s += rr(-30, 6, 60, 4, 1, '#0E1720', null, 0, 'opacity=".18"');
    s += led(24, 8.5, '#22C55E', 1) + led(28, 8.5, ac, 1);
    s += txt(-12, 9.8, 'SCAN', 3.4, '#7C8B9E', 'middle', 'letter-spacing=".5"');
    return s;
  };

  A.ip_phone = function (c, ac) {
    var s = shadow(22, 27);
    // 话机底座（桌面透视）
    s += '<path d="M-27 6 H27 L22 22 H-22 Z" fill="' + c.g('#66748A', '#2C3644') + '" stroke="#131C27" stroke-width="0.9"/>';
    // 机身与屏幕
    s += rr(-24, 4, 48, 10, 2, c.g('#37455A', '#18212C'), '#0B1220', 0.7);
    s += rr(-20, 5.6, 19, 7, 1, c.g('#9FD8F7', '#2A6E9E'), '#0B1220', 0.4);
    s += txt(-10.5, 10.8, '1001', 3.6, '#0A2233', 'middle', 'font-family="Consolas, monospace"');
    for (var i = 0; i < 3; i++) for (var j = 0; j < 4; j++) s += cir(4 + j * 4.6, 7 + i * 2.6, 0.85, '#93A3B8');
    s += led(19, 17, '#22C55E', 0.9) + led(23, 17, ac, 0.9);
    // 听筒（横放在机身托架上）
    s += rr(-25, -12, 50, 8, 4, c.g('#7C8B9F', '#333F4F'), '#0C131B', 0.8);
    s += rr(-29, -14.5, 10, 13, 3.5, c.g('#8A98AB', '#39465A'), '#0C131B', 0.7);
    s += rr(19, -14.5, 10, 13, 3.5, c.g('#8A98AB', '#39465A'), '#0C131B', 0.7);
    s += rr(-19, -10, 38, 2, 1, '#FFFFFF', null, 0, 'opacity=".16"');
    s += '<path d="M-25 -3 h50" stroke="#0B1220" stroke-opacity=".35" stroke-width="1"/>';
    return s;
  };

  A.tv = function (c, ac) {
    var scr = c.g('#1E3A5F', '#081221');
    var s = shadow(33, 27);
    s += rr(-38, -25, 76, 42, 2, c.g('#3C4859', '#161E28'), '#0C131B', 1);   // 外框
    s += rr(-35.5, -22.5, 71, 36, 1, scr, null, 0);
    s += '<path d="M-35.5 -22.5 h71 v10 h-71z" fill="#FFFFFF" opacity=".06"/>';
    // 屏幕内容
    s += rr(-32, -19, 26, 12, 1.2, '#22D3EE', null, 0, 'opacity=".45"') +
      rr(-4, -19, 18, 12, 1.2, '#818CF8', null, 0, 'opacity=".4"') +
      rr(-32, -5, 46, 4, 1, '#FFFFFF', null, 0, 'opacity=".25"') +
      rr(-32, 0, 30, 3, 1, '#FFFFFF', null, 0, 'opacity=".16"');
    s += rr(-6, 17, 12, 3, 1, '#4A5868', null, 0) + rr(-16, 20, 32, 3.5, 1.5, c.g('#5C6B7E', '#333F4E'), null, 0);
    s += led(34, 12, '#22C55E', 0.9);
    return s;
  };

  A.projector = function (c, ac) {
    var s = shadow(26, 25);
    s += '<path d="M16 -6 L48 -20 V22 L16 10 Z" fill="' + ac + '" opacity=".14"/>';   // 光锥
    s += rr(-30, -12, 46, 26, 4, c.g('#F2F6FB', '#C3D0DE'), '#8C9BAE', 1);           // 机身
    s += rr(-27, -9, 30, 6, 3, '#FFFFFF', null, 0, 'opacity=".75"');
    s += '<path d="M-27 8 h34" stroke="#B3C1D0" stroke-width="1"/>';
    s += cir(18, 1, 8, c.g('#5F7186', '#222C39'), '#141C26', 1) +              // 镜头
      cir(18, 1, 5.2, c.rg('#8FD8FF', '#1B4E73'), null, 0) +
      cir(18, 1, 2.4, '#EAF9FF', null, 0, 'opacity=".85"');
    s += rr(4, -10, 4, 3, 1, '#94A3B8', null, 0) + led(-12, 10, '#22C55E', 1) + led(-6, 10, ac, 1);
    s += '<path d="M-24 14 l-4 6 M8 14 l4 6" stroke="#98A6B6" stroke-width="1.6"/>';
    return s;
  };

  // 枪机摄像头
  A.camera = function (c, ac) {
    var s = shadow(24, 26);
    s += rr(-22, 12, 28, 4, 2, '#94A3B8', '#6B7A8C', 0.6);                  // 底座
    s += ln(-8, 12, -8, 0, '#8D9AAB', 2.4);                                  // 立杆
    s += rr(-30, -10, 44, 20, 8, c.g('#F7FAFD', '#C6D3E1'), '#8C9BAE', 1);   // 机身
    s += rr(-30, -14, 44, 7, 3.5, '#FFFFFF', '#B7C5D4', 0.8);                // 遮阳罩
    s += cir(14, 0, 8, c.g('#3E4E63', '#151F2B'), '#0E1721', 1) +            // 镜头
      cir(14, 0, 5.4, c.rg('#7FC9F5', '#103A57'), null, 0) +
      cir(14, 0, 2.6, '#E8FAFF', null, 0, 'opacity=".8"');
    s += cir(6, -6, 1, '#EF4444') + cir(9.5, -6, 1, '#F59E0B');              // 红外灯
    s += '<path d="M-26 8h14" stroke="#B7C5D4" stroke-width="1"/>';
    s += led(-24, 4, '#22C55E', 0.9);
    return s;
  };

  // 球机摄像头
  A.camera_dome = function (c, ac) {
    var s = shadow(22, 26);
    s += rr(-16, 6, 32, 5, 2, c.g('#DCE5F0', '#A6B4C6'), '#7C8B9E', 0.8);   // 底盘
    s += '<path d="M-20 6 A20 20 0 0 1 20 6 Z" fill="' + c.rg('#5A6B80', '#1C2734') + '" stroke="#16202B" stroke-width="0.9"/>';
    s += '<path d="M-14 4 A14 14 0 0 1 6 -10" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".28" stroke-linecap="round"/>';
    s += cir(6, 0, 6, c.g('#39485B', '#101A25'), '#0B1220', 0.8) + cir(6, 0, 3.4, c.rg('#6FB8E8', '#0E3450'), null, 0);
    s += led(-12, 3, ac, 1);
    s += '<path d="M0 11 v6" stroke="#94A3B8" stroke-width="1.6"/>';
    return s;
  };

  // 硬盘录像机 NVR
  A.nvr = function (c, ac) {
    var s = shadow(34, 25) + chassis(c, 82, 26, { top: '#6B7A90', bot: '#232D3B' });
    s += rr(-36, -5, 22, 14, 1.5, c.g('#CBD5E1', '#8896A8'), '#5F6C7C', 0.6);   // 硬盘仓
    for (var i = 0; i < 3; i++) s += ln(-34, -2 + i * 4, -16, -2 + i * 4, '#7E8C9D', 0.5);
    s += rj(-8, -3, ac, true) + rj(-1, -3, ac) + rj(6, -3, ac);
    s += led(15, -3, '#EF4444', 1.2) + txt(21, -1, 'REC', 3.6, '#F87171', 'middle', 'font-weight="700"');
    s += '<path d="M14 5h22" stroke="#0B1220" stroke-opacity=".45" stroke-width="1.2"/>';
    s += txt(24, 10, 'NVR', 4, '#9FB0C4', 'middle', 'font-weight="700"');
    return s;
  };

  // 门禁控制器
  A.access_ctrl = function (c, ac) {
    var s = shadow(16, 27);
    s += rr(-15, -26, 30, 50, 3, c.g('#F4F8FC', '#C8D5E3'), '#8C9BAE', 1);
    s += rr(-10, -21, 20, 12, 1.6, c.g('#A7E3C8', '#4FB98A'), null, 0);      // 读卡区
    s += '<path d="M-7 -15 h14" stroke="#FFFFFF" stroke-width="0.8" opacity=".7"/>';
    for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) s += cir(-6 + j * 6, -2 + i * 5, 1.2, '#8A97A8');
    s += rr(-9, 16, 18, 2.5, 1.2, '#B7C4D4', null, 0) + led(0, 22, ac, 1.2);
    s += '<path d="M18 0 a10 10 0 0 1 0 14" fill="none" stroke="' + ac + '" stroke-width="1.2" opacity=".6"/>';
    return s;
  };

  // 广播音柱
  A.speaker = function (c, ac) {
    var s = shadow(14, 27);
    s += rr(-11, -28, 22, 52, 3, c.g('#5F6C80', '#252E3B'), '#131B25', 1);
    for (var i = 0; i < 4; i++) {
      s += cir(0, -20 + i * 11, 7, '#1B2430', '#0C131B', 0.6) + cir(0, -20 + i * 11, 4, '#3C4A5C', null, 0) +
        cir(0, -20 + i * 11, 1.4, '#8A97A8', null, 0);
    }
    s += led(6, 23, ac, 0.9);
    s += '<path d="M-18 -8 a14 14 0 0 0 0 16 M18 -8 a14 14 0 0 1 0 16" fill="none" stroke="' + ac + '" stroke-width="1.3" opacity=".5"/>';
    return s;
  };

  // 环境传感器
  A.sensor = function (c, ac) {
    var s = shadow(16, 26);
    s += rr(-16, -8, 32, 26, 5, c.g('#FFFFFF', '#D2DEEA'), '#93A2B5', 1);
    for (var i = 0; i < 3; i++) s += cir(-8 + i * 5, 5, 1.4, '#94A3B8');
    s += led(8, 5, ac, 1.2) + cir(0, -3, 3.4, '#E2E8F0', '#B7C4D4', 0.6);
    s += ln(0, -8, 0, -18, '#94A3B8', 1.4) + cir(0, -19, 1.6, ac);
    s += '<path d="M6 -20 a8 8 0 0 1 0 10" fill="none" stroke="' + ac + '" stroke-width="1.1" opacity=".45"/>';
    return s;
  };

  // POS 收银终端
  A.pos = function (c, ac) {
    var s = shadow(24, 27);
    s += '<path d="M-22 8 H6 L12 24 H-28 Z" fill="' + c.g('#4F5E72', '#232C38') + '" stroke="#131C27" stroke-width="0.9"/>';
    s += '<g transform="rotate(-6 -10 -8)">' +
      rr(-24, -26, 32, 26, 2, c.g('#5E6D82', '#232D3A'), '#131C27', 0.9) +
      rr(-21.5, -23.5, 27, 17, 1, c.g('#2F4C6E', '#0A1725'), null, 0) +
      '<path d="M-21.5 -23.5 h27 v5 h-27z" fill="#FFFFFF" opacity=".07"/></g>';
    for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) s += cir(-18 + j * 8, 12 + i * 4, 1, '#9FB0C4');
    s += rr(-4, 20, 16, 2.6, 1.2, '#0B1220', '#7C8B9E', 0.5);
    return s;
  };

  // 自助服务终端
  A.kiosk = function (c, ac) {
    var s = shadow(24, 27);
    s += rr(-22, -28, 44, 30, 3, c.g('#5B6A7F', '#222B38'), '#111A24', 1);
    s += rr(-19, -25, 38, 23, 1.5, c.g('#2C4C74', '#091624'), null, 0);
    s += '<path d="M-19 -25 h38 v6 h-38z" fill="#FFFFFF" opacity=".07"/>';
    s += rr(-18, -8, 36, 26, 2, c.g('#E4ECF5', '#B6C4D4'), '#8C9BAE', 0.8);
    s += rr(-8, 4, 16, 3, 1.2, ac, null, 0, 'opacity=".75"');
    s += '<path d="M-14 18 h28 l4 8 h-36 z" fill="#9FADBE"/>';
    s += led(14, -20, '#22C55E', 1);
    return s;
  };

  /* ---------- 机房与存储 ---------- */

  // 塔式服务器
  A.server = function (c, ac) {
    var s = shadow(22, 27);
    s += rr(-17, -27, 34, 52, 3, c.g('#5E6D82', '#242E3B'), '#111A25', 1);
    s += rr(-14, -24, 28, 8, 1.2, '#1B2430', null, 0) +                        // 光驱
      rr(-14, -14, 28, 4, 1, '#1B2430', null, 0) + rr(-14, -8, 28, 4, 1, '#1B2430', null, 0);
    for (var i = 0; i < 3; i++) s += ln(-11, 1 + i * 4, 11, 1 + i * 4, '#3E4C5E', 1.2);
    s += rr(-14, 14, 28, 6, 1, '#0F1822', '#3E4C5E', 0.5);
    s += led(-10, 23, '#22C55E', 1) + led(-6, 23, ac, 1) + led(10, 23, '#F59E0B', 0.9);
    s += rr(-14, 25, 6, 4, 1, '#37414F', null, 0) + rr(8, 25, 6, 4, 1, '#37414F', null, 0);
    return s;
  };

  // 机架服务器（1U）
  A.blade = function (c, ac) {
    var s = shadow(36, 24) + chassis(c, 86, 26, { top: '#606F85', bot: '#1F2937' });
    for (var i = 0; i < 4; i++) {
      var x = -38 + i * 11;
      s += rr(x, -6, 9.6, 13, 1, c.g('#D3DDE8', '#97A5B6'), '#6B7A8B', 0.6) +
        rr(x + 1.2, -4.5, 7.2, 10, 0.6, '#C2CFDD', null, 0) +
        ln(x + 2.5, -2, x + 7, -2, '#8A97A8', 0.5);
    }
    s += led(12, -4, '#22C55E', 0.9) + led(12, 0, ac, 0.9) + led(12, 4, '#22C55E', 0.9);
    s += '<path d="M20 -6h18M20 0h18" stroke="#0B1220" stroke-opacity=".5" stroke-width="1.2"/>';
    return s;
  };

  // 服务器机柜
  A.rack = function (c, ac) {
    var s = shadow(24, 28);
    s += rr(-22, -30, 44, 58, 2.5, c.g('#4C5867', '#1B232D'), '#0C1219', 1);
    s += rr(-19, -27, 38, 50, 1.5, '#0E1720', null, 0);
    for (var i = 0; i < 6; i++) {
      var y = -25 + i * 8;
      s += rr(-17.5, y, 35, 6.4, 1, c.g('#7C8CA0', '#3B4756'), '#0C1219', 0.4) +
        ln(-15, y + 3.2, 6, y + 3.2, '#5A6879', 0.4) +
        led(14, y + 3.2, i % 2 ? ac : '#22C55E', 0.7);
    }
    s += rr(-19, -27, 38, 50, 1.5, '#7DD3FC', null, 0, 'opacity=".08"');       // 玻璃门反光
    s += '<path d="M-19 -27 L19 -27 L-19 8 Z" fill="#FFFFFF" opacity=".05"/>';
    s += rr(19, -4, 2.4, 12, 1.2, '#9FB0C4', null, 0);                          // 门把手
    s += rr(-20, 26, 8, 3.5, 1, '#37414F', null, 0) + rr(12, 26, 8, 3.5, 1, '#37414F', null, 0);
    return s;
  };

  // 数据库（三维圆柱）
  A.database = function (c, ac) {
    var bodyG = c.g('#A9C7E8', '#3F6E9E');
    var s = shadow(24, 27);
    s += '<path d="M-22 -18 A22 8 0 0 1 22 -18 V18 A22 8 0 0 1 -22 18 Z" fill="' + bodyG + '" stroke="#2E5578" stroke-width="1"/>';
    s += ell(0, -18, 22, 8, c.g('#DCEEFF', '#8FB9DD'), '#2E5578', 1);
    s += ell(0, -18, 16, 5.2, 'none', '#FFFFFF', 1, 'opacity=".45"');
    s += '<path d="M-22 -6 A22 8 0 0 0 22 -6" fill="none" stroke="#2E5578" stroke-width="1" opacity=".55"/>';
    s += '<path d="M-22 5 A22 8 0 0 0 22 5" fill="none" stroke="#2E5578" stroke-width="1" opacity=".55"/>';
    s += ell(0, 18, 22, 8, c.g('#7FA9CE', '#33608B'), '#26506F', 1);
    s += '<path d="M-18 -16 A18 6 0 0 1 -6 -21" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".4" stroke-linecap="round"/>';
    // 数据库圆柱上的状态灯
    s += led(14, -1, ac, 1.2);
    return s;
  };

  // NAS 网络存储
  A.nas = function (c, ac) {
    var s = shadow(26, 25);
    s += rr(-26, -12, 52, 34, 3, c.g('#5C6B80', '#222C39'), '#111A25', 1);
    for (var i = 0; i < 4; i++) {
      var x = -23 + i * 11.6;
      s += rr(x, -8, 10.2, 21, 1, c.g('#D6E0EA', '#9AA8B9'), '#66748A', 0.6) +
        rr(x + 1.3, -6, 7.6, 4, 0.6, '#B9C6D5', null, 0) +
        led(x + 5, 15.5, i === 0 ? '#22C55E' : ac, 0.8);
    }
    s += rr(-23, 17, 46, 3, 1, '#0E1720', null, 0);
    s += txt(0, 24, 'NAS', 3.6, '#9FB0C4', 'middle', 'font-weight="700"');
    return s;
  };

  // 存储阵列 SAN（2U）
  A.san = function (c, ac) {
    var s = shadow(38, 25);
    s += rr(-42, -16, 84, 32, 3, c.g('#5A6A80', '#1F2937'), '#111A25', 1);
    s += rr(-39, -13, 78, 3, 1.5, '#FFFFFF', null, 0, 'opacity=".18"');
    for (var r = 0; r < 2; r++) {
      for (var i = 0; i < 8; i++) {
        var x = -39 + i * 9.6, y = -8 + r * 11;
        s += rr(x, y, 8.4, 9.4, 0.8, c.g('#CFDAE6', '#93A1B3'), '#66748A', 0.5) +
          ln(x + 1.6, y + 4.7, x + 6.8, y + 4.7, '#7C8A9C', 0.4) +
          led(x + 4.2, y + 7.4, i === 2 ? '#EF4444' : ac, 0.55);
      }
    }
    s += led(-44, -4, '#22C55E', 0.9) + led(-44, 1, ac, 0.9);
    return s;
  };

  // UPS 不间断电源
  A.ups = function (c, ac) {
    var s = shadow(18, 27);
    s += rr(-18, -28, 36, 52, 3, c.g('#4F5D70', '#1D2632'), '#0F1620', 1);
    s += rr(-13, -24, 26, 16, 1.5, c.g('#12352C', '#0A1F19'), '#2C7A56', 0.7);   // LCD
    s += txt(0, -13, '100%', 5, '#4ADE80', 'middle', 'font-family="Consolas, monospace"');
    s += '<path d="M-8 -8 h16" stroke="#22C55E" stroke-width="1.2" opacity=".7"/>';
    s += cir(0, 4, 7, 'none', ac, 1.4) + '<path d="M-3 1 v6 M0 1 v6" stroke="' + ac + '" stroke-width="1.4"/>';
    for (var i = 0; i < 3; i++) s += ln(-10, 16 + i * 3.5, 10, 16 + i * 3.5, '#37414F', 1);
    s += rr(-18, 24, 8, 4, 1, '#37414F', null, 0) + rr(10, 24, 8, 4, 1, '#37414F', null, 0);
    return s;
  };

  // 配线架（含跳线）
  A.patch_panel = function (c, ac) {
    var s = shadow(36, 26);
    s += rr(-42, -14, 84, 20, 2.5, c.g('#5E6C82', '#232D3A'), '#111A25', 1);
    s += rr(-39, -11, 78, 2.6, 1.2, '#FFFFFF', null, 0, 'opacity=".16"');
    var cols = ['#2563EB', '#F59E0B', '#16A34A', '#DC2626'];
    for (var i = 0; i < 12; i++) {
      var x = -38 + i * 6.5;
      s += rr(x, -7, 5, 6, 0.6, '#0B1220', '#6E7E95', 0.4);
      if (i % 3 === 0) {
        var col = cols[(i / 3) % 4];
        s += '<path d="M' + (x + 2.5) + ' 0 C' + (x + 2) + ' 8 ' + (x - 2) + ' 12 ' + (x - 5) + ' 20" fill="none" stroke="' +
          col + '" stroke-width="1.8" stroke-linecap="round" opacity=".9"/>';
      }
    }
    s += txt(0, 12, 'PATCH PANEL 24P', 3.6, '#93A3B8', 'middle');
    return s;
  };

  /* ---------- 云端与广域 ---------- */

  A.cloud = function (c, ac) {
    var cloudG = c.g('#D8F0FF', '#5FA9E4');
    var shape = 'M-32 10 a13 13 0 0 1 3 -25 a17 17 0 0 1 32 -4 a14 14 0 0 1 19 13 a11 11 0 0 1 -4 16 Z';
    var s = shadow(30, 26);
    s += '<path d="' + shape + '" fill="' + cloudG + '" stroke="#3C86BF" stroke-width="1.2"/>';
    s += '<path d="M-32 10 a13 13 0 0 1 3 -25 a17 17 0 0 1 32 -4 a14 14 0 0 1 19 13" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".45" stroke-linecap="round"/>';
    s += '<path d="M-24 4 h48" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="1.4"/>';
    // 云内网络节点
    s += cir(-14, 2, 2.6, '#FFFFFF', '#2E7BB0', 0.8) + cir(0, 2, 2.6, ac, '#FFFFFF', 0.6) + cir(14, 2, 2.6, '#FFFFFF', '#2E7BB0', 0.8);
    s += '<path d="M-11.4 2h8.8M2.6 2h8.8" stroke="#2E7BB0" stroke-width="1" opacity=".7"/>';
    return s;
  };

  // 互联网骨干（地球）
  A.internet = function (c, ac) {
    var globe = c.rg('#BFE6FF', '#1D5D96');
    var s = shadow(24, 27);
    s += cir(0, -2, 24, globe, '#134A78', 1.2);
    s += ell(0, -2, 9, 24, 'none', '#FFFFFF', 0.9, 'opacity=".5"');
    s += ell(0, -2, 17, 24, 'none', '#FFFFFF', 0.8, 'opacity=".35"');
    s += '<path d="M-24 -2 h48M-22 -13 h44M-22 9 h44" stroke="#FFFFFF" stroke-width="0.9" opacity=".45"/>';
    s += '<path d="M-20 -16 A24 24 0 0 1 6 -23" fill="none" stroke="#FFFFFF" stroke-width="2.4" opacity=".45" stroke-linecap="round"/>';
    s += cir(-9, -12, 1.8, '#FDE68A') + cir(10, 5, 1.8, '#FDE68A') + cir(-4, 12, 1.6, '#FDE68A');
    s += '<path d="M-9 -12 L10 5 L-4 12" fill="none" stroke="#F59E0B" stroke-width="0.9" opacity=".8"/>';
    return s;
  };

  // 云服务器（云 + 机架）
  A.cloud_server = function (c, ac) {
    var cloudG = c.g('#E4F3FF', '#7FB8E8');
    var s = shadow(30, 27);
    s += '<path d="M-34 -6 a12 12 0 0 1 4 -21 a15 15 0 0 1 28 -3 a12 12 0 0 1 17 11 a10 10 0 0 1 -3 13 Z" fill="' + cloudG + '" stroke="#4A93C8" stroke-width="1"/>';
    s += rr(-18, -12, 36, 34, 3, c.g('#5C6B80', '#202A37'), '#101923', 1);
    for (var i = 0; i < 4; i++) s += rr(-15, -9 + i * 8, 30, 5.5, 1, c.g('#C6D3E1', '#8E9CAE'), '#5F6C7C', 0.4) +
      led(11, -6.2 + i * 8, i === 0 ? '#22C55E' : ac, 0.65);
    s += led(-11, 23, '#22C55E', 0.9);
    return s;
  };

  // 5G 基站
  A.base_station = function (c, ac) {
    var s = shadow(20, 28);
    s += '<path d="M-14 26 L-5 -18 H5 L14 26" fill="none" stroke="#7C8B9E" stroke-width="2"/>' +
      '<path d="M-11 12 H11M-9 0 H9M-7 -11 H7" stroke="#7C8B9E" stroke-width="1.1"/>' +
      '<path d="M-11 12 L5 -18M11 12 L-5 -18" stroke="#7C8B9E" stroke-width="0.8" opacity=".7"/>';
    s += rr(-13, -24, 7, 14, 1.5, c.g('#E8EEF6', '#B4C2D1'), '#7C8B9E', 0.7) +
      rr(6, -24, 7, 14, 1.5, c.g('#E8EEF6', '#B4C2D1'), '#7C8B9E', 0.7);
    s += rr(-3, -27, 6, 7, 1, '#9FADBD', '#6C7A8A', 0.5);
    s += '<path d="M-20 -20 a28 28 0 0 1 0 18" fill="none" stroke="' + ac + '" stroke-width="1.3" opacity=".55"/>' +
      '<path d="M-25 -25 a36 36 0 0 1 0 28" fill="none" stroke="' + ac + '" stroke-width="1.2" opacity=".3"/>' +
      '<path d="M20 -20 a28 28 0 0 0 0 18" fill="none" stroke="' + ac + '" stroke-width="1.3" opacity=".55"/>';
    s += txt(0, 27, '5G', 5, '#94A3B8', 'middle', 'font-weight="700"');
    return s;
  };

  A.cpe = function (c, ac) {
    var s = shadow(22, 24);
    s += ln(-14, -6, -20, -22, '#39465A', 1.8, 'stroke-linecap="round"') +
      ln(14, -6, 20, -22, '#39465A', 1.8, 'stroke-linecap="round"') +
      rr(-24, -6, 48, 22, 4, c.g('#F6F9FD', '#C5D2E0'), '#93A2B5', 1);
    s += rr(-21, -3, 26, 4, 2, '#FFFFFF', null, 0, 'opacity=".8"');
    s += led(-18, 8, '#22C55E', 0.9) + led(-13, 8, ac, 0.9) + led(-8, 8, '#F59E0B', 0.9);
    for (var i = 0; i < 4; i++) s += rr(2 + i * 5, 4, 3.4, 9 + i * 2.2, 1, ac, null, 0, 'opacity="' + (0.35 + i * 0.18) + '"');
    s += txt(12, 12, '5G CPE', 3.4, '#8C9BAE', 'middle');
    return s;
  };

  A.satellite = function (c, ac) {
    var s = shadow(26, 26);
    s += rr(-40, -8, 18, 16, 1.5, c.g('#4A6FA5', '#1E3550'), '#14263A', 0.8);
    s += rr(22, -8, 18, 16, 1.5, c.g('#4A6FA5', '#1E3550'), '#14263A', 0.8);
    for (var i = 1; i < 4; i++) s += ln(-40 + i * 4.5, -8, -40 + i * 4.5, 8, '#8FB4DE', 0.4, 'opacity=".6"');
    for (var j = 1; j < 4; j++) s += ln(22 + j * 4.5, -8, 22 + j * 4.5, 8, '#8FB4DE', 0.4, 'opacity=".6"');
    s += ln(-22, 0, -16, 0, '#94A3B8', 1.6) + ln(16, 0, 22, 0, '#94A3B8', 1.6);
    s += rr(-16, -12, 32, 24, 3, c.g('#E7EDF5', '#A9B7C7'), '#6E7C8E', 1);
    s += '<path d="M0 -12 v-8" stroke="#7C8B9E" stroke-width="1.4"/>' +
      '<path d="M-6 -20 h12 l-2 -5 h-8 Z" fill="' + c.g('#DDE6F1', '#A9B7C7') + '" stroke="#7C8B9E" stroke-width="0.6"/>';
    s += cir(0, 4, 4, '#3C4A5C', null, 0) + cir(0, 4, 2, ac, null, 0);
    return s;
  };

  A.drone = function (c, ac) {
    var s = shadow(26, 27);
    s += '<path d="M-16 -6 L-26 -14M16 -6 L26 -14M-16 6 L-26 14M16 6 L26 14" stroke="#6C7A8A" stroke-width="2.4" stroke-linecap="round"/>';
    [[-26, -14], [26, -14], [-26, 14], [26, 14]].forEach(function (p) {
      s += ell(p[0], p[1], 9, 2.6, '#B7C4D4', '#6C7A8A', 0.6) + cir(p[0], p[1], 1.2, '#4A5868');
    });
    s += rr(-14, -8, 28, 16, 6, c.g('#5D6B7E', '#232D39'), '#111A24', 1);
    s += cir(0, 0, 5, c.g('#39485B', '#101A25'), '#0B1220', 0.7) + cir(0, 0, 2.6, c.rg('#7FD1F7', '#12466A'), null, 0);
    s += led(9, 5, ac, 0.9);
    return s;
  };

  // 物联网关
  A.iot_gateway = function (c, ac) {
    var s = shadow(22, 26);
    s += rr(-18, -8, 36, 26, 4, c.g('#F1F6FB', '#C0CEDD'), '#8C9BAE', 1);
    s += rr(-14, -5, 28, 3, 1.4, '#FFFFFF', null, 0, 'opacity=".85"');
    s += led(-10, 6, '#22C55E', 1) + led(-5, 6, ac, 1) + led(0, 6, '#F59E0B', 1);
    s += ln(10, -8, 14, -22, '#94A3B8', 1.4) + cir(14, -23, 1.6, ac);
    [[-30, -14], [30, -10], [28, 12], [-28, 10]].forEach(function (p, i) {
      s += cir(p[0], p[1], 2, i === 1 ? ac : '#94A3B8') +
        '<path d="M' + (p[0] > 0 ? 18 : -18) + ' ' + (p[1] > 0 ? 8 : -2) + ' L' + p[0] + ' ' + p[1] +
        '" stroke="' + ac + '" stroke-width="0.8" opacity=".4" stroke-dasharray="2 2"/>';
    });
    return s;
  };

  /* =======================================================================
   * 三、其它模块的线条风格图形（保持原有设计）
   * ===================================================================== */

  function icon(color) {
    return 'fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  }

  function roundedBox(w, h, fill, stroke, rx) {
    rx = rx == null ? 10 : rx;
    return '<rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) +
      '" rx="' + rx + '" ry="' + rx + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
  }

  var drawers = {
    /* ============ 业务流程图 ============ */
    start: function (w, h, fill, stroke) {
      return '<rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="' + (h / 2) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
    },
    process: function (w, h, fill, stroke) {
      return '<rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="3" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
    },
    decision: function (w, h, fill, stroke) {
      var cx = w / 2, cy = h / 2;
      return '<path d="M ' + cx + ' 1 L ' + (w - 1) + ' ' + cy + ' L ' + cx + ' ' + (h - 1) + ' L 1 ' + cy + ' Z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
    },
    io: function (w, h, fill, stroke) {
      var off = 16;
      return '<path d="M ' + (1 + off) + ' 1 L ' + (w - 1) + ' 1 L ' + (w - 1 - off) + ' ' + (h - 1) + ' L 1 ' + (h - 1) + ' Z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
    },
    document: function (w, h, fill, stroke) {
      var x = 14, ww = w - 28, y = 1, hh = h - 2;
      return '<path d="M ' + x + ' ' + y + ' H ' + (x + ww) + ' V ' + (y + hh - 8) +
        ' Q ' + (x + ww * 0.75) + ' ' + (y + hh - 2) + ' ' + (x + ww * 0.5) + ' ' + (y + hh - 8) +
        ' Q ' + (x + ww * 0.25) + ' ' + (y + hh - 14) + ' ' + x + ' ' + (y + hh - 8) + ' Z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
    },
    connector: function (w, h, fill, stroke) {
      var r = Math.min(w, h) / 2 - 1;
      return '<circle cx="' + (w / 2) + '" cy="' + (h / 2) + '" r="' + r + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
    },
    delay: function (w, h, fill, stroke) {
      return '<rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="14" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
    },
    manual: function (w, h, fill, stroke) {
      var o = 14;
      return '<path d="M ' + (1 + o) + ' 1 L ' + (w - 1 - o) + ' 1 L ' + (w - 1) + ' ' + (h - 1) + ' L 1 ' + (h - 1) + ' Z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
    },
    data: function (w, h, fill, stroke) {
      var cx = w / 2, top = h * 0.12, bot = h * 0.88, rx = Math.min(30, w / 2 - 2), ry = 7;
      return '<path d="M ' + (cx - rx) + ' ' + top + ' A ' + rx + ' ' + ry + ' 0 0 1 ' + (cx + rx) + ' ' + top +
        ' L ' + (cx + rx) + ' ' + bot + ' A ' + rx + ' ' + ry + ' 0 0 1 ' + (cx - rx) + ' ' + bot + ' Z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>' +
        '<path d="M ' + (cx - rx) + ' ' + top + ' A ' + rx + ' ' + ry + ' 0 0 0 ' + (cx + rx) + ' ' + top + '" fill="none" stroke="' + stroke + '" stroke-width="2"/>';
    },

    /* ============ 架构图 ============ */
    web: function (w, h, fill, stroke, ic) {
      return roundedBox(w, h, fill, stroke, 10) +
        '<g transform="translate(' + (w / 2) + ',' + (h * 0.42) + ')" ' + icon(ic) + '>' +
        '<rect x="-17" y="-13" width="34" height="24" rx="2"/>' +
        '<line x1="-17" y1="-7" x2="17" y2="-7"/><circle cx="-13" cy="-10" r="1" fill="' + ic + '"/>' +
        '<circle cx="-9" cy="-10" r="1" fill="' + ic + '"/>' +
        '<path d="M-6 2h12M-6 7h8"/></g>';
    },
    gateway: function (w, h, fill, stroke, ic) {
      var cx = w / 2, cy = h * 0.42, r = Math.min(20, h * 0.3);
      return roundedBox(w, h, fill, stroke, 12) +
        '<g transform="translate(' + cx + ',' + cy + ')" ' + icon(ic) + '>' +
        '<path d="M0 -' + r + ' L' + r + ' -' + (r / 2) + ' L' + r + ' ' + (r / 2) + ' L0 ' + r + ' L-' + r + ' ' + (r / 2) + ' L-' + r + ' -' + (r / 2) + ' Z"/>' +
        '<path d="M-7 0h14M0 -7v14"/></g>';
    },
    service: function (w, h, fill, stroke, ic) {
      return roundedBox(w, h, fill, stroke, 11) +
        '<g transform="translate(' + (w / 2) + ',' + (h * 0.42) + ')" ' + icon(ic) + '>' +
        '<rect x="-16" y="-11" width="32" height="22" rx="4"/>' +
        '<circle cx="-8" cy="-3" r="2.4" fill="' + ic + '" stroke="none"/>' +
        '<circle cx="0" cy="-3" r="2.4" fill="' + ic + '" stroke="none"/>' +
        '<circle cx="8" cy="-3" r="2.4" fill="' + ic + '" stroke="none"/>' +
        '<path d="M-10 6h20"/></g>';
    },
    mq: function (w, h, fill, stroke, ic) {
      return roundedBox(w, h, fill, stroke, 10) +
        '<g transform="translate(' + (w / 2) + ',' + (h * 0.42) + ')" ' + icon(ic) + '>' +
        '<rect x="-17" y="-11" width="34" height="9" rx="2"/>' +
        '<rect x="-17" y="1" width="34" height="9" rx="2"/>' +
        '<path d="M-17 -6.5l6 4 6-4m-12 12.5 6 4 6-4" fill="none"/></g>';
    },
    cache: function (w, h, fill, stroke, ic) {
      return roundedBox(w, h, fill, stroke, 10) +
        '<g transform="translate(' + (w / 2) + ',' + (h * 0.42) + ')" ' + icon(ic) + '>' +
        '<path d="M2 -15 L-9 2 H0 L-3 15 L10 -4 H1 Z" fill="' + ic + '" fill-opacity=".18"/></g>';
    },
    lb: function (w, h, fill, stroke, ic) {
      return roundedBox(w, h, fill, stroke, 10) +
        '<g transform="translate(' + (w / 2) + ',' + (h * 0.42) + ')" ' + icon(ic) + '>' +
        '<path d="M-16 0h10m0 0 5-9m-5 9 5 9"/><circle cx="-16" cy="0" r="2"/>' +
        '<circle cx="9" cy="-9" r="2.3"/><circle cx="9" cy="9" r="2.3"/></g>';
    },
    storage: function (w, h, fill, stroke, ic) {
      return roundedBox(w, h, fill, stroke, 10) +
        '<g transform="translate(' + (w / 2) + ',' + (h * 0.42) + ')" ' + icon(ic) + '>' +
        '<path d="M0 -14 C10 -14 15 -9 15 -4 C15 4 8 14 0 14 C-8 14 -15 4 -15 -4 C-15 -9 -10 -14 0 -14 Z"/>' +
        '<path d="M-15 -4h30M-9 5c3 2 15 2 18 0"/></g>';
    },
    config: function (w, h, fill, stroke, ic) {
      return roundedBox(w, h, fill, stroke, 10) +
        '<g transform="translate(' + (w / 2) + ',' + (h * 0.42) + ')" ' + icon(ic) + '>' +
        '<path d="M-14 -7h28M-14 0h28M-14 7h28"/>' +
        '<circle cx="-6" cy="-7" r="3" fill="' + fill + '"/><circle cx="7" cy="0" r="3" fill="' + fill + '"/>' +
        '<circle cx="-2" cy="7" r="3" fill="' + fill + '"/></g>';
    },
    auth: function (w, h, fill, stroke, ic) {
      return roundedBox(w, h, fill, stroke, 10) +
        '<g transform="translate(' + (w / 2) + ',' + (h * 0.42) + ')" ' + icon(ic) + '>' +
        '<rect x="-10" y="-3" width="20" height="16" rx="3"/>' +
        '<path d="M-6 -3v-5a6 6 0 0 1 12 0v5"/><circle cx="0" cy="5" r="2" fill="' + ic + '" stroke="none"/></g>';
    },
    apidb: function (w, h, fill, stroke) {
      var cx = w / 2, top = h * 0.2, bot = h * 0.68, rx = 24, ry = 7;
      return '<path d="M ' + (cx - rx) + ' ' + top + ' A ' + rx + ' ' + ry + ' 0 0 1 ' + (cx + rx) + ' ' + top +
        ' L ' + (cx + rx) + ' ' + bot + ' A ' + rx + ' ' + ry + ' 0 0 1 ' + (cx - rx) + ' ' + bot + ' Z" ' +
        'fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>' +
        '<path d="M ' + (cx - rx) + ' ' + top + ' A ' + rx + ' ' + ry + ' 0 0 0 ' + (cx + rx) + ' ' + top + '" fill="none" stroke="' + stroke + '" stroke-width="2"/>' +
        '<path d="M ' + (cx - rx) + ' ' + (top + 15) + ' A ' + rx + ' ' + ry + ' 0 0 0 ' + (cx + rx) + ' ' + (top + 15) + '" fill="none" stroke="' + stroke + '" stroke-width="1.3" opacity=".7"/>';
    },

    /* ============ 时序图参与者 ============ */
    seqdb: function (w, h, fill, stroke) {
      var cx = w / 2, top = h * 0.2, bot = h * 0.72, rx = 24, ry = 7;
      return '<path d="M ' + (cx - rx) + ' ' + top + ' A ' + rx + ' ' + ry + ' 0 0 1 ' + (cx + rx) + ' ' + top +
        ' L ' + (cx + rx) + ' ' + bot + ' A ' + rx + ' ' + ry + ' 0 0 1 ' + (cx - rx) + ' ' + bot + ' Z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>' +
        '<path d="M ' + (cx - rx) + ' ' + top + ' A ' + rx + ' ' + ry + ' 0 0 0 ' + (cx + rx) + ' ' + top + '" fill="none" stroke="' + stroke + '" stroke-width="2"/>';
    },
    actor: function (w, h, fill, stroke, ic) {
      return roundedBox(w, h, fill, stroke, 9) +
        '<g transform="translate(' + (w / 2) + ',' + (h * 0.34) + ')" ' + icon(ic) + '>' +
        '<circle cx="0" cy="-8" r="4"/><path d="M0 -4v10M-8 0h16M0 6l-6 8M0 6l6 8"/></g>';
    },
    participant: function (w, h, fill, stroke, ic) {
      return roundedBox(w, h, fill, stroke, 8) +
        '<g transform="translate(' + (w / 2) + ',' + (h * 0.36) + ')" ' + icon(ic) + '>' +
        '<rect x="-12" y="-8" width="24" height="16" rx="3"/><path d="M-8 1h16"/></g>';
    },
    boundary: function (w, h, fill, stroke, ic) {
      return roundedBox(w, h, fill, stroke, 8) +
        '<g transform="translate(' + (w / 2) + ',' + (h * 0.36) + ')" ' + icon(ic) + '>' +
        '<path d="M-12 -9h24v18h-24z"/><path d="M-12 -2h24"/></g>';
    },

    /* ============ 思维导图 ============ */
    mroot: function (w, h, fill, stroke) {
      return '<rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="' + (h / 2) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>' +
        '<rect x="8" y="' + (h / 2 - 1) + '" width="' + (w - 16) + '" height="2" rx="1" fill="#fff" fill-opacity=".18"/>';
    },
    mbranch: function (w, h, fill, stroke) {
      return '<rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="9" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>' +
        '<rect x="1" y="6" width="5" height="' + (h - 12) + '" rx="2.5" fill="' + stroke + '"/>';
    },
    mleaf: function (w, h, fill, stroke) {
      return '<rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="7" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
    },
    mnote: function (w, h, fill, stroke) {
      return '<path d="M2 2 H' + (w - 12) + ' L' + (w - 2) + ' 12 V' + (h - 2) + ' H2 Z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2" stroke-linejoin="round"/>' +
        '<path d="M' + (w - 12) + ' 2 V12 H' + (w - 2) + '" fill="none" stroke="' + stroke + '" stroke-width="2"/>';
    }
  };

  /* =======================================================================
   * 四、拓扑节点合成：卡片底 + 写实插画 + 名称
   * ===================================================================== */

  function composeTopo(type, w, h, fill, stroke, accent, sw) {
    var ctx = newCtx();
    var art = A[type] ? A[type](ctx, accent || stroke, fill, stroke) : '';
    var scale = Math.min((w - 14) / 100, (h - 32) / 62, 1.4);
    var cy = (h - 24) / 2 + 2;
    // 卡片底色由节点填充色派生：浅色底板 + 顶部微高光，深色填充时文字仍保持高对比
    var top = mix(fill, '#FFFFFF', 0.3);
    var bot = mix(fill, '#0F172A', 0.03);
    var card = rr(1, 1, w - 2, h - 2, 13, ctx.g(top, bot), stroke, sw, 'stroke-opacity="0.34"');
    var gloss = '<path d="M15 2.6 H' + (w - 15) + '" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="1.3" stroke-linecap="round"/>';
    return '<defs>' + ctx.defs.join('') + '</defs>' + card + gloss +
      '<g transform="translate(' + (w / 2) + ',' + cy + ') scale(' + scale.toFixed(3) + ')">' + art + '</g>';
  }

  /* =======================================================================
   * 五、形状元数据
   * ===================================================================== */

  // labelInside: 文字绘制在形状内部; labelY: 文字位置比例
  var defs = [
    // ---------- 拓扑图 · 网络设备 ----------
    { type: 'router',            name: '无线路由器', module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#E0F2FE', stroke: '#0284C7', labelInside: true, labelY: 0.9 },
    { type: 'router3',           name: '核心路由器', module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#FEF3C7', stroke: '#D97706', labelInside: true, labelY: 0.9 },
    { type: 'switch',            name: '接入交换机', module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#DCFCE7', stroke: '#16A34A', labelInside: true, labelY: 0.9 },
    { type: 'switch_l3',         name: '三层交换机', module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#DCFCE7', stroke: '#15803D', labelInside: true, labelY: 0.9 },
    { type: 'switch_poe',        name: 'PoE 交换机', module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#FEF9C3', stroke: '#CA8A04', labelInside: true, labelY: 0.9 },
    { type: 'industrial_switch', name: '工业交换机', module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#E7E5E4', stroke: '#57534E', labelInside: true, labelY: 0.9 },
    { type: 'firewall',          name: '防火墙',     module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#FEE2E2', stroke: '#DC2626', labelInside: true, labelY: 0.9 },
    { type: 'ids',               name: '入侵防御',   module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#FFE4E6', stroke: '#E11D48', labelInside: true, labelY: 0.9 },
    { type: 'lb_topo',           name: '负载均衡',   module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#CFFAFE', stroke: '#0891B2', labelInside: true, labelY: 0.9 },
    { type: 'ac',                name: '无线控制器', module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#CCFBF1', stroke: '#0D9488', labelInside: true, labelY: 0.9 },
    { type: 'modem',             name: '光猫 ONU',   module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#F0FDF4', stroke: '#16A34A', labelInside: true, labelY: 0.9 },
    { type: 'olt',               name: 'OLT 光端机', module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#ECFDF5', stroke: '#059669', labelInside: true, labelY: 0.9 },
    { type: 'wifi',              name: '吸顶无线AP', module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#CFFAFE', stroke: '#0891B2', labelInside: true, labelY: 0.9 },
    { type: 'ap_outdoor',        name: '室外AP',     module: 'topology', cat: '网络设备', w: 124, h: 86, fill: '#E0F2FE', stroke: '#0369A1', labelInside: true, labelY: 0.9 },

    // ---------- 拓扑图 · 终端与办公 ----------
    { type: 'pc',         name: '台式电脑',   module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#F1F5F9', stroke: '#475569', labelInside: true, labelY: 0.9 },
    { type: 'workstation',name: '图形工作站', module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#F1F5F9', stroke: '#334155', labelInside: true, labelY: 0.9 },
    { type: 'laptop',     name: '笔记本电脑', module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#F1F5F9', stroke: '#475569', labelInside: true, labelY: 0.9 },
    { type: 'tablet',     name: '平板电脑',   module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#F8FAFC', stroke: '#64748B', labelInside: true, labelY: 0.9 },
    { type: 'phone',      name: '智能手机',   module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#CCFBF1', stroke: '#0D9488', labelInside: true, labelY: 0.9 },
    { type: 'printer',    name: '打印机',     module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#FEF9C3', stroke: '#CA8A04', labelInside: true, labelY: 0.9 },
    { type: 'scanner',    name: '扫描仪',     module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#F1F5F9', stroke: '#475569', labelInside: true, labelY: 0.9 },
    { type: 'ip_phone',   name: 'IP 电话',    module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#E0E7FF', stroke: '#4F46E5', labelInside: true, labelY: 0.9 },
    { type: 'tv',         name: '会议大屏',   module: 'topology', cat: '终端与办公', w: 132, h: 88, fill: '#E0E7FF', stroke: '#4338CA', labelInside: true, labelY: 0.9 },
    { type: 'projector',  name: '投影仪',     module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#F8FAFC', stroke: '#64748B', labelInside: true, labelY: 0.9 },
    { type: 'camera',     name: '枪机摄像头', module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#FFEDD5', stroke: '#EA580C', labelInside: true, labelY: 0.9 },
    { type: 'camera_dome',name: '球机摄像头', module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#FFEDD5', stroke: '#C2410C', labelInside: true, labelY: 0.9 },
    { type: 'nvr',        name: '录像机 NVR', module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#FEE2E2', stroke: '#B91C1C', labelInside: true, labelY: 0.9 },
    { type: 'access_ctrl',name: '门禁控制器', module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#DCFCE7', stroke: '#15803D', labelInside: true, labelY: 0.9 },
    { type: 'speaker',    name: '广播音柱',   module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#E2E8F0', stroke: '#475569', labelInside: true, labelY: 0.9 },
    { type: 'sensor',     name: '环境传感器', module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#ECFDF5', stroke: '#059669', labelInside: true, labelY: 0.9 },
    { type: 'pos',        name: '收银终端',   module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#E0F2FE', stroke: '#0284C7', labelInside: true, labelY: 0.9 },
    { type: 'kiosk',      name: '自助终端',   module: 'topology', cat: '终端与办公', w: 124, h: 86, fill: '#E0F2FE', stroke: '#0369A1', labelInside: true, labelY: 0.9 },

    // ---------- 拓扑图 · 机房与存储 ----------
    { type: 'server',     name: '塔式服务器', module: 'topology', cat: '机房与存储', w: 124, h: 88, fill: '#EDE9FE', stroke: '#7C3AED', labelInside: true, labelY: 0.9 },
    { type: 'blade',      name: '机架服务器', module: 'topology', cat: '机房与存储', w: 124, h: 86, fill: '#EDE9FE', stroke: '#6D28D9', labelInside: true, labelY: 0.9 },
    { type: 'rack',       name: '服务器机柜', module: 'topology', cat: '机房与存储', w: 112, h: 96, fill: '#EEF2F7', stroke: '#475569', labelInside: true, labelY: 0.9 },
    { type: 'database',   name: '数据库',     module: 'topology', cat: '机房与存储', w: 124, h: 88, fill: '#F3E8FF', stroke: '#9333EA', labelInside: true, labelY: 0.9 },
    { type: 'nas',        name: 'NAS 存储',   module: 'topology', cat: '机房与存储', w: 124, h: 86, fill: '#F3E8FF', stroke: '#7E22CE', labelInside: true, labelY: 0.9 },
    { type: 'san',        name: '存储阵列',   module: 'topology', cat: '机房与存储', w: 128, h: 86, fill: '#F3E8FF', stroke: '#6B21A8', labelInside: true, labelY: 0.9 },
    { type: 'ups',        name: 'UPS 电源',   module: 'topology', cat: '机房与存储', w: 124, h: 88, fill: '#FEF3C7', stroke: '#B45309', labelInside: true, labelY: 0.9 },
    { type: 'patch_panel',name: '配线架',     module: 'topology', cat: '机房与存储', w: 124, h: 86, fill: '#F1F5F9', stroke: '#334155', labelInside: true, labelY: 0.9 },

    // ---------- 拓扑图 · 云端与广域 ----------
    { type: 'cloud',       name: '云 / 互联网', module: 'topology', cat: '云端与广域', w: 128, h: 86, fill: '#E0F2FE', stroke: '#0284C7', labelInside: true, labelY: 0.9 },
    { type: 'internet',    name: '互联网骨干', module: 'topology', cat: '云端与广域', w: 124, h: 88, fill: '#E0F2FE', stroke: '#1D4ED8', labelInside: true, labelY: 0.9 },
    { type: 'cloud_server',name: '云主机',     module: 'topology', cat: '云端与广域', w: 124, h: 88, fill: '#E0F2FE', stroke: '#2563EB', labelInside: true, labelY: 0.9 },
    { type: 'base_station',name: '5G 基站',    module: 'topology', cat: '云端与广域', w: 124, h: 92, fill: '#EDE9FE', stroke: '#7C3AED', labelInside: true, labelY: 0.9 },
    { type: 'cpe',         name: '5G CPE',     module: 'topology', cat: '云端与广域', w: 124, h: 86, fill: '#EDE9FE', stroke: '#6D28D9', labelInside: true, labelY: 0.9 },
    { type: 'satellite',   name: '卫星通信',   module: 'topology', cat: '云端与广域', w: 130, h: 86, fill: '#E0F2FE', stroke: '#0369A1', labelInside: true, labelY: 0.9 },
    { type: 'drone',       name: '无人机',     module: 'topology', cat: '云端与广域', w: 124, h: 88, fill: '#F1F5F9', stroke: '#475569', labelInside: true, labelY: 0.9 },
    { type: 'iot_gateway', name: '物联网关',   module: 'topology', cat: '云端与广域', w: 124, h: 86, fill: '#ECFDF5', stroke: '#0F766E', labelInside: true, labelY: 0.9 },

    // ---------- 业务流程图 ----------
    { type: 'start',    name: '开始/结束', module: 'flow', cat: '流程节点', w: 120, h: 54, fill: '#DCFCE7', stroke: '#16A34A', labelInside: true, labelY: 0.63, plain: true },
    { type: 'process',  name: '处理',     module: 'flow', cat: '流程节点', w: 130, h: 60, fill: '#DBEAFE', stroke: '#2563EB', labelInside: true, labelY: 0.62, plain: true },
    { type: 'decision', name: '判断',     module: 'flow', cat: '流程节点', w: 130, h: 78, fill: '#FEF3C7', stroke: '#D97706', labelInside: true, labelY: 0.62, plain: true },
    { type: 'io',       name: '输入/输出', module: 'flow', cat: '流程节点', w: 140, h: 60, fill: '#CFFAFE', stroke: '#0891B2', labelInside: true, labelY: 0.62, plain: true },
    { type: 'document', name: '文档',     module: 'flow', cat: '数据与文档', w: 130, h: 66, fill: '#F1F5F9', stroke: '#475569', labelInside: true, labelY: 0.58, plain: true },
    { type: 'data',     name: '数据存储', module: 'flow', cat: '数据与文档', w: 120, h: 72, fill: '#EDE9FE', stroke: '#7C3AED', labelInside: true, labelY: 0.62, plain: true },
    { type: 'connector',name: '连接点',   module: 'flow', cat: '辅助节点', w: 52, h: 52, fill: '#FCE7F3', stroke: '#DB2777', labelInside: false, plain: true },
    { type: 'delay',    name: '延迟',     module: 'flow', cat: '辅助节点', w: 120, h: 56, fill: '#FFEDD5', stroke: '#EA580C', labelInside: true, labelY: 0.63, plain: true },
    { type: 'manual',   name: '手工操作', module: 'flow', cat: '辅助节点', w: 130, h: 60, fill: '#F3E8FF', stroke: '#9333EA', labelInside: true, labelY: 0.62, plain: true },
    // ---------- 架构图 ----------
    { type: 'web',      name: '前端应用', module: 'arch', cat: '接入与网关', w: 124, h: 70, fill: '#DBEAFE', stroke: '#2563EB', labelInside: true, labelY: 0.9 },
    { type: 'lb',       name: '负载均衡', module: 'arch', cat: '接入与网关', w: 124, h: 70, fill: '#CFFAFE', stroke: '#0891B2', labelInside: true, labelY: 0.9 },
    { type: 'gateway',  name: 'API 网关', module: 'arch', cat: '接入与网关', w: 124, h: 70, fill: '#E0E7FF', stroke: '#4F46E5', labelInside: true, labelY: 0.9 },
    { type: 'auth',     name: '认证服务', module: 'arch', cat: '业务服务', w: 124, h: 70, fill: '#CCFBF1', stroke: '#0D9488', labelInside: true, labelY: 0.9 },
    { type: 'service',  name: '微服务',   module: 'arch', cat: '业务服务', w: 124, h: 70, fill: '#DCFCE7', stroke: '#16A34A', labelInside: true, labelY: 0.9 },
    { type: 'config',   name: '配置中心', module: 'arch', cat: '业务服务', w: 124, h: 70, fill: '#FCE7F3', stroke: '#DB2777', labelInside: true, labelY: 0.9 },
    { type: 'mq',       name: '消息队列', module: 'arch', cat: '数据与中间件', w: 124, h: 70, fill: '#FEF3C7', stroke: '#D97706', labelInside: true, labelY: 0.9 },
    { type: 'cache',    name: '缓存',     module: 'arch', cat: '数据与中间件', w: 124, h: 70, fill: '#FFEDD5', stroke: '#EA580C', labelInside: true, labelY: 0.9 },
    { type: 'apidb',    name: '数据库',   module: 'arch', cat: '数据与中间件', w: 124, h: 70, fill: '#F3E8FF', stroke: '#9333EA', labelInside: true, labelY: 0.92 },
    { type: 'storage',  name: '对象存储', module: 'arch', cat: '数据与中间件', w: 124, h: 70, fill: '#F1F5F9', stroke: '#475569', labelInside: true, labelY: 0.9 },
    // ---------- 时序图参与者 ----------
    { type: 'actor',       name: '用户',     module: 'sequence', cat: '交互角色', w: 132, h: 54, fill: '#DBEAFE', stroke: '#2563EB', labelInside: true, labelY: 0.86, plain: true },
    { type: 'boundary',    name: '边界',     module: 'sequence', cat: '交互角色', w: 132, h: 54, fill: '#FEF3C7', stroke: '#D97706', labelInside: true, labelY: 0.86, plain: true },
    { type: 'participant', name: '服务',     module: 'sequence', cat: '系统对象', w: 132, h: 54, fill: '#EDE9FE', stroke: '#7C3AED', labelInside: true, labelY: 0.86, plain: true },
    { type: 'seqdb',       name: '数据库',   module: 'sequence', cat: '系统对象', w: 132, h: 54, fill: '#DCFCE7', stroke: '#16A34A', labelInside: true, labelY: 0.86, plain: true },
    // ---------- 思维导图 ----------
    { type: 'mroot',   name: '中心主题', module: 'mind', cat: '主题节点', w: 164, h: 56, fill: '#4F46E5', stroke: '#4338CA', labelInside: true, labelY: 0.63, plain: true },
    { type: 'mbranch', name: '分支主题', module: 'mind', cat: '主题节点', w: 136, h: 46, fill: '#EEF2FF', stroke: '#6366F1', labelInside: true, labelY: 0.64, plain: true },
    { type: 'mleaf',   name: '子主题',   module: 'mind', cat: '主题节点', w: 120, h: 40, fill: '#F8FAFC', stroke: '#94A3B8', labelInside: true, labelY: 0.65, plain: true },
    { type: 'mnote',   name: '备注',     module: 'mind', cat: '辅助节点', w: 120, h: 42, fill: '#FFFBEB', stroke: '#F59E0B', labelInside: true, labelY: 0.65, plain: true }
  ];

  var byType = {};
  defs.forEach(function (d) { byType[d.type] = d; });

  function getDef(type) { return byType[type]; }

  // 绘制形状主体（不含文字）；border 为外轮廓粗细
  function renderShape(type, w, h, fill, stroke, iconColor, border) {
    var sw = border == null ? 2 : border;
    if (A[type] && byType[type] && byType[type].module === 'topology') {
      return composeTopo(type, w, h, fill, stroke, iconColor || stroke, sw);
    }
    var fn = drawers[type];
    var markup;
    if (!fn) {
      markup = '<rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="6" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
    } else {
      markup = fn(w, h, fill, stroke, iconColor || stroke);
    }
    if (sw !== 2) markup = markup.replace('stroke-width="2"', 'stroke-width="' + sw + '"');
    return markup;
  }

  // 依据填充色计算一个合适的文字颜色（深色填充用白字）
  function textColor(fill) {
    if (!fill || fill === 'none') return '#0F172A';
    var m = /^#([0-9a-fA-F]{6})$/.exec(fill);
    if (!m) return '#0F172A';
    var r = parseInt(m[1].substr(0, 2), 16), g = parseInt(m[1].substr(2, 2), 16), b = parseInt(m[1].substr(4, 2), 16);
    var lum = (0.299 * r + 0.587 * g + 0.114 * b);
    return lum < 150 ? '#FFFFFF' : '#0F172A';
  }

  // —— 长名称自动换行（画布渲染与 SVG 导出共用同一套逻辑）——
  // 根因修复：单行长名称会把文字与透明命中区横向撑到数百像素宽，
  // 盖住旁边图标的名称/点击区，表现为“改了一两个名字后其他图标点不中”。
  // 按图标宽度折行后，命中区收敛回图标附近，邻居不再被劫持。
  var LABEL_MAX = 50; // 单个图标名称最大字符数
  function wrapLabel(label, fs, maxW) {
    var chars = Array.from(String(label == null ? '' : label));
    if (!chars.length) return [''];
    if (!(maxW > 0)) maxW = 120;
    if (!(fs > 0)) fs = 12;
    function cw(ch) {
      var c = ch.codePointAt(0);
      var wide = (c >= 0x1100 && c <= 0x115F) || (c >= 0x2E80 && c <= 0xA4CF) ||
        (c >= 0xAC00 && c <= 0xD7A3) || (c >= 0xF900 && c <= 0xFAFF) ||
        (c >= 0xFE30 && c <= 0xFE4F) || (c >= 0xFF00 && c <= 0xFFEF) || c >= 0x20000;
      return wide ? fs : fs * 0.58; // 全角≈字号，半角≈0.58 字号（略保守，宁早折行不溢出）
    }
    var lines = [], cur = '', w = 0, i, ch, cwi;
    for (i = 0; i < chars.length; i++) {
      ch = chars[i]; cwi = cw(ch);
      if (cur && w + cwi > maxW) { lines.push(cur); cur = ch; w = cwi; }
      else { cur += ch; w += cwi; }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }
  // 返回折行结果与首行基线：center=true 时整块相对 anchorY 垂直居中（盒子类形状），
  // 否则首行在 anchorY、其余行向下延伸（图标类形状 / 图标下方名称）
  function labelLines(label, fs, maxW, anchorY, center) {
    var lines = wrapLabel(label, fs, maxW);
    var lh = Math.round(fs * 1.3 * 10) / 10;
    var y0 = center ? anchorY - (lines.length - 1) * lh / 2 : anchorY;
    return { lines: lines, lh: lh, y0: y0 };
  }

  global.Shapes = {
    defs: defs,
    getDef: getDef,
    render: renderShape,
    textColor: textColor,
    realisticTypes: Object.keys(A),
    LABEL_MAX: LABEL_MAX,
    wrapLabel: wrapLabel,
    labelLines: labelLines
  };
})(window);
