<script setup lang="ts">
// Tiny HTML bar distribution; the "you are here" bar is the only coloured one when `highlight` is set.
import { computed, ref } from "vue";
import { durShort } from "../../lib/charts";

const props = withDefaults(
  defineProps<{
    values: number[];
    labels?: string[];
    height?: number;
    color?: string;
    mutedColor?: string;
    highlight?: number | null;
    format?: (v: number, i: number) => string;
    titles?: string[];
    emptyText?: string;
  }>(),
  { height: 128, color: "var(--primary)", mutedColor: "var(--chart-other)", highlight: undefined, emptyText: "这段时间没有记录" },
);
const emit = defineEmits<{ pick: [index: number] }>();

const hover = ref<number | null>(null);
const max = computed(() => Math.max(0, ...props.values));
const empty = computed(() => !(max.value > 0));
const gap = computed(() => (props.values.length <= 12 ? 6 : props.values.length <= 24 ? 2 : 1));
const fmt = (v: number, i: number) => (props.format ? props.format(v, i) : durShort(v));
const hasHl = computed(() => props.highlight !== undefined);
const barColor = (i: number) => (!hasHl.value || props.highlight === i ? props.color : props.mutedColor);
const barH = (v: number) => (v > 0 ? `max(2px, ${(v / max.value) * 100}%)` : "1px");
</script>

<template>
  <div class="mb" :class="{ pad: !empty }" :style="{ height: height + 'px' }">
    <div v-if="empty" class="chart-empty">{{ emptyText }}</div>
    <template v-else>
      <div class="bars" :style="{ gap: gap + 'px' }" @mouseleave="hover = null">
        <div
          v-for="(v, i) in values"
          :key="i"
          class="slot"
          :title="titles?.[i]"
          @mouseenter="hover = i"
          @click="emit('pick', i)"
        >
          <span
            v-if="hover === i || (hasHl && highlight === i)"
            class="val tnum"
            :class="{ hl: hasHl && highlight === i }"
            :style="{ bottom: `calc(${v > 0 ? (v / max) * 100 : 0}% + 2px)` }"
            >{{ fmt(v, i) }}</span
          >
          <span
            class="bar"
            :class="{ zero: !(v > 0), dim: !hasHl }"
            :style="{ height: barH(v), background: v > 0 ? barColor(i) : undefined }"
          />
        </div>
      </div>
      <div v-if="labels" class="labels" :style="{ gap: gap + 'px' }">
        <span v-for="(_, i) in values" :key="i" class="lab">{{ labels[i] ?? "" }}</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.mb {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
}
.mb.pad {
  padding-top: 14px;
}
.chart-empty {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--muted-foreground);
}
.bars {
  flex: 1;
  display: flex;
  align-items: flex-end;
  min-height: 0;
}
.slot {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  cursor: pointer;
}
.bar {
  display: block;
  width: 100%;
  max-width: 28px;
  border-radius: 2px 2px 0 0;
  transition: height 400ms var(--ease-out), opacity 120ms;
}
.bar.dim {
  opacity: 0.85;
}
.slot:hover .bar {
  opacity: 1;
}
.bar.zero {
  background: var(--chart-grid);
  border-radius: 0;
}
.val {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  font-size: 10.5px;
  line-height: 12px;
  white-space: nowrap;
  color: var(--muted-foreground);
  pointer-events: none;
}
.val.hl {
  color: var(--primary-text);
  font-weight: 600;
}
.tnum {
  font-variant-numeric: tabular-nums;
}
.labels {
  display: flex;
  height: 16px;
  align-items: flex-end;
}
.lab {
  flex: 1;
  min-width: 0;
  text-align: center;
  font-size: 10px;
  line-height: 12px;
  color: var(--subtle-foreground);
  white-space: nowrap;
  overflow: visible;
}
@media (prefers-reduced-motion: reduce) {
  .bar {
    transition: none;
  }
}
</style>
