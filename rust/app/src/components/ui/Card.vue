<script setup lang="ts">
import { computed, useSlots } from "vue";
import Skeleton from "./Skeleton.vue";

const props = withDefaults(
  defineProps<{
    title?: string;
    description?: string;
    padding?: "none" | "sm" | "md";
    interactive?: boolean;
    fill?: boolean;
    bodyClass?: string;
    loading?: boolean;
  }>(),
  { padding: "md", interactive: false, fill: false, loading: false },
);
defineEmits<{ click: [e: MouseEvent] }>();
const slots = useSlots();
const hasHeader = computed(() => !!(props.title || slots["header-left"] || slots["header-right"]));
</script>

<template>
  <section class="ui-card" :class="[`p-${padding}`, { interactive, fill }]" @click="$emit('click', $event)">
    <header v-if="hasHeader" class="hd">
      <slot name="header-left">
        <h3 v-if="title" class="t">{{ title }}</h3>
        <span v-if="description" class="d">{{ description }}</span>
      </slot>
      <div v-if="$slots['header-right']" class="hr"><slot name="header-right" /></div>
    </header>
    <div class="bd" :class="bodyClass">
      <div v-if="loading" class="ld"><Skeleton :count="3" /></div>
      <slot v-else />
    </div>
    <footer v-if="$slots.footer" class="ft"><slot name="footer" /></footer>
  </section>
</template>

<style scoped>
.ui-card {
  min-width: 0;
  background: var(--card);
  color: var(--card-foreground);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.p-md {
  padding: var(--card-p);
}
.p-sm {
  padding: 10px;
}
.fill {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.fill > .bd {
  flex: 1;
  min-height: 0;
}
.hd {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 22px;
  margin-bottom: 10px;
  min-width: 0;
}
.p-none > .hd {
  padding: 12px 14px 0;
}
.t {
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: var(--lh-snug);
  white-space: nowrap;
}
/* light-on-dark text renders optically heavier; ease the title weight in dark mode */
html.dark .t {
  font-weight: 550;
  color: color-mix(in srgb, var(--card-foreground) 92%, transparent);
}
.d {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  margin-left: 2px;
}
.hr {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.p-none > .bd > .ld {
  padding: 12px 14px;
}
.ft {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--border-soft);
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  display: flex;
  align-items: center;
  gap: 8px;
}
.p-none > .ft {
  margin-top: 0;
  padding: 8px 14px;
}
.interactive {
  cursor: pointer;
  transition: border-color var(--dur-1);
}
.interactive:hover {
  border-color: var(--input-strong);
}
</style>
