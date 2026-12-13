<script setup lang="ts">
// 24h polar activity ring: wedges are hours, fill depth = minutes used in that hour, live clock hand.
import { computed } from "vue";
import Chart from "../Chart.vue";
import type { CategoryBucket } from "../../lib/api";
import {
  alpha, appCats, colorForCategory, durShort, hourRange, minuteTick, mixColor, niceMax, pct, tip, tipCatRows,
  tipDivider, tipRow, tipSub, tipTitle, todayYmd, tokens, type CatMeta, type ChartEvent,
} from "../../lib/charts";
import { dur } from "../../lib/time";

const props = withDefaults(
  defineProps<{
    values?: number[];
    buckets?: CategoryBucket[];
    cats?: CatMeta[];
    mode?: "day" | "avg";
    date?: string;
    size?: number;
    center?: "peak" | "total";
    centerTitle?: string;
    centerSub?: string;
    emptyText?: string;
    /** Day mode radial scale: "hour" = a full wedge is 60 min (default); "data" = scale to the busiest hour
     *  (for sparse series such as one website, whose minutes would otherwise draw as slivers). */
    scale?: "hour" | "data";
  }>(),
  { mode: "day", size: 160, center: "peak", emptyText: "今天还没有记录", scale: "hour" },
);
const emit = defineEmits<{ pick: [hour: number] }>();

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const catList = computed(() => props.cats ?? appCats());

/** Per-hour totals and per-category series. */
const model = computed(() => {
  if (props.buckets && props.buckets.length) {
    const per = new Map<number, number[]>();
    props.buckets.slice(0, 24).forEach((b, h) => {
      for (const [id, v] of b.values) {
        if (!(v > 0)) continue;
        let arr = per.get(id);
        if (!arr) per.set(id, (arr = new Array(24).fill(0)));
        arr[h] += v;
      }
    });
    const series = [...per.entries()]
      .map(([id, data]) => ({ id, data, total: data.reduce((s, v) => s + v, 0) }))
      .sort((a, b) => b.total - a.total);
    const totals = HOURS.map((h) => series.reduce((s, x) => s + x.data[h], 0));
    return { series, totals };
  }
  const v = HOURS.map((h) => Math.max(0, props.values?.[h] ?? 0));
  return { series: null, totals: v };
});
const sum = computed(() => model.value.totals.reduce((s, v) => s + v, 0));
const empty = computed(() => !(sum.value > 0));
const peak = computed(() => model.value.totals.reduce((bi, v, i, a) => (v > a[bi] ? i : bi), 0));

const title = computed(() => {
  if (props.centerTitle != null) return props.centerTitle;
  if (empty.value) return "—";
  return props.center === "peak" ? `${peak.value} 时` : durShort(sum.value);
});
const sub = computed(() => {
  if (empty.value) return props.size >= 120 ? props.emptyText : "无记录";
  if (props.centerSub != null) return props.centerSub;
  if (props.center === "peak") return props.mode === "day" ? "最活跃" : "日均最活跃";
  return props.mode === "day" ? "今日" : "日均";
});

/** Centre numeral size scales with the ring (15px at 160). */
const fs = computed(() => Math.max(11, Math.min(16, Math.round(props.size * 0.094))));

const option = computed(() => {
  const t = tokens();
  void minuteTick.value;
  const { series, totals } = model.value;
  const day = props.mode === "day";
  const size = props.size;
  const cx = size / 2;
  const R0 = (0.5 * size) / 2;
  // outer radius leaves a 14px margin for the hour labels (tiny rings have no labels)
  const R1 = size >= 96 ? size / 2 - 14 : (0.88 * size) / 2;
  const outerPct = Math.round((R1 / (size / 2)) * 100);
  const pt = (h: number, r: number) => {
    const phi = (h / 24) * Math.PI * 2;
    return [cx + r * Math.sin(phi), cx - r * Math.cos(phi)];
  };
  const graphic: any[] = [];
  // Hour labels sit just outside the ring, aligned away from it (a centred "6" next to its tick read as "-6").
  const LABEL: Record<number, { align: string; verticalAlign: string }> = {
    0: { align: "center", verticalAlign: "bottom" },
    6: { align: "left", verticalAlign: "middle" },
    12: { align: "center", verticalAlign: "top" },
    18: { align: "right", verticalAlign: "middle" },
  };
  if (size >= 96)
    for (const h of [0, 6, 12, 18]) {
      const [x, y] = pt(h, R1 + 4);
      graphic.push({
        type: "text",
        silent: true,
        x,
        y,
        style: { text: String(h), fill: t.subtle, fontSize: 10, ...LABEL[h], fontFamily: t.font },
      });
      const [x1, y1] = pt(h, R1 + 1);
      const [x2, y2] = pt(h, R1 + 3);
      graphic.push({ type: "line", silent: true, shape: { x1, y1, x2, y2 }, style: { stroke: t.axis, lineWidth: 1 } });
    }
  if (day && props.date && props.date === todayYmd()) {
    const n = new Date();
    const h = n.getHours() + n.getMinutes() / 60;
    const [x1, y1] = pt(h, R0 - 2);
    const [x2, y2] = pt(h, R1 + 3);
    graphic.push({ type: "line", silent: true, z: 10, shape: { x1, y1, x2, y2 }, style: { stroke: alpha(t.primary, 0.75), lineWidth: 1.25, lineCap: "round" } });
    graphic.push({ type: "circle", silent: true, z: 10, shape: { cx: x2, cy: y2, r: 2.5 }, style: { fill: t.primary } });
  }
  const max = day && props.scale !== "data" ? 3600 : niceMax(Math.max(...totals));
  const base = {
    type: "bar",
    coordinateSystem: "polar",
    stack: "h",
    barCategoryGap: "18%",
    roundCap: false,
    emphasis: { focus: "none", itemStyle: { opacity: 0.85 } },
  };
  const bg = { showBackground: true, backgroundStyle: { color: alpha(t.fg, 0.045) } };
  const s = series
    ? series.map((x, i) => ({
        ...base,
        ...(i === 0 ? bg : {}),
        id: `c${x.id}`,
        name: catList.value.find((c) => c.id === x.id)?.name ?? "未分类",
        data: x.data,
        itemStyle: { color: colorForCategory(x.id, catList.value) },
      }))
    : [
        {
          ...base,
          ...bg,
          id: "v",
          name: "时长",
          data: totals,
          itemStyle: { color: day ? t.primary : mixColor(t.primary, t.card, 0.8) },
        },
      ];
  return {
    polar: { radius: ["50%", `${outerPct}%`], center: ["50%", "50%"] },
    angleAxis: {
      type: "category",
      data: HOURS,
      startAngle: 90,
      clockwise: true,
      boundaryGap: true,
      axisLine: { show: false },
      axisLabel: { show: false },
      splitLine: { show: false },
      axisTick: { show: true, length: 2, lineStyle: { color: t.grid } },
    },
    radiusAxis: { type: "value", max, axisLine: { show: false }, axisLabel: { show: false }, splitLine: { show: false }, axisTick: { show: false } },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (ps: any) => {
        const arr = Array.isArray(ps) ? ps : [ps];
        const h = arr[0]?.dataIndex ?? 0;
        const total = totals[h];
        const rows = series
          ? series.map((x) => ({ color: colorForCategory(x.id, catList.value), name: catList.value.find((c) => c.id === x.id)?.name ?? "未分类", value: x.data[h] }))
          : [];
        return tip(
          tipTitle(hourRange(h) + (day ? "" : " · 日均")),
          series && total > 0 && tipCatRows(rows),
          series && total > 0 && tipDivider(),
          total > 0 ? tipRow(series ? null : s[0].itemStyle.color, "合计", dur(total), { strong: true }) : tipSub("无记录"),
          day && total > 0 && tipSub(`占该小时 ${pct(total, 3600)}%`),
        );
      },
    },
    graphic,
    series: s,
  };
});

function onClick(e: ChartEvent) {
  if (e.componentType === "series" && e.dataIndex >= 0) emit("pick", e.dataIndex);
}
</script>

<template>
  <div class="clock-ring" :style="{ width: size + 'px', height: size + 'px' }">
    <Chart :option="option" :height="size" @click="onClick" />
    <div class="center" :class="{ none: empty }" :style="{ '--hole': Math.round(size * 0.46) + 'px', '--fs': fs + 'px' }">
      <div class="t tnum">{{ title }}</div>
      <div class="s">{{ sub }}</div>
    </div>
  </div>
</template>

<style scoped>
.clock-ring {
  position: relative;
  margin: 0 auto;
  flex: none;
}
.center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  text-align: center;
}
.center > div {
  max-width: var(--hole);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.t {
  font-size: var(--fs);
  font-weight: 600;
  line-height: 1.2;
  color: var(--foreground);
}
.s {
  font-size: 10px;
  line-height: 13px;
  color: var(--muted-foreground);
}
.none .t {
  color: var(--subtle-foreground);
}
.none .s {
  white-space: normal;
  line-height: 12px;
}
.tnum {
  font-variant-numeric: tabular-nums;
}
</style>
