<script setup lang="ts">
// 网站: browser-extension analytics — KPIs, category timeline, coverage, hourly profile, visit-length histogram,
// domain treemap, top pages, insights and the ranked sites table. Period state lives in the URL query (?p=&d=).
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, type Bucket, type CategoryBucket, type CategoryTotal, type SiteUsage, type WebSummary } from "../lib/api";
import { insights, type DurationBucket, type SiteTrend, type TopPage, type WebCoverage, type WebHour } from "../lib/insights";
import { fail, state } from "../lib/store";
import { siteMenu } from "../lib/actions";
import { addDays, dur, hourKey, parseYmd, periodLabel, previousRange, rangeOf, today, ymd, type Period } from "../lib/time";
import { bucketTotals, hierFromSites, toMonthBuckets, webCats } from "../lib/charts";
import PeriodNav from "../components/PeriodNav.vue";
import { Button, Card, EmptyState, Segmented, Skeleton } from "../components/ui";
import { Histogram, MiniBars, StackedTimeline, UsageTreemap } from "../components/charts";
import WebKpis from "../components/web/WebKpis.vue";
import WebHours from "../components/web/WebHours.vue";
import TopPages from "../components/web/TopPages.vue";
import SiteTable from "../components/web/SiteTable.vue";
import WebDisabled from "../components/web/WebDisabled.vue";
import CoverageCard from "../components/web/CoverageCard.vue";
import HourPopover from "../components/web/HourPopover.vue";
import WebInsights from "../components/web/WebInsights.vue";

const route = useRoute();
const router = useRouter();

// ------------------------------------------------------------------ period (URL query)
const PERIODS: Period[] = ["day", "week", "month", "year"];
function fromQuery(): { p: Period; d: Date } {
  const p = PERIODS.includes(route.query.p as Period) ? (route.query.p as Period) : "day";
  const raw = typeof route.query.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(route.query.d) ? parseYmd(route.query.d) : today();
  const d = Number.isNaN(raw.getTime()) || raw > today() ? today() : raw;
  return { p, d };
}
const init = fromQuery();
const period = ref<Period>(init.p);
const anchor = ref<Date>(init.d);

watch([period, anchor], () => {
  const q = { ...route.query, p: period.value, d: ymd(anchor.value) };
  if (route.query.p !== q.p || route.query.d !== q.d) router.replace({ query: q });
});
watch(
  () => [route.query.p, route.query.d],
  () => {
    if (route.path !== "/web") return;
    const { p, d } = fromQuery();
    if (p !== period.value) period.value = p;
    if (ymd(d) !== ymd(anchor.value)) anchor.value = d;
  },
);

const range = computed(() => rangeOf(period.value, anchor.value));
const kind = computed(() => (period.value === "day" ? "hour" : period.value === "year" ? "month" : "day"));
const isLive = computed(() => range.value.end >= today());

// ------------------------------------------------------------------ data
const summary = ref<WebSummary | null>(null);
const catSeries = ref<CategoryBucket[]>([]);
const webHours = ref<WebHour[]>([]);
const hist = ref<DurationBucket[]>([]);
const coverage = ref<WebCoverage | null>(null);
const topPages = ref<TopPage[]>([]);
const sites = ref<SiteUsage[]>([]);
const prevSites = ref<SiteUsage[]>([]);
const trends = ref<SiteTrend[]>([]);
const catTotals = ref<CategoryTotal[]>([]);

const loaded = ref(false); // first load done (skeletons until then)
const loading = ref(false); // any load in flight
const dim = ref(false); // reload took > 150ms
let loadSeq = 0;

async function load(silent = false) {
  const seq = ++loadSeq;
  const r = range.value;
  const p = previousRange(period.value, anchor.value);
  // Live period: compare with the same elapsed days of the previous one (上期同期), not the whole of it.
  const t = today();
  const elapsed = Math.round((t.getTime() - r.start.getTime()) / 86400000);
  const pEnd = r.end >= t ? addDays(p.start, Math.max(0, elapsed)) : p.end;
  const [s, e, ps, pe] = [ymd(r.start), ymd(r.end), ymd(p.start), ymd(pEnd < p.end ? pEnd : p.end)];
  const yearly = period.value === "year";
  loading.value = true;
  const dimTimer = silent ? undefined : setTimeout(() => seq === loadSeq && (dim.value = true), 150);
  const errs: unknown[] = [];
  const safe = <T,>(pr: Promise<T>, dflt: T): Promise<T> =>
    pr.catch((err) => {
      errs.push(err);
      return dflt;
    });
  try {
    const res = await Promise.all([
      safe(api.webSummary(s, e, ps, pe), null),
      safe(api.webCategorySeries(s, e), [] as CategoryBucket[]),
      safe(insights.webHours(s, e), [] as WebHour[]),
      safe(insights.webDurationHistogram(s, e), [] as DurationBucket[]),
      safe(insights.webCoverage(s, e), null),
      safe(insights.topPages(s, e, 12), [] as TopPage[]),
      safe(api.siteUsage(s, e), [] as SiteUsage[]),
      safe(api.siteUsage(ps, pe), [] as SiteUsage[]),
      safe(insights.siteTrends(s, e, 60), [] as SiteTrend[]),
      safe(api.webCategoryTotals(s, e), [] as CategoryTotal[]),
    ]);
    if (seq !== loadSeq) return;
    summary.value = res[0];
    catSeries.value = yearly ? toMonthBuckets(res[1]) : res[1];
    webHours.value = res[2];
    hist.value = res[3];
    coverage.value = res[4];
    topPages.value = res[5];
    sites.value = res[6];
    prevSites.value = res[7];
    trends.value = res[8];
    catTotals.value = res[9];
    if (errs.length && !silent) fail(errs[0]);
  } finally {
    clearTimeout(dimTimer);
    if (seq === loadSeq) {
      loading.value = false;
      dim.value = false;
      loaded.value = true;
    }
  }
}
const reload = () => load(true);

watch([period, anchor], () => load(), { immediate: true });
watch(
  () => state.tick,
  () => isLive.value && load(true),
);

// ------------------------------------------------------------------ derived
const webEnabled = computed(() => state.config?.General.IsWebEnabled ?? true);
const total = computed(() => summary.value?.totalSeconds ?? 0);
const hasData = computed(() => total.value > 0 || sites.value.length > 0);
const timelineSpark = computed(() => bucketTotals(catSeries.value));
const cats = computed(() => webCats());
const groups = computed(() => hierFromSites(sites.value, cats.value, 30));
const histMetric = ref<"count" | "seconds">("count");
const histOptions = [
  { value: "count", label: "次数" },
  { value: "seconds", label: "时长" },
];
const meta = computed(() => periodLabel(period.value, anchor.value));
const deltaLabel = computed(() => (isLive.value && period.value !== "day" ? "较上期同期" : "较上期"));

// ---- empty period → offer the latest day that has web records ----
const lastDay = ref<Date | null | undefined>(undefined);
const recent = ref<Bucket[]>([]); // last 30 days (all sites), shown in the empty card
let lastSeq = 0;
watch(
  () => loaded.value && !hasData.value,
  async (empty) => {
    if (!empty) return;
    const seq = ++lastSeq;
    try {
      const t = today();
      const days = await api.webSeries("day", ymd(addDays(t, -400)), ymd(t));
      if (seq !== lastSeq) return;
      const hit = [...days].reverse().find((b) => b.seconds > 0);
      lastDay.value = hit ? parseYmd(hit.time.slice(0, 10)) : null;
      recent.value = days.slice(-30);
    } catch {
      if (seq === lastSeq) lastDay.value = null;
    }
  },
  { immediate: true },
);
const recentHas = computed(() => recent.value.some((b) => b.seconds > 0));
const recentLabels = computed(() =>
  recent.value.map((b, i) => (i === recent.value.length - 1 ? "今天" : (recent.value.length - 1 - i) % 7 === 0 ? `${Number(b.time.slice(5, 7))}/${Number(b.time.slice(8, 10))}` : "")),
);
const recentTitles = computed(() =>
  recent.value.map((b) => `${Number(b.time.slice(5, 7))}月${Number(b.time.slice(8, 10))}日 · ${b.seconds > 0 ? dur(b.seconds) : "无记录"}`),
);
const recentHl = computed(() => {
  const d = lastDay.value ? ymd(lastDay.value) : "";
  const i = recent.value.findIndex((b) => b.time.startsWith(d));
  return i >= 0 ? i : null;
});
function pickRecent(i: number) {
  const b = recent.value[i];
  if (!b || !(b.seconds > 0)) return;
  period.value = "day";
  anchor.value = parseYmd(b.time.slice(0, 10));
}
const lastDayText = computed(() => (lastDay.value ? `${lastDay.value.getMonth() + 1}月${lastDay.value.getDate()}日` : ""));
const jumpLabel = computed(() => (lastDay.value ? periodLabel(period.value, lastDay.value) : ""));
function jumpToLast() {
  if (lastDay.value) anchor.value = lastDay.value;
}

// cross-highlight
const hoverId = ref<number | null>(null);
const hoverCat = ref<number | null>(null);
const tableCat = ref<number | "all">("all");

// ------------------------------------------------------------------ drill-down
const pointer = { x: 0, y: 0 };
const onPointer = (e: PointerEvent) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
};
window.addEventListener("pointerdown", onPointer, true);
onBeforeUnmount(() => window.removeEventListener("pointerdown", onPointer, true));

const hourPop = ref<{ open: boolean; hour: string; x: number; y: number }>({ open: false, hour: "", x: 0, y: 0 });
function openHour(h: number) {
  hourPop.value = { open: true, hour: hourKey(anchor.value, h), x: pointer.x, y: pointer.y };
}
function onTimelinePick(p: { index: number; time: string }) {
  const t = p.time ?? catSeries.value[p.index]?.time;
  if (!t) return;
  if (kind.value === "hour") openHour(Number(t.slice(11, 13)));
  else if (kind.value === "day") {
    period.value = "day";
    anchor.value = parseYmd(t);
  } else {
    period.value = "month";
    anchor.value = parseYmd(t.slice(0, 7) + "-01");
  }
}
function onHoursPick(h: number) {
  if (period.value === "day") openHour(h);
}

function siteById(id: number) {
  return sites.value.find((u) => u.site.id === id)?.site;
}
function onTreemapPick(p: { id: number; group: boolean }) {
  if (p.group) tableCat.value = tableCat.value === p.id ? "all" : p.id;
  else if (p.id >= 0) router.push(`/site/${p.id}`);
}
function onTreemapMenu(p: { id: number; event: MouseEvent }) {
  const s = siteById(p.id);
  if (s) siteMenu(p.event, s, router, reload);
}
</script>

<template>
  <div class="page">
    <div class="page-header">
      <h1 class="page-title">网站</h1>
      <span class="page-subtitle">{{ meta }}</span>
      <div class="spacer" />
      <PeriodNav v-model:period="period" v-model:anchor="anchor" hotkeys />
    </div>

    <div class="wgrid" :class="{ dim }">
      <WebDisabled v-if="!webEnabled" class="c-12" :coverage="coverage" />

      <template v-if="loaded && !hasData">
        <div class="c-12 big-empty card-like">
          <EmptyState icon="globe" :title="lastDay === null ? '暂无网页记录' : `${meta}没有网页记录`">
            <template v-if="lastDay">最近一次记录在 {{ lastDayText }}</template>
            <template v-else-if="lastDay === null">
              {{ webEnabled ? "请确认浏览器已安装 Tai 扩展并保持启用" : "开启网站统计并安装 Tai 浏览器扩展后，这里会显示网页浏览分析" }}
            </template>
            <template v-if="lastDay" #action>
              <Button size="sm" variant="primary" icon-right="right" @click="jumpToLast">查看{{ jumpLabel }}</Button>
            </template>
          </EmptyState>
          <!-- the rest of the history, so an empty "today" (e.g. just after midnight) is not a dead end -->
          <div v-if="recentHas" class="recent">
            <div class="recent-hd">
              <span>最近 30 天网页浏览</span>
              <span class="faint">点击柱子查看当天</span>
            </div>
            <MiniBars
              :values="recent.map((b) => b.seconds)"
              :labels="recentLabels"
              :titles="recentTitles"
              :highlight="recentHl"
              :height="84"
              @pick="pickRecent"
            />
          </div>
        </div>
      </template>

      <template v-else>
        <WebKpis
          class="c-12"
          :summary="summary"
          :hours="webHours"
          :hist="hist"
          :spark="timelineSpark"
          :loading="!loaded"
          :delta-label="deltaLabel"
        />

        <!-- when tracking is off the only web insight is "coverage", which the notice above already states -->
        <WebInsights v-if="webEnabled" class="c-12" :period="period" :anchor="anchor" :enabled="webEnabled" />

          <Card class="c-tl" title="分类时间线" :description="kind === 'hour' ? '按小时 · 点击查看该小时网站' : kind === 'day' ? '按天 · 点击查看当天' : '按月 · 点击查看当月'" fill>
            <Skeleton v-if="!loaded" :height="190" />
            <StackedTimeline
              v-else
              :buckets="catSeries"
              :cats="cats"
              :kind="kind"
              :period="period"
              :height="190"
              :highlight-cat="hoverCat"
              empty-text="这段时间没有网页记录"
              @pick="onTimelinePick"
              @hover-cat="(id: number | null) => (hoverCat = id)"
            />
          </Card>

          <CoverageCard class="c-cov" :coverage="coverage" :loading="!loaded" />

          <WebHours class="c-hours" :hours="webHours" :loading="!loaded" :clickable="period === 'day'" @pick="onHoursPick" />

          <Card class="c-hist" title="单次访问时长" description="每次打开网页停留多久" fill>
            <template #header-right>
              <Segmented v-model="histMetric" :options="histOptions" size="sm" />
            </template>
            <!-- 206 ≈ the treemap card beside it (220 body − the taller Segmented header), so no blank strip below -->
            <Skeleton v-if="!loaded" :height="206" />
            <Histogram v-else :buckets="hist" :metric="histMetric" :height="206" />
          </Card>

          <Card class="c-tree" title="网站占比" description="按分类分组 · 前 30 个网站" fill>
            <Skeleton v-if="!loaded" :height="220" />
            <UsageTreemap
              v-else
              :groups="groups"
              :height="220"
              :highlight-id="hoverId"
              empty-text="这段时间没有网页记录"
              @pick="onTreemapPick"
              @menu="onTreemapMenu"
              @hover="(id: number | null) => (hoverId = id)"
            />
          </Card>

          <TopPages class="c-pages" :pages="topPages" :loading="!loaded" />

        <SiteTable
          v-model:category="tableCat"
          v-model:hover-id="hoverId"
          class="c-12"
          :sites="sites"
          :prev-sites="prevSites"
          :trends="trends"
          :cat-totals="catTotals"
          :period="period"
          :hover-cat="hoverCat"
          :loading="!loaded"
          @changed="reload"
        />
      </template>
    </div>

    <HourPopover v-model:open="hourPop.open" :hour="hourPop.hour" :x="hourPop.x" :y="hourPop.y" @changed="reload" />
  </div>
</template>

<style scoped>
.page-subtitle {
  margin-left: 2px;
}
.wgrid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: var(--grid-gap);
  align-items: stretch;
  transition: opacity var(--dur-2);
}
.wgrid.dim {
  opacity: 0.55;
}
.c-12 {
  grid-column: span 12;
}
/* W ≥ 1180 */
.c-tl {
  grid-column: span 8;
}
.c-cov {
  grid-column: span 4;
}
.c-hours,
.c-hist {
  grid-column: span 6;
}
.c-tree {
  grid-column: span 5;
}
.c-pages {
  grid-column: span 7;
}
/* R 900–1179 */
@media (max-width: 1179px) {
  .c-tl {
    grid-column: span 12;
  }
  .c-cov,
  .c-hours,
  .c-hist,
  .c-tree {
    grid-column: span 6;
  }
  .c-pages {
    grid-column: span 12;
  }
}
/* N < 900 */
@media (max-width: 899px) {
  .c-cov,
  .c-hours,
  .c-hist,
  .c-tree {
    grid-column: span 12;
  }
}
.card-like {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.big-empty {
  min-height: 200px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: center;
}
.recent {
  border-top: 1px solid var(--border);
  padding: 10px 14px 12px;
}
.recent-hd {
  display: flex;
  justify-content: space-between;
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  margin-bottom: 2px;
}
.faint {
  color: var(--subtle-foreground);
}
</style>
