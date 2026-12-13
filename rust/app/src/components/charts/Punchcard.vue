<script setup lang="ts">
// Weekday × hour punchcard bubbles over a dot lattice, with the late-night stripe.
import { computed } from "vue";
import Chart from "../Chart.vue";
import type { PunchCell } from "../../lib/insights";
import {
  WEEKDAYS, WEEK_SHORT, hourRange, lateBand, pct, resolveColor, tip, tipRow, tipSub, tipTitle, tokens, type ChartEvent,
} from "../../lib/charts";
import { dur } from "../../lib/time";

const props = withDefaults(
  defineProps<{
    cells: PunchCell[];
    color?: string;
    height?: number;
    emptyText?: string;
  }>(),
  { height: 176, emptyText: "这段时间没有记录" },
);
const emit = defineEmits<{ pick: [cell: PunchCell] }>();

const grid = computed(() => {
  const g: number[][] = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const c of props.cells) if (c.weekday >= 0 && c.weekday < 7 && c.hour >= 0 && c.hour < 24) g[c.weekday][c.hour] += c.seconds;
  return g;
});
const total = computed(() => grid.value.flat().reduce((s, v) => s + v, 0));
const empty = computed(() => !(total.value > 0));

const option = computed(() => {
  const t = tokens();
  const color = props.color ? (props.color.startsWith("var(") ? resolveColor(props.color) : props.color) : t.primary;
  const g = grid.value;
  let max = 0;
  let peak: [number, number] = [0, 0];
  g.forEach((row, w) => row.forEach((v, h) => v > max && ((max = v), (peak = [h, w]))));
  max = max || 1;
  const maxD = Math.max(8, Math.min(18, (props.height - 24) / 7 - 3));
  const lattice: number[][] = [];
  const bubbles: any[] = [];
  g.forEach((row, w) =>
    row.forEach((v, h) => {
      lattice.push([h, w]);
      if (v > 0) {
        const isPeak = h === peak[0] && w === peak[1];
        bubbles.push({
          value: [h, w, v],
          itemStyle: {
            opacity: 0.35 + 0.65 * Math.sqrt(v / max),
            ...(isPeak ? { borderColor: t.fg, borderWidth: 1.5 } : {}),
          },
        });
      }
    }),
  );
  return {
    grid: { left: 4, right: 6, top: 6, bottom: 2 },
    xAxis: {
      type: "category",
      data: Array.from({ length: 24 }, (_, i) => i),
      axisLine: { show: false },
      splitLine: { show: false },
      axisLabel: { interval: 0, formatter: (v: string) => (["0", "6", "12", "18"].includes(String(v)) ? String(v) : "") },
      splitArea: {
        show: true,
        interval: 0,
        areaStyle: { color: Array.from({ length: 24 }, (_, h) => (h < 5 ? lateBand() : "transparent")) },
      },
    },
    yAxis: {
      type: "category",
      data: WEEK_SHORT,
      inverse: true,
      axisLine: { show: false },
      splitLine: { show: false },
    },
    tooltip: {
      trigger: "item",
      formatter: (p: any) => {
        if (p.seriesIndex !== 1) return "";
        const [h, w, v] = p.value as number[];
        return tip(
          tipTitle(`${WEEKDAYS[w]} · ${hourRange(h)}`),
          tipRow(color, "时长", dur(v)),
          tipSub(`占本期 ${pct(v, total.value)}%`),
          h === peak[0] && w === peak[1] && tipSub("一周中最活跃的时段"),
        );
      },
    },
    series: [
      { id: "lattice", type: "scatter", silent: true, symbolSize: 2, itemStyle: { color: t.grid }, data: lattice, tooltip: { show: false }, z: 1 },
      {
        id: "bubbles",
        type: "scatter",
        symbol: "circle",
        symbolSize: (v: number[]) => 3 + Math.sqrt(v[2] / max) * (maxD - 3),
        itemStyle: { color },
        emphasis: { scale: 1.15, itemStyle: { opacity: 1 } },
        data: bubbles,
        z: 2,
      },
    ],
  };
});

function onClick(e: ChartEvent) {
  if (e.seriesIndex !== 1) return;
  const v = (e.value ?? (e.data as any)?.value) as number[];
  if (Array.isArray(v)) emit("pick", { weekday: v[1], hour: v[0], seconds: v[2] });
}
</script>

<template>
  <Chart :option="option" :height="height" :empty="empty" :empty-text="emptyText" @click="onClick" />
</template>
