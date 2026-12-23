<script setup lang="ts">
// Tai brand mark, the "打点纸带 T" logo from design/logo/mark.svg.
// The ticker tape, reduced to a T: the white bar is the tape (one day), the ticks punched on its left are the
// time already recorded, and the navy stem is the needle, the moment being recorded now.
// Below 48 px the ticks would only be a smudge, so the tick-free mark-small.svg is used there.
// Gradient ids get a per-instance prefix, so several marks on one page don't share gradients.
import { computed } from "vue";
import raw from "../../design/logo/mark.svg?raw";
import rawPaused from "../../design/logo/mark-paused.svg?raw";
import rawSmall from "../../design/logo/mark-small.svg?raw";
import rawSmallPaused from "../../design/logo/mark-small-paused.svg?raw";

const props = withDefaults(defineProps<{ size?: number; paused?: boolean }>(), { size: 24, paused: false });

const uid = `lm-${Math.random().toString(36).slice(2, 7)}-`;

const html = computed(() =>
  (props.size < 48 ? (props.paused ? rawSmallPaused : rawSmall) : props.paused ? rawPaused : raw)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<title>[\s\S]*?<\/title>/, "")
    .replace(/tt-/g, uid)
    .replace("<svg ", `<svg width="${props.size}" height="${props.size}" aria-hidden="true" `),
);
</script>

<template>
  <span class="logo-mark" :style="{ width: size + 'px', height: size + 'px' }" v-html="html" />
</template>

<style scoped>
.logo-mark {
  display: block;
  flex: none;
  line-height: 0;
}
.logo-mark :deep(svg) {
  display: block;
}
</style>
