<script setup lang="ts">
// Daily routine as vertical "day pills": first→last active hour, opacity = density, coral late-night caps,
// dashed average start/end.
import { computed } from "vue";
import Chart from "../Chart.vue";
import type { DayRhythm } from "../../lib/insights";
import type { Period } from "../../lib/time";
import { dur, parseYmd } from "../../lib/time";
import {
  WEEK_SHORT, alpha, dateTitle, hhmm, hourRange, tip, tipRow, tipSub, tipTitle, todayYmd, tokens, weekdayIndex,
  type ChartEvent,
} from "../../lib/charts";

const props = withDefaults(
  defineProps<{
    days: DayRhythm[];
    period?: Period;
    height?: number;
    emptyText?: string;
  }>(),
  { period: "month", height: 150, emptyText: "这段时间没有记录" },
);
const emit = defineEmits<{ pick: [date: string] }>();

const empty = computed(() => !props.days.some((d) => d.firstHour != null));

const option = computed(() => {
  const t = tokens();
  const days = props.days;
  const tdy = todayYmd();
  const labels = days.map((d) => (props.period === "week" ? WEEK_SHORT[weekdayIndex(parseYmd(d.date))] : String(parseYmd(d.date).getDate())));
  const nowI = days.findIndex((d) => d.date === tdy);
  const active = days.filter((d) => d.firstHour != null && d.lastHour != null);
  const avgFirst = active.length ? active.reduce((s, d) => s + d.firstHour!, 0) / active.length : 0;
  const avgLast = active.length ? active.reduce((s, d) => s + d.lastHour!, 0) / active.length + 1 : 0;
  const data = days.map((d, i) => [i, d.firstHour ?? NaN, (d.lastHour ?? NaN) + 1, d.activeHours, d.seconds, d.lateNightSeconds]);
  return {
    grid: { left: 4, right: active.length ? 44 : 8, top: 8, bottom: 2 },
    xAxis: {
      type: "category",
      data: labels,
      triggerEvent: true,
      axisLabel: {
        // week: today's weekday "一" in brand colour reads as a dash, so today is labelled 今
        formatter: (v: string, i: number) => (i === nowI ? `{now|${props.period === "week" ? "今" : v}}` : v),
        rich: { now: { color: t.primary, fontWeight: 600, fontSize: 11 } },
      },
    },
    yAxis: {
      type: "value",
      min: 0,
      max: 24,
      interval: 6,
      inverse: true,
      axisLabel: { formatter: (v: number) => (v === 24 ? "" : `${v}时`) },
    },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (ps: any) => {
        const d = days[(Array.isArray(ps) ? ps[0] : ps)?.dataIndex ?? -1];
        if (!d) return "";
        if (d.firstHour == null || d.lastHour == null) return tip(tipTitle(dateTitle(d.date)), tipSub("无记录"));
        return tip(
          tipTitle(dateTitle(d.date)),
          tipRow(null, "作息", hourRange(d.firstHour, d.lastHour + 1)),
          tipRow(null, "活跃", `${d.activeHours} 小时`),
          tipRow(null, "使用", dur(d.seconds)),
          d.lateNightSeconds > 0 && tipRow(t.coral, "深夜", dur(d.lateNightSeconds), { valueColor: t.coral }),
        );
      },
    },
    series: [
      {
        id: "rhythm",
        type: "custom",
        encode: { x: 0, y: [1, 2] },
        data,
        renderItem: (_params: any, api: any) => {
          const f = api.value(1) as number;
          const l = api.value(2) as number;
          if (!Number.isFinite(f) || !Number.isFinite(l)) return null;
          const i = api.value(0) as number;
          const [x, y0] = api.coord([i, f]);
          const [, y1] = api.coord([i, l]);
          const bw = Math.max(4, Math.min(12, (api.size([1, 0]) as number[])[0] * 0.46));
          const span = Math.max(1, l - f);
          const density = Math.min(1, (api.value(3) as number) / span);
          const children: any[] = [
            {
              type: "rect",
              shape: { x: x - bw / 2, y: y0, width: bw, height: Math.max(2, y1 - y0), r: bw / 2 },
              style: { fill: t.primary, opacity: 0.28 + 0.62 * density },
            },
          ];
          if ((api.value(5) as number) > 0 && f < 5) {
            const [, ly1] = api.coord([i, Math.min(l, 5)]);
            children.push({
              type: "rect",
              shape: { x: x - bw / 2, y: y0, width: bw, height: Math.max(2, ly1 - y0), r: [bw / 2, bw / 2, 1, 1] },
              style: { fill: t.coral, opacity: 0.9 },
            });
          }
          return { type: "group", children };
        },
        markArea: { silent: true, itemStyle: { color: alpha(t.coral, 0.06) }, data: [[{ yAxis: 0 }, { yAxis: 5 }]] },
        markLine: active.length
          ? {
              silent: true,
              symbol: "none",
              lineStyle: { color: t.primary, type: [4, 3], width: 1, opacity: 0.55 },
              label: { position: "end", distance: 4, fontSize: 10, color: t.muted },
              data: [
                { yAxis: avgFirst, label: { formatter: `均 ${hhmm(avgFirst)}` } },
                { yAxis: avgLast, label: { formatter: `均 ${hhmm(avgLast)}` } },
              ],
            }
          : undefined,
      },
    ],
  };
});

function onClick(e: ChartEvent) {
  let i = -1;
  if (e.componentType === "series") i = e.dataIndex;
  else if (e.componentType === "xAxis") i = typeof e.dataIndex === "number" && e.dataIndex >= 0 ? e.dataIndex : -1;
  const d = props.days[i];
  if (d) emit("pick", d.date);
}
</script>

<template>
  <Chart :option="option" :height="height" :empty="empty" :empty-text="emptyText" @click="onClick" />
</template>
