<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{ width?: number | string; height?: number | string; radius?: number | string; circle?: boolean; count?: number }>(),
  { width: "100%", height: 12, radius: 4, circle: false, count: 1 },
);
const px = (v: number | string) => (typeof v === "number" ? v + "px" : v);
const items = computed(() =>
  Array.from({ length: Math.max(1, props.count) }, (_, i) => ({
    width: props.count > 1 && i === props.count - 1 ? "60%" : px(props.circle ? props.height : props.width),
    height: px(props.height),
    borderRadius: props.circle ? "50%" : px(props.radius),
  })),
);
</script>

<template>
  <span v-if="count <= 1" class="ui-skel" :style="items[0]" aria-hidden="true" />
  <span v-else class="ui-skel-stack" :style="{ width: px(width) }" aria-hidden="true">
    <span v-for="(s, i) in items" :key="i" class="ui-skel" :style="s" />
  </span>
</template>

<style scoped>
.ui-skel {
  display: block;
  flex: none;
  max-width: 100%;
  background: linear-gradient(90deg, var(--muted) 0%, var(--hover-strong) 50%, var(--muted) 100%);
  background-size: 200% 100%;
  animation: ui-shimmer 1.4s linear infinite;
}
.ui-skel-stack {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
@keyframes ui-shimmer {
  from {
    background-position: 200% 0;
  }
  to {
    background-position: -200% 0;
  }
}
</style>
