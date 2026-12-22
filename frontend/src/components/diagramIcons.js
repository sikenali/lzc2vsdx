// 6 类图表图标：24×24 viewBox，currentColor，描边 1.6–1.8。
// 流程图/时序图/架构图复用 TuoPu Studio 模块 tab 的图标；组成图/关系图/泳道图为同风格新增。

const SVG_ATTRS = 'viewBox="0 0 24 24" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg"'

export const DIAGRAM_ICONS = {
  // 业务流程图：两个圆角矩形 + 箭头（TuoPu）
  flowchart: `<svg ${SVG_ATTRS}><rect x="2.5" y="8" width="6" height="6" rx="3" stroke="currentColor" stroke-width="1.8"/><rect x="15.5" y="8" width="6" height="6" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 11h7" stroke="currentColor" stroke-width="1.8"/><path d="m13 8.5 2.5 2.5L13 13.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,

  // 时序图：三条虚线生命线 + 消息箭头（TuoPu）
  sequence: `<svg ${SVG_ATTRS}><path d="M5 3v18M12 3v18M19 3v18" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.5 2.5"/><rect x="2" y="3" width="6" height="4" rx="1" fill="currentColor" opacity=".85"/><rect x="9" y="3" width="6" height="4" rx="1" fill="currentColor" opacity=".85"/><rect x="16" y="3" width="6" height="4" rx="1" fill="currentColor" opacity=".85"/><path d="M5 11h7m0 0-2.5-2M12 11l-2.5 2M12 17H5m0 0 2.5-2M5 17l2.5 2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,

  // 架构图：三层堆叠（TuoPu）
  architecture: `<svg ${SVG_ATTRS}><path d="m12 3 9 5-9 5-9-5 9-5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m3 12 9 5 9-5M3 16.5l9 5 9-5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,

  // 组成图：中央方块 + 四向放射子块
  composition: `<svg ${SVG_ATTRS}><rect x="9" y="9" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.6"/><rect x="2" y="2" width="4.5" height="4.5" rx="1" stroke="currentColor" stroke-width="1.6"/><rect x="17.5" y="2" width="4.5" height="4.5" rx="1" stroke="currentColor" stroke-width="1.6"/><rect x="2" y="17.5" width="4.5" height="4.5" rx="1" stroke="currentColor" stroke-width="1.6"/><rect x="17.5" y="17.5" width="4.5" height="4.5" rx="1" stroke="currentColor" stroke-width="1.6"/><path d="M6.5 6.5 9 9m6 0 2.5-2.5M6.5 17.5 9 15m6 0 2.5 2.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,

  // 关系图：两个实体框 + 中间关系菱形
  component: `<svg ${SVG_ATTRS}><rect x="1.5" y="7" width="6" height="10" rx="1.5" stroke="currentColor" stroke-width="1.6"/><rect x="16.5" y="7" width="6" height="10" rx="1.5" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 12h2m5 0h2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="m12 9.5 2.5 2.5-2.5 2.5-2.5-2.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`,

  // 泳道图：三条横向泳道 + 跨泳道流程节点
  swimlane: `<svg ${SVG_ATTRS}><rect x="2" y="3" width="20" height="5" rx="1.5" stroke="currentColor" stroke-width="1.6"/><rect x="2" y="9.5" width="20" height="5" rx="1.5" stroke="currentColor" stroke-width="1.6"/><rect x="2" y="16" width="20" height="5" rx="1.5" stroke="currentColor" stroke-width="1.6"/><rect x="4.5" y="4" width="3" height="3" rx="0.8" fill="currentColor"/><rect x="10.5" y="10.5" width="3" height="3" rx="0.8" fill="currentColor"/><rect x="16.5" y="17" width="3" height="3" rx="0.8" fill="currentColor"/><path d="M6 7v2h6m0 0v1.5m0 2v2h4.5m0 0v1.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" opacity=".6"/></svg>`,
}
