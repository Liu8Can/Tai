<script setup lang="ts">
// Tiny fixed popover anchored at a screen point (the hour bar that was clicked). The generic ui/Popover needs a
// trigger element, and ECharts bars are canvas pixels, so this local one positions at the pointer instead.
import { nextTick, onBeforeUnmount, ref, watch } from "vue";

const props = defineProps<{ at: { x: number; y: number } | null }>();
const emit = defineEmits<{ close: [] }>();
const el = ref<HTMLElement>();
const pos = ref({ left: -9999, top: -9999 });

function place() {
  const p = props.at;
  const box = el.value?.getBoundingClientRect();
  if (!p || !box) return;
  const M = 6;
  let left = p.x - box.width / 2;
  let top = p.y - box.height - 10;
  if (top < M) top = p.y + 12;
  left = Math.max(M, Math.min(left, window.innerWidth - box.width - M));
  top = Math.max(M, Math.min(top, window.innerHeight - box.height - M));
  pos.value = { left, top };
}
function onDown(e: PointerEvent) {
  if (el.value?.contains(e.target as Node)) return;
  emit("close");
}
function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") emit("close");
}
function close() {
  emit("close");
}
function bind(on: boolean) {
  const f = on ? window.addEventListener : window.removeEventListener;
  f("pointerdown", onDown as EventListener, true);
  f("keydown", onKey as EventListener, true);
  f("scroll", close, true);
  f("resize", close);
  f("blur", close);
}
watch(
  () => props.at,
  async (v, old) => {
    if (v && !old) {
      // Defer so the click that opened us does not immediately close it.
      setTimeout(() => props.at && bind(true));
    } else if (!v && old) bind(false);
    if (v) {
      pos.value = { left: -9999, top: -9999 };
      await nextTick();
      place();
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => bind(false));
</script>

<template>
  <Teleport to="body">
    <Transition name="hp">
      <div v-if="at" ref="el" class="hp" :style="{ left: pos.left + 'px', top: pos.top + 'px' }">
        <slot />
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.hp {
  position: fixed;
  z-index: var(--z-popover);
  min-width: 168px;
  max-width: 260px;
  padding: 8px 10px;
  background: var(--popover);
  color: var(--popover-foreground);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-pop);
  font-size: 12px;
}
.hp-enter-active,
.hp-leave-active {
  transition: opacity var(--dur-2) var(--ease-out), transform var(--dur-2) var(--ease-out);
}
.hp-enter-from,
.hp-leave-to {
  opacity: 0;
  transform: translateY(3px);
}
</style>
