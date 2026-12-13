<script setup lang="ts">
// Icon with a colored letter-avatar fallback when the file is missing.
import { computed, ref, watch } from "vue";
import { iconUrl } from "../lib/api";

const props = withDefaults(defineProps<{ file?: string; name: string; size?: number; radius?: number }>(), { size: 32 });
const broken = ref(false);
const src = computed(() => iconUrl(props.file));
watch(src, () => (broken.value = false));

const hue = computed(() => {
  let h = 0;
  for (const c of props.name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
});
const letter = computed(() => (props.name.trim()[0] ?? "?").toUpperCase());
</script>

<template>
  <span
    class="ai"
    :style="{ width: size + 'px', height: size + 'px', borderRadius: (radius ?? Math.round(size * 0.22)) + 'px' }"
  >
    <img v-if="src && !broken" :src="src" alt="" loading="lazy" decoding="async" @error="broken = true" />
    <span
      v-else
      class="ai-fallback"
      :style="{
        '--ai-h': hue,
        fontSize: Math.max(8, Math.round(size * 0.5)) + 'px',
      }"
      >{{ letter }}</span
    >
  </span>
</template>

<style scoped>
.ai {
  flex: none;
  display: inline-grid;
  place-items: center;
  overflow: hidden;
  vertical-align: middle;
}
.ai img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.ai-fallback {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  font-weight: 600;
  line-height: 1;
  border-radius: inherit;
  background: hsl(var(--ai-h) 60% 50% / 0.14);
  color: hsl(var(--ai-h) 50% 42%);
}
/* dark: lighter glyph + slightly stronger tint for contrast (not :global(html.dark) — that compiles to a bare html rule) */
html.dark .ai-fallback {
  background: hsl(var(--ai-h) 55% 55% / 0.2);
  color: hsl(var(--ai-h) 70% 72%);
}
</style>
