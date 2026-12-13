<script setup lang="ts">
// Generic ECharts wrapper (spec: design/02-charts.md §1). Tree-shaken modules, theme from CSS tokens,
// lazy init (hidden tabs), coalesced resize, merge-vs-replace updates, typed events.
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as echarts from "echarts/core";
import type { EChartsCoreOption, ECharts } from "echarts/core";
import {
  BarChart, LineChart, PieChart, ScatterChart, HeatmapChart, RadarChart, TreemapChart, SunburstChart,
  SankeyChart, GaugeChart, CustomChart,
} from "echarts/charts";
import {
  GridComponent, PolarComponent, RadarComponent, CalendarComponent, SingleAxisComponent,
  VisualMapComponent, DataZoomInsideComponent, MarkLineComponent, MarkAreaComponent, GraphicComponent,
  TooltipComponent, LegendComponent, TitleComponent, DatasetComponent, AriaComponent,
} from "echarts/components";
import { LabelLayout } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";
import { chartTheme, themeTick, type ChartEvent } from "../lib/charts";
import Icon from "./Icon.vue";

echarts.use([
  BarChart, LineChart, PieChart, ScatterChart, HeatmapChart, RadarChart, TreemapChart, SunburstChart,
  SankeyChart, GaugeChart, CustomChart, GridComponent, PolarComponent, RadarComponent, CalendarComponent,
  SingleAxisComponent, VisualMapComponent, DataZoomInsideComponent, MarkLineComponent, MarkAreaComponent,
  GraphicComponent, TooltipComponent, LegendComponent, TitleComponent, DatasetComponent, AriaComponent,
  LabelLayout, CanvasRenderer,
]);

const props = withDefaults(
  defineProps<{
    option: EChartsCoreOption;
    height?: number | string;
    autoresize?: boolean;
    empty?: boolean;
    emptyText?: string;
    axisClick?: boolean;
  }>(),
  { height: 200, autoresize: true, empty: false, emptyText: "这段时间没有记录", axisClick: false },
);

const emit = defineEmits<{
  click: [e: ChartEvent];
  contextmenu: [e: ChartEvent];
  hover: [e: ChartEvent | null];
  axisclick: [index: number];
}>();

const root = ref<HTMLDivElement>();
const el = ref<HTMLDivElement>();
let chart: ECharts | undefined;
let ro: ResizeObserver | undefined;
let raf = 0;

defineExpose({ instance: () => chart as ECharts | undefined });

const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
let lastSig = "";
function signature(o: any): string {
  const s = ([] as any[]).concat(o.series ?? []);
  return (
    Object.keys(o).sort().join(",") +
    "|" +
    s.map((x) => `${x.type}:${x.id ?? x.name ?? ""}:${x.coordinateSystem ?? ""}:${x.stack ?? ""}:${!!x.markLine}${!!x.markArea}`).join(";")
  );
}
function apply(force = false) {
  if (!chart || props.empty) return;
  const o = { aria: { enabled: true, decal: { show: false } }, animation: !reduced, ...(props.option as object) };
  const sig = signature(o);
  chart.setOption(o, { notMerge: force || sig !== lastSig, lazyUpdate: true });
  lastSig = sig;
}

const toEvt = (p: any): ChartEvent => ({
  componentType: p.componentType,
  seriesType: p.seriesType,
  seriesIndex: p.seriesIndex ?? -1,
  seriesId: p.seriesId,
  dataIndex: p.dataIndex ?? -1,
  name: p.name ?? "",
  data: p.data,
  value: p.value,
  event: p.event?.event,
});

function tryInit() {
  const e = el.value;
  if (chart || !e || props.empty || e.clientWidth <= 0 || e.clientHeight <= 0) return;
  chart = echarts.init(e, chartTheme(), { renderer: "canvas", locale: "ZH" });
  const c = chart;
  c.on("click", (p) => emit("click", toEvt(p)));
  c.on("contextmenu", (p: any) => {
    p.event?.event?.preventDefault();
    emit("contextmenu", toEvt(p));
  });
  c.on("mouseover", (p) => emit("hover", toEvt(p)));
  c.on("mouseout", () => emit("hover", null));
  c.on("globalout", () => emit("hover", null));
  if (props.axisClick)
    c.getZr().on("click", (ev) => {
      const pt = [ev.offsetX, ev.offsetY];
      if (!c.containPixel({ gridIndex: 0 }, pt)) return;
      const [x] = c.convertFromPixel({ gridIndex: 0 }, pt) as number[];
      if (Number.isFinite(x)) emit("axisclick", Math.round(x));
    });
  lastSig = "";
  apply(true);
}

function onResize() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    const e = el.value;
    if (!e || e.clientWidth <= 0 || e.clientHeight <= 0) return;
    if (!chart) tryInit();
    else chart.resize();
  });
}

onMounted(() => {
  tryInit();
  ro = new ResizeObserver(() => {
    if (props.autoresize || !chart) onResize();
  });
  if (root.value) ro.observe(root.value);
});

onBeforeUnmount(() => {
  ro?.disconnect();
  if (raf) cancelAnimationFrame(raf);
  chart?.dispose();
  chart = undefined;
});

watch(themeTick, () => {
  if (!chart) return;
  chart.setTheme(chartTheme());
  apply(true);
});
watch(
  () => props.option,
  () => apply(),
);
watch(
  () => props.empty,
  (v, old) => {
    if (!v && old)
      nextTick(() => {
        if (chart) {
          chart.resize();
          apply(true);
        } else tryInit();
      });
  },
);
</script>

<template>
  <div ref="root" class="chart" :style="{ height: typeof height === 'number' ? height + 'px' : height }" @contextmenu.prevent>
    <div v-show="!empty" ref="el" class="chart-canvas" />
    <div v-if="empty" class="chart-empty">
      <Icon v-if="(typeof height === 'number' ? height : 200) >= 72" name="chart" :size="16" class="ce-ic" />
      <span>{{ emptyText }}</span>
    </div>
  </div>
</template>

<style scoped>
.chart {
  position: relative;
  width: 100%;
  min-width: 0;
}
.chart-canvas {
  position: absolute;
  inset: 0;
}
.chart-empty {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 8px;
  font-size: var(--fs-sm);
  line-height: var(--lh-snug);
  text-align: center;
  color: var(--muted-foreground);
}
.ce-ic {
  color: var(--subtle-foreground);
}
</style>
