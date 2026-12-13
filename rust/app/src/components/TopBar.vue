<script setup lang="ts">
// Single top bar: brand · centered capsule nav · tracking status · settings · window controls.
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauri } from "../lib/api";
import { state } from "../lib/store";
import Icon from "./Icon.vue";
import { Divider, IconButton, Tooltip } from "./ui";
import { useIndicator } from "./ui/useIndicator";

const route = useRoute();
const router = useRouter();

const nav = [
  { to: "/", label: "概览", icon: "home", match: (p: string) => p === "/" },
  { to: "/apps", label: "应用", icon: "app", match: (p: string) => p === "/apps" || p.startsWith("/app/") },
  { to: "/web", label: "网站", icon: "globe", match: (p: string) => p === "/web" || p.startsWith("/site/") },
  { to: "/categories", label: "分类", icon: "layers", match: (p: string) => p.startsWith("/categories") },
];
const activeIdx = computed(() => nav.findIndex((n) => n.match(route.path)));
const capsule = ref<HTMLElement>();
const { style: indStyle, ready } = useIndicator(capsule, () => activeIdx.value);

// ---- status pill
const st = computed(() => state.status.state);
const proc = computed(() => state.status.process ?? "");
const statusText = computed(
  () => ({ tracking: "正在记录", idle: "空闲", away: "离开中", locked: "已锁屏" })[st.value] ?? "空闲",
);
const statusTip = computed(() => {
  switch (st.value) {
    case "tracking":
      return proc.value ? `正在记录：${proc.value}` : "正在记录";
    case "away":
      return "用户离开，已暂停计时";
    case "locked":
      return "屏幕已锁定";
    default:
      return "未检测到前台活动";
  }
});

// ---- window controls
const win = isTauri ? getCurrentWindow() : null;
const maximized = ref(false);
let unlisten: (() => void) | undefined;
onMounted(async () => {
  if (!win) return;
  try {
    maximized.value = await win.isMaximized();
    unlisten = await win.onResized(async () => (maximized.value = await win.isMaximized()));
  } catch {
    /* ignore */
  }
});
onBeforeUnmount(() => unlisten?.());
const minimize = () => win?.minimize();
const toggleMax = () => win?.toggleMaximize();
const hide = () => win?.hide();
</script>

<template>
  <header class="topbar" data-tauri-drag-region>
    <div class="left" data-tauri-drag-region>
      <span class="logo" data-tauri-drag-region aria-hidden="true">
        <svg width="12" height="12" viewBox="0 0 16 16" data-tauri-drag-region>
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2" />
          <path d="M8 8V3.2A4.8 4.8 0 0 1 12.8 8z" fill="currentColor" />
        </svg>
      </span>
      <span class="brand" data-tauri-drag-region>Tai</span>
    </div>

    <nav ref="capsule" class="capsule">
      <span class="ind" :class="{ ready }" :style="indStyle" />
      <router-link
        v-for="(n, i) in nav"
        :key="n.to"
        :to="n.to"
        class="nav-item"
        :data-active="i === activeIdx ? 'true' : undefined"
        :aria-current="i === activeIdx ? 'page' : undefined"
        draggable="false"
      >
        <Icon :name="n.icon" :size="14" class="nav-ic" />
        <span>{{ n.label }}</span>
      </router-link>
    </nav>

    <div class="right" data-tauri-drag-region>
      <span class="fill" data-tauri-drag-region />
      <Tooltip :content="statusTip" placement="bottom" class="pill-tip">
        <span class="pill" :class="st">
          <Icon v-if="st === 'locked'" name="lock" :size="11" class="lock" />
          <span v-else class="sdot" />
          <span class="truncate">
            {{ statusText }}<span v-if="st === 'tracking' && proc" class="proc"> · <b>{{ proc }}</b></span>
          </span>
        </span>
      </Tooltip>
      <IconButton icon="settings" title="设置" :active="route.path === '/settings'" @click="router.push('/settings')" />
      <Divider vertical :height="16" :spacing="4" />
      <div class="wc">
        <button type="button" title="最小化" aria-label="最小化" @click="minimize"><Icon name="min" :size="14" :stroke="1.5" /></button>
        <button type="button" :title="maximized ? '还原' : '最大化'" :aria-label="maximized ? '还原' : '最大化'" @click="toggleMax">
          <Icon :name="maximized ? 'restore' : 'max'" :size="12" :stroke="1.5" />
        </button>
        <button type="button" class="close" title="关闭到托盘" aria-label="关闭到托盘" @click="hide">
          <Icon name="close" :size="14" :stroke="1.5" />
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  position: relative;
  z-index: var(--z-topbar);
  flex: none;
  height: var(--topbar-h);
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  background: var(--background);
  border-bottom: 1px solid var(--border);
}
.left {
  justify-self: start;
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 14px;
  height: 100%;
  min-width: 0;
}
.logo {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 5px;
  background: var(--primary);
  color: var(--primary-foreground);
  flex: none;
}
.brand {
  font-size: var(--fs-md);
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--foreground);
}

/* capsule nav */
.capsule {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 30px;
  padding: 3px;
  border-radius: var(--radius-full);
  background: var(--muted);
}
.ind {
  position: absolute;
  left: 0;
  top: 3px;
  bottom: 3px;
  z-index: 0;
  border-radius: var(--radius-full);
  background: var(--pill-bg);
  box-shadow: var(--shadow-xs);
  pointer-events: none;
}
html.dark .ind {
  box-shadow: var(--shadow-xs), inset 0 0 0 1px rgba(255, 255, 255, 0.04);
}
.ind.ready {
  transition: transform var(--dur-3) var(--ease-spring), width var(--dur-3) var(--ease-spring), opacity var(--dur-2) var(--ease-out);
}
.nav-item {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 12px;
  border-radius: var(--radius-full);
  font-size: var(--fs-base);
  font-weight: var(--fw-medium);
  line-height: 1;
  color: var(--muted-foreground);
  text-decoration: none;
  white-space: nowrap;
  transition: color var(--dur-1);
  -webkit-user-drag: none;
}
.nav-item:hover {
  color: var(--foreground);
  text-decoration: none;
}
.nav-item[data-active="true"] {
  color: var(--foreground);
}
.nav-item[data-active="true"] .nav-ic {
  color: var(--primary-text);
}
.nav-item:focus-visible {
  outline-offset: -1px;
  border-radius: var(--radius-full);
}
@media (max-width: 1000px) {
  .nav-ic {
    display: none;
  }
  .nav-item {
    padding: 0 10px;
  }
}

/* right side */
.right {
  justify-self: stretch;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  height: 100%;
}
.fill {
  flex: 1;
  align-self: stretch;
  min-width: 8px;
}
.pill-tip {
  min-width: 0;
  flex-shrink: 1;
  max-width: 260px;
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  height: 24px;
  padding: 0 9px 0 8px;
  border-radius: var(--radius-full);
  border: 1px solid var(--border);
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  line-height: 1;
}
.proc b {
  font-weight: var(--fw-medium);
  color: var(--foreground);
}
@media (max-width: 960px) {
  .proc {
    display: none;
  }
}
.sdot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
  background: var(--subtle-foreground);
}
.tracking .sdot {
  background: var(--success);
  box-shadow: 0 0 0 0 color-mix(in oklab, var(--success) 55%, transparent);
  animation: tb-pulse 2s infinite;
}
.away .sdot {
  background: var(--warning);
}
.lock {
  color: var(--muted-foreground);
}
@keyframes tb-pulse {
  0% {
    box-shadow: 0 0 0 0 color-mix(in oklab, var(--success) 55%, transparent);
  }
  70%,
  100% {
    box-shadow: 0 0 0 4px transparent;
  }
}
.wc {
  display: flex;
  height: 100%;
  flex: none;
}
.wc button {
  width: 46px;
  height: 100%;
  display: grid;
  place-items: center;
  color: var(--muted-foreground);
  border-radius: 0;
  transition: background var(--dur-1), color var(--dur-1);
}
.wc button:hover {
  background: var(--hover-strong);
  color: var(--foreground);
}
.wc button:focus-visible {
  outline-offset: -2px;
  border-radius: 0;
}
.wc .close:hover {
  background: #e81123;
  color: #fff;
}
.wc .close:active {
  background: #c50f1f;
  color: #fff;
}
</style>
