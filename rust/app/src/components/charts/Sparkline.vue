<script setup lang="ts">
// Tiny SVG trend line; the emphasised last point is "now". No ECharts, no events.
import { computed, useId } from "vue";

const props = withDefaults(
  defineProps<{
    values: number[];
    width?: number | string;
    height?: number;
    color?: string;
    area?: boolean;
    dot?: boolean;
    strokeWidth?: number;
  }>(),
  { width: "100%", height: 30, color: "var(--primary)", area: true, dot: true, strokeWidth: 1.5 },
);

const gid = "spk-" + useId();
const H = computed(() => Math.max(4, props.height));
const flat = computed(() => props.values.length === 0 || props.values.every((v) => !(v > 0)));

const pts = computed(() => {
  const v = props.values.map((x) => (Number.isFinite(x) ? Math.max(0, x) : 0));
  const max = Math.max(...v) || 1;
  const h = H.value;
  const y = (x: number) => 2 + (1 - x / max) * (h - 4);
  if (v.length === 1) return [[0, y(v[0])], [100, y(v[0])]];
  return v.map((x, i) => [(i / (v.length - 1)) * 100, y(x)]);
});
const line = computed(() => pts.value.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join(""));
const fill = computed(() => {
  const p = pts.value;
  if (!p.length) return "";
  return `${line.value}L${p[p.length - 1][0].toFixed(2)},${H.value}L${p[0][0].toFixed(2)},${H.value}Z`;
});
const last = computed(() => pts.value[pts.value.length - 1]);
const w = computed(() => (typeof props.width === "number" ? props.width + "px" : props.width));
</script>

<template>
  <span class="spark" :style="{ width: w, height: H + 'px' }">
    <svg :viewBox="`0 0 100 ${H}`" preserveAspectRatio="none" :width="'100%'" :height="H" aria-hidden="true">
      <template v-if="flat">
        <line x1="0" x2="100" :y1="H - 0.5" :y2="H - 0.5" class="base" vector-effect="non-scaling-stroke" />
      </template>
      <template v-else>
        <defs v-if="area">
          <linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" :style="{ stopColor: color, stopOpacity: 0.22 }" />
            <stop offset="100%" :style="{ stopColor: color, stopOpacity: 0 }" />
          </linearGradient>
        </defs>
        <path v-if="area" :d="fill" :fill="`url(#${gid})`" stroke="none" />
        <path
          :d="line"
          :style="{ stroke: color, strokeWidth: strokeWidth }"
          fill="none"
          stroke-linejoin="round"
          stroke-linecap="round"
          vector-effect="non-scaling-stroke"
        />
      </template>
    </svg>
    <span
      v-if="dot && !flat && last"
      class="dot"
      :style="{ left: last[0] + '%', top: last[1] + 'px', background: color }"
    />
  </span>
</template>

<style scoped>
.spark {
  position: relative;
  display: block;
  min-width: 0;
  animation: spark-in 400ms var(--ease-out, ease-out) both;
}
.spark svg {
  display: block;
  overflow: visible;
}
.base {
  stroke: var(--chart-grid);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}
.dot {
  position: absolute;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  box-shadow: 0 0 0 2px var(--card);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
@keyframes spark-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .spark {
    animation: none;
  }
}
</style>
