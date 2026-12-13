<script setup lang="ts">
// 2×2 KPI tiles + the 24h ClockRing, sharing one card.
import { computed } from "vue";
import type { FocusBlock, DayRhythm } from "../../lib/insights";
import { dur } from "../../lib/time";
import { Stat, Skeleton } from "../ui";
import { ClockRing, Sparkline } from "../charts";
import { hh2, sumBy, trendOf, type Mode, type OverviewRanges, type PeriodWords } from "./util";

const props = defineProps<{
  mode: Mode;
  words: PeriodWords;
  ranges: OverviewRanges;
  appCount: number;
  prevAppCount: number;
  /** Focus blocks of the trend window (range blocks are a subset). */
  focusTrend: FocusBlock[];
  /** dailyRhythm of the trend window. */
  rhythm: DayRhythm[];
  /** 24 values: today's hourly seconds (day) or average hour profile (week). */
  ring: number[];
  ringSize: number;
  loading?: boolean;
}>();
const emit = defineEmits<{ pickHour: [hour: number, ev?: MouseEvent] }>();

const inRange = (date: string) => date >= props.ranges.start && date <= props.ranges.end;

const focus = computed(() => props.focusTrend.filter((b) => inRange(b.date)));
const focusSec = computed(() => sumBy(focus.value, (b) => b.seconds));
const focusLongest = computed(() => focus.value.reduce((m, b) => Math.max(m, b.seconds), 0));
const focusSpark = computed(() => trendOf(props.ranges, props.focusTrend, (xs) => sumBy(xs, (b) => b.seconds)));

const rangeRhythm = computed(() => props.rhythm.filter((r) => inRange(r.date)));
const activeDays = computed(() => rangeRhythm.value.filter((r) => r.firstHour !== null && r.lastHour !== null));
const span = computed(() => {
  const ds = activeDays.value;
  if (!ds.length) return null;
  const avg = (f: (r: DayRhythm) => number) => Math.round(sumBy(ds, f) / ds.length);
  const first = avg((r) => r.firstHour!);
  const last = avg((r) => r.lastHour!);
  return { first, last: Math.max(first, last) + 1 };
});
const activeHours = computed(() => {
  const ds = activeDays.value;
  if (!ds.length) return 0;
  const t = sumBy(ds, (r) => r.activeHours);
  return props.mode === "day" ? t : Math.round((t / ds.length) * 10) / 10;
});
const activeSpark = computed(() =>
  trendOf(props.ranges, props.rhythm, (xs) => {
    const act = xs.filter((r) => r.activeHours > 0);
    return props.mode === "day" ? sumBy(xs, (r) => r.activeHours) : act.length ? sumBy(act, (r) => r.activeHours) / act.length : 0;
  }),
);
const lateSec = computed(() => sumBy(rangeRhythm.value, (r) => r.lateNightSeconds));
const lateSpark = computed(() => trendOf(props.ranges, props.rhythm, (xs) => sumBy(xs, (r) => r.lateNightSeconds)));
const appDelta = computed(() => (props.prevAppCount > 0 ? Math.round(((props.appCount - props.prevAppCount) / props.prevAppCount) * 100) : props.appCount ? null : 0));
const ringEmpty = computed(() => !props.ring.some((v) => v > 0));
</script>

<template>
  <section class="kg">
    <div class="tiles">
      <Stat
        class="tile"
        variant="plain"
        size="sm"
        icon="app"
        label="应用数"
        :value="appCount"
        unit="个"
        :delta="appDelta"
        :delta-label="`比${words.prev}`"
        :loading="loading"
      />
      <Stat
        class="tile"
        variant="plain"
        size="sm"
        icon="target"
        label="专注时长"
        :value="focusSec ? dur(focusSec, true) : '—'"
        :hint="focus.length ? (focus.length > 1 ? `${focus.length} 段 · 最长 ${dur(focusLongest, true)}` : '1 段连续专注') : '暂无专注时段'"
        :loading="loading"
      >
        <template #spark><Sparkline :values="focusSpark" :height="30" /></template>
      </Stat>
      <Stat
        class="tile"
        variant="plain"
        size="sm"
        icon="sun"
        :label="mode === 'day' ? '活跃时段' : '平均活跃时段'"
        :value="span ? `${hh2(span.first)}–${hh2(span.last)}` : '—'"
        :hint="span ? (mode === 'day' ? `活跃 ${activeHours} 小时` : `日均活跃 ${activeHours} 小时`) : '还没有记录'"
        :loading="loading"
      >
        <template #spark><Sparkline :values="activeSpark" :height="30" /></template>
      </Stat>
      <Stat
        class="tile"
        :class="{ late: lateSec > 0 }"
        variant="plain"
        size="sm"
        icon="moon"
        label="深夜使用"
        :value="lateSec ? dur(lateSec, true) : '0'"
        hint="00:00–05:00"
        :loading="loading"
      >
        <template #spark>
          <Sparkline :values="lateSpark" :height="30" :color="lateSec > 0 ? 'var(--coral)' : 'var(--subtle-foreground)'" />
        </template>
      </Stat>
    </div>
    <div class="ring-col" :style="{ '--ring': ringSize + 'px' }">
      <Skeleton v-if="loading" circle :height="ringSize" />
      <ClockRing
        v-else
        :values="ring"
        :mode="mode === 'day' ? 'day' : 'avg'"
        :date="mode === 'day' ? ranges.today : undefined"
        :size="ringSize"
        :empty-text="`${words.noun}还没有记录`"
        @pick="(h: number) => emit('pickHour', h)"
      />
      <div class="ring-cap faint">{{ ringEmpty ? "" : mode === "day" ? "24 小时活动 · 点击查看" : "本周日均 24 小时分布" }}</div>
    </div>
  </section>
</template>

<style scoped>
.kg {
  display: flex;
  align-items: stretch;
  min-width: 0;
  height: 100%;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  background: var(--card);
  overflow: hidden;
}
.tiles {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: repeat(2, minmax(64px, 1fr));
}
.tile {
  padding: 10px 12px;
  border-right: 1px solid var(--border-soft);
  border-bottom: 1px solid var(--border-soft);
}
.tile:nth-child(2n) {
  border-right: 1px solid var(--border-soft);
}
.tile:nth-child(n + 3) {
  border-bottom: 0;
}
.tile.late :deep(.ic) {
  color: var(--coral-text);
}
/* not ".ring": ClockRing's root is also .ring and inherits this scope id (padding would squash its canvas) */
.ring-col {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: calc(var(--ring) + 28px);
  padding: 8px 6px;
}
.ring-cap {
  font-size: 10.5px;
  min-height: 14px;
  white-space: nowrap;
}
@media (max-width: 899px) {
  .kg {
    flex-direction: column;
  }
  .ring-col {
    width: auto;
    border-top: 1px solid var(--border-soft);
  }
  .tile:nth-child(2n) {
    border-right: 0;
  }
}
</style>
