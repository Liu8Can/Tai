<script setup lang="ts">
// 分类: app / website categories — insight line, composition chart (sunburst / flow / trend) + dense category cards.
import { computed, onMounted, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, type Category } from "../lib/api";
import { state, fail, loadCategories, toast } from "../lib/store";
import { confirm, openMenu } from "../lib/ui";
import { appMenu, siteMenu } from "../lib/actions";
import CategoryEditor from "../components/CategoryEditor.vue";
import { Button, EmptyState, Segmented, Skeleton } from "../components/ui";
import { appCats, webCats, type CatMeta } from "../components/charts";
import CategoryCard from "../components/categories/CategoryCard.vue";
import CategoryOverview from "../components/categories/CategoryOverview.vue";
import CategoryInsights, { type InsightCat } from "../components/categories/CategoryInsights.vue";
import {
  cacheKey,
  hierApps,
  hierSites,
  kindNoun,
  loadOverview,
  overviewCache,
  rangeInfo,
  rangeText,
  RANGE_KEY,
  RANGES,
  savedRange,
  seriesOf,
  type AnyCategory,
  type Kind,
  type LegendRow,
  type OverviewData,
  type RangeKey,
} from "../components/categories/data";

const route = useRoute();
const router = useRouter();

const kind = ref<Kind>(route.query.k === "web" ? "web" : "app");
// Keep ?k= in the URL for back navigation (App.vue keys the view by path, so this does not remount the page).
watch(kind, (k) => {
  if (route.query.k !== k) router.replace({ query: { k } });
});
watch(
  () => route.query.k,
  (k) => {
    if (route.path !== "/categories") return;
    const want: Kind = k === "web" ? "web" : "app";
    if (want !== kind.value) kind.value = want;
  },
);
const kinds = [
  { value: "app", label: "应用", icon: "app" },
  { value: "web", label: "网站", icon: "globe" },
];

// Week-to-date is almost empty on Mondays, so the window is selectable (default 近 7 天).
const range = ref<RangeKey>(savedRange());
watch(range, (v) => sessionStorage.setItem(RANGE_KEY, v));
const rinfo = computed(() => rangeInfo(range.value));

const data = shallowRef<OverviewData | null>(overviewCache[cacheKey(kind.value, range.value)] ?? null);
const loading = ref(!data.value);
const dimmed = ref(false);
const editing = ref<{ value: AnyCategory | null } | null>(null);
const hoverCat = ref<number | null>(null);
let seq = 0;

async function load(silent = false) {
  const k = kind.value;
  const rk = range.value;
  const key = cacheKey(k, rk);
  const my = ++seq;
  const hasData = data.value?.kind === k;
  if (!hasData) {
    data.value = overviewCache[key] ?? null;
    loading.value = !data.value;
  } else if (data.value?.range !== rk && overviewCache[key]) {
    data.value = overviewCache[key]!;
  }
  const dimTimer = !silent && data.value ? setTimeout(() => my === seq && (dimmed.value = true), 150) : undefined;
  try {
    const d = await loadOverview(k, rk);
    if (my !== seq) return;
    overviewCache[key] = d;
    data.value = d;
  } catch (e) {
    if (my === seq && !silent) fail(e);
  } finally {
    clearTimeout(dimTimer);
    if (my === seq) {
      loading.value = false;
      dimmed.value = false;
    }
  }
}
onMounted(() => load());
watch([kind, range], () => load());
watch(() => state.tick, () => load(true));
watch([() => state.categories, () => state.webCategories], () => load(true));

const list = computed<AnyCategory[]>(() => (kind.value === "app" ? state.categories : state.webCategories));
/** colours resolved like the charts do (invalid DB colour → palette). */
const cats = computed<CatMeta[]>(() => (kind.value === "app" ? appCats() : webCats()));
const colorOf = (id: number) => cats.value.find((c) => c.id === id)?.color ?? "#a1a1aa";

const d = computed(() => (data.value?.kind === kind.value ? data.value : null));
const weekTotal = computed(() => d.value?.weekTotal ?? 0);

interface CardRow {
  id: number;
  name: string;
  color: string;
  iconFile: string;
  count: number;
  seconds: number;
  prev: number;
  spark: number[];
  directoryMatch: boolean;
  cat: AnyCategory | null;
}
const cards = computed<CardRow[]>(() => {
  const dd = d.value;
  const row = (c: AnyCategory | null, id: number): CardRow => ({
    id,
    name: c?.name ?? "未分类",
    color: colorOf(id),
    iconFile: c?.iconFile ?? "",
    count: dd?.counts[id] ?? 0,
    seconds: dd?.totals[id] ?? 0,
    prev: dd?.prevTotals[id] ?? 0,
    spark: dd ? seriesOf(dd.series, id) : [],
    directoryMatch: kind.value === "app" && !!(c as Category | null)?.isDirectoryMatch,
    cat: c,
  });
  const rows = list.value.map((c) => row(c, c.id));
  rows.sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name, "zh-CN"));
  return [...rows, row(null, 0)];
});

const legend = computed<LegendRow[]>(() =>
  cards.value
    .filter((c) => c.seconds > 0)
    .map((c) => ({ id: c.id, name: c.name, color: c.color, seconds: c.seconds, prev: c.prev }))
    .sort((a, b) => b.seconds - a.seconds),
);
const groups = computed(() => {
  const dd = d.value;
  if (!dd) return [];
  return dd.kind === "app" ? hierApps(dd.links, dd.totals, cats.value) : hierSites(dd.sites, dd.totals, cats.value);
});
const links = computed(() => d.value?.links ?? []);
const series = computed(() => d.value?.series ?? []);
const prevTotal = computed(() => d.value?.prevTotal ?? 0);
const insightCats = computed<InsightCat[]>(() =>
  cards.value.map((c) => ({ id: c.id, name: c.name, color: c.color, count: c.count, seconds: c.seconds, prev: c.prev })),
);

const rangeMeta = computed(() => rangeText(rinfo.value));

function openCat(id: number) {
  router.push(`/categories/${kind.value}/${id}`);
}
function openDay(time: string) {
  const d = time.slice(0, 10);
  router.push(kind.value === "app" ? `/apps?p=day&d=${d}` : `/web?p=day&d=${d}`);
}
function openItem(id: number) {
  router.push(kind.value === "app" ? `/app/${id}` : `/site/${id}`);
}
async function itemMenu(id: number, e: MouseEvent) {
  const dd = d.value;
  if (!dd || id < 0) return;
  try {
    if (dd.kind === "app") {
      const app = dd.links.find((l) => l.app.id === id)?.app ?? (await api.app(id));
      if (app) await appMenu(e, app, router, () => load(true));
    } else {
      const site = dd.sites.find((s) => s.site.id === id)?.site ?? (await api.site(id));
      if (site) await siteMenu(e, site, router, () => load(true));
    }
  } catch (err) {
    fail(err);
  }
}

async function remove(c: AnyCategory) {
  const what = kindNoun(kind.value);
  const ok = await confirm("删除分类", `确定删除「${c.name}」吗？其中的${what}将变为未分类。`, { ok: "删除", danger: true });
  if (!ok) return;
  try {
    if (kind.value === "app") await api.deleteCategory(c.id);
    else await api.deleteWebCategory(c.id);
    await loadCategories();
    toast("已删除");
  } catch (e) {
    fail(e);
  }
}

function cardMenu(e: MouseEvent, c: AnyCategory) {
  openMenu(e, [
    { label: "查看成员", icon: "list", run: () => openCat(c.id) },
    { label: "编辑", icon: "edit", run: () => (editing.value = { value: c }) },
    "-",
    { label: "删除", icon: "trash", danger: true, run: () => remove(c) },
  ]);
}

function onEditorClose(saved: boolean) {
  editing.value = null;
  if (saved) load(true);
}
</script>

<template>
  <div class="page">
    <div class="page-header">
      <h1 class="page-title">分类</h1>
      <Segmented v-model="kind" :options="kinds" size="sm" />
      <div class="spacer" />
      <span class="page-subtitle tnum">{{ rangeMeta }}</span>
      <Segmented v-model="range" :options="RANGES" size="sm" />
      <Button variant="primary" size="sm" icon="plus" @click="editing = { value: null }">新建分类</Button>
    </div>

    <div class="body" :class="{ dimmed }">
      <CategoryInsights
        :cats="insightCats"
        :total="weekTotal"
        :prev-total="prevTotal"
        :label="rinfo.label"
        :prev-label="rinfo.prevLabel"
        :noun="kindNoun(kind)"
        :loading="loading"
        @open="openCat"
      />
      <CategoryOverview
        :kind="kind"
        :groups="groups"
        :links="links"
        :cats="cats"
        :legend="legend"
        :total="weekTotal"
        :loading="loading"
        :series="series"
        :label="rinfo.label"
        :prev-label="rinfo.prevLabel"
        @pick-category="openCat"
        @pick-item="openItem"
        @menu="itemMenu"
        @hover-cat="(id) => (hoverCat = id)"
        @pick-day="openDay"
      />

      <div class="sec-head">
        <span class="sec-t">全部分类</span>
        <span class="sec-d tnum">{{ list.length }} 个{{ kindNoun(kind) }}分类</span>
      </div>

      <div v-if="loading" class="cards">
        <Skeleton v-for="i in 8" :key="i" :height="118" :radius="8" />
      </div>
      <template v-else>
        <div class="cards">
          <CategoryCard
            v-for="c in cards"
            :key="c.id"
            :kind="kind"
            :id="c.id"
            :name="c.name"
            :color="c.color"
            :icon-file="c.iconFile"
            :count="c.count"
            :seconds="c.seconds"
            :prev="c.prev"
            :total="weekTotal"
            :label="rinfo.short"
            :prev-label="rinfo.prevLabel"
            :spark="c.spark"
            :directory-match="c.directoryMatch"
            :highlight="hoverCat === c.id"
            @open="openCat(c.id)"
            @menu="(e) => c.cat && cardMenu(e, c.cat)"
          />
          <button v-if="list.length" type="button" class="add" @click="editing = { value: null }">
            <span class="add-i">+</span>
            <span>新建分类</span>
          </button>
        </div>
        <div v-if="!list.length" class="empty-wrap">
          <EmptyState icon="layers" title="还没有分类" :description="`创建分类后，可把${kindNoun(kind)}归类并查看各类时间占比`">
            <template #action>
              <Button variant="primary" size="sm" icon="plus" @click="editing = { value: null }">新建分类</Button>
            </template>
          </EmptyState>
        </div>
      </template>
    </div>

    <CategoryEditor v-if="editing" :kind="kind" :value="editing.value" @close="onEditorClose" />
  </div>
</template>

<style scoped>
.body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: opacity 0.15s;
}
.body.dimmed {
  opacity: 0.55;
}
.sec-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: 2px;
}
.sec-t {
  font-size: var(--fs-base);
  font-weight: 600;
}
.sec-d {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(208px, 1fr));
  gap: 10px;
}
.add {
  height: 118px;
  border-radius: var(--radius-lg);
  border: 1px dashed var(--border);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: var(--fs-sm);
  color: var(--subtle-foreground);
  transition: color var(--dur-1), border-color var(--dur-1), background var(--dur-1);
}
.add:hover {
  color: var(--primary-text);
  border-color: var(--primary);
  background: var(--primary-softer);
}
.add-i {
  font-size: 15px;
  line-height: 1;
}
.empty-wrap {
  border: 1px dashed var(--border);
  border-radius: var(--radius-lg);
}
</style>
