<script setup lang="ts">
// 概览: today / this week at a glance — hero, KPI + clock ring, auto insights, frequent apps,
// category timeline, web snapshot, ranking, focus blocks.
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { api, type App, type AppUsage, type CategoryBucket, type CategoryTotal, type SiteUsage, type Summary, type WebSite, type WebSummary } from "../lib/api";
import { insights, type DayRhythm, type FocusBlock } from "../lib/insights";
import { state, fail } from "../lib/store";
import { appMenu, siteMenu } from "../lib/actions";
import { appCats } from "../lib/charts";
import { Badge, Card, Segmented, Skeleton, type SegOption } from "../components/ui";
import { StackedTimeline } from "../components/charts";
import HeroTotal from "../components/overview/HeroTotal.vue";
import KpiGrid from "../components/overview/KpiGrid.vue";
import FrequentStrip from "../components/overview/FrequentStrip.vue";
import WebSnapshot from "../components/overview/WebSnapshot.vue";
import TopAppsTable from "../components/overview/TopAppsTable.vue";
import FocusPanel from "../components/overview/FocusPanel.vue";
import HourPopover from "../components/overview/HourPopover.vue";
import InsightList from "../components/overview/InsightList.vue";
import { buildInsights, selectInsights, type InsightCard } from "../components/overview/insightRules";
import { fetchInsightInput } from "../components/overview/insightData";
import { addDays, parseYmd, ymd } from "../lib/time";
import { greeting, overviewRanges, todayMeta, trendOf, sumBy, wordsOf, backAnchor, type Mode, type OverviewRanges } from "../components/overview/util";

const router = useRouter();

// ------------------------------------------------------------------ mode (session persisted)
const MODE_KEY = "tai.overview.mode";
const mode = ref<Mode>(sessionStorage.getItem(MODE_KEY) === "week" ? "week" : "day");
watch(mode, (m) => sessionStorage.setItem(MODE_KEY, m));
const modeOptions: SegOption<Mode>[] = [
  { value: "day", label: "今日" },
  { value: "week", label: "本周" },
];

const frequentN = computed(() => Math.min(8, Math.max(1, (state.config?.General.IndexPageFrequentUseNum ?? 2) + 1)));
const moreN = computed(() => Math.max(1, (state.config?.General.IndexPageMoreNum ?? 11) + 1));
const webEnabled = computed(() => state.config?.General.IsWebEnabled ?? true);

// ------------------------------------------------------------------ data
const ranges = ref(overviewRanges(mode.value));
const summary = ref<Summary | null>(null);
const apps = ref<AppUsage[]>([]);
const rhythm = ref<DayRhythm[]>([]);
const focusTrend = ref<FocusBlock[]>([]);
const ring = ref<number[]>([]);
const catSeries = ref<CategoryBucket[]>([]);
const webSummary = ref<WebSummary | null>(null);
const webCats = ref<CategoryTotal[]>([]);
const sites = ref<SiteUsage[]>([]);

const loaded = ref(false); // first load of the current mode done
const dim = ref(false);
let loadSeq = 0;

/** The current period has no records yet (just past midnight / early Monday) while the previous one has:
 *  the page then shows yesterday / last week instead of a wall of empty charts. */
const back = ref(false);
/** Deltas compare with the same elapsed part of the previous period (live, not the fallback view). */
const cmpLive = ref(false);

/** Live week: compare with the same weekdays of last week (Mon–Wed vs last Mon–Wed), not the whole week. */
function prevEndSame(m: Mode, r: OverviewRanges, live: boolean): string {
  if (!live || m !== "week") return r.prevEnd;
  const elapsed = r.days.indexOf(r.today);
  return elapsed >= 0 ? ymd(addDays(parseYmd(r.prevStart), elapsed)) : r.prevEnd;
}
/** Past hours never change: cache yesterday's per-hour app lists so the live refresh does not refetch them. */
const hourCache = new Map<string, AppUsage[]>();
async function usageInHour(key: string): Promise<AppUsage[]> {
  const hit = hourCache.get(key);
  if (hit) return hit;
  const v = await api.appUsageInHour(key);
  if (hourCache.size > 60) hourCache.clear();
  hourCache.set(key, v);
  return v;
}
/** Live day: yesterday 00:00 → the current time of day (the current hour scaled by minutes elapsed). */
async function yesterdaySoFar(day: string, web: boolean) {
  const n = new Date();
  const H = n.getHours();
  const frac = n.getMinutes() / 60;
  const f = (h: number) => (h === H ? frac : 1);
  const [lists, webHours] = await Promise.all([
    Promise.all(Array.from({ length: H + 1 }, (_, h) => usageInHour(`${day} ${String(h).padStart(2, "0")}:00:00`).catch(() => [] as AppUsage[]))),
    web ? api.webSeries("hour", day, day).catch(() => null) : Promise.resolve(null),
  ]);
  const apps = new Set<number>();
  let total = 0;
  lists.forEach((list, h) => {
    for (const u of list) {
      const v = u.seconds * f(h);
      total += v;
      if (v > 0) apps.add(u.app.id);
    }
  });
  const webTotal = webHours ? webHours.slice(0, H + 1).reduce((a, b, h) => a + b.seconds * f(h), 0) : null;
  return { total: Math.round(total), apps: apps.size, webTotal: webTotal == null ? null : Math.round(webTotal) };
}

async function fetchAll(m: Mode, r: OverviewRanges, web: boolean, live = false) {
  const pe = prevEndSame(m, r, live);
  const [s, a, rh, fb, rg, cs, ws, wc, st, so] = await Promise.all([
    api.appSummary(r.start, r.end, r.prevStart, pe),
    api.appUsage(r.start, r.end, frequentN.value + moreN.value),
    insights.dailyRhythm(r.trendStart, r.trendEnd).catch(() => [] as DayRhythm[]),
    insights.focusBlocks(r.trendStart, r.trendEnd).catch(() => [] as FocusBlock[]),
    (m === "day"
      ? api.appSeries("hour", r.today, r.today).then((b) => b.map((x) => x.seconds))
      : insights.hourProfile(r.start, r.today)
    ).catch(() => [] as number[]),
    api.categorySeries(m === "day" ? "hour" : "day", r.start, r.end),
    web ? api.webSummary(r.start, r.end, r.prevStart, pe).catch(() => null) : Promise.resolve(null),
    web ? api.webCategoryTotals(r.start, r.end).catch(() => [] as CategoryTotal[]) : Promise.resolve([] as CategoryTotal[]),
    web ? api.siteUsage(r.start, r.end, 5).catch(() => [] as SiteUsage[]) : Promise.resolve([] as SiteUsage[]),
    live && m === "day" ? yesterdaySoFar(r.prevStart, web).catch(() => null) : Promise.resolve(null),
  ]);
  return { s, a, rh, fb, rg, cs, ws, wc, st, so };
}

/** Whether the whole previous period has records (only asked when the live week cut it short). */
async function hadPrev(m: Mode, r: OverviewRanges): Promise<boolean> {
  if (prevEndSame(m, r, true) === r.prevEnd) return false;
  const s = await api.appSummary(r.prevStart, r.prevEnd, r.prevStart, r.prevStart).catch(() => null);
  return (s?.totalSeconds ?? 0) > 0;
}

async function load(silent = false) {
  const seq = ++loadSeq;
  const m = mode.value;
  let r = overviewRanges(m);
  let dimTimer: ReturnType<typeof setTimeout> | undefined;
  if (!silent) dimTimer = setTimeout(() => seq === loadSeq && (dim.value = true), 150);
  const web = webEnabled.value;
  try {
    let d = await fetchAll(m, r, web, true);
    let fallback = false;
    // nothing yet in the current period, but the previous one has records → show the previous one instead
    // (decided on the whole previous period, so a live comparison cut-off never hides the fallback)
    if (d.s.totalSeconds === 0 && (d.s.prevTotalSeconds > 0 || (await hadPrev(m, r)))) {
      if (seq !== loadSeq) return;
      r = overviewRanges(m, backAnchor(m));
      d = await fetchAll(m, r, web);
      fallback = true;
    }
    if (seq !== loadSeq) return;
    ranges.value = r;
    // live day: deltas are against yesterday up to this time of day (see yesterdaySoFar)
    summary.value = d.so ? { ...d.s, prevTotalSeconds: d.so.total, prevAppCount: d.so.apps } : d.s;
    // (web: only when there is something to compare — the empty state quotes yesterday's full total)
    if (d.so && d.ws && d.ws.totalSeconds > 0 && d.so.webTotal != null) d.ws = { ...d.ws, prevTotalSeconds: d.so.webTotal };
    cmpLive.value = !fallback;
    apps.value = d.a;
    rhythm.value = d.rh;
    focusTrend.value = d.fb;
    ring.value = d.rg;
    catSeries.value = d.cs;
    webSummary.value = d.ws;
    webCats.value = d.wc;
    sites.value = d.st;
    loaded.value = true;
    if (fallback !== back.value) {
      back.value = fallback;
      loadInsights();
    }
  } catch (e) {
    if (seq === loadSeq) fail(e);
  } finally {
    clearTimeout(dimTimer);
    if (seq === loadSeq) dim.value = false;
  }
}

// insights: separate, slower bundle; never blocks the widgets above
const insightCards = ref<InsightCard[]>([]);
const insightLoading = ref(true);
let insightSeq = 0;
let lastInsight = 0;
/** Day view: the 深夜 KPI tile already shows the same late-night duration, so drop the duplicate card. */
const dedupeKpi = (cards: InsightCard[], m: string) => (m === "day" ? cards.filter((c) => c.id !== "app.lateNight") : cards);
async function loadInsights() {
  const seq = ++insightSeq;
  lastInsight = Date.now();
  insightLoading.value = true;
  try {
    const m = mode.value;
    if (back.value) {
      // previous period's picture + the cards that only make sense "now" (streaks) from the current input
      const w = wordsOf(m, true);
      const [cur, prev] = await Promise.all([fetchInsightInput(m), fetchInsightInput(m, { anchor: backAnchor(m) })]);
      if (seq !== insightSeq) return;
      prev.periodLabel = w.noun;
      prev.prevLabel = w.prev;
      if (m === "week") prev.compareLabel = w.prev;
      const seen = new Set<string>();
      // from today's input keep only the "as of now" cards that ignore the day's own usage
      const live = buildInsights(cur).filter((c) => c.id === "app.streak");
      const merged = [...buildInsights(prev), ...live].filter((c) => !seen.has(c.id) && !!seen.add(c.id));
      insightCards.value = selectInsights(dedupeKpi(merged, m), "overview");
    } else {
      const input = await fetchInsightInput(m);
      if (seq !== insightSeq) return;
      insightCards.value = selectInsights(dedupeKpi(buildInsights(input), m), "overview");
    }
  } catch (e) {
    console.warn("[overview] insights failed", e);
  } finally {
    if (seq === insightSeq) insightLoading.value = false;
  }
}

function reload() {
  load(true);
  loadInsights();
}

watch(
  mode,
  () => {
    loaded.value = false;
    insightCards.value = [];
    load();
    loadInsights();
  },
  { immediate: true },
);
watch([frequentN, moreN, webEnabled], () => load(true));
watch(
  () => state.tick,
  () => {
    load(true);
    if (Date.now() - lastInsight >= 60_000) loadInsights();
  },
);
// categories edited elsewhere → recolour / re-derive category insights
watch(
  () => state.categories,
  () => loadInsights(),
);

// ------------------------------------------------------------------ derived view data
const loading = computed(() => !loaded.value);
const total = computed(() => summary.value?.totalSeconds ?? 0);
const frequent = computed(() => apps.value.slice(0, frequentN.value));
const more = computed(() => apps.value.slice(frequentN.value));
const heroTrend = computed(() => trendOf(ranges.value, rhythm.value, (xs) => sumBy(xs, (r) => r.seconds)));
const rangeBlocks = computed(() => focusTrend.value.filter((b) => b.date >= ranges.value.start && b.date <= ranges.value.end));
const cats = computed(() => appCats());

// ring size: 168 on W, 132 on R/N
const narrow = ref(false);
let mq: MediaQueryList | undefined;
const onMq = () => (narrow.value = !!mq?.matches);
onMounted(() => {
  mq = window.matchMedia("(max-width: 1179px)");
  onMq();
  mq.addEventListener("change", onMq);
});
onBeforeUnmount(() => mq?.removeEventListener("change", onMq));

// ------------------------------------------------------------------ interactions
function onAppMenu(app: App, ev: MouseEvent) {
  appMenu(ev, app, router, reload);
}
function onSiteMenu(site: WebSite, ev: MouseEvent) {
  siteMenu(ev, site, router, reload);
}

// hour popover anchored at the last pointer position (chart picks carry no DOM element)
const pointer = { x: 0, y: 0 };
function trackPointer(e: PointerEvent) {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
}
const pop = ref({ open: false, hour: null as number | null, x: 0, y: 0 });
function openHour(hour: number) {
  if (mode.value !== "day") return;
  pop.value = { open: false, hour, x: pointer.x, y: pointer.y };
  requestAnimationFrame(() => (pop.value.open = true));
}
function onTimelinePick(p: { index: number; time: string }) {
  if (mode.value === "day") openHour(p.index);
  else router.push(`/apps?p=day&d=${p.time.slice(0, 10)}`);
}

const words = computed(() => wordsOf(mode.value, back.value));
/** Words for the delta chips: "比昨天同时" / "比上周同期" while the period is still running. */
const cmpWords = computed(() =>
  cmpLive.value ? { ...words.value, prev: mode.value === "day" ? "昨天同时" : "上周同期" } : words.value,
);
/** `d=` query for "view all" links when showing a past period. */
const anchorDay = computed(() => (back.value ? ranges.value.today : undefined));
const backNote = computed(() => {
  const now = wordsOf(mode.value);
  return `${now.noun}暂无记录 · 显示${words.value.noun}`;
});
const insightTitle = computed(() => `${words.value.cur}洞察`);
/** Insight row without holes: 1–4 cards fill one row, 6 wrap as 3 + 3; a 5th card is dropped (lowest score). */
const shownInsights = computed(() => (insightCards.value.length === 5 ? insightCards.value.slice(0, 4) : insightCards.value));
const insightCols = computed(() => {
  const n = shownInsights.value.length;
  return !n ? 3 : n <= 4 ? n : 3;
});
const showInsights = computed(() => insightLoading.value || insightCards.value.length > 0);
</script>

<template>
  <div class="page" @pointerdown.capture="trackPointer">
    <header class="page-header">
      <h1 class="page-title">{{ greeting() }}</h1>
      <span class="page-subtitle">{{ todayMeta() }}</span>
      <Badge v-if="back" variant="outline" size="sm" icon="history" :title="`${wordsOf(mode).noun}还没有使用记录，先显示${words.noun}的数据`">
        {{ backNote }}
      </Badge>
      <div class="spacer" />
      <Segmented v-model="mode" :options="modeOptions" size="sm" />
    </header>

    <div class="grid" :class="{ dim }">
      <div class="c-hero">
        <HeroTotal
          :mode="mode"
          :words="cmpWords"
          :total="total"
          :prev-total="summary?.prevTotalSeconds ?? 0"
          :app-count="summary?.appCount ?? 0"
          :top="summary?.top ?? null"
          :trend="heroTrend"
          :trend-label="mode === 'day' ? '近 14 天' : '近 8 周'"
          :loading="loading"
          @menu="onAppMenu"
        />
      </div>
      <div class="c-kpi">
        <KpiGrid
          :mode="mode"
          :words="cmpWords"
          :ranges="ranges"
          :app-count="summary?.appCount ?? 0"
          :prev-app-count="summary?.prevAppCount ?? 0"
          :focus-trend="focusTrend"
          :rhythm="rhythm"
          :ring="ring"
          :ring-size="narrow ? 132 : 168"
          :loading="loading"
          @pick-hour="openHour"
        />
      </div>

      <section v-if="showInsights" class="c-full ins">
        <div class="sec-hd">
          <span class="t">{{ insightTitle }}</span>
          <span class="d">根据使用数据自动生成</span>
        </div>
        <InsightList :cards="shownInsights" :loading="insightLoading" :columns="insightCols" :skeleton-count="3" />
      </section>

      <div class="c-full">
        <FrequentStrip :items="frequent" :total="total" :count="frequentN" :loading="loading" @menu="onAppMenu" />
      </div>

      <div class="c-timeline">
        <Card title="分类时间线" :description="`${back ? words.noun + ' · ' : ''}${mode === 'day' ? '按小时 · 点击查看该小时' : '按天 · 点击查看当天'}`" fill>
          <Skeleton v-if="loading" :height="202" :radius="6" />
          <StackedTimeline
            v-else
            :buckets="catSeries"
            :cats="cats"
            :kind="mode === 'day' ? 'hour' : 'day'"
            :period="mode === 'day' ? 'day' : 'week'"
            :height="202"
            :empty-text="`${words.noun}还没有记录`"
            @pick="onTimelinePick"
          />
        </Card>
      </div>
      <div class="c-web">
        <WebSnapshot
          :mode="mode"
          :words="words"
          :anchor="anchorDay"
          :enabled="webEnabled"
          :summary="webSummary"
          :cat-totals="webCats"
          :sites="sites"
          :loading="loading"
          @menu="onSiteMenu"
        />
      </div>
      <div v-if="loading || more.length" class="c-table">
        <TopAppsTable :mode="mode" :words="words" :anchor="anchorDay" :rows="more" :offset="frequentN" :total="total" :loading="loading" @menu="onAppMenu" />
      </div>
      <div class="c-focus" :class="{ solo: !(loading || more.length) }">
        <FocusPanel :mode="mode" :words="words" :days="ranges.days" :blocks="rangeBlocks" :loading="loading" @menu="onAppMenu" />
      </div>
    </div>

    <HourPopover
      v-model:open="pop.open"
      :date="ranges.today"
      :hour="pop.hour"
      :x="pop.x"
      :y="pop.y"
      @menu="onAppMenu"
    />
  </div>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: var(--grid-gap);
  align-items: stretch;
  transition: opacity 0.15s;
}
.grid.dim {
  opacity: 0.55;
}
.grid > * {
  min-width: 0;
}
.c-hero {
  grid-column: span 4;
}
.c-kpi {
  grid-column: span 8;
}
.c-full {
  grid-column: span 12;
}
.c-timeline,
.c-table {
  grid-column: span 8;
}
.c-web,
.c-focus {
  grid-column: span 4;
}
/* no ranking table (only the frequent apps were used): the focus card takes the table's row alone
   instead of leaving an 8-column hole next to it */
.c-focus.solo {
  grid-column: span 12;
}
.page-header :deep(.ui-badge) {
  margin-left: 4px;
}
.sec-hd {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 2px 2px 8px;
}
.sec-hd .t {
  font-size: var(--fs-base);
  font-weight: 600;
}
.sec-hd .d {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}

/* R: 900–1179 */
@media (max-width: 1179px) {
  .c-hero {
    grid-column: span 5;
  }
  .c-kpi {
    grid-column: span 7;
  }
  .c-timeline,
  .c-table {
    grid-column: span 12;
  }
  .c-web,
  .c-focus,
  .c-focus.solo {
    grid-column: span 6;
  }
  .c-table {
    order: 1;
  }
}
/* N: < 900 */
@media (max-width: 899px) {
  .c-hero,
  .c-kpi,
  .c-web,
  .c-focus,
  .c-focus.solo {
    grid-column: span 12;
  }
}
</style>
