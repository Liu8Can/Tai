<script setup lang="ts">
import { computed } from "vue";
import Icon from "../Icon.vue";
import type { BadgeVariant } from "./types";

const props = withDefaults(
  defineProps<{ variant?: BadgeVariant; size?: "sm" | "md"; color?: string; dot?: boolean; icon?: string }>(),
  { variant: "secondary", size: "md", dot: false },
);
const custom = computed(() =>
  props.color
    ? {
        background: `color-mix(in oklab, ${props.color} 14%, transparent)`,
        color: `color-mix(in oklab, ${props.color} 75%, var(--foreground))`,
        "--dot": props.color,
      }
    : undefined,
);
</script>

<template>
  <span class="ui-badge" :class="[color ? 'v-custom' : `v-${variant}`, `s-${size}`]" :style="custom">
    <span v-if="dot" class="bdot" />
    <Icon v-if="icon" :name="icon" :size="11" />
    <slot />
  </span>
</template>

<style scoped>
.ui-badge {
  --dot: currentColor;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  height: 18px;
  padding: 0 6px;
  border-radius: var(--radius-sm);
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  line-height: 1;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
}
.s-sm {
  height: 16px;
  padding: 0 5px;
  font-size: var(--fs-xs);
}
.bdot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dot);
  flex: none;
}
.v-default {
  background: var(--foreground);
  color: var(--background);
}
.v-secondary {
  background: var(--muted);
  color: var(--muted-foreground);
}
.v-outline {
  border: 1px solid var(--border);
  color: var(--muted-foreground);
}
.v-primary {
  background: var(--primary-soft);
  color: var(--primary-text);
  --dot: var(--primary);
}
.v-success {
  background: var(--success-soft);
  color: var(--success);
}
.v-warning {
  background: var(--warning-soft);
  color: var(--warning);
}
.v-destructive {
  background: var(--destructive-soft);
  color: var(--destructive);
}
.v-coral {
  background: var(--coral-soft);
  color: var(--coral-text);
  --dot: var(--coral);
}
</style>
