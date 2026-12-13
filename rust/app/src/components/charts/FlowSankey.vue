<script setup lang="ts">
// Category → app flow; link thickness is time.
import { computed } from "vue";
import Chart from "../Chart.vue";
import type { CategoryAppLink } from "../../lib/insights";
import { displayName } from "../../lib/actions";
import { appCats, colorForCategory, durShort, pct, tip, tipRow, tipSub, tipTitle, tokens, type CatMeta, type ChartEvent } from "../../lib/charts";
import { dur } from "../../lib/time";

const props = withDefaults(
  defineProps<{
    links: CategoryAppLink[];
    cats?: CatMeta[];
    height?: number;
    highlightCat?: number | null;
    emptyText?: string;
  }>(),
  { height: 240, highlightCat: null, emptyText: "本周还没有记录" },
);
const emit = defineEmits<{
  pick: [p: { kind: "category" | "app"; id: number }];
  menu: [p: { id: number; event: MouseEvent }];
}>();

const catList = computed(() => props.cats ?? appCats());
const valid = computed(() => props.links.filter((l) => l.seconds > 0));
const empty = computed(() => valid.value.length === 0);

const option = computed(() => {
  const t = tokens();
  const cats = catList.value;
  const name = (id: number) => (id === 0 ? "未分类" : cats.find((c) => c.id === id)?.name ?? "未分类");
  const catTot = new Map<number, number>();
  for (const l of valid.value) catTot.set(l.categoryId, (catTot.get(l.categoryId) ?? 0) + l.seconds);
  const catOrder = [...catTot.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const total = [...catTot.values()].reduce((s, v) => s + v, 0);
  // app may appear under one category only (its own); aggregate defensively
  const appMap = new Map<number, { id: number; cat: number; name: string; v: number }>();
  for (const l of valid.value) {
    const a = appMap.get(l.app.id);
    if (a) a.v += l.seconds;
    else appMap.set(l.app.id, { id: l.app.id, cat: l.categoryId, name: displayName(l.app), v: l.seconds });
  }
  const apps = [...appMap.values()].sort((a, b) => catOrder.indexOf(a.cat) - catOrder.indexOf(b.cat) || b.v - a.v);
  const hl = props.highlightCat;
  const op = (cat: number) => (hl != null && hl !== cat ? 0.2 : 1);
  const label: Record<string, { text: string; v: number; color: string; kind: "category" | "app"; cat: number }> = {};
  const nodes: any[] = [];
  for (const id of catOrder) {
    const color = colorForCategory(id, cats);
    label[`c:${id}`] = { text: name(id), v: catTot.get(id)!, color, kind: "category", cat: id };
    nodes.push({ name: `c:${id}`, depth: 0, itemStyle: { color, borderWidth: 0, borderRadius: 2, opacity: op(id) } });
  }
  for (const a of apps) {
    const color = colorForCategory(a.cat, cats);
    label[`a:${a.id}`] = { text: a.name, v: a.v, color, kind: "app", cat: a.cat };
    nodes.push({ name: `a:${a.id}`, depth: 1, itemStyle: { color, borderWidth: 0, borderRadius: 2, opacity: op(a.cat) } });
  }
  const links = valid.value.map((l) => ({
    source: `c:${l.categoryId}`,
    target: `a:${l.app.id}`,
    value: l.seconds,
    lineStyle: hl != null && hl !== l.categoryId ? { opacity: 0.06 } : undefined,
  }));
  const fmt = (p: any) => {
    const m = label[p.name];
    return m ? `{n|${m.text.replace(/[{}|]/g, "")}} {v|${durShort(m.v)}}` : "";
  };
  const rich = { n: { fontSize: 11, lineHeight: 12, color: t.fg }, v: { fontSize: 10, lineHeight: 12, color: t.muted } };
  // A label line is ~12px; tiny nodes are ~1px tall, so the gap alone must keep neighbouring labels apart.
  const maxNodes = Math.max(catOrder.length, apps.length);
  const gap = Math.max(6, Math.min(12, Math.floor(((props.height - 12) * 0.5) / Math.max(1, maxNodes - 1))));
  const perCat = new Map<number, number>();
  for (const a of apps) perCat.set(a.cat, (perCat.get(a.cat) ?? 0) + 1);
  return {
    tooltip: {
      trigger: "item",
      formatter: (p: any) => {
        if (p.dataType === "edge") {
          const s = label[p.data.source];
          const d = label[p.data.target];
          return tip(tipTitle(`${s?.text ?? ""} → ${d?.text ?? ""}`), tipRow(s?.color ?? null, "时长", dur(p.value)));
        }
        const m = label[p.name];
        if (!m) return "";
        return tip(
          tipTitle(m.text),
          tipRow(m.color, "时长", dur(m.v)),
          tipSub(`占本周 ${pct(m.v, total)}%`),
          m.kind === "category" && tipSub(`仅统计每个分类前 ${Math.max(...perCat.values(), 0)} 个应用`),
        );
      },
    },
    series: [
      {
        id: "flow",
        type: "sankey",
        left: 76,
        right: 150,
        top: 6,
        bottom: 6,
        nodeWidth: 8,
        nodeGap: gap,
        nodeAlign: "justify",
        draggable: false,
        layoutIterations: 0,
        emphasis: { focus: "adjacency" },
        lineStyle: { color: "source", opacity: 0.28, curveness: 0.5 },
        label: { formatter: fmt, rich, overflow: "truncate" },
        // thin nodes stack closer than a text line; drop colliding labels instead of overprinting them
        labelLayout: { hideOverlap: true },
        levels: [
          { depth: 0, label: { position: "left", width: 70, overflow: "truncate", formatter: fmt, rich } },
          { depth: 1, label: { position: "right", width: 142, overflow: "truncate", formatter: fmt, rich } },
        ],
        data: nodes,
        links,
      },
    ],
  };
});

function parse(e: ChartEvent): { kind: "category" | "app"; id: number } | null {
  if ((e.data as any)?.source) return null; // edge
  const m = /^([ca]):(-?\d+)$/.exec(e.name);
  if (!m) return null;
  return { kind: m[1] === "c" ? "category" : "app", id: Number(m[2]) };
}
function onClick(e: ChartEvent) {
  const p = parse(e);
  if (p) emit("pick", p);
}
function onMenu(e: ChartEvent) {
  const p = parse(e);
  if (p && p.kind === "app" && e.event) emit("menu", { id: p.id, event: e.event });
}
</script>

<template>
  <Chart :option="option" :height="height" :empty="empty" :empty-text="emptyText" @click="onClick" @contextmenu="onMenu" />
</template>
