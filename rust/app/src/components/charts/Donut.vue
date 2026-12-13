<script setup lang="ts">
// Compact composition ring with real numbers in the hole.
import { computed } from "vue";
import Chart from "../Chart.vue";
import { alpha, durShort, pct, resolveColor, tip, tipRow, tipSub, tipTitle, tokens, type ChartEvent, type DonutItem } from "../../lib/charts";
import { dur } from "../../lib/time";

const props = withDefaults(
  defineProps<{
    items: DonutItem[];
    size?: number;
    centerTitle?: string;
    centerSub?: string;
    highlightId?: number | null;
    emptyText?: string;
  }>(),
  { size: 72, highlightId: null, emptyText: "这段时间没有记录" },
);
const emit = defineEmits<{ pick: [id: number] }>();

const total = computed(() => props.items.reduce((s, i) => s + Math.max(0, i.value), 0));
const zero = computed(() => !(total.value > 0));
const title = computed(() => props.centerTitle ?? (zero.value ? "—" : durShort(total.value)));
const small = computed(() => props.size < 96);

const option = computed(() => {
  const t = tokens();
  const all = total.value;
  const col = (c: string) => (c.startsWith("var(") ? resolveColor(c) : c);
  const hl = props.highlightId;
  const data = zero.value
    ? [{ name: "", value: 1, tid: -1, itemStyle: { color: alpha(t.fg, 0.07) }, emphasis: { disabled: true } }]
    : props.items
        .filter((i) => i.value > 0)
        .map((i) => ({
          name: i.name,
          value: i.value,
          tid: i.id,
          itemStyle: { color: col(i.color), opacity: hl != null && hl !== i.id ? 0.3 : 1 },
        }));
  return {
    tooltip: {
      show: !zero.value,
      trigger: "item",
      formatter: (p: any) => tip(tipTitle(p.name), tipRow(p.color, "时长", dur(p.value)), tipSub(`占 ${pct(p.value, all)}%`)),
    },
    series: [
      {
        id: "donut",
        type: "pie",
        radius: small.value ? ["70%", "96%"] : ["64%", "92%"],
        center: ["50%", "50%"],
        padAngle: zero.value ? 0 : 2,
        minAngle: 3,
        avoidLabelOverlap: false,
        silent: zero.value,
        itemStyle: { borderRadius: 3, borderWidth: 0 },
        label: { show: false },
        labelLine: { show: false },
        emphasis: { scale: false, focus: "self" },
        data,
      },
    ],
  };
});

function onClick(e: ChartEvent) {
  const id = (e.data as { tid?: number } | undefined)?.tid;
  if (id != null && id >= 0) emit("pick", id);
}
</script>

<template>
  <div class="donut" :style="{ width: size + 'px', height: size + 'px' }" :title="zero ? emptyText : undefined">
    <Chart :option="option" :height="size" @click="onClick" />
    <div class="center">
      <slot name="center">
        <div class="t tnum" :class="{ small }">{{ title }}</div>
        <div v-if="centerSub" class="s">{{ centerSub }}</div>
      </slot>
    </div>
  </div>
</template>

<style scoped>
.donut {
  position: relative;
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
.t {
  font-size: 15px;
  font-weight: 600;
  line-height: 18px;
  color: var(--foreground);
  white-space: nowrap;
}
.t.small {
  font-size: 12px;
  line-height: 14px;
}
.s {
  font-size: 10px;
  line-height: 12px;
  color: var(--muted-foreground);
  white-space: nowrap;
}
.tnum {
  font-variant-numeric: tabular-nums;
}
</style>
