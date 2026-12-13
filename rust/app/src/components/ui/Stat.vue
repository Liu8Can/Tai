<script setup lang="ts">
import { computed } from "vue";
import Icon from "../Icon.vue";
import Skeleton from "./Skeleton.vue";

const props = withDefaults(
  defineProps<{
    label: string;
    value: string | number;
    unit?: string;
    delta?: number | null;
    deltaInverse?: boolean;
    deltaLabel?: string;
    hint?: string;
    icon?: string;
    variant?: "card" | "plain";
    size?: "md" | "sm";
    loading?: boolean;
    interactive?: boolean;
  }>(),
  { delta: undefined, deltaInverse: false, deltaLabel: "较上期", variant: "card", size: "md", loading: false, interactive: false },
);
defineEmits<{ click: [e: MouseEvent] }>();

const tone = computed(() => {
  const d = props.delta;
  if (d === undefined || d === null || d === 0) return "flat";
  const good = d > 0 !== props.deltaInverse;
  return good ? "good" : "bad";
});
</script>

<template>
  <div class="ui-stat" :class="[`v-${variant}`, `s-${size}`, { interactive }]" @click="$emit('click', $event)">
    <div class="main">
      <div class="r1">
        <Icon v-if="icon" :name="icon" :size="14" class="ic" />
        <span class="lb truncate">{{ label }}</span>
      </div>
      <div class="r2">
        <Skeleton v-if="loading" :width="80" :height="18" />
        <template v-else>
          <span class="kpi-num val truncate">{{ value }}</span>
          <span v-if="unit" class="unit">{{ unit }}</span>
        </template>
      </div>
      <slot name="footer">
        <div v-if="delta !== undefined || hint" class="r3">
          <template v-if="delta !== undefined">
            <span v-if="delta === null" class="muted">上期无数据</span>
            <span v-else-if="delta === 0" class="muted">持平</span>
            <template v-else>
              <span class="chip tnum" :class="tone">
                <Icon :name="delta > 0 ? 'arrow-up-right' : 'arrow-down-right'" :size="11" :stroke="2" />{{ Math.abs(delta) }}%
              </span>
              <span class="muted truncate">{{ deltaLabel }}</span>
            </template>
          </template>
          <span v-if="hint" class="muted truncate">{{ hint }}</span>
        </div>
      </slot>
    </div>
    <div v-if="$slots.spark" class="spark"><slot name="spark" /></div>
  </div>
</template>

<style scoped>
.ui-stat {
  display: flex;
  align-items: stretch;
  gap: 10px;
  min-width: 0;
}
.v-card {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: 10px 12px;
  min-height: 74px;
}
.interactive {
  cursor: pointer;
  transition: border-color var(--dur-1);
}
.v-card.interactive:hover {
  border-color: var(--input-strong);
}
/* value keeps its full width; the sparkline shrinks (down to 40px) instead of the number truncating */
.main {
  flex: 1 0 auto;
  min-width: 0;
  max-width: 100%;
  display: flex;
  flex-direction: column;
}
.r1 {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 16px;
  min-width: 0;
}
.ic {
  color: var(--muted-foreground);
}
.lb {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  line-height: var(--lh-snug);
}
.r2 {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin-top: 6px;
  min-width: 0;
  min-height: 25px;
}
.s-sm .val {
  font-size: var(--fs-xl);
}
.s-sm .r2 {
  min-height: 23px;
}
.unit {
  font-size: var(--fs-base);
  color: var(--muted-foreground);
  flex: none;
}
.r3 {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 16px;
  margin-top: 4px;
  font-size: var(--fs-xs);
  min-width: 0;
  white-space: nowrap;
  overflow: hidden; /* never run under the sparkline; long delta labels ellipsize */
}
.muted {
  color: var(--muted-foreground);
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 16px;
  padding: 0 4px;
  border-radius: var(--radius-sm);
  font-weight: var(--fw-medium);
  flex: none;
}
.chip.good {
  color: var(--success);
  background: var(--success-soft);
}
.chip.bad {
  color: var(--coral-text);
  background: var(--coral-soft);
}
.main:has(+ .spark) {
  max-width: calc(100% - 50px);
}
/* label/hint rows don't size the column (they truncate), only the value does */
.r1,
.r3 {
  contain: inline-size;
}
.spark {
  align-self: flex-end;
  flex: 1 1 0;
  max-width: 88px;
  min-width: 40px;
  height: 30px;
}
</style>
