<script setup lang="ts">
// Dev gallery: every chart with hardcoded sample data (route '#/_gallery'). Not linked from the UI.
import { computed, ref } from "vue";
import Chart from "../Chart.vue";
import {
  Sparkline, MiniBars, DivergingBars, ClockRing, Punchcard, YearCalendar, StackedTimeline, DayRhythm, FlowSankey,
  UsageTreemap, Sunburst, Histogram, HourProfile, CoverageGauge, Donut, SessionStrip,
} from "./index";
import type { App, AppUsage, Bucket, CategoryBucket } from "../../lib/api";
import type { CategoryAppLink, DayRhythm as DR, DurationBucket, FocusBlock, PunchCell, WebCoverage } from "../../lib/insights";
import {
  WEEK_SHORT, collapseOther, hierFromApps, hierFromLinks, palette, periodBarOption, tokens, type CatMeta, type DivergingRow,
  type DonutItem,
} from "../../lib/charts";
import { state } from "../../lib/store";
import { addDays, today, weekStart, ymd } from "../../lib/time";

// deterministic pseudo-random
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const cats = computed<CatMeta[]>(() => {
  const p = palette();
  return [
    { id: 1, name: "开发", color: p[0] },
    { id: 2, name: "办公", color: p[1] },
    { id: 3, name: "娱乐", color: p[2] },
    { id: 4, name: "沟通", color: p[3] },
    { id: 5, name: "设计", color: p[4] },
    { id: 0, name: "未分类", color: tokens().uncategorized },
  ];
});

const mkApp = (id: number, name: string, categoryId: number): App => ({
  id, name, alias: "", description: name, file: "", categoryId, iconFile: "", totalTime: 0,
});
const apps = [
  mkApp(1, "Visual Studio Code", 1), mkApp(2, "Windows Terminal", 1), mkApp(3, "Rider", 1),
  mkApp(4, "Word", 2), mkApp(5, "Excel", 2), mkApp(6, "Bilibili", 3), mkApp(7, "Steam", 3),
  mkApp(8, "微信", 4), mkApp(9, "飞书", 4), mkApp(10, "Figma", 5), mkApp(11, "记事本", 0),
];

const tdy = today();
const tdyStr = ymd(tdy);
const ws = weekStart(tdy);
const weekDays = Array.from({ length: 7 }, (_, i) => ymd(addDays(ws, i)));

// hourly profile with a work-day shape
const shape = (h: number) => (h < 1 ? 0.3 : h < 7 ? 0 : h < 9 ? 0.4 : h < 12 ? 0.95 : h < 14 ? 0.5 : h < 18 ? 0.9 : h < 20 ? 0.4 : 0.7);
const hourValues = Array.from({ length: 24 }, (_, h) => Math.round(shape(h) * 3600 * (0.6 + 0.4 * rnd())));
const todayHours = hourValues.map((v) => Math.round(v * (0.5 + rnd() * 0.5)));

const hourBuckets: CategoryBucket[] = Array.from({ length: 24 }, (_, h) => {
  const tot = hourValues[h];
  const a = Math.round(tot * 0.5), b = Math.round(tot * 0.25), c = Math.round(tot * 0.15);
  return { time: `${tdyStr} ${String(h).padStart(2, "0")}:00:00`, values: [[1, a], [2, b], [3, c], [4, tot - a - b - c]] as [number, number][] };
});
const weekBuckets: CategoryBucket[] = weekDays.map((d, i) => ({
  time: `${d} 00:00:00`,
  values: ([[1, 14000 + i * 1200], [2, 8000 - i * 500], [3, i >= 5 ? 9000 : 2000], [4, 3000], [5, 1500], [0, 800]] as [number, number][]),
}));
const dayBars: Bucket[] = weekDays.map((d, i) => ({ time: `${d} 00:00:00`, seconds: 18000 + i * 2400 - (i % 3) * 3000 }));
const barOpt = computed(() => periodBarOption({ buckets: dayBars, kind: "day", period: "week", avg: true, highlight: weekDays.indexOf(tdyStr) }));

const punch: PunchCell[] = [];
for (let w = 0; w < 7; w++)
  for (let h = 0; h < 24; h++) punch.push({ weekday: w, hour: h, seconds: Math.round(shape(h) * (w >= 5 ? 0.4 : 1) * 3000 * rnd()) });

const year = tdy.getFullYear();
const yearBuckets: Bucket[] = [];
for (let d = new Date(year, 0, 1); d.getFullYear() === year; d = addDays(d, 1)) {
  const wk = (d.getDay() + 6) % 7;
  yearBuckets.push({ time: `${ymd(d)} 00:00:00`, seconds: rnd() < 0.15 ? 0 : Math.round((wk >= 5 ? 9000 : 22000) * rnd()) });
}

const rhythm: DR[] = Array.from({ length: 30 }, (_, i) => {
  const d = ymd(addDays(tdy, i - 29));
  if (i % 9 === 4) return { date: d, firstHour: null, lastHour: null, activeHours: 0, seconds: 0, lateNightSeconds: 0 };
  const f = i % 6 === 0 ? 2 : 8 + (i % 3);
  const l = 18 + (i % 5);
  return { date: d, firstHour: f, lastHour: l, activeHours: Math.round((l - f) * (0.5 + rnd() * 0.5)), seconds: 20000 + i * 300, lateNightSeconds: f < 5 ? 3600 : 0 };
});

const links: CategoryAppLink[] = [
  { categoryId: 1, app: apps[0], seconds: 52000 }, { categoryId: 1, app: apps[1], seconds: 21000 }, { categoryId: 1, app: apps[2], seconds: 9000 },
  { categoryId: 2, app: apps[3], seconds: 18000 }, { categoryId: 2, app: apps[4], seconds: 12000 },
  { categoryId: 3, app: apps[5], seconds: 15000 }, { categoryId: 3, app: apps[6], seconds: 7000 },
  { categoryId: 4, app: apps[7], seconds: 11000 }, { categoryId: 4, app: apps[8], seconds: 6000 },
  { categoryId: 5, app: apps[9], seconds: 8000 }, { categoryId: 0, app: apps[10], seconds: 2000 },
];
const usage: AppUsage[] = links.map((l) => ({ app: l.app, seconds: l.seconds }));
const treeGroups = computed(() => hierFromApps(usage, cats.value, 8));
const sunGroups = computed(() => hierFromLinks(links, cats.value));

const diverging: DivergingRow[] = [
  { id: 1, name: "Visual Studio Code", iconFile: "", current: 52000, previous: 40000 },
  { id: 6, name: "Bilibili", iconFile: "", current: 4000, previous: 15000 },
  { id: 10, name: "Figma", iconFile: "", current: 8000, previous: 0 },
  { id: 7, name: "Steam", iconFile: "", current: 0, previous: 6000 },
  { id: 4, name: "Word", iconFile: "", current: 18000, previous: 16000 },
  { id: 8, name: "微信", iconFile: "", current: 9000, previous: 11500 },
];

const hist: DurationBucket[] = [
  { label: "<10s", minSec: 0, maxSec: 10, count: 420, seconds: 2100 },
  { label: "10-30s", minSec: 10, maxSec: 30, count: 310, seconds: 6200 },
  { label: "30s-1m", minSec: 30, maxSec: 60, count: 190, seconds: 8500 },
  { label: "1-3m", minSec: 60, maxSec: 180, count: 160, seconds: 17000 },
  { label: "3-10m", minSec: 180, maxSec: 600, count: 70, seconds: 25000 },
  { label: "10-30m", minSec: 600, maxSec: 1800, count: 22, seconds: 21000 },
  { label: ">=30m", minSec: 1800, maxSec: null, count: 6, seconds: 16000 },
];
const metric = ref<"count" | "seconds">("count");

const cov = (b: number, w: number): WebCoverage => ({ browserSeconds: b, webSeconds: w, browsers: [] });

const donutItems = computed<DonutItem[]>(() =>
  collapseOther(
    [
      { id: 1, name: "开发文档", value: 9000, color: palette()[0] },
      { id: 2, name: "视频", value: 6000, color: palette()[1] },
      { id: 3, name: "社交", value: 3000, color: palette()[2] },
      { id: 4, name: "新闻", value: 2000, color: palette()[3] },
      { id: 5, name: "购物", value: 900, color: palette()[4] },
      { id: 6, name: "搜索", value: 600, color: palette()[5] },
      { id: 7, name: "邮件", value: 300, color: palette()[6] },
    ],
    6,
  ),
);

const focus: FocusBlock[] = [
  { date: tdyStr, startHour: 9, endHour: 12, seconds: 9800, topApp: apps[0] },
  { date: tdyStr, startHour: 14, endHour: 15, seconds: 3000, topApp: apps[3] },
  { date: tdyStr, startHour: 15, endHour: 18, seconds: 9600, topApp: apps[9] },
  ...weekDays.slice(0, 5).flatMap((d, i) => [
    { date: d, startHour: 9 + (i % 2), endHour: 12, seconds: 9000, topApp: apps[i % 3] },
    { date: d, startHour: 14, endHour: 17 + (i % 3), seconds: 10000, topApp: apps[3 + (i % 4)] },
    ...(i === 2 ? [{ date: d, startHour: 1, endHour: 3, seconds: 5000, topApp: apps[6] }] : []),
  ]),
].filter((b, i, a) => a.findIndex((x) => x.date === b.date && x.startHour === b.startHour) === i);

const last = ref("—");
const log = (name: string, v: unknown) => (last.value = `${name}: ${JSON.stringify(v, (_k, x) => (x instanceof Event ? "[event]" : x))?.slice(0, 160)}`);
const hl = ref<number | null>(null);
const sparkVals = [3, 5, 4, 8, 6, 9, 12, 10, 14, 11, 15, 18];
</script>

<template>
  <div class="gal">
    <header class="gal-head">
      <h1>图表组件库</h1>
      <span class="muted">dark: {{ state.dark }} · 最近事件 {{ last }}</span>
    </header>

    <div class="g">
      <section class="c s3">
        <h2>Sparkline</h2>
        <div class="row"><Sparkline :values="sparkVals" :width="88" :height="30" /><Sparkline :values="sparkVals.slice().reverse()" color="var(--coral)" :width="70" :height="18" :area="false" /><Sparkline :values="[0, 0, 0]" :width="70" :height="18" /></div>
        <Sparkline :values="sparkVals" :height="36" />
      </section>

      <section class="c s3">
        <h2>Donut</h2>
        <div class="row">
          <Donut :items="donutItems" :highlight-id="hl" @pick="log('donut', $event)" />
          <Donut :items="donutItems" :size="120" center-sub="本周" @pick="log('donut', $event)" />
          <Donut :items="[]" />
        </div>
      </section>

      <section class="c s3">
        <h2>CoverageGauge</h2>
        <div class="row"><CoverageGauge :coverage="cov(36000, 31000)" style="flex: 1" /><CoverageGauge :coverage="cov(36000, 15000)" style="flex: 1" /></div>
        <div class="row"><CoverageGauge :coverage="cov(36000, 25000)" :height="100" style="flex: 1" /><CoverageGauge :coverage="cov(0, 0)" :height="100" style="flex: 1" /></div>
      </section>

      <section class="c s3">
        <h2>ClockRing</h2>
        <div class="row">
          <ClockRing :buckets="hourBuckets" :cats="cats" :date="tdyStr" :size="140" @pick="log('clock', $event)" />
          <ClockRing :values="hourValues" mode="avg" center="total" :size="110" @pick="log('clock', $event)" />
        </div>
        <ClockRing :values="[]" :size="80" />
      </section>

      <section class="c s6">
        <h2>StackedTimeline · 小时</h2>
        <StackedTimeline :buckets="hourBuckets" :cats="cats" kind="hour" :height="200" @pick="log('stack', $event)" @hover-cat="hl = $event" />
      </section>
      <section class="c s6">
        <h2>StackedTimeline · 周</h2>
        <StackedTimeline :buckets="weekBuckets" :cats="cats" kind="day" period="week" :height="200" :highlight-cat="hl" @pick="log('stack', $event)" />
      </section>

      <section class="c s6">
        <h2>Punchcard</h2>
        <Punchcard :cells="punch" @pick="log('punch', $event)" />
      </section>
      <section class="c s6">
        <h2>DivergingBars</h2>
        <DivergingBars :rows="diverging" @pick="log('div', $event)" @hover="hl = $event" @menu="log('menu', $event.id)" />
      </section>

      <section class="c s12">
        <h2>YearCalendar</h2>
        <YearCalendar :buckets="yearBuckets" :year="year" @pick="log('cal', $event)" />
      </section>

      <section class="c s6">
        <h2>DayRhythm · 月</h2>
        <DayRhythm :days="rhythm" :height="170" @pick="log('rhythm', $event)" />
      </section>
      <section class="c s6">
        <h2>DayRhythm · 周</h2>
        <DayRhythm :days="rhythm.slice(-7)" period="week" @pick="log('rhythm', $event)" />
      </section>

      <section class="c s6">
        <h2>FlowSankey</h2>
        <FlowSankey :links="links" :cats="cats" :highlight-cat="hl" @pick="log('sankey', $event)" @menu="log('menu', $event.id)" />
      </section>
      <section class="c s6">
        <h2>Sunburst</h2>
        <Sunburst :groups="sunGroups" :highlight-cat="hl" @pick="log('sun', $event)" @menu="log('menu', $event.id)" />
      </section>

      <section class="c s6">
        <h2>UsageTreemap</h2>
        <UsageTreemap :groups="treeGroups" :highlight-id="hl" @pick="log('tree', $event)" @hover="hl = $event" @menu="log('menu', $event.id)" />
      </section>
      <section class="c s6">
        <h2>
          Histogram
          <button class="mini" @click="metric = metric === 'count' ? 'seconds' : 'count'">{{ metric === "count" ? "按次数" : "按时长" }}</button>
        </h2>
        <Histogram :buckets="hist" :metric="metric" @pick="log('hist', $event)" />
      </section>

      <section class="c s4">
        <h2>HourProfile</h2>
        <HourProfile :values="hourValues" :overlay="todayHours" @pick="log('profile', $event)" />
      </section>
      <section class="c s4">
        <h2>MiniBars</h2>
        <MiniBars
          :values="[7200, 9000, 8100, 10800, 6000, 2400, 1800]"
          :labels="WEEK_SHORT"
          :highlight="(new Date().getDay() + 6) % 7"
          :titles="WEEK_SHORT.map((w) => '周' + w)"
          @pick="log('mini', $event)"
        />
        <MiniBars :values="todayHours" :labels="todayHours.map((_, i) => (i % 6 ? '' : String(i)))" :height="90" />
      </section>
      <section class="c s4">
        <h2>periodBarOption（Chart）</h2>
        <Chart :option="barOpt" :height="200" axis-click @axisclick="log('axis', $event)" />
      </section>

      <section class="c s6">
        <h2>SessionStrip · 今天</h2>
        <SessionStrip :blocks="focus.filter((b) => b.date === tdyStr)" :days="[tdyStr]" :cats="cats" @pick="log('strip', $event.startHour)" />
        <h2 style="margin-top: 10px">空状态</h2>
        <SessionStrip :blocks="[]" :days="[tdyStr]" />
      </section>
      <section class="c s6">
        <h2>SessionStrip · 本周</h2>
        <SessionStrip :blocks="focus" :days="weekDays" :cats="cats" @pick="log('strip', $event.date)" />
      </section>

      <section class="c s12">
        <h2>空状态</h2>
        <div class="empties">
          <Punchcard :cells="[]" :height="100" />
          <StackedTimeline :buckets="[]" :cats="cats" kind="day" :height="100" />
          <DayRhythm :days="[]" :height="100" />
          <Histogram :buckets="[]" :height="100" />
          <DivergingBars :rows="[]" :height="100" />
          <MiniBars :values="[0, 0, 0]" :height="100" />
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.gal {
  max-width: 1440px;
  margin: 0 auto;
  padding: 12px 20px 40px;
}
.gal-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  height: 36px;
}
h1 {
  font-size: 15px;
  font-weight: 600;
  margin: 0;
}
.muted {
  font-size: 11px;
  color: var(--muted-foreground);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.g {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 12px;
}
.c {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px 14px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.s3 { grid-column: span 3; }
.s4 { grid-column: span 4; }
.s6 { grid-column: span 6; }
.s12 { grid-column: span 12; }
h2 {
  font-size: 12.5px;
  font-weight: 600;
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.mini {
  font: inherit;
  font-size: 11px;
  font-weight: 400;
  height: 20px;
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--card);
  color: var(--foreground);
  cursor: pointer;
}
.empties {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
}
.empties > * {
  border: 1px dashed var(--border);
  border-radius: 6px;
}
</style>
