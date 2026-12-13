<script setup lang="ts">
// Ranked sites: search + web-category chips + DataTable (favicon, category, time, share, trend sparkline, delta).
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import type { CategoryTotal, SiteUsage } from "../../lib/api";
import type { SiteTrend } from "../../lib/insights";
import { state, webCategoryOf } from "../../lib/store";
import { change, dur, type Period } from "../../lib/time";
import { editSiteAlias, siteMenu, siteName } from "../../lib/actions";
import { Avatar, Badge, Card, ColorDot, DataTable, IconButton, Meter, SearchInput, type Column } from "../ui";
import { Sparkline } from "../charts";
import { downsample } from "../../lib/charts";
import { avatarName } from "./webUtil";

const props = defineProps<{
  sites: SiteUsage[];
  prevSites: SiteUsage[];
  trends: SiteTrend[];
  catTotals: CategoryTotal[];
  period: Period;
  hoverCat?: number | null;
  loading?: boolean;
}>();
const category = defineModel<number | "all">("category", { default: "all" });
const hoverId = defineModel<number | null>("hoverId", { default: null });
const emit = defineEmits<{ changed: [] }>();
const router = useRouter();

interface Row {
  id: number;
  u: SiteUsage;
  rank: number;
  name: string;
  seconds: number;
  share: number;
  cat: number;
  catName: string;
  delta: number | null;
  series: number[] | null;
}

const q = ref("");
const total = computed(() => props.sites.reduce((a, u) => a + u.seconds, 0));
const prevMap = computed(() => new Map(props.prevSites.map((u) => [u.site.id, u.seconds])));
const trendMap = computed(() => new Map(props.trends.map((t) => [t.site.id, t.series])));
const maxSec = computed(() => Math.max(1, ...props.sites.map((u) => u.seconds)));
const showTrend = computed(() => props.period !== "day");

const rows = computed<Row[]>(() =>
  [...props.sites]
    .sort((a, b) => b.seconds - a.seconds)
    .map((u, i) => {
      const s = trendMap.value.get(u.site.id);
      return {
        id: u.site.id,
        u,
        rank: i + 1,
        name: siteName(u.site),
        seconds: u.seconds,
        share: total.value > 0 ? u.seconds / total.value : 0,
        cat: u.site.categoryId,
        catName: u.site.categoryId ? webCategoryOf(u.site.categoryId).name : "未分类",
        delta: change(u.seconds, prevMap.value.get(u.site.id) ?? 0),
        series: s ? downsample(s, 31) : null,
      };
    }),
);

const chips = computed(() => {
  const count = new Map<number, number>();
  for (const u of props.sites) count.set(u.site.categoryId, (count.get(u.site.categoryId) ?? 0) + 1);
  const secs = new Map(props.catTotals.map((t) => [t.categoryId, t.seconds]));
  const list = state.webCategories
    .filter((c) => count.get(c.id))
    .map((c) => ({ id: c.id, name: c.name, color: webCategoryOf(c.id).color, n: count.get(c.id) ?? 0, s: secs.get(c.id) ?? 0 }))
    .sort((a, b) => b.s - a.s || b.n - a.n);
  const un = count.get(0) ?? 0;
  if (un) list.push({ id: 0, name: "未分类", color: "#a1a1aa", n: un, s: secs.get(0) ?? 0 });
  return list;
});

const shown = computed(() => {
  const k = q.value.trim().toLowerCase();
  return rows.value.filter((r) => {
    if (category.value !== "all" && r.cat !== category.value) return false;
    if (!k) return true;
    const s = r.u.site;
    return [s.domain, s.title, s.alias].some((x) => x?.toLowerCase().includes(k));
  });
});
const filtered = computed(() => category.value !== "all" || !!q.value.trim());

function pickChip(id: number | "all") {
  category.value = category.value === id ? "all" : id;
}
function clearFilter() {
  q.value = "";
  category.value = "all";
}

// responsive column hiding (R/N)
const width = ref(window.innerWidth);
const onResize = () => (width.value = window.innerWidth);
onMounted(() => window.addEventListener("resize", onResize));
onBeforeUnmount(() => window.removeEventListener("resize", onResize));

const columns = computed<Column<Row>[]>(() => {
  const c: Column<Row>[] = [
    { key: "rank", title: "#", width: 40, align: "right" },
    { key: "name", title: "网站", minWidth: 220, sortable: true, sort: (a, b) => a.name.localeCompare(b.name, "zh-CN") },
  ];
  if (width.value >= 1000)
    c.push({ key: "cat", title: "分类", width: 120, sortable: true, sort: (a, b) => a.catName.localeCompare(b.catName, "zh-CN") });
  c.push(
    { key: "seconds", title: "时长", width: 84, align: "right", sortable: true },
    { key: "share", title: "占比", width: 120, sortable: true, sort: (a, b) => a.seconds - b.seconds },
  );
  if (showTrend.value && width.value >= 900) c.push({ key: "trend", title: "趋势", width: 92, headerTitle: "本期每日浏览时长" });
  c.push({
    key: "delta",
    title: "变化",
    width: 72,
    align: "right",
    sortable: true,
    headerTitle: "较上期",
    sort: (a, b) => (a.delta ?? Number.POSITIVE_INFINITY) - (b.delta ?? Number.POSITIVE_INFINITY),
  });
  return c;
});

function open(r: Row) {
  router.push(`/site/${r.id}`);
}
function menu(r: Row, e: MouseEvent) {
  siteMenu(e, r.u.site, router, () => emit("changed"));
}
async function editAlias(r: Row) {
  if (await editSiteAlias(r.u.site)) emit("changed");
}
// whole-row hover → hoverId (DataTable has no row-hover emit; read the id stamped on the rank cell)
function onOver(e: MouseEvent) {
  const tr = (e.target as HTMLElement).closest("tr");
  const el = tr?.querySelector<HTMLElement>("[data-sid]");
  const id = el ? Number(el.dataset.sid) : null;
  if (id !== hoverId.value) hoverId.value = id;
}
const dimmed = (r: Row) => props.hoverCat != null && r.cat !== props.hoverCat;
</script>

<template>
  <Card padding="none" class="site-card">
    <template #header-left>
      <h3 class="t">网站排行</h3>
      <SearchInput v-model="q" class="srch" placeholder="搜索域名、标题或别名" :width="200" size="sm" />
      <div class="chips scroll-thin">
        <button class="chip" :class="{ on: category === 'all' }" @click="category = 'all'">
          全部<span class="n tnum">{{ sites.length }}</span>
        </button>
        <button v-for="c in chips" :key="c.id" class="chip" :class="{ on: category === c.id }" :title="dur(c.s)" @click="pickChip(c.id)">
          <ColorDot :color="c.color" :size="7" />{{ c.name }}<span class="n tnum">{{ c.n }}</span>
        </button>
      </div>
    </template>
    <template #header-right>
      <span class="cnt tnum">{{ shown.length }} / {{ rows.length }} 个网站</span>
    </template>

    <div @mouseover="onOver" @mouseleave="hoverId = null">
    <DataTable
      :rows="shown"
      :columns="columns"
      row-key="id"
      clickable
      :loading="loading"
      :default-sort="{ key: 'seconds', dir: 'desc' }"
      :active-key="hoverId"
      :empty-text="filtered ? '没有匹配的网站' : '这段时间没有网页记录'"
      @row-click="open"
      @row-contextmenu="menu"
    >
      <template #cell-rank="{ row }">
        <span class="rk tnum" :class="{ dim: dimmed(row) }" :data-sid="row.id">{{ row.rank }}</span>
      </template>
      <template #cell-name="{ row }">
        <span class="site" :class="{ dim: dimmed(row) }">
          <Avatar kind="site" :file="row.u.site.iconFile" :name="avatarName(row.u.site.domain)" :size="18" />
          <span class="nm truncate" :title="row.u.site.title || row.u.site.domain">{{ row.name }}</span>
          <span v-if="row.name !== row.u.site.domain" class="dm truncate">{{ row.u.site.domain }}</span>
          <IconButton class="ed" icon="edit" title="设置别名" size="sm" @click.stop="editAlias(row)" />
        </span>
      </template>
      <template #cell-cat="{ row }">
        <Badge v-if="row.cat" size="sm" dot :color="webCategoryOf(row.cat).color" :class="{ dim: dimmed(row) }">{{ row.catName }}</Badge>
        <span v-else class="faint fs-xs" :class="{ dim: dimmed(row) }">未分类</span>
      </template>
      <template #cell-seconds="{ row }">
        <span :class="{ dim: dimmed(row) }">{{ dur(row.seconds, true) }}</span>
      </template>
      <template #cell-share="{ row }">
        <span class="share" :class="{ dim: dimmed(row) }">
          <Meter class="mt" :value="row.seconds" :max="maxSec" :color="row.cat ? webCategoryOf(row.cat).color : 'var(--chart-uncategorized)'" />
          <span class="pc tnum">{{ row.share >= 0.001 ? (row.share * 100).toFixed(row.share < 0.1 ? 1 : 0) : "<0.1" }}%</span>
        </span>
      </template>
      <template #cell-trend="{ row }">
        <Sparkline v-if="row.series" :values="row.series" :width="70" :height="18" :dot="false" :class="{ dim: dimmed(row) }" />
      </template>
      <template #cell-delta="{ row }">
        <span class="delta tnum" :class="{ dim: dimmed(row) }">
          <Badge v-if="row.delta === null" size="sm" variant="primary">新</Badge>
          <span v-else-if="row.delta === 0" class="muted">持平</span>
          <template v-else>
            <span :class="row.delta > 0 ? 'up' : 'down'">{{ row.delta > 0 ? "▲" : "▼" }}</span>
            {{ Math.abs(row.delta) > 999 ? ">999" : Math.abs(row.delta) }}%
          </template>
        </span>
      </template>
      <template #empty>
        <div class="empty-t">
          <span>{{ filtered ? "没有匹配的网站" : "这段时间没有网页记录" }}</span>
          <button v-if="filtered" class="link" @click="clearFilter">清除筛选</button>
        </div>
      </template>
    </DataTable>
    </div>
  </Card>
</template>

<style scoped>
.site-card.site-card :deep(.hd) {
  padding-bottom: 8px;
  margin-bottom: 0;
  border-bottom: 1px solid var(--border-soft);
}
.t {
  font-size: var(--fs-base);
  font-weight: 600;
  white-space: nowrap;
  margin-right: 4px;
}
.srch {
  flex: none;
}
.chips {
  display: flex;
  gap: 4px;
  min-width: 0;
  flex: 1;
  overflow-x: auto;
  padding: 1px 0;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 8px;
  border-radius: var(--radius-full);
  border: 1px solid var(--border);
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  white-space: nowrap;
  flex: none;
  transition: background var(--dur-1), color var(--dur-1), border-color var(--dur-1);
}
.chip:hover {
  background: var(--hover);
  color: var(--foreground);
}
.chip.on {
  background: var(--foreground);
  border-color: var(--foreground);
  color: var(--background);
}
.chip .n {
  opacity: 0.6;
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
.site {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.nm {
  font-size: var(--fs-base);
  flex: 0 1 auto;
}
.dm {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  flex: 0 10 auto;
}
.ed {
  opacity: 0;
  flex: none;
  transition: opacity var(--dur-1);
}
:deep(tr:hover) .ed {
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
.delta {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.up {
  color: var(--primary-text);
}
.down {
  color: var(--coral-text);
}
.dim {
  opacity: 0.45;
  transition: opacity var(--dur-1);
}
.empty-t {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px 0;
  font-size: 12px;
  color: var(--muted-foreground);
}
.link {
  color: var(--primary-text);
  font-size: 12px;
}
.link:hover {
  text-decoration: underline;
}
@media (max-width: 1000px) {
  .srch {
    width: 150px !important;
  }
}
</style>
