import { reactive } from 'vue'

// 6 类 → TuoPu 模块 + 模板（Global Constraints 映射表）
export const ICON_CATEGORIES = [
  { key: 'flowchart',    label: '流程图', icon: 'ri-flow-chart',         module: 'flow',     template: 'flow-simple' },
  { key: 'sequence',     label: '时序图', icon: 'ri-time-line',          module: 'sequence' },
  { key: 'composition',  label: '组成图', icon: 'ri-stack-line',         module: 'topology', template: 'star' },
  { key: 'component',    label: '关系图', icon: 'ri-links-line',         module: 'topology', template: 'mesh' },
  { key: 'architecture', label: '架构图', icon: 'ri-building-2-line',    module: 'arch' },
  { key: 'swimlane',     label: '泳道图', icon: 'ri-layout-column-line', module: 'flow',   template: 'flow-swimlane' },
]

// 当前激活分类：AppHeader 分类栏 与 IconStudioView iframe 联动（一处状态，两端共享）
const state = reactive({ active: ICON_CATEGORIES[0].key })

export function useIconStudio() {
  return {
    categories: ICON_CATEGORIES,
    state,
    setActive(key) {
      if (ICON_CATEGORIES.some((c) => c.key === key)) state.active = key
    },
  }
}
