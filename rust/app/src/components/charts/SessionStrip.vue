<script setup lang="ts">
// Focus blocks as capsules on 24h strips (one per day), coloured by the top app's category, live now line.
import { computed } from "vue";
import Chart from "../Chart.vue";
import type { FocusBlock } from "../../lib/insights";
import { displayName } from "../../lib/actions";
import { dur, parseYmd } from "../../lib/time";
import {
  WEEK_SHORT, alpha, appCats, onColor, colorForCategory, dateTitle, hourRange, minuteTick, tip, tipRow, tipTitle, todayYmd, tokens,
  weekdayIndex, type CatMeta, type ChartEvent,
} from "../../lib/charts";

const props = withDefaults(
  defineProps<{
    blocks: FocusBlock[];
    days: string[];
    rowHeight?: number;
    gap?: number;
    cats?: CatMeta[];
    emptyText?: string;
  }>(),
  { gap: 4 },
);
const emit = defineEmits<{ pick: [b: FocusBlock] }>();

const rh = computed(() => props.rowHeight ?? (props.days.length === 1 ? 22 : 12));
const height = computed(() => Math.max(1, props.days.length) * (rh.value + props.gap) + 18);
const empty = computed(() => props.blocks.length === 0);
const emptyLine = computed(() => props.emptyText ?? (props.days.length <= 1 ? "今天还没有专注时段" : "本周还没有专注时段"));
const catList = computed(() => props.cats ?? appCats());

const option = computed(() => {
  const t = tokens();
  void minuteTick.value;
  const days = props.days;
  const multi = days.length > 1;
  const h = rh.value;
  const blocks = props.blocks;
  const colorOf = (b: FocusBlock) => (b.topApp ? colorForCategory(b.topApp.categoryId, catList.value) : t.primary);
  const tdy = todayYmd();
  const hasToday = days.includes(tdy);
  const n = new Date();
  const nowH = n.getHours() + n.getMinutes() / 60;
  const blockData = blocks
    .map((b, i) => [days.indexOf(b.date), b.startHour, b.endHour, b.seconds, i])
    .filter((d) => d[0] >= 0);
  return {
    grid: { left: multi ? 30 : 2, right: 6, top: 2, bottom: 16 },
    xAxis: {
      type: "value",
      min: 0,
      max: 24,
      interval: 6,
      axisLabel: { formatter: (v: number) => `${v}` },
      splitLine: { show: true, lineStyle: { color: t.grid, type: [2, 3] } },
      axisLine: { show: false },
    },
    yAxis: {
      type: "category",
      data: days.map((d) => WEEK_SHORT[weekdayIndex(parseYmd(d))]),
      inverse: true,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { show: multi, fontSize: 11 },
    },
    tooltip: {
      trigger: "item",
      formatter: (p: any) => {
        if (p.seriesIndex !== 1) return "";
        const b = blocks[(p.value as number[])[4]];
        if (!b) return "";
        return tip(
          tipTitle(hourRange(b.startHour, b.endHour) + (multi ? " · " + dateTitle(b.date) : "")),
          tipRow(colorOf(b), "专注", dur(b.seconds)),
          b.topApp && tipRow(null, "主要应用", displayName(b.topApp)),
        );
      },
    },
    series: [
      {
        id: "track",
        type: "custom",
        silent: true,
        encode: { x: 0, y: 1 },
        data: days.map((_, i) => [0, i]),
        renderItem: (_p: any, api: any) => {
          const r = api.value(1) as number;
          const [x0, yc] = api.coord([0, r]);
          const [x1] = api.coord([24, r]);
          return {
            type: "rect",
            shape: { x: x0, y: yc - h / 2, width: x1 - x0, height: h, r: Math.min(4, h / 2) },
            style: { fill: alpha(t.fg, 0.045) },
          };
        },
        markArea: { silent: true, itemStyle: { color: alpha(t.coral, 0.06) }, data: [[{ xAxis: 0 }, { xAxis: 5 }]] },
        markLine: hasToday
          ? {
              silent: true,
              symbol: "none",
              data: [{ xAxis: nowH }],
              lineStyle: { color: t.primary, width: 1, type: "solid" },
              label: { show: false },
            }
          : undefined,
        z: 1,
      },
      {
        id: "blocks",
        type: "custom",
        encode: { x: [1, 2], y: 0 },
        data: blockData,
        renderItem: (_p: any, api: any) => {
          const r = api.value(0) as number;
          const [x0, yc] = api.coord([api.value(1), r]);
          const [x1] = api.coord([api.value(2), r]);
          const w = Math.max(2, x1 - x0 - 1);
          const b = blocks[api.value(4) as number];
          const name = b?.topApp ? displayName(b.topApp) : "";
          const fill = b ? colorOf(b) : t.primary;
          return {
            type: "rect",
            shape: { x: x0 + 0.5, y: yc - h / 2, width: w, height: h, r: Math.min(4, h / 2) },
            style: { fill },
            emphasis: { style: { opacity: 0.85 } },
            textContent:
              w >= 48 && h >= 16 && name
                ? { style: { text: name, fill: onColor(fill), fontSize: 10, fontWeight: 500, width: w - 8, overflow: "truncate", fontFamily: t.font } }
                : undefined,
            textConfig: { position: "inside" },
          };
        },
        z: 2,
      },
    ],
  };
});

function onClick(e: ChartEvent) {
  if (e.seriesIndex !== 1) return;
  const v = e.value as number[] | undefined;
  const b = v ? props.blocks[v[4]] : undefined;
  if (b) emit("pick", b);
}
</script>

<template>
  <Chart :option="option" :height="height" :empty="empty" :empty-text="emptyLine" @click="onClick" />
</template>
