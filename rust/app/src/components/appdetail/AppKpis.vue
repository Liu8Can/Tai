<script setup lang="ts">
// Five KPI tiles: 今日 · 本期 · 累计 · 活跃天数 · 当前连续.
import { computed } from "vue";
import type { App } from "../../lib/api";
import type { AppStreak } from "../../lib/insights";
import { parseYmd, today } from "../../lib/time";
import { durShort as dur } from "../../lib/charts";
import { Stat } from "../ui";
import { Sparkline } from "../charts";

const props = defineProps<{
  app: App | null;
  streak: AppStreak | null;
  todayHours: number[];
  periodValues: number[];
  periodLabel: string;
  /** Previous period total for the delta (undefined = hide). */
  prevSum?: number;
  loading?: boolean;
  color?: string;
  /** Period range includes today (a still-empty live period shows the previous total, not −100%). */
  live?: boolean;
}>();

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const todaySum = computed(() => sum(props.todayHours));
const periodSum = computed(() => sum(props.periodValues));
const delta = computed(() => {
  if (props.prevSum === undefined) return undefined;
  const p = props.prevSum;
  if (p <= 0) return periodSum.value > 0 ? null : 0;
  if (props.live && periodSum.value === 0) return undefined;
  return Math.round(((periodSum.value - p) / p) * 100);
});
const periodHint = computed(() => {
  if (delta.value !== undefined) return "";
  if (props.live && periodSum.value === 0 && props.prevSum) return `上期同期 ${dur(props.prevSum)}`;
  return props.periodLabel;
});
const has = (xs: number[]) => xs.some((v) => v > 0);
const sinceDays = computed(() => {
  const f = props.streak?.firstSeen;
  if (!f) return 0;
  return Math.round((today().getTime() - parseYmd(f).getTime()) / 86400000) + 1;
});
const cur = computed(() => props.streak?.currentStreak ?? 0);
const activeRatio = computed(() => (sinceDays.value > 0 ? Math.round(((props.streak?.activeDays ?? 0) / sinceDays.value) * 100) : 0));
</script>

<template>
  <div class="ad-kpis">
    <Stat label="今日" icon="clock" :value="todaySum > 0 ? dur(todaySum) : '—'" :loading="loading" :hint="todaySum > 0 ? '' : '今天还没用过'">
      <template v-if="has(todayHours)" #spark><Sparkline :values="todayHours" :height="30" :color="color" /></template>
    </Stat>
    <Stat label="本期" icon="calendar" :value="periodSum > 0 ? dur(periodSum) : '—'" :loading="loading" :delta="delta" :delta-label="live ? '较上期同期' : '较上期'" :hint="periodHint">
      <template v-if="has(periodValues)" #spark><Sparkline :values="periodValues" :height="30" :color="color" /></template>
    </Stat>
    <Stat
      label="累计"
      icon="history"
      :value="dur(app?.totalTime ?? 0)"
      :loading="loading && !app"
      :hint="streak?.firstSeen ? `自 ${streak.firstSeen.slice(0, 10)}` : '—'"
    />
    <Stat
      label="活跃天数"
      icon="activity"
      :value="streak?.activeDays ?? 0"
      unit="天"
      :loading="loading && !streak"
      :hint="sinceDays ? `共 ${sinceDays} 天 · ${activeRatio}%` : '—'"
    />
    <Stat
      label="当前连续"
      icon="flame"
      :value="cur"
      unit="天"
      :class="{ hot: cur >= 3 }"
      :loading="loading && !streak"
      :hint="`最长 ${streak?.longestStreak ?? 0} 天`"
    />
  </div>
</template>

<style scoped>
.ad-kpis {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--grid-gap);
}
.ad-kpis :deep(.spark) {
  width: 72px;
}
.hot :deep(.kpi-num) {
  color: var(--primary-text);
}
.hot :deep(.ic) {
  color: var(--primary-text);
}
@media (max-width: 1000px) {
  .ad-kpis {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  .ad-kpis > :nth-child(-n + 2) {
    grid-column: span 3;
  }
  .ad-kpis > :nth-child(n + 3) {
    grid-column: span 2;
  }
}
</style>
