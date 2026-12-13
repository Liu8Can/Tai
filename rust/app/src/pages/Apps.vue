<script setup lang="ts">
// 应用: period app analysis + full apps table. Layout/spec: design/04-pages.md §2.
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, type App, type AppUsage, type CategoryBucket, type Summary } from "../lib/api";
import { insights, type AppCompare, type DayRhythm, type NewApp, type PunchCell } from "../lib/insights";
import { state, fail } from "../lib/store";
import { appMenu, editAppAlias } from "../lib/actions";
import {
  MIN_DATE, addDays, dur, parseYmd, periodLabel, previousRange, rangeOf, shift, today, ymd, type Period,
} from "../lib/time";
import { appCats, compareRows, hierFromApps, WEEKDAYS } from "../lib/charts";
import PeriodNav from "../components/PeriodNav.vue";
import { Card, Skeleton, Button, EmptyState } from "../components/ui";
import Icon from "../components/Icon.vue";
import { ClockRing, DayRhythm as DayRhythmChart, DivergingBars, Punchcard, StackedTimeline, UsageTreemap } from "../components/charts";
import AppKpis from "../components/apps/AppKpis.vue";
import AppTable from "../components/apps/AppTable.vue";
import InsightLine from "../components/apps/InsightLine.vue";
import HourApps from "../components/apps/HourApps.vue";
import FloatPopover from "../components/apps/FloatPopover.vue";
import { pad2, useWindowWidth } from "../components/apps/useWindowWidth";
import InsightCardView from "../components/overview/InsightCard.vue";
import { buildInsights, selectInsights, type InsightCard } from "../components/overview/insightRules";
import { fetchInsightInput } from "../components/overview/insightData";

const route = useRoute();
const router = useRouter();
const width = useWindowWidth();
const wide = computed(() => width.value >= 1180);

// ---------------------------------------------------------------- period state (URL ?p=&d=)
const PERIODS: Period[] = ["day", "week", "month", "year"];
function readQuery(): { p: Period; d: Date } {
  const p = PERIODS.includes(route.query.p as Period) ? (route.query.p as Period) : "day";
  let d = today();
  const q = typeof route.query.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(route.query.d) ? parseYmd(route.query.d) : null;
  if (q && !isNaN(q.getTime())) d = q > today() ? today() : q < MIN_DATE ? MIN_DATE : q;
  return { p, d };
}
const init = readQuery();
const period = ref<Period>(init.p);
const anchor = ref<Date>(init.d);

/** Mirror the period into the URL (defaults omitted) so back-navigation restores it. App.vue keys the
 *  router-view by path, so a query-only replace does not remount the page. */
function syncUrl() {
  const query: Record<string, string> = {};
  if (period.value !== "day") query.p = period.value;
  if (ymd(anchor.value) !== ymd(today())) query.d = ymd(anchor.value);
  if (route.query.p === query.p && route.query.d === query.d) return;
  router.replace({ query });
}
// external query changes (nav link, back/forward) while the page stays mounted
watch(
  () => [route.query.p, route.query.d],
  () => {
    if (route.path !== "/apps") return;
    const q = readQuery();
    if (q.p !== period.value) period.value = q.p;
    if (ymd(q.d) !== ymd(anchor.value)) anchor.value = q.d;
  },
);

const r = computed(() => rangeOf(period.value, anchor.value));
const p = computed(() => previousRange(period.value, anchor.value));
const kind = computed(() => (period.value === "day" ? "hour" : period.value === "year" ? "month" : "day"));
const daysElapsed = computed(() => {
  const end = r.value.end < today() ? r.value.end : today();
  return Math.max(1, Math.round((end.getTime() - r.value.start.getTime()) / 86400000) + 1);
});
const isLive = computed(() => r.value.end >= today());
const prevLabel = computed(() => periodLabel(period.value, shift(period.value, anchor.value, -1)));

/** A live (still running) period is compared with the SAME elapsed part of the previous one — today 02:30 vs
 *  yesterday 00:00–02:30, this week Mon–Wed vs last week Mon–Wed — otherwise every app looks like a faller and
 *  every KPI shows a red −90% just after midnight / on Monday morning. */
/** Hours of a past day never change: cache them so the live tick does not refetch up to 24 hours each time. */
const hourCache = new Map<string, AppUsage[]>();
async function usageInHour(key: string): Promise<AppUsage[]> {
  const hit = hourCache.get(key);
  if (hit) return hit;
  const v = await api.appUsageInHour(key);
  if (hourCache.size > 96) hourCache.clear();
  hourCache.set(key, v);
  return v;
}
async function prevSameHours(day: string, hour: number, frac: number): Promise<AppUsage[]> {
  const lists = await Promise.all(
    Array.from({ length: hour + 1 }, (_, h) => usageInHour(`${day} ${pad2(h)}:00:00`).catch(() => [] as AppUsage[])),
  );
  const m = new Map<number, AppUsage>();
  lists.forEach((list, h) => {
    const f = h === hour ? frac : 1;
    for (const u of list) {
      const cur = m.get(u.app.id);
      if (cur) cur.seconds += u.seconds * f;
      else m.set(u.app.id, { app: u.app, seconds: u.seconds * f });
    }
  });
  return [...m.values()]
    .map((u) => ({ app: u.app, seconds: Math.round(u.seconds) }))
    .filter((u) => u.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds);
}
/** Client-side twin of insight_period_compare (union, |Δ| desc, then current desc, then id). */
function compareOf(cur: AppUsage[], prev: AppUsage[], top: number): AppCompare[] {
  const m = new Map<number, AppCompare>();
  for (const u of cur) m.set(u.app.id, { app: u.app, current: u.seconds, previous: 0 });
  for (const u of prev) {
    const c = m.get(u.app.id);
    if (c) c.previous = u.seconds;
    else m.set(u.app.id, { app: u.app, current: 0, previous: u.seconds });
  }
  return [...m.values()]
    .filter((c) => c.current !== c.previous)
    .sort(
      (a, b) =>
        Math.abs(b.current - b.previous) - Math.abs(a.current - a.previous) || b.current - a.current || a.app.id - b.app.id,
    )
    .slice(0, top);
}

// ---------------------------------------------------------------- data
const d = reactive({
  summary: null as Summary | null,
  series: [] as CategoryBucket[],
  hourly: [] as number[],
  punch: [] as PunchCell[],
  usage: [] as AppUsage[],
  prevUsage: [] as AppUsage[],
  trends: new Map<number, number[]>(),
  compare: [] as AppCompare[],
  rhythm: [] as DayRhythm[],
  newApps: [] as NewApp[],
  ignored: new Set<number>(),
  /** What the deltas / diverging bars compare against (e.g. "昨天同时段", "上周同期", "上周"). */
  cmpLabel: "",
  /** Short form for the KPI delta chips. */
  deltaLabel: "较上期",
  /** Period the data above belongs to (charts read it so a half-loaded switch never mixes periods). */
  period: period.value as Period,
  date: ymd(anchor.value),
});
const loaded = ref(false);
const failed = ref(false);
const dim = ref(false);
let loadSeq = 0;

async function load(silent = false) {
  const seq = ++loadSeq;
  const per = period.value;
  const [s, e, ps] = [ymd(r.value.start), ymd(r.value.end), ymd(p.value.start)];
  let pe = ymd(p.value.end);
  const live = isLive.value;
  const now = new Date();
  if (live && per !== "day") {
    const same = addDays(p.value.start, daysElapsed.value - 1);
    if (same < p.value.end) pe = ymd(same);
  }
  const pl = prevLabel.value;
  const k = kind.value;
  const timer = silent ? 0 : window.setTimeout(() => seq === loadSeq && (dim.value = true), 150);
  try {
    const [summary, series, hourOrPunch, usage, prevUsage, trends, compare, rhythm, newApps, sameHours] = await Promise.all([
      api.appSummary(s, e, ps, pe),
      api.categorySeries(k, s, e),
      per === "day" ? api.appSeries("hour", s, s) : insights.punchcard(s, e),
      api.appUsage(s, e),
      api.appUsage(ps, pe),
      insights.appTrends(s, e, 60).catch(() => []),
      insights.periodCompare(s, e, ps, pe, 12).catch(() => []),
      insights.dailyRhythm(s, e).catch(() => []),
      insights.newApps(s, e).catch(() => []),
      live && per === "day" ? prevSameHours(ps, now.getHours(), now.getMinutes() / 60).catch(() => null) : null,
    ]);
    if (seq !== loadSeq) return;
    let sum = summary;
    let prevU = prevUsage;
    let cmp = compare;
    if (sameHours) {
      prevU = sameHours;
      cmp = compareOf(usage, sameHours, 12);
      sum = { ...summary, prevTotalSeconds: sameHours.reduce((a, u) => a + u.seconds, 0), prevAppCount: sameHours.length };
    }
    d.cmpLabel = !live ? pl : per === "day" ? `${pl}同时段` : `${pl}同期`;
    d.deltaLabel = !live ? "较上期" : per === "day" ? "较昨天同时" : "较上期同期";
    d.summary = sum;
    d.series = series;
    if (per === "day") {
      d.hourly = (hourOrPunch as { seconds: number }[]).map((b) => b.seconds);
      d.punch = [];
    } else {
      d.punch = hourOrPunch as PunchCell[];
      d.hourly = [];
    }
    d.usage = usage;
    d.prevUsage = prevU;
    d.trends = new Map(trends.map((t) => [t.app.id, t.series]));
    d.compare = cmp;
    d.rhythm = rhythm;
    d.newApps = newApps;
    d.period = per;
    d.date = s;
    loaded.value = true;
    failed.value = false;
    loadIgnored(seq);
  } catch (err) {
    if (seq !== loadSeq) return;
    if (!loaded.value) failed.value = true;
    fail(err);
  } finally {
    clearTimeout(timer);
    if (seq === loadSeq) dim.value = false;
  }
}

async function loadIgnored(seq = loadSeq) {
  const list = d.usage;
  if (!list.length) {
    d.ignored = new Set();
    return;
  }
  try {
    const flags = await api.appsIgnored(list.map((u) => [u.app.name, u.app.file] as [string, string]));
    if (seq !== loadSeq) return;
    d.ignored = new Set(list.filter((_, i) => flags[i]).map((u) => u.app.id));
  } catch {
    /* badge is cosmetic */
  }
}

const reload = () => load(true);

watch([period, anchor], () => {
  syncUrl();
  closePops();
  load();
  loadInsights();
});
watch(
  () => state.tick,
  () => {
    if (!isLive.value) return;
    load(true);
    loadInsights(true);
  },
);
watch(() => state.config?.Behavior, () => loadIgnored(), { deep: true });
load();

// ---------------------------------------------------------------- 03 insight cards (apps placement)
const cards = ref<InsightCard[]>([]);
const cardsLoading = ref(true);
let insSeq = 0;
let lastInsightFetch = 0;
async function loadInsights(fromTick = false) {
  if (fromTick && Date.now() - lastInsightFetch < 60_000) return;
  lastInsightFetch = Date.now();
  const seq = ++insSeq;
  const per = period.value;
  const k = per === "day" ? "day" : "week";
  const a = per === "day" || per === "week" ? anchor.value : r.value.end < today() ? r.value.end : today();
  try {
    const input = await fetchInsightInput(k, { anchor: a, scope: "app" });
    if (seq !== insSeq) return;
    cards.value = selectInsights(buildInsights(input), "apps");
  } catch {
    if (seq === insSeq) cards.value = [];
  } finally {
    if (seq === insSeq) cardsLoading.value = false;
  }
}
loadInsights();
const coveredIds = computed(() => new Set(cards.value.map((c) => c.id)));
/** Chips whose topic already has a card are dropped from the line (no duplicate statements). */
const lineCompare = computed(() => (coveredIds.value.has("app.riser") ? [] : d.compare));
const lineNewApps = computed(() => (coveredIds.value.has("app.newApps") ? [] : d.newApps));

// ---------------------------------------------------------------- derived
const prevMap = computed(() => new Map(d.prevUsage.map((u) => [u.app.id, u.seconds])));
const newIds = computed(() => new Set(d.newApps.map((n) => n.app.id)));
const hourTotals = computed(() => {
  if (d.period === "day") return d.hourly.length === 24 ? d.hourly : [];
  if (!d.punch.length) return [];
  const h = new Array(24).fill(0);
  for (const c of d.punch) h[c.hour] += c.seconds;
  return h;
});
const cats = computed(() => appCats());
const tree = computed(() => hierFromApps(d.usage, cats.value, 30));
const divRows = computed(() => compareRows(d.compare));
const showRhythm = computed(() => d.period === "week" || d.period === "month");

// ---------------------------------------------------------------- interactions
const hoverId = ref<number | null>(null);
const hoverCat = ref<number | null>(null);
const tableFilter = ref("all");
const tableEl = ref<HTMLElement>();

const appById = (id: number): App | undefined =>
  d.usage.find((u) => u.app.id === id)?.app ?? d.compare.find((c) => c.app.id === id)?.app;

function openApp(a: App | number) {
  router.push(`/app/${typeof a === "number" ? a : a.id}`);
}
function menuApp(a: App, e: MouseEvent) {
  appMenu(e, a, router, reload);
}
function menuById(p: { id: number; event: MouseEvent }) {
  const a = appById(p.id);
  if (a) menuApp(a, p.event);
}
async function alias(a: App) {
  if (await editAppAlias(a)) reload();
}
function drillDay(date: string) {
  anchor.value = parseYmd(date);
  period.value = "day";
}
function focusTable(filter?: string) {
  if (filter) tableFilter.value = filter;
  nextTick(() => tableEl.value?.scrollIntoView({ behavior: "smooth", block: "start" }));
}

// last pointer position → anchor for chart popovers (chart pick events carry no coordinates)
const ptr = { x: 0, y: 0 };
function notePointer(e: PointerEvent | MouseEvent) {
  ptr.x = e.clientX;
  ptr.y = e.clientY;
}
const hourPop = reactive({ open: false, x: 0, y: 0, hour: 0, date: "" });
const cellPop = reactive({ open: false, x: 0, y: 0, cell: null as PunchCell | null });
function closePops() {
  hourPop.open = false;
  cellPop.open = false;
}
function openHour(hour: number, at?: { x: number; y: number }) {
  closePops();
  const pos = at ?? ptr;
  Object.assign(hourPop, { x: pos.x, y: pos.y, hour, date: d.date });
  // let the outside-pointerdown of the previous popover settle before opening
  requestAnimationFrame(() => (hourPop.open = true));
}
function onTimelinePick(e: { index: number; time: string }) {
  if (d.period === "day") openHour(Number(e.time.slice(11, 13)) || e.index);
  else if (d.period === "year") {
    anchor.value = parseYmd(e.time.slice(0, 10));
    period.value = "month";
  } else drillDay(e.time.slice(0, 10));
}
function onPunchPick(c: PunchCell) {
  closePops();
  Object.assign(cellPop, { x: ptr.x, y: ptr.y, cell: c });
  requestAnimationFrame(() => (cellPop.open = true));
}
const punchTotal = computed(() => d.punch.reduce((s, c) => s + c.seconds, 0));
onBeforeUnmount(closePops);

const timelineDesc = computed(() => (kind.value === "hour" ? "按小时" : kind.value === "month" ? "按月" : "按天"));
const rhythmHeight = computed(() => (d.period === "week" ? 150 : 170));
const divHeight = computed(() => (wide.value ? 176 : 150));
/** Live period with nothing recorded yet (e.g. just after midnight / Monday morning): instead of five empty
 *  charts, show one compact banner that offers the previous period. */
const emptyLive = computed(() => loaded.value && isLive.value && !d.usage.length && (d.summary?.totalSeconds ?? 0) === 0);
const emptyLiveText = computed(() =>
  d.period === "day" ? "今天还没有使用记录" : d.period === "week" ? "本周还没有使用记录" : d.period === "month" ? "本月还没有使用记录" : "今年还没有使用记录",
);
function goPrev() {
  anchor.value = shift(period.value, anchor.value, -1);
}
</script>

<template>
  <div class="page" @pointerdown.capture="notePointer">
    <div class="page-header">
      <h1 class="page-title">应用</h1>
      <span class="page-subtitle">{{ periodLabel(period, anchor) }}</span>
      <div class="spacer" />
      <PeriodNav v-model:period="period" v-model:anchor="anchor" hotkeys />
    </div>

    <div v-if="failed && !loaded" class="grid-12">
      <Card class="span-12">
        <EmptyState icon="alert" title="加载失败" description="读取统计数据时出错">
          <template #action><Button size="sm" @click="load()">重试</Button></template>
        </EmptyState>
      </Card>
    </div>

    <div v-else class="grid-12 body" :class="{ dim }">
      <!-- KPI ×6 -->
      <AppKpis
        :period="d.period"
        :loading="!loaded"
        :summary="d.summary"
        :rhythm="d.rhythm"
        :hour-totals="hourTotals"
        :new-apps="d.newApps"
        :days-elapsed="daysElapsed"
        :live="isLive"
        :prev-label="prevLabel"
        :delta-label="d.deltaLabel"
        @drill-day="drillDay"
        @new-apps="focusTable('new')"
      />

      <!-- insight chips (local) -->
      <div v-if="loaded" class="span-12 line">
        <InsightLine
          :period="d.period"
          :compare="lineCompare"
          :new-apps="lineNewApps"
          :hour-totals="hourTotals"
          :rhythm="d.rhythm"
          :prev-label="d.cmpLabel || prevLabel"
          @app="openApp"
          @new-apps="focusTable('new')"
          @peak="(h, e) => openHour(h, { x: e.clientX, y: e.clientY })"
        />
      </div>

      <!-- 03 insight cards (apps placement) -->
      <div v-if="cardsLoading || cards.length" class="span-12 cards" :style="{ '--n': cards.length ? Math.min(3, cards.length) : 3 }">
        <template v-if="cards.length">
          <InsightCardView v-for="c in cards" :key="c.id" :card="c" />
        </template>
        <template v-else>
          <Skeleton v-for="k in 3" :key="k" :height="72" :radius="8" />
        </template>
      </div>

      <!-- live period without data: one banner instead of empty charts -->
      <Card v-if="emptyLive" class="span-12 empty-live" padding="none">
        <div class="el">
          <span class="el-ic"><Icon name="inbox" :size="14" /></span>
          <span class="el-t">{{ emptyLiveText }}</span>
          <span class="el-d">开始使用电脑后这里会实时更新</span>
          <div class="spacer" />
          <Button size="sm" icon="left" @click="goPrev">查看{{ prevLabel }}</Button>
        </div>
      </Card>

      <template v-else>
      <!-- category timeline -->
      <Card class="c-timeline" title="分类时间线" :description="timelineDesc">
        <Skeleton v-if="!loaded" :height="200" :radius="6" />
        <StackedTimeline
          v-else
          :buckets="d.series"
          :cats="cats"
          :kind="d.period === 'day' ? 'hour' : d.period === 'year' ? 'month' : 'day'"
          :period="d.period"
          :height="200"
          :highlight-cat="hoverCat"
          @pick="onTimelinePick"
          @hover-cat="(id) => (hoverCat = id)"
        />
      </Card>

      <!-- treemap -->
      <Card class="c-tree" title="应用占比" description="按分类分组 · 前 30">
        <Skeleton v-if="!loaded" :height="200" :radius="6" />
        <UsageTreemap
          v-else
          :groups="tree"
          :height="200"
          :highlight-id="hoverId"
          @pick="(e) => (e.group ? focusTable(`c:${e.id}`) : openApp(e.id))"
          @menu="menuById"
          @hover="(id) => (hoverId = id)"
        />
      </Card>

      <!-- punchcard / clock ring -->
      <Card
        class="c-punch"
        :title="d.period === 'day' ? '24 小时分布' : '每周节律'"
        :description="d.period === 'day' ? '每小时使用分钟数' : '星期 × 小时'"
      >
        <Skeleton v-if="!loaded" :height="176" :radius="6" />
        <div v-else-if="d.period === 'day'" class="ring-wrap">
          <ClockRing
            :buckets="d.series"
            :cats="cats"
            :date="d.date"
            :size="160"
            @pick="(h) => openHour(h)"
          />
        </div>
        <Punchcard v-else :cells="d.punch" :height="176" @pick="onPunchPick" />
      </Card>

      <!-- diverging -->
      <Card class="c-div" title="较上期变化" :description="`对比 ${d.cmpLabel || prevLabel}`">
        <Skeleton v-if="!loaded" :height="divHeight" :radius="6" />
        <DivergingBars
          v-else
          :rows="divRows"
          :height="divHeight"
          :label-width="150"
          @pick="openApp"
          @menu="menuById"
          @hover="(id) => (hoverId = id)"
        />
      </Card>

      <!-- day rhythm (week / month) -->
      <Card v-if="loaded && showRhythm" class="span-12" title="作息" description="每天首次 → 最后活跃">
        <DayRhythmChart :days="d.rhythm" :period="d.period" :height="rhythmHeight" @pick="drillDay" />
      </Card>

      <!-- table -->
      <div ref="tableEl" class="span-12 tbl">
        <AppTable
          v-model:filter="tableFilter"
          :usage="d.usage"
          :prev-map="prevMap"
          :trend-map="d.trends"
          :ignored="d.ignored"
          :new-ids="newIds"
          :period="d.period"
          :loading="!loaded"
          :hover-id="hoverId"
          :hover-cat="hoverCat"
          @open="openApp"
          @menu="menuApp"
          @alias="alias"
          @hover="(id) => (hoverId = id)"
        />
      </div>
      </template>
    </div>

    <FloatPopover v-model:open="hourPop.open" :x="hourPop.x" :y="hourPop.y" :width="248">
      <HourApps :date="hourPop.date" :hour="hourPop.hour" @close="hourPop.open = false" />
    </FloatPopover>
    <FloatPopover v-model:open="cellPop.open" :x="cellPop.x" :y="cellPop.y" :width="200">
      <div v-if="cellPop.cell" class="cell-pop">
        <div class="t tnum">{{ WEEKDAYS[cellPop.cell.weekday] }} {{ pad2(cellPop.cell.hour) }} 时</div>
        <div class="s tnum">
          共 {{ dur(cellPop.cell.seconds) }}
          <template v-if="punchTotal"> · 占本期 {{ Math.round((cellPop.cell.seconds / punchTotal) * 100) }}%</template>
        </div>
        <div class="h">按星期汇总，可切换到某一天查看明细</div>
      </div>
    </FloatPopover>
  </div>
</template>

<style scoped>
.page-header .spacer {
  flex: 1;
}
.body {
  transition: opacity 0.15s;
}
.body.dim {
  opacity: 0.55;
}
.line {
  margin: -2px 0 -4px;
}
/* InsightLine renders nothing when no chip applies: drop the row so it does not add a double grid gap */
.line:empty {
  display: none;
}
.cards {
  display: grid;
  grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr));
  gap: 10px;
}
.c-timeline {
  grid-column: span 8;
}
.c-tree {
  grid-column: span 4;
}
.c-punch,
.c-div {
  grid-column: span 6;
}
.el {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  padding: 0 12px;
  min-width: 0;
}
.el .spacer {
  flex: 1;
}
.el-ic {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-sm);
  background: var(--muted);
  color: var(--muted-foreground);
  flex: none;
}
.el-t {
  font-weight: var(--fw-medium);
  white-space: nowrap;
}
.el-d {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ring-wrap {
  height: 176px;
  display: grid;
  place-items: center;
}
.tbl {
  scroll-margin-top: calc(var(--subheader-h) + 8px);
}
.cell-pop {
  padding: 8px 10px;
}
.cell-pop .t {
  font-weight: var(--fw-semibold);
}
.cell-pop .s {
  margin-top: 2px;
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.cell-pop .h {
  margin-top: 6px;
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
}
@media (max-width: 1179px) {
  .c-timeline,
  .c-div {
    grid-column: span 12;
  }
  .c-tree,
  .c-punch {
    grid-column: span 6;
  }
}
@media (max-width: 899px) {
  .c-tree,
  .c-punch {
    grid-column: span 12;
  }
  .cards {
    grid-template-columns: repeat(min(2, var(--n, 3)), minmax(0, 1fr));
  }
}
</style>
