<script setup lang="ts">
// Period switch (日/周/月/年) + previous/next + label + 今天. Clamped to 2020..today.
import { computed, onBeforeUnmount, onMounted } from "vue";
import { canShift, periodLabel, rangeOf, shift, today, ymd, type Period } from "../lib/time";
import { dialog, menu } from "../lib/ui";
import { Button, IconButton, Segmented } from "./ui";

const props = withDefaults(defineProps<{ periods?: Period[]; hotkeys?: boolean; size?: "sm" | "md" }>(), {
  periods: () => ["day", "week", "month", "year"],
  hotkeys: false,
  size: "md",
});
const period = defineModel<Period>("period", { required: true });
const anchor = defineModel<Date>("anchor", { required: true });

const names: Record<Period, string> = { day: "日", week: "周", month: "月", year: "年" };
const todayTip: Record<Period, string> = { day: "回到今天", week: "回到本周", month: "回到本月", year: "回到今年" };
const options = computed(() => props.periods.map((p) => ({ value: p, label: names[p] })));
const label = computed(() => periodLabel(period.value, anchor.value));
const range = computed(() => rangeOf(period.value, anchor.value));
const rangeTitle = computed(() => `${ymd(range.value.start)} ~ ${ymd(range.value.end)}`);
const containsToday = computed(() => {
  const t = today();
  return range.value.start <= t && t <= range.value.end;
});
const canPrev = computed(() => canShift(period.value, anchor.value, -1));
const canNext = computed(() => canShift(period.value, anchor.value, 1));

function go(n: number) {
  if (!canShift(period.value, anchor.value, n)) return;
  let next = shift(period.value, anchor.value, n);
  if (next > today()) next = today();
  anchor.value = next;
}
function setPeriod(p: string | number | undefined) {
  period.value = p as Period;
  anchor.value = today();
}
function goToday() {
  if (!containsToday.value) anchor.value = today();
}

function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  if (t?.closest("input, textarea, [contenteditable='true']")) return;
  if (dialog.value || menu.value || e.ctrlKey || e.altKey || e.metaKey) return;
  if (document.querySelector(".ui-dlg-mask")) return;
  if (e.key === "ArrowLeft") {
    if (t?.closest('[role="radiogroup"], [role="listbox"]')) return;
    e.preventDefault();
    go(-1);
  } else if (e.key === "ArrowRight") {
    if (t?.closest('[role="radiogroup"], [role="listbox"]')) return;
    e.preventDefault();
    go(1);
  } else if (e.key === "t" || e.key === "T") {
    goToday();
  }
}
onMounted(() => props.hotkeys && window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));
</script>

<template>
  <div class="pn" :class="`s-${size}`">
    <!-- leftmost + only when away from today: appearing never shifts the arrows under the cursor, and the bar
         no longer reads "今天 › 今天" -->
    <Button
      v-if="size === 'md' && !containsToday"
      size="sm"
      variant="ghost"
      icon="history"
      class="today"
      :title="todayTip[period] + '（T）'"
      @click="goToday"
      >今天</Button
    >
    <Segmented v-if="periods.length > 1" :model-value="period" :options="options" size="sm" @update:model-value="setPeriod" />
    <div class="nav">
      <IconButton icon="left" size="sm" title="上一段" :disabled="!canPrev" @click="go(-1)" />
      <span class="label tnum" :title="rangeTitle">{{ label }}</span>
      <IconButton icon="right" size="sm" title="下一段" :disabled="!canNext" @click="go(1)" />
    </div>
  </div>
</template>

<style scoped>
.pn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: var(--h-md);
  flex: none;
}
.nav {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.label {
  min-width: 104px;
  padding: 0 2px;
  text-align: center;
  font-size: var(--fs-base);
  font-weight: var(--fw-medium);
  color: var(--foreground);
  white-space: nowrap;
}
.s-sm {
  height: var(--h-sm);
  gap: 6px;
}
.s-sm .label {
  min-width: 96px;
  font-size: var(--fs-sm);
}
.today {
  color: var(--primary-text);
}
</style>
