<template>
  <div class="text-page">
    <!-- ── 左：6 类图表分类 ── -->
    <aside class="left-column">
      <div class="type-header">
        <div class="section-title-row">
          <span class="title-bar"></span>
          <span class="title-text">选择图表类型</span>
          <span class="title-desc">单选，发送后按所选类型生成</span>
        </div>
        <div class="selected-count"><span>已选</span><strong>1</strong><span>项</span></div>
      </div>

      <div class="type-list">
        <TypeCard
          v-for="item in types"
          :key="item.key"
          :item="item"
          :active="selected === item.key"
          @select="selected = $event"
        />
      </div>
    </aside>

    <!-- ── 右：AI 对话框 ── -->
    <aside class="right-column">
      <AIChatPanel
        :selected-type="selected"
        :parse-model="model"
        @update:parse-model="model = $event"
        @generated="onGenerated"
      />
    </aside>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import TypeCard from '../components/TypeCard.vue'
import AIChatPanel from '../components/AIChatPanel.vue'
import { DIAGRAM_ICONS } from '../components/diagramIcons'
import { loadLastInput } from '../api/store'

const router = useRouter()

/* §2.3.2 brand 色板对应 6 类图表 */
const types = [
  { key: 'flowchart',    title: '流程图',  desc: '节点流转与分支',  icon: 'ri-flow-chart',         iconColor: 'var(--brand-gold)',  iconBg: 'rgba(255,179,71,0.1)',     svg: DIAGRAM_ICONS.flowchart },
  { key: 'sequence',     title: '时序图',  desc: '参与者消息交互',  icon: 'ri-time-line',          iconColor: 'var(--brand-blue)',  iconBg: 'rgba(74,158,255,0.1)',     svg: DIAGRAM_ICONS.sequence },
  { key: 'composition',  title: '组成图',  desc: '模块构成拆解',    icon: 'ri-stack-line',         iconColor: 'var(--tech-cyan)',    iconBg: 'rgba(var(--tech-cyan-rgb),0.1)', svg: DIAGRAM_ICONS.composition },
  { key: 'component',    title: '关系图',  desc: '实体关联映射',    icon: 'ri-links-line',         iconColor: 'var(--brand-green)',  iconBg: 'rgba(0,168,120,0.1)',      svg: DIAGRAM_ICONS.component },
  { key: 'architecture', title: '架构图',  desc: '分层系统架构',    icon: 'ri-building-2-line',    iconColor: 'var(--ink-3)',        iconBg: 'rgba(148,163,184,0.1)',    svg: DIAGRAM_ICONS.architecture },
  { key: 'swimlane',     title: '泳道图',  desc: '跨角色流程泳道',  icon: 'ri-layout-column-line', iconColor: 'var(--brand-red)',    iconBg: 'rgba(255,77,109,0.1)',     svg: DIAGRAM_ICONS.swimlane },
]

const selected = ref('flowchart')
const model = ref('c2vsdx-graph-v2')

onMounted(() => {
  const last = loadLastInput()
  if (last?.mode === 'text' && types.some((t) => t.key === last.diagram_type)) {
    selected.value = last.diagram_type
  }
})

function onGenerated(payload) {
  if (payload?.jobId) router.push(`/result/${payload.jobId}`)
}
</script>

<style scoped>
.text-page {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  gap: 24px;
  width: 100%;
  max-width: 860px;
  margin: 0 auto;
  height: calc(100vh - 170px - var(--titlebar-h, 0px));
  min-height: 560px;
}

/* ── 左栏：6 类图表分类 ── */
.left-column {
  width: 300px;
  flex: none;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding-top: 4px;
}

.type-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
  margin-bottom: 10px;
}

.selected-count {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--ink-4);
}

.selected-count strong {
  color: var(--tech-cyan);
  font-weight: 600;
  font-family: var(--font-mono);
}

.type-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 2px;
}

/* ── 右栏：AI 对话框 ── */
.right-column {
  width: 420px;
  flex: none;
  min-height: 0;
  display: flex;
  padding-top: 4px;
}

@media (max-width: 1180px) {
  .left-column { width: 260px; }
  .right-column { width: 360px; }
}

@media (max-width: 960px) {
  .text-page {
    flex-direction: column;
    height: auto;
    min-height: 0;
  }
  .left-column,
  .right-column {
    width: 100%;
    flex: none;
    padding-top: 0;
  }
  .type-list {
    flex-direction: row;
    flex-wrap: wrap;
    overflow: visible;
  }
  .type-list > :deep(.type-card) {
    width: calc(50% - 4px);
  }
}
</style>
