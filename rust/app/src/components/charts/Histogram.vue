<script setup lang="ts">
// Visit-duration histogram: touching bars on a "depth of reading" colour ramp.
import { computed } from "vue";
import Chart from "../Chart.vue";
import type { DurationBucket } from "../../lib/insights";
import {
  bucketLabelZh, compactNum, durAxis, durShort, mixColor, pct, tip, tipRow, tipTitle, tokens, type ChartEvent,
} from "../../lib/charts";
import { dur } from "../../lib/time";

const props = withDefaults(
  defineProps<{
    buckets: DurationBucket[];
    metric?: "count" | "seconds";
    height?: number;
    emptyText?: string;
  }>(),
  { metric: "count", height: 170, emptyText: "没有访问记录" },
);
const emit = defineEmits<{ pick: [index: number] }>();

const empty = computed(() => !props.buckets.some((b) => b.count > 0 || b.seconds > 0));

const option = computed(() => {
  const t = tokens();
  const bs = props.buckets;
  const isCount = props.metric === "count";
  const vals = bs.map((b) => (isCount ? b.count : b.seconds));
  const max = Math.max(0, ...vals);
  const mode = vals.indexOf(max);
  const n = Math.max(1, bs.length - 1);
  const colors = bs.map((_, i) => mixColor(t.primary, t.card, 0.35 + (0.65 * i) / n));
  const totalCount = bs.reduce((s, b) => s + b.count, 0);
  const totalSec = bs.reduce((s, b) => s + b.seconds, 0);
  const fmt = isCount ? compactNum : durShort;
  return {
    grid: { left: 4, right: 4, top: 16, bottom: 2 },
    xAxis: { type: "category", data: bs.map(bucketLabelZh), axisLabel: { interval: 0 } },
    yAxis: isCount ? { type: "value", minInterval: 1, axisLabel: { formatter: compactNum } } : durAxis(max),
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (ps: any) => {
        const i = (Array.isArray(ps) ? ps[0] : ps)?.dataIndex ?? -1;
        const b = bs[i];
        if (!b) return "";
        return tip(
          tipTitle(bucketLabelZh(b)),
          tipRow(colors[i], "访问", `${b.count} 次 · ${pct(b.count, totalCount)}%`),
          tipRow(null, "总时长", `${dur(b.seconds)} · ${pct(b.seconds, totalSec)}%`),
        );
      },
    },
    series: [
      {
        id: "hist",
        type: "bar",
        barCategoryGap: "6%",
        barMaxWidth: 80,
        itemStyle: { borderRadius: [2, 2, 0, 0] },
        label: { show: true, position: "top", fontSize: 10, color: t.subtle, formatter: (p: any) => (p.value > 0 ? fmt(p.value) : "") },
        data: vals.map((v, i) => ({
          value: v,
          itemStyle: { color: colors[i] },
          ...(i === mode && max > 0 ? { label: { color: t.primary, fontWeight: 600 } } : {}),
        })),
      },
    ],
  };
});

function onClick(e: ChartEvent) {
  if (e.dataIndex >= 0) emit("pick", e.dataIndex);
}
</script>

<template>
  <Chart :option="option" :height="height" :empty="empty" :empty-text="emptyText" @click="onClick" />
</template>
