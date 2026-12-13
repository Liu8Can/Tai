<script setup lang="ts">
import { ref } from "vue";
import Icon from "../Icon.vue";
import type { TabOption } from "./types";
import { useIndicator } from "./useIndicator";

const props = withDefaults(defineProps<{ options: TabOption<any>[]; size?: "sm" | "md"; bordered?: boolean }>(), {
  size: "md",
  bordered: true,
});
const model = defineModel<string | number>();
const emit = defineEmits<{ change: [v: any] }>();
const list = ref<HTMLElement>();
const { style, ready } = useIndicator(list, () => [model.value, props.options.map((o) => o.count)]);

function pick(o: TabOption<any>) {
  if (o.disabled || o.value === model.value) return;
  model.value = o.value;
  emit("change", o.value);
}
</script>

<template>
  <div class="ui-tabs" :class="[`s-${size}`, { bordered }]">
    <div ref="list" class="list" role="tablist">
      <button
        v-for="o in options"
        :key="String(o.value)"
        type="button"
        role="tab"
        class="tab"
        :data-active="o.value === model ? 'true' : undefined"
        :aria-selected="o.value === model"
        :disabled="o.disabled"
        @click="pick(o)"
      >
        <Icon v-if="o.icon" :name="o.icon" :size="14" />
        <span>{{ o.label }}</span>
        <span v-if="o.count !== undefined" class="cnt tnum">{{ o.count }}</span>
      </button>
      <span class="ind" :class="{ ready }" :style="style" />
    </div>
    <div v-if="$slots.right" class="right"><slot name="right" /></div>
  </div>
</template>

<style scoped>
.ui-tabs {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  height: var(--h-lg);
}
.s-sm {
  height: var(--h-md);
}
.bordered {
  border-bottom: 1px solid var(--border);
}
.list {
  position: relative;
  display: flex;
  align-items: stretch;
  gap: 14px;
  height: 100%;
  min-width: 0;
}
.tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 2px;
  font-size: var(--fs-base);
  color: var(--muted-foreground);
  white-space: nowrap;
  transition: color var(--dur-1);
}
.s-sm .tab {
  font-size: 12px;
}
.tab:hover {
  color: var(--foreground);
}
.tab[data-active="true"] {
  color: var(--foreground);
  font-weight: var(--fw-medium);
}
.tab:disabled {
  opacity: 0.4;
  pointer-events: none;
}
.cnt {
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
  font-weight: 400;
}
.tab[data-active="true"] .cnt {
  color: var(--muted-foreground);
}
.ind {
  position: absolute;
  left: 0;
  bottom: -1px;
  height: 2px;
  border-radius: 2px;
  background: var(--primary);
  pointer-events: none;
}
.ind.ready {
  transition: transform var(--dur-3) var(--ease-spring), width var(--dur-3) var(--ease-spring), opacity var(--dur-2);
}
.right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>
