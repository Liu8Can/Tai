<script setup lang="ts">
// 应用详情: header, KPIs (streak / active days), per-app insights, period bars (drill-down), hour profile,
// year calendar (year switch) and weekday distribution. Period lives in the query (?p=&d=).
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, type App, type Bucket, type IgnoreState, type SeriesKind } from "../lib/api";
import { insights, type AppStreak } from "../lib/insights";
import { state, fail } from "../lib/store";
import { addDays, dur, MIN_DATE, parseYmd, periodLabel, previousRange, rangeOf, shift, today, ymd, type Period } from "../lib/time";
import { displayName } from "../lib/actions";
import { durShort, periodBarOption } from "../lib/charts";
import Icon from "../components/Icon.vue";
import { useWindowWidth } from "../components/apps/useWindowWidth";
import Chart from "../components/Chart.vue";
import PeriodNav from "../components/PeriodNav.vue";
import { Avatar, Button, Card, EmptyState, IconButton, Meter, Skeleton } from "../components/ui";
import { HourProfile, YearCalendar } from "../components/charts";
import AppHeader from "../components/appdetail/AppHeader.vue";
import AppKpis from "../components/appdetail/AppKpis.vue";
import WeekdayBars from "../components/appdetail/WeekdayBars.vue";
import InsightList from "../components/overview/InsightList.vue";
import HourPop from "../components/appdetail/HourPop.vue";
import { buildAppInsights, type InsightCard } from "../components/overview/insightRules";
import { fetchAppInsightInput } from "../components/overview/insightData";

const route = useRoute();
const router = useRouter();
const id = Number(route.params.id);
const width = useWindowWidth();
/** The 8+4 / 9+3 layout already fits the default 1080px window (the 53-week calendar needs ≈720px, span 9 gives
 *  ≈770px), so it is used down to 1000px. Below that the weekday card shares a row with the 200px profile. */
const wide = computed(() => width.value >= 1000);

// ------------------------------------------------------------------ period state (query ?p=&d=)
const PERIODS: Period[] = ["day", "week", "month", "year"];
function initPeriod(): Period {
  const p = String(route.query.p ?? "");
  return (PERIODS as string[]).includes(p) ? (p as Period) : "week";
}
function initAnchor(): Date {
  const d = String(route.query.d ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return today();
  const v = parseYmd(d);
  if (isNaN(v.getTime())) return today();
  return v > today() ? today() : v < MIN_DATE ? MIN_DATE : v;
}
const period = ref<Period>(initPeriod());
const anchor = ref<Date>(initAnchor());

// Mirror the period into the URL so back-navigation restores it. App.vue keys the router-view by path, so a
// query-only replace does not remount the page.
function syncQuery() {
  const query = { p: period.value, d: ymd(anchor.value) };
  if (route.query.p === query.p && route.query.d === query.d) return;
  router.replace({ query });
}
// external query changes (links, back/forward) while the page stays mounted
watch(
  () => [route.query.p, route.query.d],
  () => {
    if (route.path !== `/app/${id}`) return;
    const p = initPeriod();
    const d = initAnchor();
    if (p !== period.value) period.value = p;
    if (ymd(d) !== ymd(anchor.value)) anchor.value = d;
  },
);

const kind = computed<SeriesKind>(() => (period.value === "day" ? "hour" : period.value === "year" ? "month" : "day"));
const range = computed(() => rangeOf(period.value, anchor.value));
const prev = computed(() => previousRange(period.value, anchor.value));
const label = computed(() => periodLabel(period.value, anchor.value));
const includesToday = computed(() => {
  const t = today();
  return range.value.start <= t && t <= range.value.end;
});
const isLive = computed(() => range.value.end >= today());

// ------------------------------------------------------------------ data
const app = ref<App | null>(null);
const notFound = ref(false);
const ig = ref<IgnoreState | null>(null);
const streak = ref<AppStreak | null>(null);
const series = ref<Bucket[]>([]);
const prevSum = ref<number | undefined>(undefined);
const profile = ref<number[]>([]);
const todayHours = ref<number[]>([]);
const thisYear = today().getFullYear();
const year = ref(anchor.value.getFullYear());
const calendar = ref<Bucket[]>([]);
const cards = ref<InsightCard[]>([]);

const headerLoading = ref(true);
const periodLoading = ref(true);
const calLoading = ref(true);
const insLoading = ref(true);
const dimPeriod = ref(false);
const dimCal = ref(false);

let headerSeq = 0;
let periodSeq = 0;
let calSeq = 0;
let insSeq = 0;
let lastIns = 0;

/** Dims the widget when a (non-silent) reload takes longer than 150 ms. */
function dimAfter(flag: typeof dimPeriod) {
  const t = setTimeout(() => (flag.value = true), 150);
  return () => {
    clearTimeout(t);
    flag.value = false;
  };
}

async function loadHeader() {
  const seq = ++headerSeq;
  try {
    const [a, s] = await Promise.all([api.app(id), insights.appStreak(id).catch(() => null)]);
    if (seq !== headerSeq) return;
    app.value = a;
    notFound.value = a === null;
    streak.value = s;
    if (a) {
      const st = await api.appIgnoreState(a.name, a.file);
      if (seq === headerSeq) ig.value = st;
    }
  } catch (e) {
    if (seq === headerSeq) fail(e);
  } finally {
    if (seq === headerSeq) headerLoading.value = false;
  }
}

async function loadPeriod(silent = false) {
  const seq = ++periodSeq;
  const undim = silent || periodLoading.value ? () => {} : dimAfter(dimPeriod);
  const r = range.value;
  const p = prev.value;
  const t = ymd(today());
  const k = kind.value;
  // A live period is compared with the same elapsed part of the previous one (this week Mon–Wed vs last week
  // Mon–Wed; today 02:30 vs yesterday 00:00–02:30), otherwise 本期 shows −95% every Monday morning.
  const live = isLive.value;
  const now = new Date();
  let pEnd = p.end;
  if (live && period.value !== "day") {
    const elapsed = Math.round((today().getTime() - r.start.getTime()) / 86400000);
    const same = addDays(p.start, elapsed);
    if (same < pEnd) pEnd = same;
  }
  try {
    const [cur, before, prof, td] = await Promise.all([
      api.appSeries(k, ymd(r.start), ymd(r.end), id),
      api.appSeries(k, ymd(p.start), ymd(pEnd), id).catch(() => null),
      insights.hourProfile(ymd(r.start), ymd(r.end), id).catch(() => [] as number[]),
      api.appSeries("hour", t, t, id),
    ]);
    if (seq !== periodSeq) return;
    series.value = cur;
    if (!before) prevSum.value = undefined;
    else if (live && k === "hour") {
      const h = now.getHours();
      prevSum.value = Math.round(
        before.reduce((s, b, i) => s + (i < h ? b.seconds : i === h ? (b.seconds * now.getMinutes()) / 60 : 0), 0),
      );
    } else prevSum.value = before.reduce((s, b) => s + b.seconds, 0);
    profile.value = prof.length === 24 ? prof : [];
    todayHours.value = td.map((b) => b.seconds);
  } catch (e) {
    if (seq === periodSeq) fail(e);
  } finally {
    if (seq === periodSeq) {
      undim();
      periodLoading.value = false;
    }
  }
}

async function loadToday() {
  const t = ymd(today());
  try {
    const td = await api.appSeries("hour", t, t, id);
    todayHours.value = td.map((b) => b.seconds);
  } catch {
    /* silent */
  }
}

async function loadCalendar(silent = false) {
  const seq = ++calSeq;
  const undim = silent || calLoading.value ? () => {} : dimAfter(dimCal);
  try {
    const b = await insights.yearCalendar(year.value, id);
    if (seq === calSeq) calendar.value = b;
  } catch (e) {
    if (seq === calSeq && !silent) fail(e);
  } finally {
    if (seq === calSeq) {
      undim();
      calLoading.value = false;
    }
  }
}

async function loadInsights() {
  const seq = ++insSeq;
  lastIns = Date.now();
  try {
    const input = await fetchAppInsightInput(id);
    if (seq === insSeq) cards.value = buildAppInsights(input);
  } catch {
    /* insights are best-effort */
  } finally {
    if (seq === insSeq) insLoading.value = false;
  }
}

function all() {
  loadHeader();
  loadPeriod();
  loadCalendar();
  loadInsights();
}
all();

watch([period, anchor], () => {
  syncQuery();
  loadPeriod();
  // keep the year heat in step with drill-downs into other years
  const y = anchor.value.getFullYear();
  if (y !== year.value) year.value = y;
});
watch(year, () => loadCalendar());
watch(
  () => state.tick,
  () => {
    loadHeader();
    if (isLive.value) loadPeriod(true);
    else loadToday();
    if (year.value === thisYear) loadCalendar(true);
    if (Date.now() - lastIns >= 60_000) loadInsights();
  },
);
// ignore / whitelist / links / category list changes
watch(
  () => state.config,
  () => loadHeader(),
  { deep: true },
);
watch(
  () => state.categories,
  () => loadInsights(),
);

function onChanged() {
  loadHeader();
  loadInsights();
}

// ------------------------------------------------------------------ derived
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const catColor = computed(() => {
  const cid = app.value?.categoryId ?? 0;
  if (!cid) return undefined;
  const c = state.categories.find((x) => x.id === cid)?.color;
  return c && HEX.test(c) ? c : undefined;
});
const name = computed(() => (app.value ? displayName(app.value) : ""));
const periodValues = computed(() => series.value.map((b) => b.seconds));
const periodSum = computed(() => periodValues.value.reduce((a, b) => a + b, 0));
const daysElapsed = computed(() => {
  const end = range.value.end < today() ? range.value.end : today();
  return Math.max(1, Math.round((end.getTime() - range.value.start.getTime()) / 86400000) + 1);
});
const barDesc = computed(() =>
  period.value === "day" || periodSum.value === 0 ? label.value : `${label.value} · 日均 ${durShort(periodSum.value / daysElapsed.value)}`,
);
/** Live period with nothing recorded yet → one compact banner (with a jump to the previous period) instead of
 *  an empty bar chart and an empty hour profile. */
const emptyLive = computed(() => !periodLoading.value && isLive.value && periodSum.value === 0);
const prevLabel = computed(() => periodLabel(period.value, shift(period.value, anchor.value, -1)));
const emptyLiveText = computed(() =>
  period.value === "day" ? "今天还没有使用它" : period.value === "week" ? "本周还没有使用它" : period.value === "month" ? "本月还没有使用它" : "今年还没有使用它",
);
const lastSeenHint = computed(() => {
  const l = streak.value?.lastSeen;
  return l ? `最近一次使用在 ${l.slice(0, 10)}` : "";
});
function goPrev() {
  anchor.value = shift(period.value, anchor.value, -1);
}
function goLastSeen() {
  const l = streak.value?.lastSeen;
  if (l) drillDay(l.slice(0, 10));
}
const barOpt = computed(() =>
  periodBarOption({ buckets: series.value, kind: kind.value, period: period.value, color: catColor.value, avg: period.value !== "day" }),
);

const profPeak = computed(() => {
  const p = profile.value;
  if (!p.length || p.every((v) => v === 0)) return -1;
  return p.reduce((best, v, h) => (v > p[best] ? h : best), 0);
});
const profDesc = computed(() =>
  profPeak.value >= 0 ? `${period.value === "day" ? "当天每小时" : "本期平均每小时"} · 高峰 ${profPeak.value} 时` : "本期平均每小时",
);
const overlay = computed(() => (period.value !== "day" && includesToday.value && todayHours.value.length === 24 ? todayHours.value : undefined));

const calStats = computed(() => {
  const t = ymd(today());
  let s = 0;
  let n = 0;
  for (const b of calendar.value) {
    if (b.time.slice(0, 10) > t) continue;
    s += b.seconds;
    if (b.seconds > 0) n++;
  }
  return { s, n };
});

// ------------------------------------------------------------------ interactions
function back() {
  if (window.history.state?.back) router.back();
  else router.push("/apps");
}
function drillDay(date: string) {
  period.value = "day";
  anchor.value = parseYmd(date);
}

const pointer = { x: 0, y: 0 };
function trackPointer(e: PointerEvent) {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
}
const hourPop = ref<{ at: { x: number; y: number }; hour: number; seconds: number } | null>(null);
function onBarAxis(index: number) {
  const b = series.value[index];
  if (!b) return;
  if (kind.value === "hour") {
    hourPop.value = { at: { x: pointer.x, y: pointer.y }, hour: index, seconds: b.seconds };
  } else if (kind.value === "day") {
    if (parseYmd(b.time) > today()) return;
    drillDay(b.time);
  } else {
    const d = parseYmd(b.time);
    if (d > today()) return;
    period.value = "month";
    anchor.value = new Date(d.getFullYear(), d.getMonth(), 1);
  }
}
const pad2 = (n: number) => String(n).padStart(2, "0");

function onCalPick(p: { date: string; seconds: number }) {
  if (parseYmd(p.date) > today()) return;
  drillDay(p.date);
  document.querySelector(".content")?.scrollTo({ top: 0, behavior: "smooth" });
}
function shiftYear(n: number) {
  const y = year.value + n;
  if (y < MIN_DATE.getFullYear() || y > thisYear) return;
  year.value = y;
}
onBeforeUnmount(() => (hourPop.value = null));
</script>

<template>
  <div class="page">
    <div class="page-header">
      <IconButton icon="left" title="返回" @click="back" />
      <button class="crumb" @click="router.push('/apps')">应用</button>
      <span class="crumb-sep">/</span>
      <span class="page-title truncate">{{ name || (notFound ? "未找到" : "…") }}</span>
      <div class="spacer" />
      <PeriodNav v-if="!notFound" v-model:period="period" v-model:anchor="anchor" hotkeys />
    </div>

    <Card v-if="notFound" class="nf">
      <EmptyState icon="app" title="应用不存在或已被删除" description="它可能已被清空统计，或者链接已失效。">
        <template #action><Button variant="primary" size="sm" icon="left" @click="router.push('/apps')">返回应用列表</Button></template>
      </EmptyState>
    </Card>

    <div v-else class="grid">
      <!-- header -->
      <div class="span-12">
        <AppHeader v-if="app" :app="app" :ig="ig" :streak="streak" :month-anchor="anchor" @changed="onChanged" @cleared="all" />
        <Card v-else class="hdr-skel">
          <div class="row" style="gap: 12px">
            <Skeleton :width="40" :height="40" :radius="9" />
            <div class="v-stack-8" style="flex: 1">
              <Skeleton :width="180" :height="14" />
              <Skeleton :width="320" :height="10" />
              <Skeleton :width="150" :height="18" />
            </div>
          </div>
        </Card>
      </div>

      <!-- KPIs -->
      <div class="span-12">
        <AppKpis
          :app="app"
          :streak="streak"
          :today-hours="todayHours"
          :period-values="periodValues"
          :period-label="label"
          :prev-sum="prevSum"
          :live="isLive"
          :loading="periodLoading || headerLoading"
          :color="catColor"
        />
      </div>

      <!-- per-app insights -->
      <div v-if="insLoading || cards.length" class="span-12">
        <InsightList :cards="cards" :loading="insLoading" :columns="3" :skeleton-count="3" />
      </div>

      <!-- live period without data -->
      <Card v-if="emptyLive" class="span-12" padding="none">
        <div class="el">
          <span class="el-ic"><Icon name="inbox" :size="14" /></span>
          <span class="el-t">{{ emptyLiveText }}</span>
          <span v-if="lastSeenHint" class="el-d">{{ lastSeenHint }}</span>
          <div class="spacer" />
          <Button v-if="streak?.lastSeen" size="sm" variant="ghost" @click="goLastSeen">查看那一天</Button>
          <Button size="sm" icon="left" @click="goPrev">查看{{ prevLabel }}</Button>
        </div>
      </Card>

      <template v-else>
      <!-- period bars -->
      <Card class="w-bars" title="使用时长" :description="barDesc">
        <template #header-right>
          <span class="hint">{{ period === "day" ? "点击柱查看时段" : period === "year" ? "点击月份查看" : "点击日期查看当天" }}</span>
        </template>
        <Skeleton v-if="periodLoading" :height="200" :radius="6" />
        <div v-else class="dimmable" :class="{ dim: dimPeriod }" @pointerdown.capture="trackPointer">
          <Chart :option="barOpt" :height="200" axis-click :empty="periodSum === 0" @axisclick="onBarAxis" />
        </div>
      </Card>

      <!-- hour profile -->
      <Card class="w-prof" title="时段习惯" :description="profDesc">
        <Skeleton v-if="periodLoading" :height="200" :radius="6" />
        <div v-else class="dimmable" :class="{ dim: dimPeriod }">
          <HourProfile :values="profile.length ? profile : Array(24).fill(0)" :overlay="overlay" :color="catColor" :height="200" />
        </div>
      </Card>
      </template>

      <!-- year calendar -->
      <Card class="w-cal" title="年度热力" :description="calLoading ? '' : `${year} 年共 ${dur(calStats.s, true)} · 活跃 ${calStats.n} 天`">
        <template #header-right>
          <div class="yr">
            <IconButton icon="left" size="sm" title="上一年" :disabled="year <= 2020" @click="shiftYear(-1)" />
            <span class="yr-l tnum">{{ year }}</span>
            <IconButton icon="right" size="sm" title="下一年" :disabled="year >= thisYear" @click="shiftYear(1)" />
          </div>
        </template>
        <Skeleton v-if="calLoading" :height="161" :radius="6" />
        <div v-else class="dimmable" :class="{ dim: dimCal }">
          <YearCalendar :buckets="calendar" :year="year" :height="161" @pick="onCalPick" />
        </div>
      </Card>

      <!-- weekday distribution -->
      <Card class="w-wd" title="星期分布" :description="`${year} 年 · 每个活跃日平均`">
        <Skeleton v-if="calLoading" :height="161" :radius="6" />
        <div v-else class="dimmable" :class="{ dim: dimCal }">
          <WeekdayBars :buckets="calendar" :height="wide ? 141 : 180" :color="catColor" />
        </div>
      </Card>
    </div>

    <HourPop :at="hourPop?.at ?? null" @close="hourPop = null">
      <template v-if="hourPop && app">
        <div class="hp-t tnum">{{ pad2(hourPop.hour) }}:00 – {{ pad2(hourPop.hour + 1) }}:00</div>
        <div class="hp-sub">{{ label }}</div>
        <div class="hp-row">
          <Avatar :file="app.iconFile" :name="name" :size="16" />
          <span class="truncate">{{ name }}</span>
          <span class="hp-v tnum">{{ hourPop.seconds > 0 ? dur(hourPop.seconds) : "无记录" }}</span>
        </div>
        <template v-if="hourPop.seconds > 0">
          <Meter :value="hourPop.seconds" :max="3600" :height="3" :color="catColor ?? 'var(--primary)'" />
          <div class="hp-sub">占该小时 {{ Math.round((hourPop.seconds / 3600) * 100) }}%</div>
        </template>
      </template>
    </HourPop>
  </div>
</template>

<style scoped>
.crumb {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  border-radius: var(--radius-sm);
  padding: 0 2px;
}
.crumb:hover {
  color: var(--foreground);
}
.crumb-sep {
  color: var(--subtle-foreground);
  font-size: var(--fs-sm);
}
.page-header .page-title {
  max-width: 360px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: var(--grid-gap);
  align-items: stretch;
}
.span-12 {
  grid-column: span 12;
}
.w-bars {
  grid-column: span 8;
}
.w-prof {
  grid-column: span 4;
}
.w-cal {
  grid-column: span 9;
}
.w-wd {
  grid-column: span 3;
}
.w-cal :deep(.bd) {
  overflow-x: auto;
}
.hint {
  font-size: 11px;
  color: var(--subtle-foreground);
  white-space: nowrap;
}
.yr {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.yr-l {
  min-width: 34px;
  text-align: center;
  font-size: var(--fs-sm);
  font-weight: 500;
}
.dimmable {
  transition: opacity 0.15s;
}
.dimmable.dim {
  opacity: 0.55;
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
  font-weight: 500;
  white-space: nowrap;
}
.el-d {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.nf {
  margin-top: 8px;
}
.hp-t {
  font-weight: 600;
  font-size: 12.5px;
}
.hp-sub {
  font-size: 11px;
  color: var(--muted-foreground);
  margin: 2px 0 6px;
}
.hp-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin-bottom: 6px;
}
.hp-v {
  margin-left: auto;
  padding-left: 12px;
  white-space: nowrap;
}
@media (max-width: 999px) {
  .w-bars,
  .w-cal {
    grid-column: span 12;
  }
  .w-prof,
  .w-wd {
    grid-column: span 6;
  }
  .w-cal {
    order: 1;
  }
}
</style>
