<script setup lang="ts">
// Butterfly ranking of risers (right, primary) and fallers (left, coral) vs the previous period.
import { computed, onMounted, ref, watch } from "vue";
import AppIcon from "../AppIcon.vue";
import Icon from "../Icon.vue";
import { durShort, type DivergingRow } from "../../lib/charts";
import { dur } from "../../lib/time";

const props = withDefaults(
  defineProps<{
    rows: DivergingRow[];
    height?: number;
    labelWidth?: number;
    emptyText?: string;
  }>(),
  { height: 176, labelWidth: 120, emptyText: "与上期相比没有明显变化" },
);
const emit = defineEmits<{
  pick: [id: number];
  menu: [p: { id: number; event: MouseEvent }];
  hover: [id: number | null];
}>();

const list = computed(() =>
  props.rows
    .map((r) => ({ ...r, diff: r.current - r.previous }))
    .filter((r) => Math.abs(r.diff) >= 60)
    .sort((a, b) => b.diff - a.diff)
    .slice(0, 12),
);
// Lanes are sized by each side's largest change (same px-per-second on both sides); a side with no rows
// collapses instead of leaving half the card blank.
const negMax = computed(() => Math.max(0, ...list.value.map((r) => -r.diff)));
const posMax = computed(() => Math.max(0, ...list.value.map((r) => r.diff)));
const cols = computed(() => {
  const n = negMax.value;
  const p = posMax.value;
  const lane = (v: number) => (v > 0 ? `minmax(88px, ${Math.max(0.25, v / Math.max(n, p)).toFixed(3)}fr)` : "0px");
  return `${lane(n)} var(--lw) ${lane(p)}`;
});
// Only fallers: mirror into a plain "name | bar value" ranking so the values sit next to the names instead of
// at the far end of a wall of coral bars.
const fallOnly = computed(() => list.value.length > 0 && posMax.value === 0);
const rowH = computed(() => Math.max(13, Math.min(22, Math.floor((props.height - 4) / Math.max(1, list.value.length)))));

// grow-in animation on mount and on data change
const grown = ref(false);
function regrow() {
  grown.value = false;
  requestAnimationFrame(() => requestAnimationFrame(() => (grown.value = true)));
}
onMounted(regrow);
watch(() => props.rows, regrow);

const w = (d: number) => (grown.value ? (Math.abs(d) / Math.max(1, d < 0 ? negMax.value : posMax.value)) * 100 : 0) + "%";
const sign = (d: number) => (d >= 0 ? "+" : "−") + durShort(Math.abs(d));
function title(r: DivergingRow & { diff: number }) {
  const p = r.previous > 0 ? `（${r.diff >= 0 ? "+" : "−"}${Math.abs(Math.round((r.diff / r.previous) * 100))}%）` : "（新）";
  return `${r.name}\n上期 ${dur(r.previous)} → 本期 ${dur(r.current)}${p}`;
}
</script>

<template>
  <div class="db" :style="{ height: height + 'px' }">
    <div v-if="!list.length" class="chart-empty"><Icon name="activity" :size="16" class="ce-ic" /><span>{{ emptyText }}</span></div>
    <div v-else class="rows" :class="{ 'fall-only': fallOnly }" :style="{ '--lw': labelWidth + 'px', '--cols': cols }" @mouseleave="emit('hover', null)">
      <div
        v-for="r in list"
        :key="r.id"
        class="row"
        :style="{ height: rowH + 'px' }"
        :title="title(r)"
        @click="emit('pick', r.id)"
        @contextmenu.prevent="emit('menu', { id: r.id, event: $event })"
        @mouseenter="emit('hover', r.id)"
      >
        <div class="lane left">
          <template v-if="r.diff < 0">
            <span class="v neg tnum">{{ sign(r.diff) }}</span>
            <span class="bar neg" :style="{ width: w(r.diff) }" />
          </template>
        </div>
        <div class="spine">
          <AppIcon :file="r.iconFile" :name="r.name" :size="12" />
          <span class="name">{{ r.name }}</span>
          <span v-if="r.previous === 0" class="chip new">新</span>
          <span v-else-if="r.current === 0" class="chip off">未用</span>
        </div>
        <div class="lane right">
          <template v-if="r.diff > 0">
            <span class="bar pos" :style="{ width: w(r.diff) }" />
            <span class="v pos tnum">{{ sign(r.diff) }}</span>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.db {
  width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.chart-empty {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.ce-ic {
  color: var(--subtle-foreground);
}
.rows {
  display: flex;
  flex-direction: column;
  padding: 2px 0;
}
.row {
  display: grid;
  grid-template-columns: var(--cols);
  align-items: center;
  cursor: pointer;
  border-radius: 3px;
}
.row:hover {
  background: var(--hover);
}
.lane {
  display: flex;
  align-items: center;
  height: 100%;
  min-width: 0;
  gap: 4px;
}
.lane.left {
  justify-content: flex-end;
}
.bar {
  display: block;
  height: 60%;
  max-height: 12px;
  min-width: 0;
  opacity: 0.85;
  flex: none;
  max-width: calc(100% - 44px);
  transition: width 400ms var(--ease-out);
}
.bar.neg {
  background: var(--coral);
  border-radius: 2px 0 0 2px;
}
.bar.pos {
  background: var(--primary);
  border-radius: 0 2px 2px 0;
}
.v {
  font-size: 10.5px;
  white-space: nowrap;
  flex: none;
}
.v.neg {
  color: var(--coral-text);
}
.v.pos {
  color: var(--primary-text);
}
.spine {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 4px;
  padding: 0 6px 0 8px;
  min-width: 0;
  border-left: 1px solid var(--border);
  border-right: 1px solid var(--border);
}
.name {
  font-size: 11px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--foreground);
}
.chip {
  flex: none;
  font-size: 9px;
  line-height: 12px;
  padding: 0 3px;
  border-radius: 3px;
}
.chip.new {
  background: var(--primary-soft);
  color: var(--primary-text);
}
.chip.off {
  background: var(--muted);
  color: var(--muted-foreground);
}
.tnum {
  font-variant-numeric: tabular-nums;
}
.fall-only .row {
  grid-template-columns: var(--lw) minmax(0, 1fr);
}
.fall-only .spine {
  order: 1;
  border-left: 0;
}
.fall-only .lane.left {
  order: 2;
  justify-content: flex-start;
}
.fall-only .lane.left .bar {
  order: 1;
  border-radius: 0 2px 2px 0;
}
.fall-only .lane.left .v {
  order: 2;
}
.fall-only .lane.right {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .bar {
    transition: none;
  }
}
</style>
