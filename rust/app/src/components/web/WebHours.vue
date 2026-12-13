<script setup lang="ts">
// 时段分布: thin single-colour bars (seconds, left axis) + smooth visits line (violet, right axis).
import { computed } from "vue";
import type { EChartsCoreOption } from "echarts/core";
import type { WebHour } from "../../lib/insights";
import { dur } from "../../lib/time";
import { alpha, compactNum, durAxis, lateBand, tip, tipRow, tipSub, tipTitle, tokens } from "../../lib/charts";
import Chart from "../Chart.vue";
import { Card, Skeleton } from "../ui";
import { hourSpan } from "./webUtil";

const props = defineProps<{ hours: WebHour[]; loading?: boolean; clickable?: boolean }>();
const emit = defineEmits<{ pick: [hour: number] }>();

const H = 170;
const data = computed<WebHour[]>(() =>
  Array.from({ length: 24 }, (_, h) => props.hours.find((x) => x.hour === h) ?? { hour: h, visits: 0, seconds: 0 }),
);
const empty = computed(() => data.value.every((h) => h.seconds === 0 && h.visits === 0));
const peak = computed(() => {
  let best = -1;
  let max = 0;
  for (const h of data.value) if (h.seconds > max) [max, best] = [h.seconds, h.hour];
  return best;
});

const option = computed<EChartsCoreOption>(() => {
  const t = tokens();
  const violet = t.palette[1];
  const secs = data.value.map((h) => h.seconds);
  const visits = data.value.map((h) => h.visits);
  const maxS = Math.max(0, ...secs);
  const maxV = Math.max(1, ...visits);
  // 3 even ticks on a nice step, so the top label never crowds the one below it (was "40" + "45").
  const vStep = [1, 2, 3, 5, 10, 15, 20, 25, 50, 100, 200, 500, 1000].find((s) => s * 3 >= maxV * 1.05) ?? Math.ceil(maxV / 3);
  const totalS = secs.reduce((a, b) => a + b, 0);
  const left = durAxis(maxS);
  return {
    grid: { left: 4, right: 4, top: 16, bottom: 2 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (ps: any) => {
        const arr = Array.isArray(ps) ? ps : [ps];
        const h = arr[0]?.dataIndex ?? 0;
        const d = data.value[h];
        return tip(
          tipTitle(hourSpan(h)),
          tipRow(t.primary, "时长", dur(d.seconds)),
          tipRow(violet, "访问", `${d.visits} 次`),
          d.visits > 0 && tipSub(`平均每次 ${dur(d.seconds / d.visits)}`),
          totalS > 0 && tipSub(`占全天浏览 ${Math.round((d.seconds / totalS) * 100)}%`),
          props.clickable && d.seconds > 0 && tipSub("点击查看该小时的网站"),
        );
      },
    },
    xAxis: {
      type: "category",
      data: data.value.map((h) => String(h.hour)),
      axisLabel: { interval: 0, formatter: (v: string) => (Number(v) % 6 === 0 ? v : "") },
      splitArea: {
        show: true,
        interval: 0,
        areaStyle: { color: Array.from({ length: 24 }, (_, h) => (h < 5 ? lateBand() : "transparent")) },
      },
    },
    yAxis: [
      { ...left },
      {
        type: "value",
        min: 0,
        max: vStep * 3,
        interval: vStep,
        splitLine: { show: false },
        axisLabel: { formatter: (v: number) => (v ? compactNum(v) : "") },
      },
    ],
    series: [
      {
        id: "secs",
        name: "时长",
        type: "bar",
        barMaxWidth: 10,
        data: secs.map((v, i) => ({
          value: v,
          itemStyle: { color: i === peak.value ? t.primary : alpha(t.primary, 0.62), borderRadius: [2, 2, 0, 0] },
        })),
        emphasis: { itemStyle: { color: t.primary } },
      },
      {
        id: "visits",
        name: "访问",
        type: "line",
        yAxisIndex: 1,
        smooth: 0.35,
        showSymbol: true,
        symbol: "circle",
        symbolSize: 3,
        data: visits,
        lineStyle: { color: violet, width: 1.5 },
        itemStyle: { color: violet },
        areaStyle: { color: alpha(violet, 0.06) },
        z: 3,
      },
    ],
  };
});

function onAxis(i: number) {
  if (props.clickable && i >= 0 && i < 24 && data.value[i].seconds > 0) emit("pick", i);
}
</script>

<template>
  <Card title="时段分布" description="访问次数 vs 时长" fill>
    <template #header-right>
      <span class="legend">
        <span><i class="sw bar" />时长</span>
        <span><i class="sw line" />访问</span>
      </span>
    </template>
    <Skeleton v-if="loading" :height="H" />
    <Chart
      v-else
      :class="{ clickable }"
      :option="option"
      :height="H"
      :empty="empty"
      empty-text="这段时间没有访问记录"
      axis-click
      @axisclick="onAxis"
    />
  </Card>
</template>

<style scoped>
.legend {
  display: inline-flex;
  gap: 10px;
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.legend > span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.sw {
  display: inline-block;
}
.sw.bar {
  width: 4px;
  height: 9px;
  border-radius: 1px;
  background: var(--primary);
}
.sw.line {
  width: 10px;
  height: 2px;
  border-radius: 1px;
  background: var(--chart-2);
}
.clickable :deep(canvas) {
  cursor: pointer;
}
</style>
