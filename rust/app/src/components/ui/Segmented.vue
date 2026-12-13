<script setup lang="ts">
import { ref } from "vue";
import Icon from "../Icon.vue";
import type { SegOption } from "./types";
import { useIndicator } from "./useIndicator";

const props = withDefaults(defineProps<{ options: SegOption<any>[]; size?: "sm" | "md"; block?: boolean }>(), {
  size: "md",
  block: false,
});
const model = defineModel<string | number>();
const emit = defineEmits<{ change: [v: any] }>();

const track = ref<HTMLElement>();
const { style, ready } = useIndicator(track, () => [model.value, props.options.length]);

function pick(o: SegOption<any>) {
  if (o.disabled || o.value === model.value) return;
  model.value = o.value;
  emit("change", o.value);
}
function onKey(e: KeyboardEvent) {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  e.preventDefault();
  const opts = props.options.filter((o) => !o.disabled);
  if (!opts.length) return;
  const i = opts.findIndex((o) => o.value === model.value);
  const n = e.key === "ArrowRight" ? (i + 1) % opts.length : (i - 1 + opts.length) % opts.length;
  pick(opts[n]);
}
</script>

<template>
  <div ref="track" class="ui-seg" :class="[`s-${size}`, { block }]" role="radiogroup" tabindex="0" @keydown="onKey">
    <span class="ind" :class="{ ready }" :style="style" />
    <button
      v-for="o in options"
      :key="String(o.value)"
      type="button"
      tabindex="-1"
      role="radio"
      class="it"
      :class="{ icononly: !o.label }"
      :data-active="o.value === model ? 'true' : undefined"
      :aria-checked="o.value === model"
      :disabled="o.disabled"
      :title="o.title"
      @click="pick(o)"
    >
      <Icon v-if="o.icon" :name="o.icon" :size="size === 'sm' ? 12 : 14" />
      <span v-if="o.label">{{ o.label }}</span>
    </button>
  </div>
</template>

<style scoped>
.ui-seg {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
  height: var(--h-md);
  padding: 2px;
  border-radius: var(--radius-md);
  background: var(--muted);
}
.ui-seg:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 1px;
  border-radius: var(--radius-md);
}
.s-sm {
  height: var(--h-sm);
}
.block {
  display: flex;
  width: 100%;
}
.block .it {
  flex: 1;
}
.ind {
  position: absolute;
  left: 0;
  top: 2px;
  bottom: 2px;
  z-index: 0;
  border-radius: 4px;
  background: var(--pill-bg);
  box-shadow: var(--shadow-xs);
  pointer-events: none;
}
.ind.ready {
  transition: transform var(--dur-3) var(--ease-spring), width var(--dur-3) var(--ease-spring), opacity var(--dur-2);
}
.it {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 22px;
  padding: 0 10px;
  border-radius: 4px;
  font-size: var(--fs-base);
  font-weight: var(--fw-medium);
  line-height: 1;
  white-space: nowrap;
  color: var(--muted-foreground);
  transition: color var(--dur-1);
}
.s-sm .it {
  height: 18px;
  padding: 0 8px;
  font-size: var(--fs-sm);
}
.it.icononly {
  width: 22px;
  padding: 0;
}
.s-sm .it.icononly {
  width: 18px;
}
.it:hover,
.it[data-active="true"] {
  color: var(--foreground);
}
.it:disabled {
  opacity: 0.4;
  pointer-events: none;
}
</style>
