<script setup lang="ts">
// 设置: one scroll column of sections with a sticky local nav. Every change auto-saves (debounced).
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { open } from "@tauri-apps/plugin-dialog";
import { api, type AppInfo, type Config } from "../lib/api";
import { state, fail, saveConfig, toast } from "../lib/store";
import { confirm, copyText } from "../lib/ui";
import { ymd, today, addDays } from "../lib/time";
import { Button, IconButton, Segmented, Select, Skeleton, Switch, type SegOption, type SelectOption } from "../components/ui";
import Icon from "../components/Icon.vue";
import StringList from "../components/StringList.vue";
import SettingSection from "../components/settings/SettingSection.vue";
import SettingRow from "../components/settings/SettingRow.vue";
import AccentPicker from "../components/settings/AccentPicker.vue";
import DateRange from "../components/settings/DateRange.vue";
import LinkGroups from "../components/settings/LinkGroups.vue";

const route = useRoute();
const clone = (c: Config): Config => JSON.parse(JSON.stringify(c));

const cfg = ref<Config | null>(state.config ? clone(state.config) : null);
const info = ref<AppInfo | null>(null);
const infoBusy = ref(false);

// ------------------------------------------------------------------ auto-save
const saving = ref(false);
const savedFlash = ref(false);
let timer: number | undefined;
let flashTimer: number | undefined;
let pending: Config | null = null;
let syncing = false; // true while cfg is replaced from outside (do not echo back a save)

async function doSave() {
  clearTimeout(timer);
  timer = undefined;
  const c = pending;
  pending = null;
  if (!c) return;
  saving.value = true;
  try {
    await saveConfig(c);
    savedFlash.value = true;
    clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => (savedFlash.value = false), 1200);
    refreshInfo();
  } catch (e) {
    fail(e);
  } finally {
    saving.value = false;
  }
}
function schedule(c: Config, delay = 300) {
  pending = clone(c);
  clearTimeout(timer);
  timer = window.setTimeout(doSave, delay);
}
watch(
  cfg,
  (c, old) => {
    if (!c || !old || syncing) return;
    // Theme and accent should feel instant (short delay still coalesces colour-picker drags).
    const g = state.config?.General;
    const themeChanged = !!g && (g.Theme !== c.General.Theme || g.ThemeColor !== c.General.ThemeColor);
    schedule(c, themeChanged ? 60 : 300);
  },
  { deep: true },
);
// Config edited elsewhere (context menu ignore / whitelist / link actions) → pull it in when nothing is pending.
watch(
  () => state.config,
  (sc) => {
    if (!sc || pending || saving.value) return;
    if (cfg.value && JSON.stringify(sc) === JSON.stringify(cfg.value)) return;
    syncing = true;
    cfg.value = clone(sc);
    nextTick(() => (syncing = false));
  },
);

async function refreshInfo(manual = false) {
  infoBusy.value = true;
  try {
    info.value = await api.info();
    if (manual) toast(info.value.webServerRunning ? "网站统计服务运行中" : "服务仍未启动", info.value.webServerRunning ? "info" : "error");
  } catch (e) {
    if (manual) fail(e);
  } finally {
    infoBusy.value = false;
  }
}

// ------------------------------------------------------------------ options
const THEMES: SegOption<number>[] = [
  { value: 0, label: "浅色", icon: "sun" },
  { value: 1, label: "深色", icon: "moon" },
  { value: 2, label: "跟随系统", icon: "monitor" },
];
const PAGES: SelectOption<number>[] = [
  { value: 0, label: "概览", icon: "home" },
  { value: 1, label: "应用", icon: "app" },
  { value: 2, label: "网站", icon: "globe" },
  { value: 3, label: "分类", icon: "tag" },
];
const range = (n: number): SelectOption<number>[] => Array.from({ length: n }, (_, i) => ({ value: i, label: String(i + 1) }));
const FREQ = range(8);
const MORE = range(30);

// ------------------------------------------------------------------ local nav
const SECTIONS = [
  { id: "general", label: "常规", icon: "settings" },
  { id: "appearance", label: "外观", icon: "sun" },
  { id: "startup", label: "启动", icon: "power" },
  { id: "overview", label: "概览", icon: "home" },
  { id: "web", label: "网站统计", icon: "globe" },
  { id: "behavior", label: "行为", icon: "eyeoff" },
  { id: "links", label: "关联", icon: "link" },
  { id: "data", label: "数据", icon: "database" },
  { id: "about", label: "关于", icon: "info" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];
const active = ref<SectionId>("general");
const root = ref<HTMLElement>();
let scroller: HTMLElement | null = null;
let lockUntil = 0;
let raf = 0;

function sectionEl(id: string) {
  return document.getElementById(`s-${id}`);
}
function go(id: SectionId, smooth = true) {
  const el = sectionEl(id);
  if (!el) return;
  active.value = id;
  lockUntil = Date.now() + (smooth ? 700 : 0);
  el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  // Update the URL without a router navigation (App keys pages by fullPath; a navigation would remount).
  history.replaceState(history.state, "", `#/settings#${id}`);
}
function onScroll() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    if (!scroller || Date.now() < lockUntil) return;
    const top = scroller.getBoundingClientRect().top + 60;
    let cur: SectionId = SECTIONS[0].id;
    for (const s of SECTIONS) {
      const el = sectionEl(s.id);
      if (el && el.getBoundingClientRect().top <= top) cur = s.id;
    }
    if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) cur = SECTIONS[SECTIONS.length - 1].id;
    active.value = cur;
  });
}
function findScroller(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === "auto" || o === "scroll") return p;
  }
  return null;
}
function attachScroll() {
  if (scroller) return;
  scroller = findScroller(root.value ?? null);
  scroller?.addEventListener("scroll", onScroll, { passive: true });
}
async function jumpToHash() {
  const h = (route.hash || "").replace(/^#/, "");
  if (!h || !SECTIONS.some((s) => s.id === h)) return;
  await nextTick();
  requestAnimationFrame(() => go(h as SectionId, false));
}

onMounted(async () => {
  attachScroll();
  refreshInfo();
  if (!cfg.value) {
    try {
      const c = await api.config();
      syncing = true;
      cfg.value = c;
      await nextTick();
      syncing = false;
    } catch (e) {
      fail(e);
    }
  }
  jumpToHash();
});
onBeforeUnmount(() => {
  scroller?.removeEventListener("scroll", onScroll);
  cancelAnimationFrame(raf);
  clearTimeout(flashTimer);
  if (pending) doSave(); // flush a change made <300ms before leaving
});

// ------------------------------------------------------------------ data
const t0 = today();
const expStart = ref(ymd(new Date(t0.getFullYear(), t0.getMonth(), 1)));
const expEnd = ref(ymd(t0));
const clearStart = ref(ymd(addDays(t0, -30)));
const clearEnd = ref(ymd(t0));
const exporting = ref(false);
const clearing = ref(false);

async function exportData() {
  if (expStart.value > expEnd.value) return toast("开始日期不能晚于结束日期", "error");
  const dir = await open({ directory: true, title: "选择导出位置" });
  if (typeof dir !== "string") return;
  exporting.value = true;
  try {
    const files = await api.exportData(dir, expStart.value, expEnd.value);
    toast(`已导出 ${files.length} 个文件`);
    api.openPath(dir).catch(() => {});
  } catch (e) {
    fail(e);
  } finally {
    exporting.value = false;
  }
}
async function clearData() {
  if (clearStart.value > clearEnd.value) return toast("开始日期不能晚于结束日期", "error");
  const ok = await confirm(
    "清空数据",
    `确定清空 ${clearStart.value} 至 ${clearEnd.value} 的全部应用与网页统计吗？此操作无法撤销。`,
    { ok: "清空", danger: true },
  );
  if (!ok) return;
  clearing.value = true;
  try {
    await api.clearRange(clearStart.value, clearEnd.value);
    state.tick++;
    toast("已清空");
  } catch (e) {
    fail(e);
  } finally {
    clearing.value = false;
  }
}
async function copyDir() {
  if (!info.value) return;
  try {
    await copyText(info.value.dataDir);
    toast("已复制路径");
  } catch (e) {
    fail(e);
  }
}

const saveText = computed(() => (saving.value ? "保存中…" : savedFlash.value ? "已保存" : "更改会自动保存"));
const REGEX_HINT = "匹配进程名或完整路径，支持正则表达式，如 ^steam.*、C:\\\\Games\\\\.*";
</script>

<template>
  <div ref="root" class="page">
    <div class="page-header">
      <h1 class="page-title">设置</h1>
      <span class="save" :class="{ saving, saved: savedFlash && !saving }">
        <span v-if="saving" class="spin" />
        <Icon v-else-if="savedFlash" name="check" :size="12" />
        {{ saveText }}
      </span>
    </div>

    <div class="layout">
      <nav class="lnav" aria-label="设置分区">
        <button
          v-for="s in SECTIONS"
          :key="s.id"
          type="button"
          class="ni"
          :class="{ on: active === s.id }"
          :aria-current="active === s.id ? 'true' : undefined"
          @click="go(s.id)"
        >
          <Icon :name="s.icon" :size="13" />
          <span>{{ s.label }}</span>
        </button>
      </nav>

      <div v-if="!cfg" class="col">
        <div class="skel">
          <div v-for="i in 6" :key="i" class="skrow">
            <div class="skl"><Skeleton :width="120" :height="12" /><Skeleton :width="220" :height="10" /></div>
            <Skeleton :width="28" :height="16" :radius="8" />
          </div>
        </div>
      </div>

      <div v-else class="col">
        <!-- 常规 -->
        <SettingSection id="general" title="常规" icon="settings">
          <SettingRow label="默认页面" description="启动后打开的页面">
            <template #control>
              <Select v-model="cfg.General.StartPage" :options="PAGES" size="sm" :width="112" placement="bottom-end" />
            </template>
          </SettingRow>
          <SettingRow label="记住窗口大小" description="下次打开时恢复上次的窗口尺寸">
            <template #control><Switch v-model="cfg.General.IsSaveWindowSize" size="sm" /></template>
          </SettingRow>
        </SettingSection>

        <!-- 外观 -->
        <SettingSection id="appearance" title="外观" icon="sun">
          <SettingRow label="主题" description="跟随系统时随 Windows 深浅色自动切换">
            <template #control><Segmented v-model="cfg.General.Theme" :options="THEMES" size="sm" /></template>
          </SettingRow>
          <SettingRow label="主题色" description="用于按钮、选中状态和主要图表">
            <template #control><AccentPicker v-model="cfg.General.ThemeColor" /></template>
          </SettingRow>
        </SettingSection>

        <!-- 启动 -->
        <SettingSection id="startup" title="启动" icon="power">
          <SettingRow label="开机自启动" description="登录 Windows 后在后台启动">
            <template #control><Switch v-model="cfg.General.IsStartatboot" size="sm" /></template>
          </SettingRow>
          <SettingRow label="启动时显示主界面" description="关闭后，开机自启时只在托盘中运行">
            <template #control><Switch v-model="cfg.General.IsStartupShowMainWindow" size="sm" /></template>
          </SettingRow>
        </SettingSection>

        <!-- 概览 -->
        <SettingSection id="overview" title="概览" icon="home" description="概览页的显示数量">
          <SettingRow label="常用应用数量" description="概览页顶部图标条显示的应用数">
            <template #control>
              <Select v-model="cfg.General.IndexPageFrequentUseNum" :options="FREQ" size="sm" :width="72" placement="bottom-end" />
            </template>
          </SettingRow>
          <SettingRow label="排行显示数量" description="概览页应用排行的行数">
            <template #control>
              <Select v-model="cfg.General.IndexPageMoreNum" :options="MORE" size="sm" :width="72" placement="bottom-end" />
            </template>
          </SettingRow>
        </SettingSection>

        <!-- 网站统计 -->
        <SettingSection id="web" title="网站统计" icon="globe">
          <SettingRow label="启用网站浏览统计" description="需要安装浏览器扩展（Chrome / Edge / Firefox）">
            <template #control><Switch v-model="cfg.General.IsWebEnabled" size="sm" /></template>
          </SettingRow>
          <SettingRow v-if="cfg.General.IsWebEnabled" label="服务状态">
            <template #description>
              <span v-if="!info" class="st muted"><span class="sd idle" />检测中…</span>
              <span v-else-if="info.webServerRunning" class="st ok"><span class="sd" />运行中 · <span class="mono">ws://127.0.0.1:8908</span></span>
              <span v-else class="st bad"><span class="sd" />未启动 · 端口 8908 可能被占用</span>
            </template>
            <template #control>
              <Button size="sm" variant="ghost" icon="refresh" :loading="infoBusy" @click="refreshInfo(true)">刷新</Button>
            </template>
          </SettingRow>
        </SettingSection>

        <!-- 行为 -->
        <SettingSection id="behavior" title="行为" icon="eyeoff">
          <SettingRow label="离开时停止计时" description="5 分钟无键鼠操作且没有声音播放时视为离开；锁屏、睡眠时始终停止计时">
            <template #control><Switch v-model="cfg.Behavior.IsSleepWatch" size="sm" /></template>
          </SettingRow>
          <SettingRow label="忽略应用" :description="REGEX_HINT" stack>
            <StringList
              v-model="cfg.Behavior.IgnoreProcessList"
              placeholder="进程名，如 notepad，或正则表达式"
              file-name="ignore-process.json"
              empty-text="没有忽略的应用"
              io
            />
          </SettingRow>
          <SettingRow label="忽略网址" description="匹配域名或网址，支持正则表达式" stack>
            <StringList
              v-model="cfg.Behavior.IgnoreURLList"
              placeholder="域名，如 example.com，或正则表达式"
              file-name="ignore-url.json"
              empty-text="没有忽略的网址"
              io
            />
          </SettingRow>
          <SettingRow label="白名单模式" description="开启后只统计白名单中的应用" :stack="cfg.Behavior.IsWhiteList">
            <template #control><Switch v-model="cfg.Behavior.IsWhiteList" size="sm" /></template>
            <StringList
              v-if="cfg.Behavior.IsWhiteList"
              v-model="cfg.Behavior.ProcessWhiteList"
              placeholder="进程名或正则表达式"
              file-name="whitelist.json"
              empty-text="白名单为空时不统计任何应用"
              io
            />
          </SettingRow>
        </SettingSection>

        <!-- 关联 -->
        <SettingSection id="links" title="关联" icon="link">
          <p class="desc">关联中的任一应用在前台计时时，同组其他正在运行的应用也会同步计时。例如：写代码时同时统计终端。</p>
          <LinkGroups v-model="cfg.Links" />
        </SettingSection>

        <!-- 数据 -->
        <SettingSection id="data" title="数据" icon="database">
          <SettingRow label="导出数据" description="导出为 CSV（每日、时段、网页三个文件），可用 Excel 打开">
            <template #control>
              <DateRange v-model:start="expStart" v-model:end="expEnd">
                <Button size="sm" variant="primary" icon="download" :loading="exporting" :disabled="expStart > expEnd" @click="exportData">导出</Button>
              </DateRange>
            </template>
          </SettingRow>
          <SettingRow label="清空数据" description="删除时间范围内的全部应用与网页统计，无法撤销">
            <template #control>
              <DateRange v-model:start="clearStart" v-model:end="clearEnd">
                <Button size="sm" variant="destructive" icon="trash" :loading="clearing" :disabled="clearStart > clearEnd" @click="clearData">清空</Button>
              </DateRange>
            </template>
          </SettingRow>
          <SettingRow label="数据目录">
            <template #description>
              <span class="mono path ellipsis" :title="info?.dataDir">{{ info?.dataDir ?? "…" }}</span>
            </template>
            <template #control>
              <IconButton icon="copy" title="复制路径" size="sm" :disabled="!info" @click="copyDir" />
              <Button size="sm" icon="folderopen" :disabled="!info" @click="info && api.openPath(info.dataDir).catch(fail)">打开</Button>
            </template>
          </SettingRow>
        </SettingSection>

        <!-- 关于 -->
        <SettingSection id="about" title="关于" icon="info">
          <div class="about">
            <span class="mark" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 16 16">
                <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2" />
                <path d="M8 8V3.2A4.8 4.8 0 0 1 12.8 8z" fill="currentColor" />
              </svg>
            </span>
            <div class="ab-t">
              <div class="ab-n">Tai</div>
              <div class="ab-d">在 Windows 上统计软件使用时长和网站浏览时长</div>
            </div>
            <span class="ab-v tnum">版本 {{ info?.version ?? "…" }} · Rust + Tauri</span>
          </div>
          <SettingRow label="项目主页" description="github.com/woijfwefw/Tai">
            <template #control>
              <Button size="sm" icon="external" @click="api.openUrl('https://github.com/woijfwefw/Tai').catch(fail)">GitHub</Button>
            </template>
          </SettingRow>
          <SettingRow label="问题反馈" description="提交 Bug 或功能建议">
            <template #control>
              <Button size="sm" icon="external" @click="api.openUrl('https://github.com/woijfwefw/Tai/issues').catch(fail)">Issues</Button>
            </template>
          </SettingRow>
          <SettingRow label="退出 Tai" description="退出后将停止统计；关闭窗口只会隐藏到托盘">
            <template #control>
              <Button size="sm" variant="destructive" icon="power" @click="api.quit()">退出</Button>
            </template>
          </SettingRow>
        </SettingSection>
        <div class="tail" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.save {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--fs-sm);
  color: var(--subtle-foreground);
  transition: color var(--dur-2);
}
.save.saving {
  color: var(--muted-foreground);
}
.save.saved {
  color: var(--success);
}
.spin {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--primary);
  animation: pulse 0.9s ease-in-out infinite;
}
@keyframes pulse {
  50% {
    opacity: 0.25;
    transform: scale(0.7);
  }
}

.layout {
  display: grid;
  grid-template-columns: 140px minmax(0, 760px);
  gap: 20px;
  align-items: start;
}
.lnav {
  position: sticky;
  top: calc(var(--subheader-h) + 12px);
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.ni {
  position: relative;
  display: flex;
  align-items: center;
  gap: 7px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  font-size: var(--fs-base);
  color: var(--muted-foreground);
  text-align: left;
  transition: background var(--dur-1), color var(--dur-1);
}
.ni:hover {
  background: var(--muted);
  color: var(--foreground);
}
.ni.on {
  background: var(--muted);
  color: var(--foreground);
  font-weight: var(--fw-medium);
}
.ni.on::before {
  content: "";
  position: absolute;
  left: 0;
  top: 6px;
  bottom: 6px;
  width: 2px;
  border-radius: 2px;
  background: var(--primary);
}
.ni.on :deep(svg) {
  color: var(--primary-text);
}
.col {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.tail {
  height: 40vh; /* lets the last sections scroll to the top so the nav can highlight them */
}

.skel {
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
  padding: 4px 14px;
}
.skrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  border-bottom: 1px solid var(--border-soft);
}
.skrow:last-child {
  border-bottom: 0;
}
.skl {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.desc {
  margin: 6px 0 0;
  font-size: var(--fs-xs);
  line-height: 16px;
  color: var(--muted-foreground);
}
.st {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.st.ok {
  color: var(--success);
}
.st.bad {
  color: var(--coral-text);
}
.sd {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0 2px color-mix(in oklab, currentColor 20%, transparent);
}
.sd.idle {
  background: var(--subtle-foreground);
}
.path {
  display: block;
  max-width: 440px;
  color: var(--muted-foreground);
  user-select: text;
}
.about {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border-soft);
}
/* same mark as the top bar logo (the legacy ghost logo.png no longer matches the brand) */
.mark {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: var(--primary);
  color: var(--primary-foreground);
}
.ab-t {
  min-width: 0;
}
.ab-n {
  font-size: 14px;
  font-weight: 600;
  line-height: 18px;
}
.ab-d {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.ab-v {
  margin-left: auto;
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
  white-space: nowrap;
}

@media (max-width: 899px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }
  .lnav {
    top: var(--subheader-h);
    z-index: 5;
    flex-direction: row;
    gap: 4px;
    overflow-x: auto;
    padding: 4px 0 6px;
    background: var(--background);
    scrollbar-width: none;
  }
  .ni {
    flex: none;
    height: 24px;
    padding: 0 9px;
    border: 1px solid var(--border);
    border-radius: var(--radius-full);
  }
  .ni.on {
    border-color: transparent;
    background: var(--primary-soft);
    color: var(--primary-text);
  }
  .ni.on::before {
    display: none;
  }
}
</style>
