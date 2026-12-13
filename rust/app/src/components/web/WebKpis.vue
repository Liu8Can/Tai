<script setup lang="ts">
// 5 KPI tiles: 浏览时长 · 网站 · 网页 · 访问次数 · 平均每次.
import { computed } from "vue";
import type { WebSummary } from "../../lib/api";
import type { DurationBucket, WebHour } from "../../lib/insights";
import { change, dur } from "../../lib/time";
import { Stat } from "../ui";
import { Sparkline } from "../charts";
import { bucketLabelZh } from "../../lib/charts";

const props = defineProps<{
  summary: WebSummary | null;
  hours: WebHour[];
  hist: DurationBucket[];
  /** StackedTimeline bucket sums. */
  spark: number[];
  loading?: boolean;
  /** "较上期" / "较上期同期" (live period compared with the same elapsed part of the previous one). */
  deltaLabel?: string;
}>();

const s = computed(() => props.summary);
const visits = computed(() => props.hours.reduce((a, h) => a + h.visits, 0));
const visitSeries = computed(() => props.hours.map((h) => h.visits));
const avg = computed(() => (visits.value > 0 ? (s.value?.totalSeconds ?? 0) / visits.value : 0));
const mode = computed(() => {
  let best: DurationBucket | null = null;
  for (const b of props.hist) if (b.count > 0 && (!best || b.count > best.count)) best = b;
  return best;
});
</script>

<template>
  <div class="kpis">
    <Stat
      label="浏览时长"
      icon="clock"
      :value="dur(s?.totalSeconds ?? 0)"
      :delta="s ? change(s.totalSeconds, s.prevTotalSeconds) : undefined"
      :delta-label="deltaLabel"
      :loading="loading"
    >
      <template #spark><Sparkline :values="spark" :height="30" /></template>
    </Stat>
    <Stat
      label="网站"
      icon="globe"
      :value="s?.sites ?? 0"
      unit="个"
      :delta="s ? change(s.sites, s.prevSites) : undefined"
      :delta-label="deltaLabel"
      :loading="loading"
    />
    <Stat
      label="网页"
      icon="file"
      :value="s?.pages ?? 0"
      unit="页"
      :delta="s ? change(s.pages, s.prevPages) : undefined"
      :delta-label="deltaLabel"
      :loading="loading"
    />
    <Stat label="访问次数" icon="activity" :value="visits" unit="次" hint="打开网页的次数" :loading="loading">
      <template #spark><Sparkline :values="visitSeries" :height="30" color="var(--chart-2)" /></template>
    </Stat>
    <Stat
      label="平均每次"
      icon="timer"
      :value="visits ? dur(avg) : '—'"
      :hint="mode ? `多为 ${bucketLabelZh(mode)}` : '暂无访问'"
      :loading="loading"
    />
  </div>
</template>

<style scoped>
/* One dense row of 5 down to 900px (two rows of 2+3 wasted ~120px of height at 1080). */
.kpis {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--grid-gap);
}
@media (max-width: 1279px) {
  .kpis :deep(.ui-stat .spark) {
    width: 56px;
  }
}
@media (max-width: 899px) {
  .kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .kpis > :nth-child(n) {
    grid-column: span 1;
  }
}
</style>
