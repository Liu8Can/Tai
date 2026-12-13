<script setup lang="ts">
// Category composition over time: stacked bars, HTML legend that filters + cross-highlights, "now" cursor,
// late-night stripe on hour kind.
import { computed, ref } from "vue";
import Chart from "../Chart.vue";
import type { CategoryBucket, SeriesKind } from "../../lib/api";
import type { Period } from "../../lib/time";
import { dur } from "../../lib/time";
import {
  bucketLabel, colorForCategory, durAxis, hourAxis, lateBand, nowIndex, pct, tip, tipCatRows, tipDivider, tipRow, tipSub,
  tipTitle, tokens, tooltipTitle, type CatMeta,
} from "../../lib/charts";

const props = withDefaults(
  defineProps<{
    buckets: CategoryBucket[];
    cats: CatMeta[];
    kind: SeriesKind;
    period?: Period;
    height?: number;
    legend?: boolean;
    highlightCat?: number | null;
    emptyText?: string;
  }>(),
  { height: 200, legend: true, highlightCat: null, emptyText: "这段时间没有记录" },
);
const emit = defineEmits<{ pick: [p: { index: number; time: string }]; hoverCat: [id: number | null] }>();

const hidden = ref(new Set<number>());
const hoverLocal = ref<number | null>(null);

const catName = (id: number) => (id === 0 ? "未分类" : props.cats.find((c) => c.id === id)?.name ?? "未分类");
const catColor = (id: number) => colorForCategory(id, props.cats);

/** Categories with a range total > 0, sorted by total desc. */
const used = computed(() => {
  const tot = new Map<number, number>();
  for (const b of props.buckets) for (const [id, v] of b.values) if (v > 0) tot.set(id, (tot.get(id) ?? 0) + v);
  return [...tot.entries()].sort((a, b) => b[1] - a[1]).map(([id, total]) => ({ id, total }));
});
const empty = computed(() => used.value.length === 0);
const visible = computed(() => used.value.filter((c) => !hidden.value.has(c.id)));
const hl = computed(() => hoverLocal.value ?? props.highlightCat ?? null);

function toggle(id: number) {
  const s = new Set(hidden.value);
  if (s.has(id)) s.delete(id);
  else s.add(id);
  hidden.value = s;
}
function hover(id: number | null) {
  hoverLocal.value = id;
  emit("hoverCat", id);
}

const option = computed(() => {
  const t = tokens();
  const { buckets, kind } = props;
  const vis = visible.value;
  const val = (b: CategoryBucket, id: number) => b.values.reduce((s, [c, v]) => (c === id ? s + v : s), 0);
  const matrix = vis.map((c) => buckets.map((b) => val(b, c.id)));
  const sums = buckets.map((_, i) => matrix.reduce((s, row) => s + row[i], 0));
  // top non-zero segment per bucket
  const topSeg = buckets.map((_, i) => {
    for (let k = vis.length - 1; k >= 0; k--) if (matrix[k][i] > 0) return k;
    return -1;
  });
  const times = buckets.map((b) => b.time);
  const now = nowIndex(times, kind);
  const labels = buckets.map((b) => bucketLabel(b.time, kind, props.period));
  const hlId = hl.value;
  const series: any[] = vis.map((c, k) => {
    const color = catColor(c.id);
    const dim = hlId != null && hlId !== c.id;
    return {
      id: `c${c.id}`,
      name: catName(c.id),
      type: "bar",
      stack: "t",
      barCategoryGap: kind === "hour" ? "28%" : "36%",
      barMaxWidth: 22,
      itemStyle: { color, opacity: dim ? 0.25 : 1, borderRadius: 0 },
      emphasis: { focus: "series" },
      data: matrix[k].map((v, i) => (topSeg[i] === k ? { value: v, itemStyle: { borderRadius: [2, 2, 0, 0] } } : v)),
    };
  });
  if (kind === "hour" && now >= 0 && series.length) {
    series[0].markLine = {
      silent: true,
      symbol: "none",
      data: [{ xAxis: now }],
      lineStyle: { color: t.fg, type: [2, 2], width: 1, opacity: 0.5 },
      label: { show: false },
    };
  }
  return {
    grid: { left: 4, right: 4, top: 10, bottom: 2 },
    xAxis: {
      type: "category",
      data: labels,
      axisLabel: {
        interval: kind === "hour" ? 2 : "auto",
        formatter: (v: string, i: number) => (i === now ? `{now|${v}}` : v),
        rich: { now: { color: t.primary, fontWeight: 600, fontSize: 11 } },
      },
      ...(kind === "hour"
        ? {
            splitArea: {
              show: true,
              interval: 0,
              areaStyle: { color: Array.from({ length: 24 }, (_, h) => (h < 5 ? lateBand() : "transparent")) },
            },
          }
        : {}),
    },
    yAxis: kind === "hour" ? hourAxis(Math.max(0, ...sums)) : durAxis(Math.max(0, ...sums)),
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (ps: any) => {
        const i = (Array.isArray(ps) ? ps[0] : ps)?.dataIndex ?? 0;
        const b = buckets[i];
        if (!b) return "";
        const sum = sums[i];
        const rows = vis.map((c, k) => ({ color: catColor(c.id), name: catName(c.id), value: matrix[k][i] }));
        return tip(
          tipTitle(tooltipTitle(b.time, kind)),
          sum > 0 ? tipCatRows(rows) : tipSub("无记录"),
          sum > 0 && tipDivider(),
          sum > 0 && tipRow(null, "合计", dur(sum), { strong: true }),
          kind === "hour" && sum > 0 && tipSub(`占该小时 ${pct(sum, 3600)}%`),
        );
      },
    },
    series,
  };
});

function onAxis(i: number) {
  const b = props.buckets[i];
  if (b) emit("pick", { index: i, time: b.time });
}
</script>

<template>
  <div class="st" :style="{ height: height + 'px' }">
    <div v-if="legend && !empty" class="legend" @mouseleave="hover(null)">
      <button
        v-for="c in used"
        :key="c.id"
        type="button"
        class="chip"
        :class="{ off: hidden.has(c.id) }"
        :title="hidden.has(c.id) ? '点击显示' : '点击隐藏'"
        @click="toggle(c.id)"
        @mouseenter="hover(c.id)"
      >
        <i :style="{ background: catColor(c.id) }" />{{ catName(c.id) }}
      </button>
    </div>
    <Chart
      :option="option"
      :height="height - (legend && !empty ? 22 : 0)"
      :empty="empty"
      :empty-text="emptyText"
      axis-click
      @axisclick="onAxis"
    />
  </div>
</template>

<style scoped>
.st {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
}
.legend {
  height: 22px;
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
}
.legend::-webkit-scrollbar {
  display: none;
}
.chip {
  all: unset;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  font-size: 11px;
  line-height: 16px;
  color: var(--muted-foreground);
  cursor: pointer;
  white-space: nowrap;
  transition: opacity 120ms, color 120ms;
}
.chip:hover {
  color: var(--foreground);
}
.chip i {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  flex: none;
}
.chip.off {
  opacity: 0.4;
  text-decoration: line-through;
}
.chip:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 1px;
  border-radius: 3px;
}
</style>
