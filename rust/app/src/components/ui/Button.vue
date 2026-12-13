<script setup lang="ts">
import Icon from "../Icon.vue";
import type { ButtonVariant, Size } from "./types";

const props = withDefaults(
  defineProps<{
    variant?: ButtonVariant;
    size?: Size;
    icon?: string;
    iconRight?: string;
    loading?: boolean;
    disabled?: boolean;
    block?: boolean;
    type?: "button" | "submit";
    title?: string;
  }>(),
  { variant: "default", size: "md", loading: false, disabled: false, block: false, type: "button" },
);
const emit = defineEmits<{ click: [e: MouseEvent] }>();
const iconSize = { sm: 12, md: 14, lg: 14 } as const;

function onClick(e: MouseEvent) {
  if (props.disabled || props.loading) return;
  emit("click", e);
}
</script>

<template>
  <button
    :type="type"
    class="ui-btn"
    :class="[`v-${variant}`, `s-${size}`, { block, busy: loading }]"
    :disabled="disabled || loading"
    :title="title"
    @click="onClick"
  >
    <span v-if="loading" class="spin" />
    <Icon v-else-if="icon" :name="icon" :size="iconSize[size]" />
    <slot />
    <Icon v-if="iconRight" :name="iconRight" :size="iconSize[size]" />
  </button>
</template>

<style scoped>
.ui-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: none;
  height: var(--h-md);
  padding: 0 10px;
  border-radius: var(--radius-md);
  font-size: var(--fs-base);
  font-weight: var(--fw-medium);
  line-height: 1;
  white-space: nowrap;
  color: var(--foreground);
  border: 1px solid transparent;
  transition: background var(--dur-1), color var(--dur-1), border-color var(--dur-1);
}
.ui-btn:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 1px;
  border-radius: var(--radius-md);
}
.s-sm {
  height: var(--h-sm);
  padding: 0 8px;
  gap: 4px;
  font-size: var(--fs-sm);
  border-radius: 5px;
}
.s-lg {
  height: var(--h-lg);
  padding: 0 12px;
  font-size: var(--fs-md);
}
.block {
  width: 100%;
}
.v-default {
  background: var(--card);
  border-color: var(--border);
  box-shadow: var(--shadow-xs);
}
.v-default:hover {
  background: var(--muted);
}
.v-default:active {
  background: var(--hover-strong);
}
.v-primary {
  background: var(--primary);
  color: var(--primary-foreground);
}
.v-primary:hover {
  background: var(--primary-hover);
}
.v-secondary {
  background: var(--secondary);
  color: var(--secondary-foreground);
}
.v-secondary:hover {
  background: linear-gradient(var(--hover-strong), var(--hover-strong)), var(--secondary);
}
.v-ghost {
  background: transparent;
  color: var(--muted-foreground);
}
.v-ghost:hover {
  background: var(--hover);
  color: var(--foreground);
}
.v-ghost:active {
  background: var(--hover-strong);
}
.v-outline {
  background: transparent;
  border-color: var(--border);
}
.v-outline:hover {
  background: var(--hover);
}
.v-soft {
  background: var(--primary-soft);
  color: var(--primary-text);
}
.v-soft:hover {
  background: color-mix(in oklab, var(--primary) 20%, transparent);
}
.v-destructive {
  background: var(--destructive);
  color: var(--destructive-foreground);
}
.v-destructive:hover {
  background: color-mix(in oklab, var(--destructive) 90%, black);
}
.v-link {
  height: auto;
  padding: 0;
  background: none;
  border: 0;
  color: var(--primary-text);
}
.v-link:hover {
  text-decoration: underline;
}
.ui-btn:disabled {
  opacity: 0.5;
  pointer-events: none;
}
.spin {
  width: 12px;
  height: 12px;
  flex: none;
  border-radius: 50%;
  border: 1.5px solid currentColor;
  border-right-color: transparent;
  animation: ui-spin 600ms linear infinite;
}
@keyframes ui-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
