<script setup lang="ts">
// Trust meter: share of foreground browser time that the extension recorded.
import { computed } from "vue";
import Chart from "../Chart.vue";
import type { WebCoverage } from "../../lib/insights";
import { alpha, durShort, palette, tip, tipRow, tipSub, tipTitle, tokens } from "../../lib/charts";
import { dur } from "../../lib/time";

const props = withDefaults(defineProps<{ coverage: WebCoverage; height?: number }>(), { height: 120 });

const option = computed(() => {
  const t = tokens();
  const { browserSeconds: b, webSeconds: w } = props.coverage;
  const ratio = b > 0 ? w / b : null;
  const percent = ratio == null ? 0 : Math.min(100, Math.round(ratio * 100));
  const color = ratio == null ? t.subtle : percent >= 80 ? t.primary : percent >= 60 ? palette()[2] : t.coral;
  return {
    tooltip: {
      trigger: "item",
      formatter: () =>
        tip(
          tipTitle("记录覆盖率"),
          tipRow(null, "扩展记录", dur(w)),
          tipRow(null, "浏览器前台", dur(b)),
          ratio != null && ratio > 1 && tipSub("扩展记录可能包含后台标签页"),
        ),
    },
    series: [
      {
        id: "gauge",
        type: "gauge",
        startAngle: 215,
        endAngle: -35,
        min: 0,
        max: 100,
        radius: "96%",
        center: ["50%", "60%"],
        progress: { show: ratio != null && percent > 0, roundCap: true, width: 8, itemStyle: { color } },
        axisLine: { roundCap: true, lineStyle: { width: 8, color: [[1, alpha(t.fg, 0.07)]] } },
        pointer: { show: false },
        anchor: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        // both labels live inside the arc: the old sub-label sat on the arc's end caps
        title: { offsetCenter: [0, "30%"], fontSize: 10.5, color: t.muted, fontFamily: t.font },
        detail: {
          offsetCenter: [0, "-8%"],
          fontSize: 20,
          fontWeight: 600,
          color: t.fg,
          fontFamily: t.font,
          formatter: ratio == null ? "—" : ratio > 1 ? "100%" : "{value}%",
          valueAnimation: true,
        },
        data: [{ value: percent, name: ratio == null ? "无浏览器数据" : `${durShort(w)} / ${durShort(b)}` }],
      },
    ],
  };
});
</script>

<template>
  <Chart :option="option" :height="height" />
</template>
