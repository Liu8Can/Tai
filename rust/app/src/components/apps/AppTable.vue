<script setup lang="ts">
// Full apps DataTable for the period: search, category filter chips, sort, sparkline, delta, ignored badge.
import { computed, ref } from "vue";
import type { App, AppUsage } from "../../lib/api";
import { categoryOf, state } from "../../lib/store";
import { change, dur, type Period } from "../../lib/time";
import { displayName } from "../../lib/actions";
import { Avatar, Badge, Button, Card, ColorDot, DataTable, EmptyState, IconButton, Meter, SearchInput, type Column } from "../ui";
import { Sparkline } from "../charts";
import { durShort } from "../../lib/charts";
import { useWindowWidth } from "./useWindowWidth";

export interface AppRow {
  app: App;
  seconds: number;
  rank: number;
  prev: number;
  delta: number | null;
  series: number[] | null;
  ignored: boolean;
  isNew: boolean;
}

const props = defineProps<{
  usage: AppUsage[];
  prevMap: Map<number, number>;
  trendMap: Map<number, number[]>;
  ignored: Set<number>;
  newIds: Set<number>;
  period: Period;
  loading: boolean;
  hoverId: number | null;
  hoverCat: number | null;
}>();
const filter = defineModel<string>("filter", { default: "all" });
const emit = defineEmits<{
  open: [app: App];
  menu: [app: App, e: MouseEvent];
  alias: [app: App];
  hover: [id: number | null];
}>();

const q = ref("");
const width = useWindowWidth();

const total = computed(() => props.usage.reduce((s, u) => s + u.seconds, 0));
const maxSec = computed(() => props.usage.reduce((m, u) => Math.max(m, u.seconds), 0));

const allRows = computed<AppRow[]>(() =>
  props.usage
    .slice()
    .sort((a, b) => b.seconds - a.seconds)
    .map((u, i) => {
      const prev = props.prevMap.get(u.app.id) ?? 0;
      return {
        app: u.app,
        seconds: u.seconds,
        rank: i + 1,
        prev,
        delta: change(u.seconds, prev),
        series: props.trendMap.get(u.app.id) ?? null,
        ignored: props.ignored.has(u.app.id),
        isNew: props.newIds.has(u.app.id),
      };
    }),
);

// ---------------------------------------------------------------- filters
interface Chip { key: string; label: string; count: number; color?: string }
const chips = computed<Chip[]>(() => {
  const counts = new Map<number, number>();
  for (const r of allRows.value) counts.set(r.app.categoryId, (counts.get(r.app.categoryId) ?? 0) + 1);
  const cats: Chip[] = state.categories
    .filter((c) => counts.has(c.id))
    .map((c) => ({ key: `c:${c.id}`, label: c.name, count: counts.get(c.id)!, color: categoryOf(c.id).color }))
    .sort((a, b) => b.count - a.count);
  // apps pointing at a deleted category also count as 未分类
  const known = new Set(state.categories.map((c) => c.id));
  const unc = allRows.value.filter((r) => !known.has(r.app.categoryId)).length;
  const out: Chip[] = [{ key: "all", label: "全部", count: allRows.value.length }, ...cats];
  if (unc) out.push({ key: "c:0", label: "未分类", count: unc, color: "#a1a1aa" });
  const nNew = allRows.value.filter((r) => r.isNew).length;
  if (nNew) out.push({ key: "new", label: "新应用", count: nNew });
  const nIg = allRows.value.filter((r) => r.ignored).length;
  if (nIg) out.push({ key: "ignored", label: "已忽略", count: nIg });
  return out;
});
function toggleChip(k: string) {
  filter.value = filter.value === k || k === "all" ? "all" : k;
}

const knownCats = computed(() => new Set(state.categories.map((c) => c.id)));
function matchFilter(r: AppRow): boolean {
  const f = filter.value;
  if (f === "all") return true;
  if (f === "new") return r.isNew;
  if (f === "ignored") return r.ignored;
  if (f === "c:0") return !knownCats.value.has(r.app.categoryId);
  if (f.startsWith("c:")) return r.app.categoryId === Number(f.slice(2));
  return true;
}
function matchQuery(r: AppRow): boolean {
  const k = q.value.trim().toLowerCase();
  if (!k) return true;
  return [r.app.name, r.app.alias, r.app.description].some((s) => s?.toLowerCase().includes(k));
}
const rows = computed(() => allRows.value.filter((r) => matchFilter(r) && matchQuery(r)));
const filtered = computed(() => filter.value !== "all" || !!q.value.trim());
function clearFilters() {
  q.value = "";
  filter.value = "all";
}

// ---------------------------------------------------------------- columns
const catName = (r: AppRow) => (knownCats.value.has(r.app.categoryId) ? categoryOf(r.app.categoryId).name : "");
const catColor = (id: number) => categoryOf(id).color || "#a1a1aa";
const bySeconds = (a: AppRow, b: AppRow) => a.seconds - b.seconds;
const byDelta = (a: AppRow, b: AppRow) => (a.delta ?? Infinity) - (b.delta ?? Infinity) || bySeconds(a, b);

const showCat = computed(() => width.value >= 1000);
const showTrend = computed(() => width.value >= 900 && props.period !== "day");
const columns = computed<Column<AppRow>[]>(() => {
  const c: Column<AppRow>[] = [
    { key: "rank", title: "#", width: 40, align: "right" },
    { key: "app", title: "应用", minWidth: 220, sortable: true, sort: (a, b) => displayName(a.app).localeCompare(displayName(b.app), "zh-CN") },
  ];
  if (showCat.value)
    c.push({ key: "cat", title: "分类", width: 118, sortable: true, sort: (a, b) => (catName(a) || "￿").localeCompare(catName(b) || "￿", "zh-CN") });
  c.push(
    { key: "seconds", title: "时长", width: 84, align: "right", sortable: true, sort: bySeconds },
    { key: "share", title: "占比", width: 116, sortable: true, sort: bySeconds, headerTitle: "占本期总时长的比例" },
  );
  if (showTrend.value) c.push({ key: "trend", title: "趋势", width: 92, headerTitle: "本期内每天的使用时长" });
  c.push(
    { key: "delta", title: "变化", width: 72, align: "right", sortable: true, sort: byDelta, headerTitle: "与上一周期相比" },
    { key: "status", title: "状态", width: 66 },
  );
  return c;
});
const defaultSort = { key: "seconds", dir: "desc" as const };

const sharePct = (s: number) => (total.value > 0 ? (s / total.value) * 100 : 0);
const shareText = (s: number) => {
  const p = sharePct(s);
  return p >= 10 ? `${Math.round(p)}%` : p >= 0.1 ? `${p.toFixed(1)}%` : "<0.1%";
};
const secondary = (a: App) => (displayName(a) !== a.name ? a.name : "");
function sparkValues(s: number[]): number[] {
  if (s.length <= 31) return s;
  const chunk = Math.ceil(s.length / 31);
  const out: number[] = [];
  for (let i = 0; i < s.length; i += chunk) out.push(s.slice(i, i + chunk).reduce((x, y) => x + y, 0));
  return out;
}
const deltaTitle = (r: AppRow) => `上期 ${dur(r.prev)} → 本期 ${dur(r.seconds)}`;

// ---------------------------------------------------------------- hover (DataTable has no row-hover event)
function onOver(e: MouseEvent) {
  const tr = (e.target as HTMLElement).closest("tbody tr");
  const id = tr?.querySelector<HTMLElement>("[data-app]")?.dataset.app;
  const v = id ? Number(id) : null;
  if (v !== props.hoverId) emit("hover", v);
}
</script>

<template>
  <Card padding="none" class="apt">
    <template #header-left>
      <div class="tb">
        <h3 class="t">全部应用</h3>
        <SearchInput v-model="q" placeholder="搜索名称、别名或进程" :width="232" size="sm" hotkey />
        <div class="chips scroll-thin">
          <button
            v-for="c in chips"
            :key="c.key"
            type="button"
            class="chip"
            :class="{ on: filter === c.key }"
            @click="toggleChip(c.key)"
          >
            <ColorDot v-if="c.color" :color="c.color" :size="7" />
            <span>{{ c.label }}</span>
            <span class="n tnum">{{ c.count }}</span>
          </button>
        </div>
      </div>
    </template>
    <template #header-right>
      <span class="cnt tnum">{{ rows.length }} / {{ allRows.length }} 个应用</span>
    </template>

    <div class="body" :class="{ catdim: hoverCat !== null }" @mouseover="onOver" @mouseleave="hoverId !== null && emit('hover', null)">
      <DataTable
        :rows="rows"
        :columns="columns"
        :row-key="(r: AppRow) => r.app.id"
        :default-sort="defaultSort"
        :loading="loading && !allRows.length"
        :active-key="hoverId"
        clickable
        @row-click="(r: AppRow) => emit('open', r.app)"
        @row-contextmenu="(r: AppRow, e: MouseEvent) => emit('menu', r.app, e)"
      >
        <template #cell-rank="{ row }">
          <span class="rk tnum" :data-app="row.app.id" :class="{ dimmark: hoverCat !== null && row.app.categoryId !== hoverCat }">{{ row.rank }}</span>
        </template>
        <template #cell-app="{ row }">
          <span class="nmcell">
            <Avatar :file="row.app.iconFile" :name="displayName(row.app)" :size="18" />
            <span class="nm truncate" :title="row.app.file || row.app.name">{{ displayName(row.app) }}</span>
            <span v-if="secondary(row.app)" class="sub truncate">{{ secondary(row.app) }}</span>
            <IconButton class="pen" icon="edit" size="sm" title="设置别名" @click.stop="emit('alias', row.app)" />
          </span>
        </template>
        <template #cell-cat="{ row }">
          <Badge v-if="catName(row)" size="sm" :color="catColor(row.app.categoryId)" dot>{{ catName(row) }}</Badge>
          <span v-else class="faint">未分类</span>
        </template>
        <template #cell-seconds="{ row }">
          <span :title="dur(row.seconds)">{{ durShort(row.seconds) }}</span>
        </template>
        <template #cell-share="{ row }">
          <span class="share">
            <span class="mt"><Meter :value="row.seconds" :max="maxSec" :height="4" :color="catColor(row.app.categoryId)" /></span>
            <span class="pc tnum">{{ shareText(row.seconds) }}</span>
          </span>
        </template>
        <template #cell-trend="{ row }">
          <span v-if="row.series" class="sp"><Sparkline :values="sparkValues(row.series)" :width="70" :height="18" :area="false" /></span>
          <span v-else class="faint" title="不在本期前 60 名">—</span>
        </template>
        <template #cell-delta="{ row }">
          <Badge v-if="row.delta === null" size="sm" variant="primary" :title="`上期没有使用 · 本期 ${dur(row.seconds)}`">新</Badge>
          <span v-else-if="row.delta === 0" class="faint" :title="deltaTitle(row)">持平</span>
          <span v-else class="dl tnum" :title="deltaTitle(row)">
            <i :class="row.delta > 0 ? 'up' : 'down'">{{ row.delta > 0 ? "▲" : "▼" }}</i>{{ Math.abs(row.delta) > 999 ? ">999" : Math.abs(row.delta) }}%
          </span>
        </template>
        <template #cell-status="{ row }">
          <Badge v-if="row.ignored" size="sm" variant="warning" title="此应用已被忽略，之后不再记录">已忽略</Badge>
        </template>
        <template #empty>
          <EmptyState v-if="filtered && allRows.length" size="sm" icon="search" title="没有匹配的应用">
            <template #action><Button size="sm" variant="link" @click="clearFilters">清除筛选</Button></template>
          </EmptyState>
          <EmptyState v-else size="sm" title="这段时间没有应用记录" />
        </template>
      </DataTable>
    </div>
  </Card>
</template>

<style scoped>
.apt :deep(.hd) {
  margin-bottom: 8px;
}
.tb {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}
.t {
  font-size: var(--fs-base);
  font-weight: 600;
  white-space: nowrap;
}
.chips {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 2px 0;
}
.chips::-webkit-scrollbar {
  height: 4px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  height: 22px;
  padding: 0 8px;
  border-radius: var(--radius-full);
  border: 1px solid var(--border);
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  white-space: nowrap;
  transition: background var(--dur-1), color var(--dur-1), border-color var(--dur-1);
}
.chip:hover {
  background: var(--hover);
  color: var(--foreground);
}
.chip.on {
  background: var(--primary-soft);
  border-color: color-mix(in oklab, var(--primary) 35%, transparent);
  color: var(--primary-text);
}
.chip .n {
  color: var(--subtle-foreground);
  font-size: 10.5px;
}
.chip.on .n {
  color: inherit;
  opacity: 0.75;
}
.cnt {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  white-space: nowrap;
}
.rk {
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
}
.nmcell {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.nm {
  font-size: var(--fs-base);
  flex: 0 1 auto;
}
.sub {
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
  flex: 0 1000 auto;
}
.pen {
  flex: none;
  margin-left: auto;
  opacity: 0;
  transition: opacity var(--dur-1);
}
.body :deep(tbody tr:hover) .pen,
.pen:focus-visible {
  opacity: 1;
}
.share {
  display: flex;
  align-items: center;
  gap: 6px;
}
.mt {
  width: 70px;
  flex: none;
}
.pc {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.sp {
  display: inline-block;
  width: 70px;
  height: 18px;
  vertical-align: middle;
}
.dl {
  font-size: var(--fs-sm);
  color: var(--text-2, var(--muted-foreground));
}
.dl i {
  font-style: normal;
  font-size: 9px;
  margin-right: 2px;
}
.dl i.up {
  color: var(--primary-text);
}
.dl i.down {
  color: var(--coral-text);
}
.faint {
  color: var(--subtle-foreground);
  font-size: var(--fs-xs);
}
.body :deep(tbody tr) {
  transition: opacity var(--dur-2);
}
.catdim :deep(tbody tr:has(.dimmark)) {
  opacity: 0.45;
}
</style>
