<script setup lang="ts">
// 星期分布: average seconds per active day for each weekday, from the year-calendar buckets up to today.
import { computed } from "vue";
import type { Bucket } from "../../lib/api";
import { dur, today, ymd } from "../../lib/time";
import { MiniBars } from "../charts";

const props = withDefaults(defineProps<{ buckets: Bucket[]; height?: number; color?: string }>(), { height: 128 });
defineEmits<{ pick: [weekday: number] }>();

const NAMES = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const LABELS = ["一", "二", "三", "四", "五", "六", "日"];

const stats = computed(() => {
  const t = ymd(today());
  const sec = Array(7).fill(0) as number[];
  const days = Array(7).fill(0) as number[];
  for (const b of props.buckets) {
    const d = b.time.slice(0, 10);
    if (d > t || b.seconds <= 0) continue;
    const [y, m, dd] = d.split("-").map(Number);
    const w = (new Date(y, m - 1, dd).getDay() + 6) % 7;
    sec[w] += b.seconds;
    days[w]++;
  }
  const avg = sec.map((s, i) => (days[i] ? s / days[i] : 0));
  return { avg, days, sec };
});
const todayIdx = (today().getDay() + 6) % 7;
const favourite = computed(() => {
  const a = stats.value.avg;
  let best = -1;
  a.forEach((v, i) => {
    if (v > 0 && (best < 0 || v > a[best])) best = i;
  });
  return best;
});
const titles = computed(() =>
  stats.value.avg.map((v, i) =>
    stats.value.days[i]
      ? `${NAMES[i]}\n平均 ${dur(v)} · 活跃 ${stats.value.days[i]} 天\n合计 ${dur(stats.value.sec[i])}`
      : `${NAMES[i]}\n没有记录`,
  ),
);
const empty = computed(() => stats.value.avg.every((v) => v === 0));
defineExpose({ favourite });
</script>

<template>
  <div class="wd">
    <MiniBars
      :values="stats.avg"
      :labels="LABELS"
      :height="height"
      :highlight="todayIdx"
      :color="color"
      :titles="titles"
      empty-text="这一年没有记录"
      @pick="(i: number) => $emit('pick', i)"
    />
    <div v-if="!empty && favourite >= 0" class="fav">
      最常在 <b>{{ NAMES[favourite] }}</b> 使用 · 平均 {{ dur(stats.avg[favourite], true) }}
    </div>
  </div>
</template>

<style scoped>
.wd {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.fav {
  font-size: 11px;
  color: var(--muted-foreground);
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fav b {
  color: var(--foreground);
  font-weight: 500;
}
</style>
