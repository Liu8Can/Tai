<script setup lang="ts">
// A Popover anchored to an arbitrary viewport point (the pointer position of a chart click).
import { Popover } from "../ui";

withDefaults(defineProps<{ x: number; y: number; width?: number }>(), { width: 240 });
const open = defineModel<boolean>("open", { default: false });
</script>

<template>
  <div class="fp" :style="{ left: x + 'px', top: y + 'px' }">
    <Popover v-model:open="open" placement="bottom" align="start" :offset="8" padding="none" :width="width">
      <template #trigger><span class="pt" /></template>
      <slot />
    </Popover>
  </div>
</template>

<style scoped>
.fp {
  position: fixed;
  width: 0;
  height: 0;
  pointer-events: none;
}
.pt {
  display: block;
  width: 1px;
  height: 1px;
}
</style>
