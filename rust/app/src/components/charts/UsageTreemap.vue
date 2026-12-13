<script setup lang="ts">
// Share of time by app/domain, framed by category. Soft tiles derived from the group colour.
import { computed } from "vue";
import Chart from "../Chart.vue";
import { durShort, mixColor, pct, tip, tipRow, tipSub, tipTitle, tokens, type ChartEvent, type HierGroup } from "../../lib/charts";
import { dur } from "../../lib/time";

const props = withDefaults(
  defineProps<{
    groups: HierGroup[];
    height?: number;
    highlightId?: number | null;
    emptyText?: string;
  }>(),
  { height: 200, highlightId: null, emptyText: "这段时间没有记录" },
);
const emit = defineEmits<{
  pick: [p: { id: number; group: boolean }];
  menu: [p: { id: number; event: MouseEvent }];
  hover: [id: number | null];
}>();

const gsum = (g: HierGroup) => g.children.reduce((s, c) => s + Math.max(0, c.value), 0);
const total = computed(() => props.groups.reduce((s, g) => s + gsum(g), 0));
const empty = computed(() => !(total.value > 0));

const clean = (s: string) => s.replace(/[{}|]/g, "");

const option = computed(() => {
  const t = tokens();
  const all = total.value;
  const data = props.groups
    .filter((g) => gsum(g) > 0)
    .map((g) => {
      const leaves = g.children.filter((c) => c.value > 0);
      const ranked = leaves.filter((c) => c.id >= 0).sort((a, b) => b.value - a.value);
      const n = ranked.length;
      const gt = gsum(g);
      return {
        name: g.name,
        value: gt,
        tid: g.id,
        isGroup: true,
        gColor: g.color,
        itemStyle: { borderColor: mixColor(g.color, t.card, 0.14), color: mixColor(g.color, t.card, 0.14) },
        children: leaves.map((c) => {
          const r = ranked.indexOf(c);
          const k = c.id < 0 ? 0 : n <= 1 ? 0.62 : 0.62 - (0.4 * r) / (n - 1);
          const isHl = props.highlightId != null && props.highlightId === c.id;
          return {
            name: c.name,
            value: c.value,
            tid: c.id,
            isGroup: false,
            gName: g.name,
            gColor: g.color,
            gTotal: gt,
            itemStyle: {
              color: c.id < 0 ? t.other : mixColor(g.color, t.card, k),
              ...(isHl ? { borderColor: t.fg, borderWidth: 1.5 } : {}),
            },
            emphasis: { itemStyle: { borderColor: g.color, borderWidth: 1.5 } },
          };
        }),
      };
    });
  return {
    tooltip: {
      trigger: "item",
      formatter: (p: any) => {
        const d = p.data;
        if (!d) return "";
        if (d.isGroup)
          return tip(tipTitle(d.name), tipRow(d.gColor, "时长", dur(d.value)), tipSub(`${d.children?.length ?? 0} 项`));
        return tip(
          tipTitle(d.name),
          tipRow(d.gColor, d.gName, dur(d.value)),
          tipSub(`占分类 ${pct(d.value, d.gTotal)}% · 占全部 ${pct(d.value, all)}%`),
        );
      },
    },
    series: [
      {
        id: "tree",
        type: "treemap",
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        squareRatio: 0.5 * (1 + Math.sqrt(5)),
        visibleMin: 80,
        animationDurationUpdate: 400,
        label: {
          show: true,
          position: "insideTopLeft",
          padding: [4, 6],
          overflow: "truncate",
          lineOverflow: "truncate",
          formatter: (p: any) => `{n|${clean(p.name)}}\n{v|${durShort(p.value)}}`,
          rich: {
            n: { fontSize: 11, fontWeight: 500, color: t.fg, lineHeight: 14 },
            v: { fontSize: 10.5, color: t.muted, lineHeight: 13 },
          },
        },
        levels: [
          { itemStyle: { gapWidth: 3, borderWidth: 0, borderColor: t.card, color: t.card } },
          {
            upperLabel: {
              show: true,
              height: 16,
              color: t.muted,
              fontSize: 10,
              fontWeight: 500,
              padding: [0, 4],
              formatter: (p: any) => `${clean(p.name)}  ${durShort(p.value)}`,
            },
            itemStyle: { gapWidth: 1, borderWidth: 2 },
          },
          { itemStyle: { borderWidth: 0, borderRadius: 3 } },
        ],
        data,
      },
    ],
  };
});

const dataOf = (e: ChartEvent) => e.data as { tid?: number; isGroup?: boolean } | undefined;
function onClick(e: ChartEvent) {
  const d = dataOf(e);
  if (!d || d.tid == null) return;
  if (d.isGroup) emit("pick", { id: d.tid, group: true });
  else if (d.tid >= 0) emit("pick", { id: d.tid, group: false });
}
function onMenu(e: ChartEvent) {
  const d = dataOf(e);
  if (d && !d.isGroup && d.tid != null && d.tid >= 0 && e.event) emit("menu", { id: d.tid, event: e.event });
}
function onHover(e: ChartEvent | null) {
  const d = e ? dataOf(e) : undefined;
  emit("hover", d && !d.isGroup && d.tid != null && d.tid >= 0 ? d.tid : null);
}
</script>

<template>
  <Chart
    :option="option"
    :height="height"
    :empty="empty"
    :empty-text="emptyText"
    @click="onClick"
    @contextmenu="onMenu"
    @hover="onHover"
  />
</template>
