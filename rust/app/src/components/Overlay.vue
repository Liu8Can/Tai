<script setup lang="ts">
// Global context menu, imperative dialogs and toasts, driven by lib/ui.ts + store.toasts.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { dialog, menu, closeMenu, resolveDialog, type MenuItem } from "../lib/ui";
import { toasts } from "../lib/store";
import Icon from "./Icon.vue";
import { Button, Dialog, Input } from "./ui";

// ------------------------------------------------------------- context menu
const menuEl = ref<HTMLDivElement>();
const pos = ref({ x: 0, y: 0 });
const origin = ref("top left");
const activeIdx = ref(-1);
const hasIcons = computed(() => !!menu.value?.items.some((it) => it !== "-" && it.icon));

watch(
  () => menu.value,
  async (m) => {
    activeIdx.value = -1;
    if (!m) return;
    pos.value = { x: m.x, y: m.y };
    origin.value = "top left";
    await nextTick();
    const r = menuEl.value?.getBoundingClientRect();
    if (!r) return;
    const M = 6;
    let x = m.x;
    let y = m.y;
    let ox = "left";
    let oy = "top";
    if (x + r.width > window.innerWidth - M) {
      x = m.x - r.width >= M ? m.x - r.width : window.innerWidth - r.width - M;
      ox = "right";
    }
    if (y + r.height > window.innerHeight - M) {
      y = m.y - r.height >= M ? m.y - r.height : window.innerHeight - r.height - M;
      oy = "bottom";
    }
    pos.value = { x: Math.max(M, x), y: Math.max(M, y) };
    origin.value = `${oy} ${ox}`;
    menuEl.value?.focus();
  },
);

function run(it: MenuItem) {
  if (it.disabled) return;
  closeMenu();
  it.run();
}
const enabledIdx = () => (menu.value?.items ?? []).map((it, i) => (it !== "-" && !it.disabled ? i : -1)).filter((i) => i >= 0);
function moveActive(d: number) {
  const ids = enabledIdx();
  if (!ids.length) return;
  const cur = ids.indexOf(activeIdx.value);
  activeIdx.value = cur < 0 ? (d > 0 ? ids[0] : ids[ids.length - 1]) : ids[(cur + d + ids.length) % ids.length];
}

// ------------------------------------------------------------- dialog
const dlgOpen = computed({
  get: () => !!dialog.value,
  set: (v: boolean) => {
    if (!v && dialog.value) resolveDialog(false);
  },
});
const promptValue = computed({
  get: () => dialog.value?.input ?? "",
  set: (v: string | number) => {
    if (dialog.value) dialog.value.input = String(v);
  },
});

// ------------------------------------------------------------- global keys
function onKey(e: KeyboardEvent) {
  // confirm dialogs: Enter = OK (prompt dialogs handle Enter on the input)
  if (dialog.value && dialog.value.input === undefined && e.key === "Enter" && !e.isComposing) {
    e.preventDefault();
    resolveDialog(true);
    return;
  }
  if (menu.value) {
    switch (e.key) {
      case "Escape":
        e.preventDefault();
        closeMenu();
        return;
      case "ArrowDown":
        e.preventDefault();
        moveActive(1);
        return;
      case "ArrowUp":
        e.preventDefault();
        moveActive(-1);
        return;
      case "Enter":
      case " ": {
        const it = menu.value.items[activeIdx.value];
        if (it && it !== "-") {
          e.preventDefault();
          run(it);
        }
        return;
      }
    }
  }
}
function closeOnEnv() {
  if (menu.value) closeMenu();
}
onMounted(() => {
  window.addEventListener("keydown", onKey);
  window.addEventListener("blur", closeOnEnv);
  window.addEventListener("resize", closeOnEnv);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKey);
  window.removeEventListener("blur", closeOnEnv);
  window.removeEventListener("resize", closeOnEnv);
});

function dismissToast(id: number) {
  toasts.value = toasts.value.filter((t) => t.id !== id);
}
</script>

<template>
  <Teleport to="body">
    <div v-if="menu" class="menu-mask" @click="closeMenu" @contextmenu.prevent="closeMenu" @wheel.passive="closeMenu">
      <div
        ref="menuEl"
        class="menu"
        role="menu"
        tabindex="-1"
        :style="{ left: pos.x + 'px', top: pos.y + 'px', transformOrigin: origin }"
        @click.stop
        @contextmenu.stop.prevent
      >
        <template v-for="(it, i) in menu.items" :key="i">
          <div v-if="it === '-'" class="sep" role="separator" />
          <button
            v-else
            type="button"
            role="menuitem"
            tabindex="-1"
            class="mi"
            :class="{ danger: it.danger, active: i === activeIdx }"
            :disabled="it.disabled"
            @mousemove="activeIdx = i"
            @mouseleave="activeIdx = -1"
            @click="run(it)"
          >
            <Icon v-if="it.icon" :name="it.icon" :size="14" class="mic" />
            <span v-else-if="hasIcons" class="mic-pad" />
            <span class="lbl">{{ it.label }}</span>
            <span v-if="it.shortcut || it.checked" class="rt">
              <span v-if="it.shortcut" class="sc">{{ it.shortcut }}</span>
              <Icon v-if="it.checked" name="check" :size="14" class="chk" />
            </span>
          </button>
        </template>
      </div>
    </div>

    <div class="toasts">
      <TransitionGroup name="toast">
        <div v-for="t in toasts" :key="t.id" class="toast" :class="t.kind" role="status" @click="dismissToast(t.id)">
          <Icon :name="t.kind === 'error' ? 'alert' : 'check-circle'" :size="14" class="tic" />
          <span>{{ t.text }}</span>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>

  <Dialog
    v-model:open="dlgOpen"
    :title="dialog?.title ?? ''"
    :description="dialog?.message"
    :width="360"
    :show-close="false"
  >
    <Input
      v-if="dialog && dialog.input !== undefined"
      v-model="promptValue"
      size="md"
      autofocus
      select-on-focus
      :maxlength="dialog.maxLength"
      :placeholder="dialog.placeholder"
      @enter="resolveDialog(true)"
    />
    <template #footer>
      <Button @click="resolveDialog(false)">取消</Button>
      <Button :variant="dialog?.danger ? 'destructive' : 'primary'" @click="resolveDialog(true)">{{ dialog?.ok ?? "确定" }}</Button>
    </template>
  </Dialog>
</template>

<style scoped>
.menu-mask {
  position: fixed;
  inset: 0;
  z-index: var(--z-menu);
}
.menu {
  position: fixed;
  min-width: 176px;
  max-width: 280px;
  padding: 4px;
  border-radius: var(--radius-lg);
  background: var(--popover);
  color: var(--popover-foreground);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-pop);
  outline: none;
  animation: menu-in var(--dur-2) var(--ease-out);
}
@keyframes menu-in {
  from {
    opacity: 0;
    transform: scale(0.97);
  }
}
.mi {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 26px;
  padding: 0 8px;
  border-radius: var(--radius-sm);
  text-align: left;
  font-size: var(--fs-base);
  color: var(--foreground);
  cursor: default;
}
.mi.active {
  background: var(--hover);
}
.mi:disabled {
  opacity: 0.45;
}
.mic {
  color: var(--muted-foreground);
}
.mi.active .mic {
  color: var(--foreground);
}
.mic-pad {
  width: 14px;
  flex: none;
}
.lbl {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mi.danger,
.mi.danger .mic {
  color: var(--destructive);
}
.mi.danger.active {
  background: var(--destructive-soft);
}
.rt {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding-left: 8px;
}
.sc {
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
}
.chk {
  color: var(--primary-text);
}
.sep {
  height: 1px;
  background: var(--border);
  margin: 4px -4px;
}

.toasts {
  position: fixed;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  z-index: var(--z-toast);
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  gap: 6px;
  pointer-events: none;
}
.toast {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  max-width: 420px;
  padding: 6px 12px 6px 10px;
  border-radius: var(--radius-lg);
  background: var(--popover);
  color: var(--foreground);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-pop);
  font-size: var(--fs-base);
  white-space: pre-wrap;
  pointer-events: auto;
  cursor: pointer;
}
.toast.info .tic {
  color: var(--success);
}
.toast.error .tic {
  color: var(--destructive);
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity var(--dur-2) var(--ease-out), transform var(--dur-2) var(--ease-out);
}
.toast-enter-from {
  opacity: 0;
  transform: translateY(6px) scale(0.98);
}
.toast-leave-to {
  opacity: 0;
}
</style>
