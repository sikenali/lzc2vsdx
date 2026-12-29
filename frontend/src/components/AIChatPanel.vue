<template>
  <aside class="ai-chat-panel" aria-label="AI 助手">
    <!-- ── 头部 ── -->
    <div class="ai-chat-header">
      <div class="ai-chat-title">
        <i class="ri-sparkling-line"></i>
        <span>AI 助手</span>
      </div>
      <span class="ai-chat-type-pill">{{ typeLabel }}</span>
    </div>

    <!-- ── 快捷动作行（示例提示词）── -->
    <div class="ai-chat-quick-actions">
      <button
        v-for="tag in QUICK_TAGS"
        :key="tag.label"
        type="button"
        class="ai-chat-quick-tag"
        :class="{ active: input === tag.prompt }"
        @click="applyTag(tag)"
      >
        <i :class="tag.icon"></i>
        <span>{{ tag.label }}</span>
      </button>
    </div>

    <!-- ── 消息列表 ── -->
    <div ref="listEl" class="ai-chat-messages">
      <div v-if="!messages.length" class="ai-chat-empty">
        <i class="ri-chat-3-line"></i>
        <p>描述你想生成的{{ typeLabel }}，点击上方示例或直接输入，发送后会在结果页展示。</p>
      </div>

      <template v-for="msg in messages" :key="msg.id">
        <div v-if="msg.role === 'user'" class="ai-chat-user-bubble">
          <div class="ai-chat-user-text">{{ msg.content }}</div>
          <span class="ai-chat-mode-tag">{{ typeLabel }}</span>
        </div>

        <div v-else class="ai-chat-assistant-card" :class="`ai-chat-assistant-card--${msg.status}`">
          <div class="ai-chat-assistant-meta">
            <i class="ri-sparkling-line"></i>
            <span>AI 助手</span>
            <span v-if="msg.status === 'streaming'" class="ai-chat-status-badge">生成中</span>
          </div>

          <div v-if="msg.status === 'streaming'" class="ai-chat-reply ai-chat-reply--streaming">
            {{ msg.content }}<span class="ai-chat-cursor" aria-hidden="true"></span>
          </div>
          <div v-else-if="msg.status === 'error'" class="ai-chat-error">
            <i class="ri-error-warning-line"></i>
            <span>{{ msg.error || '请求失败' }}</span>
          </div>
          <div v-else-if="msg.status === 'idle'" class="ai-chat-reply ai-chat-reply--empty">{{ msg.content }}</div>
          <div v-else class="ai-chat-reply">{{ msg.content }}</div>
        </div>
      </template>
    </div>

    <!-- ── 输入区 ── -->
    <div class="ai-chat-composer">
      <div class="ai-chat-input-row">
        <textarea
          ref="inputEl"
          v-model="input"
          class="ai-chat-input"
          rows="3"
          spellcheck="false"
          :placeholder="`描述你想生成的${typeLabel}，Enter 发送，Shift+Enter 换行`"
          @keydown="onKeyDown"
        ></textarea>
        <button v-if="sending" class="ai-chat-stop" title="停止生成" @click="stop">
          <i class="ri-stop-fill"></i>
          <span>停止</span>
        </button>
        <button v-else class="ai-chat-send" :disabled="!input.trim()" title="发送（Enter）" aria-label="发送" @click="send">
          <i class="ri-send-plane-fill"></i>
        </button>
      </div>

      <!-- 模型信息：继承设置中心的 LLM 配置（只读展示）+ 解析模式 -->
      <div class="ai-chat-model-picker" :class="{ 'ai-chat-model-picker--empty': !llmInfo.configured }">
        <i class="ri-robot-2-line"></i>
        <span
          v-if="llmInfo.configured"
          class="ai-chat-model-picker-name"
          :title="`${llmInfo.baseUrl} · ${llmInfo.model}`"
        >{{ llmInfo.model }}</span>
        <span v-else-if="llmInfo.partial">LLM 配置不完整（需 BASE_URL / API_KEY / MODEL），使用内置规则解析</span>
        <span v-else>未配置 LLM，使用内置规则解析（可在 设置 → 模型管理 配置）</span>
      </div>

      <div class="ai-chat-model-picker">
        <i class="ri-cpu-line"></i>
        <select
          class="ai-chat-model-select"
          aria-label="解析模式"
          :value="parseModel"
          @change="$emit('update:parseModel', $event.target.value)"
        >
          <option value="c2vsdx-graph-v2">c2vsdx-graph v2</option>
          <option value="c2vsdx-graph-v1">c2vsdx-graph v1</option>
        </select>
      </div>
    </div>
  </aside>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { analyzeText, cancelJob, createJob, getJob, subscribeJob } from '../api/client'
import { loadLastInput, saveLastInput, saveSession } from '../api/store'
import { loadModelConfig } from '../utils/modelConfig'
import { makeEntry, reduceMessage } from '../utils/aiChat'
import { applyTemplateFirst } from '../utils/aiTemplateFirst'
import { toast } from '../utils/toast'

const props = defineProps({
  selectedType: { type: String, default: 'flowchart' },
  parseModel: { type: String, default: 'c2vsdx-graph-v2' },
})
const emit = defineEmits(['generated', 'update:parseModel', 'job-updated'])

const TYPE_LABELS = {
  flowchart: '流程图',
  sequence: '时序图',
  composition: '组成图',
  component: '关系图',
  architecture: '架构图',
  swimlane: '泳道图',
}

const QUICK_TAGS = [
  {
    label: '登录流程',
    icon: 'ri-login-box-line',
    prompt: '用户登录流程：用户输入手机号和验证码，系统校验手机号是否注册、验证码是否正确，成功后签发 Token 并跳转首页。',
  },
  {
    label: '微服务架构',
    icon: 'ri-building-2-line',
    prompt: '微服务架构：包含网关层、用户服务、订单服务、支付服务、消息队列与数据库，服务间通过 REST 和消息通信。',
  },
  {
    label: '支付时序',
    icon: 'ri-time-line',
    prompt: '支付时序：用户下单后，订单服务调用支付服务，支付服务请求第三方支付网关，回调通知订单状态更新。',
  },
  {
    label: '泳道审批',
    icon: 'ri-layout-column-line',
    prompt: '请假审批泳道流程：员工提交申请 → 主管审批 → 人事备案 → 财务结算，涉及员工、主管、人事、财务四个角色。',
  },
  {
    label: '组成拆解',
    icon: 'ri-stack-line',
    prompt: '系统组成：电商平台由用户中心、商品中心、订单中心、支付中心、营销中心组成，各中心下包含若干功能模块。',
  },
  {
    label: '关系映射',
    icon: 'ri-links-line',
    prompt: '实体关系：用户、订单、商品、支付记录之间的关联关系，一个用户可有多个订单，一个订单包含多个商品。',
  },
]

const messages = ref([])
const input = ref('')
const sending = ref(false)
const listEl = ref(null)
const inputEl = ref(null)
const llmInfo = ref({ configured: false, partial: false, model: '', baseUrl: '' })

const typeLabel = computed(() => TYPE_LABELS[props.selectedType] || '图表')

let runToken = 0
let current = null

function scrollToBottom() {
  nextTick(() => {
    const el = listEl.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

async function refreshModelInfo() {
  try {
    const cfg = await loadModelConfig()
    const llm = cfg?.llm || {}
    const model = String(llm.model || '').trim()
    const baseUrl = String(llm.baseUrl || '').trim()
    const apiKey = String(llm.apiKey || '').trim()
    // 与后端 parser.llm_config() 对齐：BASE_URL / API_KEY / MODEL 三项齐全才启用 LLM
    llmInfo.value = {
      configured: !!(baseUrl && apiKey && model),
      partial: !!(baseUrl || apiKey || model),
      model,
      baseUrl,
    }
  } catch {
    llmInfo.value = { configured: false, partial: false, model: '', baseUrl: '' }
  }
}

function applyTag(tag) {
  input.value = tag.prompt
  nextTick(() => inputEl.value?.focus())
}

function onKeyDown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    send()
  }
}

function cleanupCurrent() {
  if (!current) return
  if (current.unsub) current.unsub()
  if (current.pollTimer) clearInterval(current.pollTimer)
  current = null
}

function failMsg(id, message) {
  messages.value = reduceMessage(messages.value, id, {
    status: 'error',
    content: '',
    error: message || '请求失败',
  })
  sending.value = false
  scrollToBottom()
}

function startPolling(token, jobId) {
  if (!current || current.token !== token || current.pollTimer) return
  current.pollTimer = setInterval(async () => {
    try {
      const job = await getJob(jobId)
      handleJob(token, job)
    } catch {
      // 下一轮重试
    }
  }, 1000)
}

function handleJob(token, job) {
  if (!current || current.token !== token) return
  current.lastStatus = job.status

  if (job.status === 'error' || job.status === 'cancelled') {
    const message = job.error || (job.status === 'cancelled' ? '生成已取消' : '生成失败')
    const id = current.assistantId
    const emitted = current.emitted
    cleanupCurrent()
    if (!emitted) failMsg(id, message)
    else sending.value = false
    return
  }

  // 预览几何就绪即内联渲染，不等待渲染阶段结束
  if (!current.emitted && job.preview) {
    current.emitted = true
    const parsed = current.parsed || {}
    const stats = job.stats || parsed.stats || { nodes: 0, edges: 0, labels: 0 }
    const title = job.title || parsed.title || '图表'
    const data = job.data || parsed.data
    const tplNote = current.applied ? `\n已套用「${current.applied}」模板骨架。` : ''
    saveSession(job.id, { ...job, diagram_type: current.type, data })
    messages.value = reduceMessage(messages.value, current.assistantId, {
      status: 'done',
      content: `已生成「${title}」：${stats.nodes} 个节点 · ${stats.edges} 条连线。${tplNote}\n正在打开结果页，可查看预览并导出 Visio 文件。`,
    })
    emit('generated', {
      preview: job.preview,
      data,
      jobId: job.id,
      stats,
      title,
      diagramType: current.type,
      downloadable: !!job.downloadable,
    })
    sending.value = false
    scrollToBottom()
  }

  if (job.status === 'done') {
    if (current && !current.emitted) {
      const parsed = current.parsed || {}
      const tplNote = current.applied ? `\n已套用「${current.applied}」模板骨架。` : ''
      messages.value = reduceMessage(messages.value, current.assistantId, {
        status: 'done',
        content: `已生成，但暂无可用图形预览。${tplNote}`,
      })
      emit('generated', {
        preview: job.preview || null,
        data: job.data || parsed.data,
        jobId: job.id,
        stats: job.stats || parsed.stats || { nodes: 0, edges: 0, labels: 0 },
        title: job.title || parsed.title || '图表',
        diagramType: current.type,
        downloadable: !!job.downloadable,
      })
      sending.value = false
    }
    emit('job-updated', {
      jobId: job.id,
      downloadable: !!job.downloadable,
      warning: job.warning || '',
    })
    cleanupCurrent()
  }
}

function watchJob(token, jobId, assistantId, parsed, type, applied = null) {
  current = {
    token,
    jobId,
    assistantId,
    parsed,
    type,
    applied,
    emitted: false,
    lastStatus: 'running',
    unsub: null,
    pollTimer: null,
  }
  current.unsub = subscribeJob(
    jobId,
    (job) => handleJob(token, job),
    () => {
      // SSE 提前断开（网络/超时）时退回轮询，避免一直停在生成中
      if (current && current.token === token && !['done', 'error', 'cancelled'].includes(current.lastStatus)) {
        startPolling(token, jobId)
      }
    },
  )
  getJob(jobId).then((job) => handleJob(token, job)).catch(() => {})
}

async function send() {
  if (sending.value) return
  const text = input.value.trim()
  if (!text) {
    toast('warning', '请先输入需求描述')
    return
  }
  input.value = ''
  const token = ++runToken
  const type = props.selectedType
  sending.value = true

  const userMsg = makeEntry('user', text, 'done')
  const assistantMsg = makeEntry('assistant', '正在解析需求…', 'streaming')
  messages.value = [...messages.value, userMsg, assistantMsg]
  const assistantId = assistantMsg.id
  scrollToBottom()

  try {
    const parsed = await analyzeText(type, text, props.parseModel)
    if (token !== runToken) return
    // 模板优先：命中则用模板骨架回填真实标签，未命中原样透传
    const { data, stats, title, applied } = applyTemplateFirst(type, text, parsed)
    saveLastInput({ mode: 'text', diagram_type: type, text })
    messages.value = reduceMessage(messages.value, assistantId, { content: '正在生成图形…' })
    const job = await createJob({
      mode: 'text',
      diagram_type: type,
      data,
      title,
      stats,
    })
    if (token !== runToken) return
    saveSession(job.id, { ...job, diagram_type: type, data })
    watchJob(token, job.id, assistantId, parsed, type, applied)
  } catch (e) {
    if (token !== runToken) return
    failMsg(assistantId, e.message)
  }
}

function stop() {
  runToken += 1
  const c = current
  if (c) {
    const { assistantId, jobId, emitted, unsub, pollTimer } = c
    if (unsub) unsub()
    if (pollTimer) clearInterval(pollTimer)
    current = null
    if (!emitted) {
      messages.value = reduceMessage(messages.value, assistantId, {
        status: 'idle',
        content: '已停止生成',
      })
      if (jobId) cancelJob(jobId).catch(() => {})
    }
  } else {
    const last = [...messages.value].reverse().find((m) => m.role === 'assistant' && m.status === 'streaming')
    if (last) {
      messages.value = reduceMessage(messages.value, last.id, {
        status: 'idle',
        content: '已停止生成',
      })
    }
  }
  sending.value = false
  scrollToBottom()
}

onMounted(() => {
  const last = loadLastInput()
  if (last?.mode === 'text' && last.text) input.value = last.text
  refreshModelInfo()
  window.addEventListener('focus', refreshModelInfo)
  window.addEventListener('c2vsdx:model-config-updated', refreshModelInfo)
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', refreshModelInfo)
  window.removeEventListener('c2vsdx:model-config-updated', refreshModelInfo)
  runToken += 1
  cleanupCurrent()
})
</script>

<style scoped>
.ai-chat-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  width: 100%;
  background: rgba(var(--bg-rgb), 0.72);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 0.6px solid var(--line-soft);
  border-radius: var(--radius-md);
  box-shadow: var(--glow-sm);
  overflow: hidden;
  font-family: var(--font);
}

/* ── 头部 ── */
.ai-chat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px 10px;
  flex: none;
}

.ai-chat-title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
  font-family: var(--font-display);
}

.ai-chat-title i {
  color: var(--tech-cyan);
  font-size: 18px;
}

.ai-chat-type-pill {
  padding: 2px 9px;
  border-radius: var(--radius-full);
  border: 0.6px solid rgba(var(--tech-cyan-rgb), 0.35);
  background: rgba(var(--tech-cyan-rgb), 0.08);
  color: var(--tech-cyan);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

/* ── 快捷动作行 ── */
.ai-chat-quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding: 4px 12px 10px;
  border-bottom: 1px solid var(--line-soft);
  flex: none;
}

.ai-chat-quick-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 8px;
  border: 0.7px solid var(--line-soft);
  border-radius: 20px;
  background: transparent;
  color: var(--ink-3);
  font-family: var(--font);
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--t-fast) var(--ease-smooth),
    color var(--t-fast) var(--ease-smooth),
    border-color var(--t-fast) var(--ease-smooth),
    box-shadow var(--t-fast) var(--ease-smooth);
}

.ai-chat-quick-tag i {
  font-size: 12px;
  flex-shrink: 0;
}

.ai-chat-quick-tag:hover {
  border-color: var(--tech-cyan);
  color: var(--tech-cyan);
  background: rgba(var(--tech-cyan-rgb), 0.08);
}

.ai-chat-quick-tag.active {
  border-color: var(--tech-cyan);
  background: var(--tech-cyan);
  color: var(--primary-on);
  box-shadow: 0 0 0 2px rgba(var(--tech-cyan-rgb), 0.18);
}

/* ── 消息列表 ── */
.ai-chat-messages {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
  padding: 16px;
}

.ai-chat-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin: auto 0;
  padding: 24px 12px;
  color: var(--ink-4);
  text-align: center;
  font-size: 12px;
}

.ai-chat-empty i {
  font-size: 28px;
  color: var(--ink-5);
}

.ai-chat-empty p {
  margin: 0;
  line-height: 1.6;
}

.ai-chat-user-bubble {
  align-self: flex-end;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 88%;
  padding: 10px 12px;
  border-radius: var(--radius-md) var(--radius-md) var(--radius-xs) var(--radius-md);
  background: var(--primary-soft);
  border: 0.6px solid rgba(var(--tech-cyan-rgb), 0.2);
  color: var(--ink);
}

.ai-chat-user-text {
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.ai-chat-mode-tag {
  align-self: flex-end;
  color: var(--ink-4);
  font-size: 11px;
}

.ai-chat-assistant-card {
  align-self: flex-start;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border-left: 2px solid var(--tech-cyan);
  border-radius: var(--radius-sm);
  background: var(--bg-soft);
}

.ai-chat-assistant-card--error {
  border-left-color: var(--color-error);
}

.ai-chat-assistant-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--ink-4);
  font-size: 11px;
}

.ai-chat-assistant-meta i {
  font-size: 13px;
  color: var(--tech-cyan);
}

.ai-chat-status-badge {
  margin-left: auto;
  padding: 1px 6px;
  border-radius: 10px;
  background: rgba(var(--tech-cyan-rgb), 0.1);
  color: var(--tech-cyan);
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}

.ai-chat-reply {
  color: var(--ink-2);
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.ai-chat-reply--streaming {
  white-space: pre-wrap;
}

.ai-chat-reply--empty {
  min-height: 2px;
  color: var(--ink-4);
}

.ai-chat-cursor {
  display: inline-block;
  width: 2px;
  height: 1em;
  margin-left: 2px;
  vertical-align: -2px;
  background: var(--tech-cyan);
  animation: aiChatBlink 1s step-end infinite;
}

@keyframes aiChatBlink {
  50% { opacity: 0; }
}

.ai-chat-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: var(--color-error);
  font-size: 13px;
  line-height: 1.6;
}

.ai-chat-error i {
  flex-shrink: 0;
  font-size: 15px;
}

/* ── 输入区 ── */
.ai-chat-composer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px 16px;
  border-top: 1px solid var(--line-soft);
  background: var(--bg-card);
  flex: none;
}

.ai-chat-input-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.ai-chat-input {
  flex: 1;
  min-width: 0;
  min-height: 72px;
  max-height: 180px;
  padding: 10px 12px;
  border: 0.7px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--bg-soft);
  color: var(--ink);
  font-family: var(--font);
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
}

.ai-chat-input::placeholder {
  color: var(--ink-5);
}

.ai-chat-input:focus {
  outline: none;
  border-color: var(--tech-cyan);
  box-shadow: 0 0 0 3px rgba(var(--tech-cyan-rgb), 0.18);
}

.ai-chat-send,
.ai-chat-stop {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  gap: 4px;
  height: 36px;
  min-width: 36px;
  padding: 0 8px;
  border: none;
  border-radius: var(--radius-sm);
  background: var(--tech-cyan);
  color: var(--primary-on);
  box-shadow: var(--glow-sm);
  font-family: var(--font);
  font-size: 12px;
  cursor: pointer;
}

.ai-chat-send i {
  font-size: 18px;
}

.ai-chat-send:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.ai-chat-stop {
  padding: 0 10px;
  border: 0.7px solid var(--line);
  background: transparent;
  color: var(--color-error);
  box-shadow: none;
}

.ai-chat-stop:hover {
  border-color: var(--color-error);
}

.ai-chat-model-picker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  padding: 2px 10px;
  font-size: 11px;
  color: var(--ink-4);
  border: 0.7px solid var(--line-soft);
  border-radius: var(--radius-full);
  background: var(--bg-soft);
  max-width: 100%;
}

.ai-chat-model-picker i {
  font-size: 13px;
  flex-shrink: 0;
}

.ai-chat-model-picker-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink-3);
  font-family: var(--font-mono);
}

.ai-chat-model-picker--empty {
  color: var(--ink-4);
}

.ai-chat-model-select {
  appearance: none;
  -webkit-appearance: none;
  background: transparent;
  border: 0.7px solid transparent;
  border-radius: var(--radius-full);
  outline: none;
  cursor: pointer;
  color: var(--ink-3);
  font-size: 11px;
  font-family: var(--font-mono);
  max-width: 180px;
  padding-right: 14px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 2px center;
}

.ai-chat-model-select:focus {
  outline: none;
  border-color: var(--tech-cyan);
  box-shadow: 0 0 0 3px rgba(var(--tech-cyan-rgb), 0.2);
}

@media (max-width: 760px) {
  .ai-chat-panel {
    height: 460px;
  }
}
</style>
