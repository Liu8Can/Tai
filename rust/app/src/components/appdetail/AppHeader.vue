<script setup lang="ts">
// App detail header: icon, name + alias edit, badges (ignored / whitelist / link groups), process + path,
// category select, first/last seen, actions (launch, folder, ignore toggle, more menu). Right-click = appMenu.
import { computed } from "vue";
import { useRouter } from "vue-router";
import { api, type App, type IgnoreState } from "../../lib/api";
import type { AppStreak } from "../../lib/insights";
import { state, fail, toast } from "../../lib/store";
import { parseYmd, today, addDays, sameDay, ym } from "../../lib/time";
import { appMenu, clearAppData, displayName, editAppAlias, toggleIgnoreApp, toggleWhiteApp } from "../../lib/actions";
import { copyText, openMenu } from "../../lib/ui";
import { Avatar, Badge, Button, Card, IconButton, Select, type SelectOption } from "../ui";

const props = defineProps<{
  app: App;
  ig: IgnoreState | null;
  streak: AppStreak | null;
  /** Anchor of the page period; its month is offered in "清空 M 月统计". */
  monthAnchor: Date;
}>();
const emit = defineEmits<{ changed: []; cleared: [] }>();
const router = useRouter();

const UNCAT = "#a1a1aa";
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;

const name = computed(() => displayName(props.app));
const whiteOn = computed(() => !!state.config?.Behavior.IsWhiteList);
const links = computed(() => (state.config?.Links ?? []).filter((l) => l.ProcessList.includes(props.app.name)));
const catOptions = computed<SelectOption<number>[]>(() => [
  { value: 0, label: "未分类", color: UNCAT },
  ...state.categories.map((c) => ({ value: c.id, label: c.name, color: HEX.test(c.color) ? c.color : UNCAT })),
]);

function dayText(s: string | null | undefined): string {
  if (!s) return "—";
  const d = parseYmd(s);
  const t = today();
  if (sameDay(d, t)) return "今天";
  if (sameDay(d, addDays(t, -1))) return "昨天";
  return d.getFullYear() === t.getFullYear() ? `${d.getMonth() + 1}月${d.getDate()}日` : s.slice(0, 10);
}
const seenText = computed(() => {
  const s = props.streak;
  if (!s?.firstSeen) return "";
  return `首次 ${s.firstSeen.slice(0, 10)} · 最近 ${dayText(s.lastSeen)}`;
});

async function setCategory(v: string | number | null) {
  const cid = Number(v ?? 0);
  if (cid === props.app.categoryId) return;
  try {
    await api.setAppCategory([props.app.id], cid);
    toast("已更新分类");
    emit("changed");
  } catch (e) {
    fail(e);
  }
}
async function alias() {
  if (await editAppAlias(props.app)) emit("changed");
}
async function copyPath() {
  if (!props.app.file) return;
  await copyText(props.app.file).catch(fail);
  toast("已复制");
}
async function toggleIgnore() {
  await toggleIgnoreApp(props.app, !props.ig?.ignored);
  emit("changed");
}
function launch() {
  if (props.app.file) api.openPath(props.app.file).catch(fail);
}
function reveal() {
  if (props.app.file) api.revealInFolder(props.app.file).catch(fail);
}
function goLinks() {
  router.push({ path: "/settings", hash: "#links" });
}

function more(ev: MouseEvent) {
  const a = props.app;
  const m = props.monthAnchor;
  openMenu(ev, [
    { label: "复制应用名称", icon: "copy", run: () => copyText(a.name).then(() => toast("已复制")) },
    { label: "复制应用路径", icon: "copy", disabled: !a.file, run: () => copyText(a.file).then(() => toast("已复制")) },
    ...(whiteOn.value
      ? [
          {
            label: props.ig?.whiteListed ? "移出白名单" : "加入白名单",
            icon: "shield",
            run: async () => {
              await toggleWhiteApp(a, !props.ig?.whiteListed);
              emit("changed");
            },
          },
        ]
      : []),
    "-",
    {
      label: `清空 ${m.getMonth() + 1} 月统计`,
      icon: "trash",
      danger: true,
      run: async () => {
        if (await clearAppData(a, ym(m))) emit("cleared");
      },
    },
    {
      label: "清空全部统计",
      icon: "trash",
      danger: true,
      run: async () => {
        if (await clearAppData(a)) emit("cleared");
      },
    },
  ]);
}

function onContext(ev: MouseEvent) {
  const t = ev.target as HTMLElement | null;
  if (t?.closest("input, textarea")) return;
  ev.preventDefault();
  appMenu(ev, props.app, router, () => emit("cleared"));
}
</script>

<template>
  <Card class="ad-header" @contextmenu="onContext">
    <div class="wrap">
      <Avatar :file="app.iconFile" :name="name" :size="40" class="av" />
      <div class="info">
        <div class="l1">
          <h1 class="nm truncate" :title="name">{{ name }}</h1>
          <IconButton icon="edit" size="sm" title="设置别名" @click="alias" />
          <Badge v-if="ig?.ignored" variant="warning" size="sm" icon="eyeoff">{{ ig.byRegex ? "被正则忽略" : "已忽略" }}</Badge>
          <Badge v-if="whiteOn && ig?.whiteListed" variant="success" size="sm" icon="shield">白名单</Badge>
          <Badge
            v-for="l in links"
            :key="l.Name"
            variant="secondary"
            size="sm"
            icon="link"
            class="lnk"
            :title="`关联组「${l.Name}」：${l.ProcessList.join('、')}`"
            @click="goLinks"
            >关联 · {{ l.Name }}</Badge
          >
        </div>
        <div class="l2 mono">
          <span class="proc">{{ app.name }}</span>
          <span class="sep">·</span>
          <span
            class="path truncate"
            :class="{ nofile: !app.file }"
            :title="app.file ? app.file + '\n点击复制路径' : '未记录到可执行文件路径'"
            @click="copyPath"
            >{{ app.file || "未知路径" }}</span
          >
        </div>
        <div class="l3">
          <Select :model-value="app.categoryId" :options="catOptions" size="sm" :width="148" @update:model-value="setCategory" />
          <span v-if="seenText" class="seen tnum">{{ seenText }}</span>
        </div>
      </div>
      <div class="acts">
        <Button icon="play" :disabled="!app.file" title="启动应用" @click="launch">启动</Button>
        <Button icon="folder" :disabled="!app.file" title="打开应用所在目录" @click="reveal">目录</Button>
        <Button v-if="!ig?.byRegex" :icon="ig?.ignored ? 'eye' : 'eyeoff'" :title="ig?.ignored ? '恢复统计此应用' : '不再统计此应用'" @click="toggleIgnore">
          {{ ig?.ignored ? "取消忽略" : "忽略" }}
        </Button>
        <IconButton icon="more" variant="outline" title="更多操作" @click="more" />
      </div>
    </div>
  </Card>
</template>

<style scoped>
.wrap {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.av {
  flex: none;
  align-self: flex-start;
  margin-top: 2px;
}
.info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.l1 {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  height: 22px;
}
.nm {
  font-size: var(--fs-lg);
  font-weight: var(--fw-semibold);
  line-height: var(--lh-snug);
  max-width: 40%;
}
.lnk {
  cursor: pointer;
}
.lnk:hover {
  color: var(--foreground);
}
.l2 {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 11px;
  color: var(--muted-foreground);
  line-height: 16px;
}
.proc {
  flex: none;
  max-width: 40%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sep {
  color: var(--subtle-foreground);
}
.path {
  cursor: pointer;
  border-radius: var(--radius-sm);
}
.path:hover {
  color: var(--foreground);
  text-decoration: underline dotted;
}
.path.nofile {
  cursor: default;
  color: var(--subtle-foreground);
  text-decoration: none;
}
.l3 {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  margin-top: 2px;
}
.seen {
  font-size: 11px;
  color: var(--muted-foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.acts {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
}
@media (max-width: 960px) {
  .wrap {
    flex-wrap: wrap;
  }
  .acts {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
