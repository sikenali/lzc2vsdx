<template>
  <div class="app-shell" :class="{ 'layout-sidebar': isSidebar, 'desktop-frame': isDesktop }">
    <SideNav v-if="isSidebar" />
    <div class="main-col">
      <!-- #1 无边框：桌面端显示自定义标题栏（最小化/最大化/关闭） -->
      <WindowTitleBar v-if="isDesktop" />
      <AppHeader @open-settings="showSettings = true" />
      <main class="app-main">
        <div class="app-container" :class="{ wide: isWide }">
          <!-- 常驻图标绘制工作台 iframe：仅 /icon 显示，加载一次后切换回即现（避免每次重载 336KB 脚本） -->
          <IconStudioFrame />
          <router-view v-slot="{ Component }">
            <transition name="fade" mode="out-in">
              <component :is="Component" />
            </transition>
          </router-view>
        </div>
      </main>
      <AppFooter />
    </div>
    <SettingsModal v-model="showSettings" />
    <!-- §9 Toast：顶部 16px，深空毛玻璃底 -->
    <transition name="toast">
      <div v-if="toast.message" class="toast" :class="'toast-' + toast.type" role="status">
        <span class="toast-bar" :class="'toast-bar-' + toast.type"></span>
        <span class="toast-text">{{ toast.message }}</span>
        <button class="toast-close" aria-label="关闭提示" @click="closeToast">
          <i class="ri-close-line"></i>
        </button>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import AppFooter from './components/AppFooter.vue'
import SettingsModal from './components/SettingsModal.vue'
import SideNav from './components/SideNav.vue'
import WindowTitleBar from './components/WindowTitleBar.vue'
import IconStudioFrame from './components/IconStudioFrame.vue'
import { useTheme } from './stores/theme.js'

const route = useRoute()
const { theme } = useTheme()
const isWide    = computed(() => ['result', 'text', 'icon'].includes(route.name))
const isSidebar = computed(() => theme.layout === 'sidebar')
// #1 桌面端（Electron）渲染自定义标题栏：优先 preload 暴露的 window.c2vsdx，
// 兜底用 UA 检测 Electron（即使 preload 未加载也渲染，避免整条消失）
const isDesktop = computed(() => {
  if (typeof window === 'undefined') return false
  if (window.c2vsdx?.minimize) return true
  return /Electron/.test(navigator.userAgent)
})
const showSettings = ref(false)
const toast     = ref({ type: 'info', message: '' })
let timer       = null

function onToast(event) {
  const { type = 'info', message = '' } = event.detail || {}
  toast.value = { type, message }
  /* §9 停留：success/error/warning 2.5s；info 2.0s */
  const duration = type === 'info' ? 2000 : 2500
  clearTimeout(timer)
  timer = setTimeout(() => (toast.value = { type: 'info', message: '' }), duration)
}

function closeToast() {
  clearTimeout(timer)
  toast.value = { type: 'info', message: '' }
}

onMounted(() => window.addEventListener('c2vsdx-toast', onToast))
onBeforeUnmount(() => {
  window.removeEventListener('c2vsdx-toast', onToast)
  clearTimeout(timer)
})
</script>

<style scoped>
.app-shell.layout-sidebar { flex-direction: row; }
.app-shell.layout-sidebar .app-main { justify-content: stretch; padding-left: 0; padding-right: 0; }
.main-col { flex: 1; display: flex; flex-direction: column; min-width: 0; }
/* 常驻 IconStudioFrame 绝对定位铺满内容区（定位基准） */
.app-container { position: relative; }
.app-container.wide { width: 100%; max-width: none; }

/* #1 桌面端：为固定标题栏预留 36px，并让内容避开（顶栏 sticky 用 --titlebar-h 对齐） */
.app-shell.desktop-frame { --titlebar-h: 36px; }
.app-shell.desktop-frame .main-col { padding-top: var(--titlebar-h); }

/* ── §9 Toast 规范（Nebula 科技风）───────────────────────── */
.toast {
  position: fixed;
  top: calc(16px + var(--titlebar-h, 0px));   /* §9 距顶 16px；桌面端避让 36px 标题栏 */
  left: 50%;
  transform: translateX(-50%);
  z-index: 10000;
  display: flex; align-items: center; gap: 8px;
  width: min(380px, 90vw);
  min-width: 180px;
  padding: 10px 12px 10px 14px;
  border: 0.6px solid var(--line);
  border-radius: var(--radius-sm);    /* sm = 8px */
  background: var(--bg-card);            /* §9 跟随主题：浅色→浅卡，深色→深卡 */
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  font-size: 13px; color: var(--ink);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12), var(--glow-xs);
  font-family: var(--font-display);
}

[data-theme="dark"] .toast {
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.5), var(--glow-sm);
}

.toast-bar { width: 3px; height: 18px; border-radius: 2px; flex: none; }
.toast-bar-success { background: var(--color-success); }
.toast-bar-error   { background: var(--color-error); }
.toast-bar-warning { background: var(--color-warning); }
.toast-bar-info    { background: var(--color-info); }

.toast-text { flex: 1; min-width: 0; }

.toast-close {
  width: 26px; height: 26px;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--ink-4); font-size: 14px;
  border-radius: 50%; flex: none;
  transition: background var(--t-fast) ease, color var(--t-fast) ease;
}
.toast-close:hover { color: var(--ink); background: var(--bg-soft); }
.toast-close:active { transform: scale(0.93); transition-duration: var(--t-snap); }

/* §9 入场/离场：translateY(-8px)→0 / translateY(-6px)，200ms */
.toast-enter-active, .toast-leave-active {
  transition: opacity var(--t-base), transform var(--t-base);
}
.toast-enter-from { opacity: 0; transform: translate(-50%, -8px); }
.toast-leave-to   { opacity: 0; transform: translate(-50%, -6px); }
</style>