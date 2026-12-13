<script setup lang="ts">
// 网站详情: header, KPIs, period bars (drill-down), visit-hour distribution (from pageVisits), pages table.
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, type Bucket, type IgnoreState, type PageVisit, type WebSite, type WebSummary } from "../lib/api";
import { fail, state, webCategoryOf } from "../lib/store";
import { addDays, change, dur, parseYmd, periodLabel, previousRange, rangeOf, today, ymd, type Period } from "../lib/time";
import { siteName } from "../lib/actions";
import { durAxis, hoursFromVisits, periodBarOption, punchFromVisits } from "../lib/charts";
import Chart from "../components/Chart.vue";
import PeriodNav from "../components/PeriodNav.vue";
import { ClockRing, MiniBars, Punchcard, Sparkline } from "../components/charts";
import { Button, Card, EmptyState, IconButton, Meter, Skeleton, Stat } from "../components/ui";
import SiteHeader from "../components/sitedetail/SiteHeader.vue";
import PageTable from "../components/sitedetail/PageTable.vue";

const route = useRoute();
const router = useRouter();
const id = Number(route.params.id);

// ---- period state (URL query ?p=&d=) ----
const PERIODS: Period[] = ["day", "week", "month", "year"];
function readPeriod(): Period {
  const p = route.query.p;
  return typeof p === "string" && (PERIODS as string[]).includes(p) ? (p as Period) : "week";
}
function readAnchor(): Date {
  const d = route.query.d;
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const v = parseYmd(d);
    if (!Number.isNaN(v.getTime()) && v <= today()) return v;
  }
  return today();
}
const period = ref<Period>(readPeriod());
const anchor = ref<Date>(readAnchor());
watch([period, anchor], () => {
  const q = { ...route.query, p: period.value, d: ymd(anchor.value) };
  if (q.p === route.query.p && q.d === route.query.d) return;
  router.replace({ query: q });
});
// external query changes (links, back/forward) while the page stays mounted
watch(
  () => [route.query.p, route.query.d],
  () => {
    if (!route.path.startsWith("/site/")) return;
    const p = readPeriod();
    const d = readAnchor();
    if (p !== period.value) period.value = p;
    if (ymd(d) !== ymd(anchor.value)) anchor.value = d;
  },
);

const kind = computed(() => (period.value === "day" ? "hour" : period.value === "year" ? "month" : "day"));
const range = computed(() => rangeOf(period.value, anchor.value));
const prevRange = computed(() => previousRange(period.value, anchor.value));
const isLive = computed(() => range.value.end >= today());

// ---- data ----
const site = ref<WebSite | null | undefined>(undefined); // undefined = loading, null = not found
const ig = ref<IgnoreState | null>(null);
const series = ref<Bucket[]>([]);
const prevSeries = ref<Bucket[]>([]);
const visits = ref<PageVisit[]>([]);
const summary = ref<WebSummary | null>(null);
const loaded = ref(false); // period data loaded at least once for the current key
const dim = ref(false);
const loadErr = ref(false);

async function loadSite() {
  const s = await api.site(id);
  site.value = s;
  ig.value = s ? await api.urlIgnoreState(s.domain) : null;
}

let loadSeq = 0;
async function loadData(silent = false) {
  const seq = ++loadSeq;
  const r = range.value;
  const p = prevRange.value;
  const [s, e, ps, pe] = [ymd(r.start), ymd(r.end), ymd(p.start), ymd(p.end)];
  let dimTimer: ReturnType<typeof setTimeout> | undefined;
  if (!silent && loaded.value) dimTimer = setTimeout(() => seq === loadSeq && (dim.value = true), 150);
  try {
    const [ser, prev, vis, sum] = await Promise.all([
      api.webSeries(kind.value, s, e, id),
      api.webSeries(kind.value, ps, pe, id),
      api.pageVisits(s, e, id),
      api.webSummary(s, e, ps, pe),
    ]);
    if (seq !== loadSeq) return;
    series.value = ser;
    prevSeries.value = prev;
    visits.value = vis;
    summary.value = sum;
    loaded.value = true;
    loadErr.value = false;
  } catch (err) {
    if (seq !== loadSeq) return;
    fail(err);
    if (!loaded.value) loadErr.value = true;
  } finally {
    clearTimeout(dimTimer);
    if (seq === loadSeq) dim.value = false;
  }
}

function all(silent = false) {
  return Promise.all([loadSite().catch(fail), loadData(silent)]);
}
all();
watch([period, anchor], () => loadData());
watch(
  () => state.tick,
  () => {
    loadSite().catch(fail);
    if (isLive.value) loadData(true);
  },
);
// ignore lists live in config → refresh ignore badge when it changes
watch(
  () => state.config?.Behavior,
  () => {
    if (site.value) api.urlIgnoreState(site.value.domain).then((v) => (ig.value = v), fail);
  },
  { deep: true },
);

function back() {
  if (window.history.state?.back) router.back();
  else router.push("/web");
}

// ---- derived ----
const color = computed(() => {
  const c = site.value?.categoryId ? webCategoryOf(site.value.categoryId).color : "";
  return c && /^#[0-9a-f]{6}$/i.test(c) ? c : "var(--primary)";
});
const periodSeconds = computed(() => series.value.reduce((a, b) => a + b.seconds, 0));
const isPast = (b: Bucket) => new Date(b.time.replace(" ", "T")).getTime() <= Date.now();
// A live period is compared with the same elapsed part of the previous one (上期同期), not the whole of it.
const elapsedBuckets = computed(() => series.value.filter(isPast).length);
const prevSeconds = computed(() =>
  (isLive.value ? prevSeries.value.slice(0, elapsedBuckets.value) : prevSeries.value).reduce((a, b) => a + b.seconds, 0),
);
const deltaTitle = computed(() => (isLive.value ? "与上一周期的同一时间段相比" : "与上一周期相比"));
const visitCount = computed(() => visits.value.length);
const pageCount = computed(() => new Set(visits.value.map((v) => v.url)).size);
// day view used to leave this tile without a sub-line (ragged KPI row); show the latest visit time instead
const visitHint = computed(() => {
  if (!loaded.value || !visitCount.value) return undefined;
  if (period.value !== "day") return `日均 ${(visitCount.value / daysElapsed.value).toFixed(1)} 次`;
  const last = visits.value.reduce((m, v) => (v.logTime > m ? v.logTime : m), "");
  return last ? `最近 ${last.slice(11, 16)}` : undefined;
});
const avgVisit = computed(() => (visitCount.value ? visits.value.reduce((a, v) => a + v.seconds, 0) / visitCount.value : 0));
const webTotal = computed(() => summary.value?.totalSeconds ?? 0);
const share = computed(() => (webTotal.value > 0 ? Math.min(100, (periodSeconds.value / webTotal.value) * 100) : 0));
const shareText = computed(() => (webTotal.value > 0 ? `${share.value < 10 ? share.value.toFixed(1) : Math.round(share.value)}%` : "—"));
const sparkValues = computed(() => {
  // Do not draw the future part of the current period.
  return series.value.filter(isPast).map((b) => b.seconds);
});

const label = computed(() => periodLabel(period.value, anchor.value));
const daysElapsed = computed(() => {
  const r = range.value;
  const end = r.end < today() ? r.end : today();
  return Math.max(1, Math.round((end.getTime() - r.start.getTime()) / 86400000) + 1);
});
const barsDesc = computed(() =>
  period.value === "day" ? label.value : `${label.value} · 日均 ${dur(periodSeconds.value / daysElapsed.value, true)}`,
);
const barOpt = computed(() => {
  const opt = periodBarOption({ buckets: series.value, kind: kind.value, period: period.value, color: color.value, avg: period.value !== "day" }) as Record<string, any>;
  // The shared hour axis is fixed at 0–60m; one site rarely fills an hour, so scale to the data instead.
  // (average-line label gutter now lives in the shared periodBarOption)
  if (kind.value === "hour") return { ...opt, yAxis: durAxis(Math.max(60, ...series.value.map((b) => b.seconds))) };
  return opt;
});
const barsEmpty = computed(() => periodSeconds.value <= 0);
const periodEmpty = computed(() => loaded.value && barsEmpty.value && visits.value.length === 0);

// ---- empty period → point at the latest day this site was visited ----
const lastDay = ref<Date | null | undefined>(undefined); // undefined = unknown, null = never in the last year
const recent = ref<Bucket[]>([]); // this site's last 30 days, shown in the empty-period card
let lastSeq = 0;
watch(periodEmpty, async (empty) => {
  if (!empty) return;
  const seq = ++lastSeq;
  try {
    const t = today();
    const days = await api.webSeries("day", ymd(addDays(t, -400)), ymd(t), id);
    if (seq !== lastSeq) return;
    const hit = [...days].reverse().find((b) => b.seconds > 0);
    lastDay.value = hit ? parseYmd(hit.time.slice(0, 10)) : null;
    recent.value = days.slice(-30);
  } catch {
    if (seq === lastSeq) lastDay.value = null;
  }
});
const lastDayText = computed(() => (lastDay.value ? `${lastDay.value.getMonth() + 1}月${lastDay.value.getDate()}日` : ""));
const jumpLabel = computed(() => (lastDay.value ? periodLabel(period.value, lastDay.value) : ""));
function jumpToLast() {
  if (lastDay.value) anchor.value = lastDay.value;
}
const recentHas = computed(() => recent.value.some((b) => b.seconds > 0));
const md = (t: string) => `${Number(t.slice(5, 7))}月${Number(t.slice(8, 10))}日`;
const recentLabels = computed(() => {
  const n = recent.value.length;
  return recent.value.map((b, i) => (i === n - 1 ? "今天" : (n - 1 - i) % 7 === 0 ? `${Number(b.time.slice(5, 7))}/${Number(b.time.slice(8, 10))}` : ""));
});
const recentTitles = computed(() => recent.value.map((b) => `${md(b.time)} · ${b.seconds > 0 ? dur(b.seconds) : "无访问"}`));
const recentHl = computed(() => {
  const d = lastDay.value ? ymd(lastDay.value) : "";
  const i = recent.value.findIndex((b) => b.time.startsWith(d));
  return i >= 0 ? i : null;
});
const recentSum = computed(() => recent.value.reduce((a, b) => a + b.seconds, 0));
const recentDays = computed(() => recent.value.filter((b) => b.seconds > 0).length);
function pickRecent(i: number) {
  const b = recent.value[i];
  if (!b || !(b.seconds > 0)) return;
  period.value = "day";
  anchor.value = parseYmd(b.time.slice(0, 10));
}

function drill(i: number) {
  const b = series.value[i];
  if (!b) return;
  if (kind.value === "day") {
    const d = parseYmd(b.time);
    if (d > today()) return;
    period.value = "day";
    anchor.value = d;
  } else if (kind.value === "month") {
    const d = parseYmd(b.time);
    const first = new Date(d.getFullYear(), d.getMonth(), 1);
    if (first > today()) return;
    period.value = "month";
    anchor.value = first;
  }
}

const hours = computed(() => hoursFromVisits(visits.value));
const cells = computed(() => punchFromVisits(visits.value));
const peakHour = computed(() => {
  const h = hours.value;
  const m = Math.max(...h);
  return m > 0 ? h.indexOf(m) : -1;
});
const hourDesc = computed(() => (peakHour.value >= 0 ? `高峰 ${peakHour.value} 时` : period.value === "day" ? "24 小时" : "星期 × 小时"));

// ---- responsive (R ≤ 1179px) ----
const narrow = ref(window.innerWidth < 1180);
const onResize = () => (narrow.value = window.innerWidth < 1180);
window.addEventListener("resize", onResize);
onBeforeUnmount(() => window.removeEventListener("resize", onResize));
const hourH = computed(() => (narrow.value && period.value !== "day" ? 150 : 190));
// Day view: a clock ring next to the hourly bars (never a lone ring in a full-width card).
const barsCls = computed(() => (period.value === "day" ? "span-8" : "span-8 r-12"));
const hourCls = computed(() => (period.value === "day" ? "span-4" : "span-4 r-12"));
</script>

<template>
  <div class="page">
    <div class="page-header">
      <IconButton icon="left" title="返回" @click="back" />
      <RouterLink class="crumb" to="/web">网站</RouterLink>
      <span class="crumb-sep">/</span>
      <span class="page-title truncate">{{ site ? siteName(site) : site === null ? "未找到" : "…" }}</span>
      <div class="spacer" />
      <PeriodNav v-if="site" v-model:period="period" v-model:anchor="anchor" hotkeys />
    </div>

    <EmptyState v-if="site === null" class="nf" icon="globe" title="网站不存在或已被删除">
      <template #action><Button size="sm" icon="left" @click="router.push('/web')">返回网站列表</Button></template>
    </EmptyState>

    <div v-else class="grid-12 body">
      <!-- header -->
      <div class="span-12">
        <SiteHeader v-if="site" :site="site" :ig="ig" @changed="loadSite().catch(fail)" @cleared="all()" />
        <div v-else class="hsk"><Skeleton :width="36" :height="36" :radius="6" /><div class="hsk-l"><Skeleton :width="180" :height="14" /><Skeleton :width="300" :height="11" /></div></div>
      </div>

      <template v-if="loadErr && !loaded">
        <Card class="span-12">
          <EmptyState icon="alert" title="加载失败">
            <template #action><Button size="sm" icon="refresh" @click="all()">重试</Button></template>
          </EmptyState>
        </Card>
      </template>

      <template v-else>
        <!-- KPIs -->
        <div class="span-12 kpis" :class="{ dim }">
          <Stat
            label="本期时长"
            icon="clock"
            :value="periodSeconds > 0 ? dur(periodSeconds) : '—'"
            :delta="loaded && !(periodEmpty && isLive) ? change(periodSeconds, prevSeconds) : undefined"
            :hint="periodEmpty && isLive ? '本期还没有访问' : undefined"
            :title="deltaTitle"
            :loading="!loaded"
          >
            <template #spark><Sparkline v-if="loaded && sparkValues.some((v) => v > 0)" :values="sparkValues" :color="color" :height="30" /></template>
          </Stat>
          <Stat label="访问次数" icon="activity" :value="visitCount" unit="次" :hint="visitHint" :loading="!loaded" />
          <Stat label="页面数" icon="file" :value="pageCount" unit="个" :hint="loaded && pageCount ? `平均每页 ${(visitCount / pageCount).toFixed(1)} 次` : undefined" :loading="!loaded" />
          <Stat label="平均每次" icon="timer" :value="visitCount ? dur(avgVisit) : '—'" :hint="loaded ? '单次停留时长' : undefined" :loading="!loaded" />
          <Stat label="占网页时长" icon="pie" :value="shareText" :loading="!loaded">
            <template #footer>
              <div class="share-ft" :title="`本站 ${dur(periodSeconds)} / 全部网页 ${dur(webTotal)}`">
                <Meter :value="share" :max="100" :color="color" :height="4" />
                <span class="tnum">共 {{ dur(webTotal, true) }}</span>
              </div>
            </template>
          </Stat>
        </div>

        <!-- nothing in this period: one compact card instead of three empty ones -->
        <Card v-if="periodEmpty" class="span-12" :class="{ dim }">
          <EmptyState icon="globe" :title="`${label}没有访问这个网站`">
            <template v-if="lastDay">最近一次访问在 {{ lastDayText }}</template>
            <template v-else-if="lastDay === null">最近一年没有这个网站的浏览记录</template>
            <template v-if="lastDay" #action>
              <Button size="sm" variant="primary" icon-right="right" @click="jumpToLast">查看{{ jumpLabel }}</Button>
            </template>
          </EmptyState>
          <!-- the site's recent history, so an empty current period is not a dead end -->
          <div v-if="recentHas" class="recent">
            <div class="recent-hd">
              <span>最近 30 天 · {{ recentDays }} 天有访问 · 共 {{ dur(recentSum, true) }}</span>
              <span class="faint">点击柱子查看当天</span>
            </div>
            <MiniBars
              :values="recent.map((b) => b.seconds)"
              :labels="recentLabels"
              :titles="recentTitles"
              :highlight="recentHl"
              :color="color"
              :height="84"
              @pick="pickRecent"
            />
          </div>
        </Card>

        <template v-else>
        <!-- period bars -->
        <Card :class="[barsCls, { dim }]" title="浏览时长" :description="barsDesc">
          <Skeleton v-if="!loaded" :height="190" :radius="6" />
          <Chart
            v-else
            :option="barOpt"
            :height="190"
            :empty="barsEmpty"
            :axis-click="kind !== 'hour'"
            @axisclick="drill"
          />
        </Card>

        <!-- hour distribution -->
        <Card :class="[hourCls, { dim }]" title="访问时段" :description="loaded ? hourDesc : undefined">
          <Skeleton v-if="!loaded" :height="hourH" :radius="6" />
          <div v-else-if="period === 'day'" class="ring-wrap" :style="{ height: hourH + 'px' }">
            <ClockRing
              :values="hours"
              mode="day"
              :date="ymd(anchor)"
              :size="Math.min(170, hourH - 8)"
              scale="data"
              empty-text="没有访问记录"
            />
          </div>
          <Punchcard v-else :cells="cells" :color="color" :height="hourH" empty-text="没有访问记录" />
        </Card>

        <!-- pages -->
        <div class="span-12" :class="{ dim }">
          <PageTable :visits="visits" :loading="!loaded" :color="color" />
        </div>
        </template>
      </template>
    </div>
  </div>
</template>

<style scoped>
.crumb {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  white-space: nowrap;
  text-decoration: none;
  border-radius: var(--radius-sm);
  padding: 1px 3px;
}
.crumb:hover {
  color: var(--foreground);
  background: var(--hover);
}
.crumb-sep {
  color: var(--subtle-foreground);
  font-size: var(--fs-sm);
}
.page-header .page-title {
  min-width: 0;
}
.body {
  padding-top: 4px;
}
.nf {
  margin-top: 60px;
}
.hsk {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
  height: 64px;
}
.hsk-l {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.kpis {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--grid-gap);
}
/* 5 tiles in ~200px: a narrower sparkline keeps it clear of the delta chip + label */
.kpis :deep(.ui-stat .spark) {
  width: 56px;
}
.share-ft {
  margin-top: 6px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--muted-foreground);
  height: 16px;
}
.share-ft > :first-child {
  flex: 1;
  min-width: 0;
}
.recent {
  border-top: 1px solid var(--border);
  margin: 0 -14px -12px; /* full-bleed divider inside the card's 12px 14px padding */
  padding: 10px 14px 12px;
}
.recent-hd {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  margin-bottom: 2px;
}
.faint {
  color: var(--subtle-foreground);
}
.ring-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
}
.dim {
  opacity: 0.55;
  transition: opacity var(--dur-2);
}
.kpis,
.span-8,
.span-4,
.span-12 {
  transition: opacity var(--dur-2);
}
@media (max-width: 1179px) {
  .r-12 {
    grid-column: span 12;
  }
}
@media (max-width: 899px) {
  .kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
