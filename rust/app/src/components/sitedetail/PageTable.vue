<script setup lang="ts">
// Pages of one site in the period: grouped by url (按页面) or raw visits (按访问). Search, hover actions, context menu.
import { computed, ref } from "vue";
import { api, type PageVisit } from "../../lib/api";
import { fail, toast } from "../../lib/store";
import { dur } from "../../lib/time";
import { copyText, openMenu } from "../../lib/ui";
import { Card, DataTable, IconButton, Meter, SearchInput, Segmented, Skeleton, type Column, type SortState } from "../ui";
import { groupPages, urlPath, type PageRow } from "./visitStats";

const props = withDefaults(defineProps<{ visits: PageVisit[]; loading?: boolean; color?: string }>(), {
  loading: false,
  color: "var(--primary)",
});

const LIMIT = 500;
type Mode = "pages" | "visits";
const mode = ref<Mode>("pages");
const q = ref("");
const modes = [
  { value: "pages" as const, label: "按页面" },
  { value: "visits" as const, label: "按访问" },
];

interface VisitRow extends PageVisit {
  i: number;
}

const needle = computed(() => q.value.trim().toLowerCase());
const match = (title: string, url: string) =>
  !needle.value || title.toLowerCase().includes(needle.value) || url.toLowerCase().includes(needle.value);

const total = computed(() => props.visits.reduce((s, v) => s + v.seconds, 0));

const pageRows = computed<PageRow[]>(() =>
  groupPages(props.visits)
    .filter((r) => match(r.title, r.url))
    .sort((a, b) => b.seconds - a.seconds),
);
const visitRows = computed<VisitRow[]>(() =>
  props.visits
    .map((v, i) => ({ ...v, i }))
    .filter((v) => match(v.title, v.url))
    .sort((a, b) => (a.logTime < b.logTime ? 1 : a.logTime > b.logTime ? -1 : 0)),
);
const matched = computed(() => (mode.value === "pages" ? pageRows.value.length : visitRows.value.length));
const shownPages = computed(() => pageRows.value.slice(0, LIMIT));
const shownVisits = computed(() => visitRows.value.slice(0, LIMIT));

const pageCols: Column<PageRow>[] = [
  { key: "title", title: "标题", minWidth: 220, sortable: true, sort: (a, b) => (a.title || a.url).localeCompare(b.title || b.url, "zh-CN") },
  { key: "visits", title: "访问", width: 60, align: "right", sortable: true },
  { key: "seconds", title: "时长", width: 84, align: "right", sortable: true },
  { key: "share", title: "占比", width: 110, sortable: true, sort: (a, b) => a.seconds - b.seconds },
  { key: "last", title: "最近", width: 92, align: "right", sortable: true },
  { key: "ops", title: "", width: 64, ellipsis: false },
];
const visitCols: Column<VisitRow>[] = [
  { key: "logTime", title: "时间", width: 116, sortable: true },
  { key: "title", title: "标题", minWidth: 220, sortable: true, sort: (a, b) => (a.title || a.url).localeCompare(b.title || b.url, "zh-CN") },
  { key: "seconds", title: "时长", width: 84, align: "right", sortable: true },
  { key: "ops", title: "", width: 64, ellipsis: false },
];
const pageSort: SortState = { key: "seconds", dir: "desc" };
const visitSort: SortState = { key: "logTime", dir: "desc" };

const pct = (s: number) => (total.value > 0 ? Math.round((s / total.value) * 1000) / 10 : 0);

function open(url: string) {
  api.openUrl(url).catch(fail);
}
function copy(text: string) {
  copyText(text).then(() => toast("已复制"), fail);
}
function menu(e: MouseEvent, r: { url: string; title: string }) {
  openMenu(e, [
    { label: "打开网页", icon: "external", run: () => open(r.url) },
    { label: "复制网址", icon: "copy", run: () => copy(r.url) },
    { label: "复制标题", icon: "copy", disabled: !r.title, run: () => copy(r.title) },
  ]);
}
</script>

<template>
  <Card padding="none" class="pt">
    <template #header-left>
      <h3 class="t">浏览记录</h3>
      <span class="d tnum">{{ matched }} {{ mode === "pages" ? "个页面" : "次访问" }}</span>
    </template>
    <template #header-right>
      <SearchInput v-model="q" placeholder="搜索标题或网址" :width="200" size="sm" />
      <Segmented v-model="mode" :options="modes" size="sm" />
    </template>

    <div v-if="loading" class="sk">
      <Skeleton v-for="i in 10" :key="i" :height="14" />
    </div>

    <DataTable
      v-else-if="mode === 'pages'"
      :rows="shownPages"
      :columns="pageCols"
      row-key="url"
      dense
      clickable
      :max-height="520"
      :default-sort="pageSort"
      :empty-text="needle ? '没有匹配的网页' : '这段时间没有访问记录'"
      @row-click="(r) => open(r.url)"
      @row-contextmenu="(r, e) => menu(e, r)"
    >
      <template #cell-title="{ row }">
        <div class="tc" :title="`${row.title || '(无标题)'}\n${row.url}`">
          <span v-if="row.title" class="tt truncate">{{ row.title }}</span>
          <span v-else class="tt faint">(无标题)</span>
          <span class="up mono truncate">{{ urlPath(row.url) }}</span>
        </div>
      </template>
      <template #cell-seconds="{ row }">{{ dur(row.seconds, true) }}</template>
      <template #cell-share="{ row }">
        <div class="share">
          <div class="mw"><Meter :value="row.seconds" :max="total" :color="color" :height="4" /></div>
          <span class="pc tnum">{{ pct(row.seconds) }}%</span>
        </div>
      </template>
      <template #cell-last="{ row }"><span class="faint">{{ row.last.slice(5, 16) }}</span></template>
      <template #cell-ops="{ row }">
        <div class="ops" @click.stop>
          <IconButton icon="external" size="sm" title="打开网页" @click="open(row.url)" />
          <IconButton icon="copy" size="sm" title="复制网址" @click="copy(row.url)" />
        </div>
      </template>
      <template v-if="pageRows.length > LIMIT" #footer>
        <div class="foot">仅显示前 {{ LIMIT }} 条，共 {{ pageRows.length }} 条</div>
      </template>
    </DataTable>

    <DataTable
      v-else
      :rows="shownVisits"
      :columns="visitCols"
      row-key="i"
      dense
      clickable
      :max-height="520"
      :default-sort="visitSort"
      :empty-text="needle ? '没有匹配的访问' : '这段时间没有访问记录'"
      @row-click="(r) => open(r.url)"
      @row-contextmenu="(r, e) => menu(e, r)"
    >
      <template #cell-logTime="{ row }"><span class="tnum muted">{{ row.logTime.slice(5, 19) }}</span></template>
      <template #cell-title="{ row }">
        <div class="tc" :title="`${row.title || '(无标题)'}\n${row.url}`">
          <span v-if="row.title" class="tt truncate">{{ row.title }}</span>
          <span v-else class="tt faint">(无标题)</span>
          <span class="up mono truncate">{{ urlPath(row.url) }}</span>
        </div>
      </template>
      <template #cell-seconds="{ row }">{{ dur(row.seconds, true) }}</template>
      <template #cell-ops="{ row }">
        <div class="ops" @click.stop>
          <IconButton icon="external" size="sm" title="打开网页" @click="open(row.url)" />
          <IconButton icon="copy" size="sm" title="复制网址" @click="copy(row.url)" />
        </div>
      </template>
      <template v-if="visitRows.length > LIMIT" #footer>
        <div class="foot">仅显示前 {{ LIMIT }} 条，共 {{ visitRows.length }} 条</div>
      </template>
    </DataTable>
  </Card>
</template>

<style scoped>
.t {
  font-size: var(--fs-base);
  font-weight: var(--fw-semibold);
  line-height: var(--lh-snug);
  white-space: nowrap;
}
.d {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  white-space: nowrap;
}
.pt :deep(.hd) {
  margin-bottom: 8px;
}
.sk {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 10px 14px 14px;
}
.tc {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.tt {
  flex: 0 1 auto;
  min-width: 0;
  font-size: 12px;
}
.up {
  flex: 1 1 0;
  min-width: 40px;
  font-size: 11px;
  color: var(--subtle-foreground);
}
.share {
  display: flex;
  align-items: center;
  gap: 6px;
}
.mw {
  flex: 0 0 60px;
  width: 60px;
}
.pc {
  font-size: 11px;
  color: var(--muted-foreground);
}
.ops {
  display: flex;
  justify-content: flex-end;
  gap: 2px;
  opacity: 0;
  transition: opacity var(--dur-1);
}
:deep(tr:hover) .ops,
.ops:focus-within {
  opacity: 1;
}
.foot {
  padding: 6px 14px;
  font-size: 11px;
  color: var(--subtle-foreground);
  border-top: 1px solid var(--border-soft);
}
</style>
