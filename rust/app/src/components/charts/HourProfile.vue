<script setup lang="ts">
// Average hour-of-day profile as a closed polar loop ("fingerprint"), optional today overlay.
import { computed } from "vue";
import Chart from "../Chart.vue";
import { alpha, durShort, hourRange, niceMax, resolveColor, tip, tipRow, tipTitle, tokens, type ChartEvent } from "../../lib/charts";

const props = withDefaults(
  defineProps<{
    values: number[];
    overlay?: number[];
    valuesLabel?: string;
    overlayLabel?: string;
    color?: string;
    height?: number;
    emptyText?: string;
  }>(),
  { valuesLabel: "本期日均", overlayLabel: "今天", height: 200, emptyText: "这段时间没有记录" },
);
const emit = defineEmits<{ pick: [hour: number] }>();

const norm = (a?: number[]) => Array.from({ length: 24 }, (_, h) => Math.max(0, a?.[h] ?? 0));
const vals = computed(() => norm(props.values));
const ov = computed(() => (props.overlay ? norm(props.overlay) : null));
const empty = computed(() => !vals.value.some((v) => v > 0) && !(ov.value?.some((v) => v > 0) ?? false));

const option = computed(() => {
  const t = tokens();
  const color = props.color ? (props.color.startsWith("var(") ? resolveColor(props.color) : props.color) : t.primary;
  const v = vals.value;
  const o = ov.value;
  const max = niceMax(Math.max(...v, ...(o ?? [0])));
  const loop = (a: number[]) => [...a.map((x, h) => [x, h]), [a[0], 24]];
  const peak = v.reduce((bi, x, i, a) => (x > a[bi] ? i : bi), 0);
  const series: any[] = [
    {
      id: "avg",
      name: props.valuesLabel,
      type: "line",
      coordinateSystem: "polar",
      smooth: 0.35,
      symbol: "none",
      lineStyle: { width: 1.5, color },
      itemStyle: { color },
      areaStyle: { color: alpha(color, 0.16) },
      data: loop(v),
      z: 2,
    },
  ];
  if (o)
    series.push({
      id: "overlay",
      name: props.overlayLabel,
      type: "line",
      coordinateSystem: "polar",
      smooth: 0.35,
      symbol: "none",
      lineStyle: { width: 1.25, color: t.fg, type: [3, 2], opacity: 0.7 },
      itemStyle: { color: t.fg },
      data: loop(o),
      z: 3,
    });
  if (v[peak] > 0)
    series.push({
      id: "peak",
      type: "scatter",
      coordinateSystem: "polar",
      symbolSize: 6,
      itemStyle: { color },
      label: { show: true, formatter: `${peak} 时`, position: "top", distance: 4, fontSize: 10, color: t.fg, backgroundColor: alpha(t.card, 0.9), padding: [1, 3], borderRadius: 3 },
      data: [[v[peak], peak]],
      tooltip: { show: false },
      z: 4,
    });
  return {
    polar: { radius: ["8%", "82%"], center: ["50%", "52%"] },
    angleAxis: {
      type: "value",
      min: 0,
      max: 24,
      interval: 6,
      startAngle: 90,
      clockwise: true,
      axisTick: { show: false },
      axisLabel: { formatter: (x: number) => (x === 24 ? "" : `${x}时`), fontSize: 10, color: t.subtle },
      axisLine: { show: true, lineStyle: { color: t.grid } },
      splitLine: { show: true, lineStyle: { color: t.grid, type: [3, 3] } },
    },
    radiusAxis: {
      type: "value",
      max,
      splitNumber: 3,
      axisLabel: { show: false },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: true, lineStyle: { color: t.grid, type: [3, 3] } },
    },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "line" },
      formatter: (ps: any) => {
        const arr = Array.isArray(ps) ? ps : [ps];
        const p = arr.find((x: any) => x.seriesId === "avg" || x.seriesId === "overlay") ?? arr[0];
        if (!p) return "";
        const h = (p.dataIndex ?? 0) % 24;
        return tip(
          tipTitle(hourRange(h)),
          tipRow(color, props.valuesLabel, durShort(v[h])),
          o && tipRow(t.fg, props.overlayLabel, durShort(o[h])),
        );
      },
    },
    series,
  };
});

function onClick(e: ChartEvent) {
  if (e.componentType !== "series" || e.dataIndex < 0) return;
  if (e.seriesIndex === 2 || (e.data && Array.isArray(e.data) && e.seriesType === "scatter")) {
    emit("pick", (e.data as number[])[1] % 24);
    return;
  }
  emit("pick", e.dataIndex % 24);
}
</script>

<template>
  <div class="hp" :style="{ height: height + 'px' }">
    <Chart :option="option" :height="height" :empty="empty" :empty-text="emptyText" @click="onClick" />
    <div v-if="overlay && !empty" class="lg">
      <span><i class="solid" :style="{ background: color ?? 'var(--primary)' }" />{{ valuesLabel }}</span>
      <span><i class="dash" />{{ overlayLabel }}</span>
    </div>
  </div>
</template>

<style scoped>
.hp {
  position: relative;
  width: 100%;
  min-width: 0;
}
.lg {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 10.5px;
  color: var(--muted-foreground);
  pointer-events: none;
}
.lg span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.lg i {
  width: 12px;
  display: inline-block;
}
.solid {
  height: 2px;
  border-radius: 1px;
}
.dash {
  height: 0;
  border-top: 1.5px dashed var(--foreground);
  opacity: 0.7;
}
</style>
