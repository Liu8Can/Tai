<script setup lang="ts">
// Two-ring sunburst: inner = category, outer = its top apps/sites.
import { computed } from "vue";
import Chart from "../Chart.vue";
import { durShort, mixColor, onColor, pct, tip, tipRow, tipSub, tipTitle, tokens, type ChartEvent, type HierGroup } from "../../lib/charts";
import { dur } from "../../lib/time";

const props = withDefaults(
  defineProps<{
    groups: HierGroup[];
    height?: number;
    centerTitle?: string;
    centerSub?: string;
    highlightCat?: number | null;
    emptyText?: string;
  }>(),
  { height: 240, centerSub: "本周", highlightCat: null, emptyText: "本周还没有记录" },
);
const emit = defineEmits<{
  pick: [p: { kind: "group" | "leaf"; id: number }];
  menu: [p: { id: number; event: MouseEvent }];
}>();

const gsum = (g: HierGroup) => g.children.reduce((s, c) => s + Math.max(0, c.value), 0);
const total = computed(() => props.groups.reduce((s, g) => s + gsum(g), 0));
const empty = computed(() => !(total.value > 0));
const title = computed(() => props.centerTitle ?? durShort(total.value));

const option = computed(() => {
  const t = tokens();
  const all = total.value;
  const hl = props.highlightCat;
  const data = props.groups
    .filter((g) => gsum(g) > 0)
    .map((g) => {
      const gt = gsum(g);
      const op = hl != null && hl !== g.id ? 0.25 : 1;
      return {
        name: g.name,
        value: gt,
        tid: g.id,
        kind: "group",
        color: g.color,
        itemStyle: { color: g.color, opacity: op },
        label: { color: onColor(g.color) },
        children: g.children
          .filter((c) => c.value > 0)
          .map((c) => ({
            name: c.name,
            value: c.value,
            tid: c.id,
            kind: "leaf",
            gName: g.name,
            gTotal: gt,
            color: c.id < 0 ? t.other : mixColor(g.color, t.card, 0.55),
            itemStyle: { color: c.id < 0 ? t.other : mixColor(g.color, t.card, 0.55), opacity: op },
          })),
      };
    });
  return {
    tooltip: {
      trigger: "item",
      formatter: (p: any) => {
        const d = p.data;
        if (!d) return "";
        if (d.kind === "group") return tip(tipTitle(d.name), tipRow(d.color, "时长", dur(d.value)), tipSub(`占全部 ${pct(d.value, all)}%`));
        return tip(
          tipTitle(`${d.gName} › ${d.name}`),
          tipRow(d.color, "时长", dur(d.value)),
          tipSub(`占分类 ${pct(d.value, d.gTotal)}% · 占全部 ${pct(d.value, all)}%`),
        );
      },
    },
    series: [
      {
        id: "sun",
        type: "sunburst",
        radius: ["32%", "92%"],
        center: ["50%", "50%"],
        nodeClick: false,
        sort: undefined,
        emphasis: { focus: "ancestor" },
        itemStyle: { borderColor: t.card, borderWidth: 1.5, borderRadius: 3 },
        levels: [
          {},
          { r0: "32%", r: "60%", label: { rotate: 0, fontSize: 11, fontWeight: 500, minAngle: 22, overflow: "truncate" } },
          { r0: "62%", r: "92%", label: { show: false } },
        ],
        data,
      },
    ],
  };
});

const dataOf = (e: ChartEvent) => e.data as { tid?: number; kind?: "group" | "leaf" } | undefined;
function onClick(e: ChartEvent) {
  const d = dataOf(e);
  if (!d || d.tid == null || !d.kind) return;
  if (d.kind === "leaf" && d.tid < 0) return;
  emit("pick", { kind: d.kind, id: d.tid });
}
function onMenu(e: ChartEvent) {
  const d = dataOf(e);
  if (d && d.kind === "leaf" && d.tid != null && d.tid >= 0 && e.event) emit("menu", { id: d.tid, event: e.event });
}
</script>

<template>
  <div class="sb" :style="{ height: height + 'px' }">
    <Chart :option="option" :height="height" :empty="empty" :empty-text="emptyText" @click="onClick" @contextmenu="onMenu" />
    <div v-if="!empty" class="center">
      <div class="t tnum" :class="{ long: title.length > 6 }">{{ title }}</div>
      <div v-if="centerSub" class="s">{{ centerSub }}</div>
    </div>
  </div>
</template>

<style scoped>
.sb {
  position: relative;
  width: 100%;
  min-width: 0;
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
}
.t.long {
  font-size: 12.5px;
}
.s {
  font-size: 10.5px;
  line-height: 13px;
  color: var(--muted-foreground);
}
.tnum {
  font-variant-numeric: tabular-nums;
}
</style>
