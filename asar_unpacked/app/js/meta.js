/*
 * meta.js - 网络层级 / 网络域 元数据
 * 局域网 / 城域网 / 广域网 用于「建网范围」；公网 / 专网 / WiFi 用于「组网域」。
 */
(function (global) {
  'use strict';

  var SCOPES = {
    lan: { key: 'lan', name: '局域网', short: 'LAN', color: '#16A34A', bg: '#DCFCE7', desc: '本地范围为内网互联' },
    man: { key: 'man', name: '城域网', short: 'MAN', color: '#2563EB', bg: '#DBEAFE', desc: '跨园区 / 城市互联' },
    wan: { key: 'wan', name: '广域网', short: 'WAN', color: '#7C3AED', bg: '#EDE9FE', desc: '跨地域长途互联' }
  };

  var DOMAINS = {
    public:  { key: 'public',  name: '公网',     short: '公网', color: '#2563EB', bg: '#DBEAFE', desc: '互联网可达' },
    private: { key: 'private', name: '专网',     short: '专网', color: '#16A34A', bg: '#DCFCE7', desc: '内网 / 专线私有' },
    wifi:    { key: 'wifi',    name: 'WiFi热点', short: 'WiFi', color: '#EA580C', bg: '#FFEDD5', desc: '无线接入覆盖' }
  };

  global.TuPuMeta = {
    SCOPES: SCOPES,
    DOMAINS: DOMAINS,
    scope: function (key) { return SCOPES[key] || null; },
    domain: function (key) { return DOMAINS[key] || null; }
  };
})(window);
