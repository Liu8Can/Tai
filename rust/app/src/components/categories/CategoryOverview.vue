<script setup lang="ts">
// 分类构成: Sunburst (or FlowSankey for apps) beside a daily stacked trend, plus a ranked category legend with the
// change vs the previous window. Hovering the legend / trend cross-highlights every chart and the category cards.
import { computed, ref, watch } from "vue";
import type { CategoryBucket } from "../../lib/api";
import type { CategoryAppLink } from "../../lib/insights";
import { change, dur } from "../../lib/time";
import { durShort } from "../../lib/charts";
import { Card, ColorDot, Segmented, Skeleton } from "../ui";
import { FlowSankey, StackedTimeline, Sunburst, type CatMeta, type HierGroup } from "../charts";
import type { Kind, LegendRow } from "./data";

const props = defineProps<{
  kind: Kind;
  groups: HierGroup[];
  links: CategoryAppLink[];
  cats: CatMeta[];
  legend: LegendRow[];
  total: number;
  loading: boolean;
  /** daily category buckets for the trend view */
  series: CategoryBucket[];
  /** 本周 / 近 7 天 … */
  label: string;
  prevLabel: string;
}>();
const emit = defineEmits<{
  pickCategory: [id: number];
  pickItem: [id: number];
  menu: [id: number, e: MouseEvent];
  hoverCat: [id: number | null];
  pickDay: [time: string];
}>();

const H = 240;
const KEY = "tai.categories.chart";
type Mode = "sun" | "flow";
const saved = sessionStorage.getItem(KEY);
const mode = ref<Mode>(saved === "flow" ? "flow" : "sun");
watch(mode, (v) => sessionStorage.setItem(KEY, v));
const modes = [
  { value: "sun", label: "旭日", icon: "pie" },
  { value: "flow", label: "流向", icon: "activity" },
];
const view = computed<Mode>(() => (props.kind === "web" ? "sun" : mode.value));
const title = computed(() => `${props.label}分类构成`);

const hoverCat = ref<number | null>(null);
function setHover(id: number | null) {
  hoverCat.value = id;
  emit("hoverCat", id);
}
const shown = computed(() => props.legend.filter((r) => r.seconds > 0));
const pct = (s: number) => (props.total > 0 ? Math.round((s / props.total) * 100) : 0);
const flowLinks = computed(() => props.links.filter((l) => l.seconds > 0));
const description = computed(() =>
  props.total > 0 ? `${props.label}共 ${durShort(props.total)} · ${shown.value.length} 个分类` : "",
);
const delta = (r: LegendRow) => change(r.seconds, r.prev ?? 0);
const deltaTitle = (r: LegendRow) => `${props.prevLabel} ${dur(r.prev ?? 0)}`;
const emptyText = computed(() => `${props.label}还没有记录`);

function onSun(p: { kind: "group" | "leaf"; id: number }) {
  if (p.kind === "group") emit("pickCategory", p.id);
  else if (p.id >= 0) emit("pickItem", p.id);
}
function onFlow(p: { kind: "category" | "app"; id: number }) {
  if (p.kind === "category") emit("pickCategory", p.id);
  else emit("pickItem", p.id);
}
</script>

<template>
  <Card :title="title" :description="description" class="ov">
    <template v-if="kind === 'app'" #header-right>
      <Segmented v-model="mode" :options="modes" size="sm" />
    </template>
    <div class="body" :class="view">
      <div class="chart">
        <Skeleton v-if="loading" :height="H" :radius="6" />
        <Sunburst
          v-else-if="view === 'sun'"
          :groups="groups"
          :height="H"
          :center-sub="label"
          :highlight-cat="hoverCat"
          :empty-text="emptyText"
          @pick="onSun"
          @menu="(p) => emit('menu', p.id, p.event)"
        />
        <FlowSankey
          v-else
          :links="flowLinks"
          :cats="cats"
          :height="H"
          :highlight-cat="hoverCat"
          :empty-text="emptyText"
          @pick="onFlow"
          @menu="(p) => emit('menu', p.id, p.event)"
        />
      </div>
      <div v-if="view === 'sun'" class="trend">
        <div class="th">
          <span>每日分布</span>
          <span class="tnum">近 {{ series.length }} 天</span>
        </div>
        <Skeleton v-if="loading" :height="H - 22" :radius="6" />
        <StackedTimeline
          v-else
          :buckets="series"
          :cats="cats"
          kind="day"
          :height="H - 22"
          :legend="false"
          :highlight-cat="hoverCat"
          empty-text="这段时间没有记录"
          @hover-cat="(id) => setHover(id)"
          @pick="(p) => emit('pickDay', p.time)"
        />
      </div>
      <div class="legend scroll-thin" @mouseleave="setHover(null)">
        <template v-if="loading">
          <Skeleton v-for="i in 6" :key="i" :height="12" :width="`${90 - i * 6}%`" />
        </template>
        <template v-else-if="shown.length">
          <div class="lh">
            <span>分类</span><span class="tnum">时长</span><span class="tnum">变化</span><span class="tnum">占比</span>
          </div>
          <button
            v-for="r in shown"
            :key="r.id"
            type="button"
            class="lr"
            :class="{ on: hoverCat === r.id, dim: hoverCat !== null && hoverCat !== r.id }"
            :title="`${r.name} · ${dur(r.seconds)}`"
            @mouseenter="setHover(r.id)"
            @focus="setHover(r.id)"
            @click="emit('pickCategory', r.id)"
          >
            <span class="ln">
              <ColorDot :color="r.color" shape="square" :size="8" />
              <span class="truncate">{{ r.name }}</span>
            </span>
            <span class="tnum lv">{{ durShort(r.seconds) }}</span>
            <span class="tnum ld" :title="deltaTitle(r)">
              <template v-if="delta(r) === null"><span class="new">新</span></template>
              <template v-else-if="delta(r) === 0">持平</template>
              <template v-else>
                <i :class="(delta(r) ?? 0) > 0 ? 'up' : 'down'">{{ (delta(r) ?? 0) > 0 ? "▲" : "▼" }}</i>{{ Math.abs(delta(r) ?? 0) }}%
              </template>
            </span>
            <span class="tnum lp">{{ pct(r.seconds) }}%</span>
            <i class="bar" :style="{ width: pct(r.seconds) + '%', '--c': r.color }" />
          </button>
        </template>
        <div v-else class="lempty">{{ emptyText }}</div>
      </div>
    </div>
  </Card>
</template>

<style scoped>
.body {
  display: grid;
  /* sun: ring | daily trend | legend; flow: sankey | legend */
  grid-template-columns: 260px minmax(0, 1fr) minmax(240px, 300px);
  gap: 16px;
  align-items: stretch;
}
.body.flow {
  grid-template-columns: minmax(0, 1fr) minmax(240px, 300px);
}
.chart,
.trend {
  min-width: 0;
}
.trend {
  display: flex;
  flex-direction: column;
  padding-left: 16px;
  border-left: 1px solid var(--border-soft);
}
.th {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 22px;
  flex: none;
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
}
.legend {
  height: 240px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-left: 14px;
  border-left: 1px solid var(--border-soft);
}
.legend > .ui-skel,
.legend > .lempty {
  margin-top: 8px;
}
.lh,
.lr {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 52px 48px 32px;
  align-items: center;
  gap: 8px;
  padding: 0 6px;
}
.lh {
  height: 22px;
  flex: none;
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
}
.lh span:not(:first-child),
.lv,
.ld,
.lp {
  text-align: right;
}
.ld {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  white-space: nowrap;
}
.ld i {
  font-style: normal;
  margin-right: 1px;
  font-size: 9px;
}
.ld i.up {
  color: var(--primary-text);
}
.ld i.down {
  color: var(--coral-text);
}
.ld .new {
  color: var(--primary-text);
}
.lr {
  position: relative;
  height: 24px;
  flex: none;
  border-radius: var(--radius-sm);
  font-size: 12px;
  text-align: left;
  transition: background var(--dur-1), opacity var(--dur-1);
}
.lr:hover,
.lr.on {
  background: var(--hover);
}
.lr.dim {
  opacity: 0.55;
}
.ln {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.lv {
  color: var(--foreground);
}
.lp {
  color: var(--muted-foreground);
  font-size: var(--fs-xs);
}
/* share as a soft data bar behind the row (reads as a value, not as an underline) */
.bar {
  position: absolute;
  left: 0;
  top: 3px;
  bottom: 3px;
  max-width: 100%;
  border-radius: var(--radius-sm);
  background: color-mix(in oklab, var(--c) 13%, transparent);
  pointer-events: none;
  z-index: 0;
}
.lr > span {
  position: relative;
  z-index: 1;
}
.lempty {
  font-size: 12px;
  color: var(--muted-foreground);
  text-align: center;
  padding-top: 100px;
}
@media (max-width: 1179px) {
  .body {
    grid-template-columns: 220px minmax(0, 1fr) minmax(220px, 260px);
    gap: 12px;
  }
  .body.flow {
    grid-template-columns: minmax(0, 1fr) minmax(220px, 260px);
  }
  .legend,
  .trend {
    padding-left: 10px;
  }
}
@media (max-width: 899px) {
  .body,
  .body.flow {
    grid-template-columns: 200px minmax(0, 1fr);
  }
  .legend {
    display: none;
  }
}
</style>
