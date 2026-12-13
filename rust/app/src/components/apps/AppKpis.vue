<script setup lang="ts">
// 应用页 KPI row: 6 × Stat (04-pages §2.3).
import { computed } from "vue";
import type { Summary } from "../../lib/api";
import type { DayRhythm, NewApp } from "../../lib/insights";
import { displayName } from "../../lib/actions";
import { change, parseYmd, type Period } from "../../lib/time";
import { durShort } from "../../lib/charts";
import { Avatar, Stat } from "../ui";
import { Sparkline } from "../charts";
import { pad2 } from "./useWindowWidth";

const props = defineProps<{
  period: Period;
  loading: boolean;
  summary: Summary | null;
  rhythm: DayRhythm[];
  /** 24 hourly totals (day period) — used for sparkline + 高峰时段. */
  hourTotals: number[];
  newApps: NewApp[];
  daysElapsed: number;
  /** Range includes today (a partial period is not compared as −100%). */
  live?: boolean;
  prevLabel?: string;
  /** Delta chip suffix ("较上期", "较昨天同时", "较上期同期"). */
  deltaLabel?: string;
}>();
const emit = defineEmits<{ drillDay: [date: string]; newApps: [] }>();

const total = computed(() => props.summary?.totalSeconds ?? 0);
const isDay = computed(() => props.period === "day");
/** Live period with nothing recorded yet: "−100% 较上期" would be noise, show the previous total instead. */
const liveEmpty = computed(() => !!props.live && total.value === 0);
const prevHint = computed(() =>
  liveEmpty.value && props.summary?.prevTotalSeconds
    ? `${props.prevLabel ?? "上期"} ${durShort(props.summary.prevTotalSeconds)}`
    : liveEmpty.value
      ? "还没有记录"
      : undefined,
);
const prevAppsHint = computed(() =>
  liveEmpty.value && props.summary?.prevAppCount ? `${props.prevLabel ?? "上期"} ${props.summary.prevAppCount} 个` : prevHint.value,
);

function downsample(values: number[], max: number): number[] {
  if (values.length <= max) return values;
  const size = Math.ceil(values.length / max);
  const out: number[] = [];
  for (let i = 0; i < values.length; i += size) out.push(values.slice(i, i + size).reduce((s, v) => s + v, 0));
  return out;
}
const totalSpark = computed(() =>
  isDay.value ? props.hourTotals : downsample(props.rhythm.map((d) => d.seconds), props.period === "year" ? 53 : 31),
);

const activeHours = computed(() => props.rhythm[0]?.activeHours ?? 0);
const avg = computed(() => total.value / Math.max(1, props.daysElapsed));

const maxDay = computed(() => {
  let best: DayRhythm | null = null;
  for (const d of props.rhythm) if (d.seconds > 0 && (!best || d.seconds > best.seconds)) best = d;
  return best;
});
const maxDayHint = computed(() => {
  if (!maxDay.value) return "暂无记录";
  const d = parseYmd(maxDay.value.date);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
});
const peakHour = computed(() => {
  const h = props.hourTotals;
  if (h.length !== 24 || !h.some((v) => v > 0)) return -1;
  let best = 0;
  h.forEach((v, i) => v > h[best] && (best = i));
  return best;
});

const late = computed(() => props.rhythm.reduce((s, d) => s + d.lateNightSeconds, 0));
const lateDays = computed(() => props.rhythm.filter((d) => d.lateNightSeconds > 0).length);
const newTop = computed(() => props.newApps.slice().sort((a, b) => b.seconds - a.seconds).slice(0, 3));
</script>

<template>
  <div class="kpis">
    <Stat
      class="k"
      label="总时长"
      icon="clock"
      size="sm"
      :loading="loading"
      :value="durShort(total)"
      :delta="summary && !liveEmpty ? change(summary.totalSeconds, summary.prevTotalSeconds) : undefined"
      :delta-label="deltaLabel ?? '较上期'"
      :hint="prevHint"
    >
      <template v-if="totalSpark.some((v) => v > 0)" #spark><Sparkline :values="totalSpark" :height="30" /></template>
    </Stat>

    <Stat
      v-if="isDay"
      class="k"
      label="活跃时长"
      icon="activity"
      size="sm"
      :loading="loading"
      :value="activeHours"
      unit="小时"
      hint="有使用记录的小时数"
    />
    <Stat v-else class="k" label="日均" icon="calendar" size="sm" :loading="loading" :value="durShort(avg)" :hint="`按 ${daysElapsed} 天计算`" />

    <Stat
      class="k"
      label="应用数"
      icon="app"
      size="sm"
      :loading="loading"
      :value="summary?.appCount ?? 0"
      unit="个"
      :delta="summary && !liveEmpty ? change(summary.appCount, summary.prevAppCount) : undefined"
      :delta-label="deltaLabel ?? '较上期'"
      :hint="prevAppsHint"
    />

    <Stat
      v-if="isDay"
      class="k"
      label="高峰时段"
      icon="zap"
      size="sm"
      :loading="loading"
      :value="peakHour >= 0 ? `${pad2(peakHour)}:00` : '—'"
      :hint="peakHour >= 0 ? `该小时 ${durShort(hourTotals[peakHour])}` : '暂无记录'"
    />
    <Stat
      v-else
      class="k"
      label="最长单日"
      icon="trend"
      size="sm"
      :loading="loading"
      :interactive="!!maxDay"
      :value="maxDay ? durShort(maxDay.seconds) : '—'"
      :hint="maxDay ? `${maxDayHint} · 点击查看` : maxDayHint"
      :title="maxDay ? '查看这一天' : undefined"
      @click="maxDay && emit('drillDay', maxDay.date)"
    />

    <Stat
      class="k"
      label="新应用"
      icon="plus"
      size="sm"
      :loading="loading"
      :interactive="newApps.length > 0"
      :value="newApps.length"
      unit="个"
      :title="newApps.length ? '筛选新应用' : undefined"
      @click="newApps.length && emit('newApps')"
    >
      <template #footer>
        <div class="r3x">
          <template v-if="newTop.length">
            <span class="stack">
              <Avatar v-for="n in newTop" :key="n.app.id" :file="n.app.iconFile" :name="displayName(n.app)" :size="14" />
            </span>
            <span class="muted truncate">{{ newTop.map((n) => displayName(n.app)).join("、") }}</span>
          </template>
          <span v-else class="muted">本期没有首次出现的应用</span>
        </div>
      </template>
    </Stat>

    <Stat
      class="k"
      :class="{ coral: late > 0 }"
      label="深夜"
      icon="moon"
      size="sm"
      :loading="loading"
      :value="late > 0 ? durShort(late) : '无'"
      :hint="late > 0 && !isDay ? `${lateDays} 天 · 00:00–05:00` : '00:00–05:00'"
    />
  </div>
</template>

<style scoped>
.kpis {
  display: contents;
}
.kpis > .k {
  min-height: 64px;
  padding: 9px 12px;
  grid-column: span 2;
}
@media (max-width: 959px) {
  .kpis > .k {
    grid-column: span 4;
  }
}
@media (max-width: 899px) {
  .kpis > .k {
    grid-column: span 6;
  }
}
.kpis > .k :deep(.spark) {
  width: 64px;
}
.coral :deep(.val) {
  color: var(--coral-text);
}
.r3x {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  height: 16px;
  font-size: var(--fs-xs);
  min-width: 0;
}
.stack {
  display: inline-flex;
  flex: none;
}
.stack > :deep(*) {
  box-shadow: 0 0 0 1.5px var(--card);
}
.stack > :deep(* + *) {
  margin-left: -4px;
}
.muted {
  color: var(--muted-foreground);
}
</style>
