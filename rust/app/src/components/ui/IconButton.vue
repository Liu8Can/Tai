<script setup lang="ts">
import Icon from "../Icon.vue";
import type { Size } from "./types";

const props = withDefaults(
  defineProps<{
    icon: string;
    size?: Size;
    variant?: "ghost" | "outline" | "default";
    active?: boolean;
    disabled?: boolean;
    title: string;
    danger?: boolean;
  }>(),
  { size: "md", variant: "ghost", active: false, disabled: false, danger: false },
);
const emit = defineEmits<{ click: [e: MouseEvent] }>();
const iconSize = { sm: 12, md: 14, lg: 16 } as const;
function onClick(e: MouseEvent) {
  if (!props.disabled) emit("click", e);
}
</script>

<template>
  <button
    type="button"
    class="ui-ib"
    :class="[`v-${variant}`, `s-${size}`, { active, danger }]"
    :disabled="disabled"
    :title="title"
    :aria-label="title"
    :aria-pressed="active || undefined"
    @click="onClick"
  >
    <Icon :name="icon" :size="iconSize[size]" />
  </button>
</template>

<style scoped>
.ui-ib {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: var(--h-md);
  height: var(--h-md);
  border-radius: var(--radius-md);
  color: var(--muted-foreground);
  border: 1px solid transparent;
  transition: background var(--dur-1), color var(--dur-1), border-color var(--dur-1);
}
.s-sm {
  width: var(--h-sm);
  height: var(--h-sm);
  border-radius: 5px;
}
.s-lg {
  width: var(--h-lg);
  height: var(--h-lg);
}
.ui-ib:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 1px;
  border-radius: var(--radius-md);
}
.ui-ib:hover {
  background: var(--hover);
  color: var(--foreground);
}
.ui-ib:active,
.ui-ib.active {
  background: var(--hover-strong);
  color: var(--foreground);
}
.v-outline {
  border-color: var(--border);
}
.v-default {
  background: var(--card);
  border-color: var(--border);
  box-shadow: var(--shadow-xs);
  color: var(--foreground);
}
.v-default:hover {
  background: var(--muted);
}
.danger:hover {
  color: var(--destructive);
  background: var(--destructive-soft);
}
.ui-ib:disabled {
  opacity: 0.4;
  pointer-events: none;
}
</style>
