<script setup lang="ts">
// 应用页洞察条: up to 3 chips computed locally (04-pages §2.3):
// biggest riser · new apps · peak hour. Hidden entirely when nothing applies. Chips never restate a KPI tile:
// 深夜 is always a KPI and 高峰时段 is the day-period KPI, so those are not repeated here.
import { computed } from "vue";
import type { AppCompare, DayRhythm, NewApp } from "../../lib/insights";
import { displayName } from "../../lib/actions";
import { dur, type Period } from "../../lib/time";
import Icon from "../Icon.vue";
import { Avatar } from "../ui";
import { isSystemProcess } from "./useWindowWidth";

const props = defineProps<{
  period: Period;
  compare: AppCompare[];
  newApps: NewApp[];
  /** 24 hourly seconds (summed over the range). */
  hourTotals: number[];
  rhythm: DayRhythm[];
  prevLabel: string;
}>();
const emit = defineEmits<{
  app: [id: number];
  newApps: [];
  peak: [hour: number, e: MouseEvent];
}>();

interface Chip {
  id: "riser" | "new" | "peak" | "late";
  tone: "primary" | "neutral" | "coral";
  icon: string;
  text: string;
  title: string;
  iconFile?: string;
  name?: string;
  click?: (e: MouseEvent) => void;
}

const chips = computed<Chip[]>(() => {
  const out: Chip[] = [];
  // 1. biggest riser (gain >= 10 min)
  const risers = props.compare
    .filter((c) => !isSystemProcess(c.app.name) && c.current > c.previous)
    .sort((a, b) => b.current - b.previous - (a.current - a.previous));
  const r = risers[0];
  if (r && r.current - r.previous >= 600) {
    const diff = r.current - r.previous;
    const name = displayName(r.app);
    out.push({
      id: "riser",
      tone: "primary",
      icon: "trend",
      text: `▲ ${name} 多用 ${dur(diff, true)}`,
      title: r.previous > 0
        ? `${name}：${props.prevLabel} ${dur(r.previous)} → 本期 ${dur(r.current)}`
        : `${name}：${props.prevLabel}没有使用，本期 ${dur(r.current)}`,
      iconFile: r.app.iconFile,
      name,
      click: () => emit("app", r.app.id),
    });
  }
  // 2. new apps
  const n = props.newApps.length;
  if (n > 0) {
    const names = props.newApps
      .slice()
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 3)
      .map((a) => displayName(a.app))
      .join("、");
    out.push({
      id: "new",
      tone: "neutral",
      icon: "plus",
      text: `新增 ${n} 个应用`,
      title: `首次出现：${names}${n > 3 ? " 等" : ""}\n点击筛选新应用`,
      click: () => emit("newApps"),
    });
  }
  // 3. peak hour
  const tot = props.hourTotals.reduce((s, v) => s + v, 0);
  if (props.period !== "day" && tot > 0 && props.hourTotals.length === 24) {
    let h = 0;
    props.hourTotals.forEach((v, i) => v > props.hourTotals[h] && (h = i));
    const share = Math.round((props.hourTotals[h] / tot) * 100);
    out.push({
      id: "peak",
      tone: "neutral",
      icon: "zap",
      text: `高峰 ${h} 时`,
      title: `${h}:00–${h + 1}:00 最活跃，累计 ${dur(props.hourTotals[h])}（${share}%）`,
    });
  }
  return out.slice(0, 3);
});
</script>

<template>
  <div v-if="chips.length" class="il">
    <Icon name="sparkles" :size="13" class="lead" />
    <button
      v-for="c in chips"
      :key="c.id"
      type="button"
      class="chip"
      :class="[`t-${c.tone}`, { act: !!c.click }]"
      :title="c.title"
      :disabled="!c.click"
      @click="c.click?.($event)"
    >
      <Avatar v-if="c.iconFile !== undefined && c.name" :file="c.iconFile" :name="c.name" :size="13" />
      <Icon v-else :name="c.icon" :size="11" />
      <span class="tx">{{ c.text }}</span>
    </button>
  </div>
</template>

<style scoped>
.il {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  min-width: 0;
  overflow: hidden;
}
.lead {
  color: var(--subtle-foreground);
  flex: none;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 7px;
  border-radius: var(--radius-full);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  white-space: nowrap;
  min-width: 0;
  border: 1px solid transparent;
  transition: border-color var(--dur-1), background var(--dur-1);
}
.chip:disabled {
  cursor: default;
}
.tx {
  overflow: hidden;
  text-overflow: ellipsis;
}
.t-primary {
  background: var(--primary-soft);
  color: var(--primary-text);
}
.t-neutral {
  background: var(--muted);
  color: var(--muted-foreground);
}
.t-coral {
  background: var(--coral-soft);
  color: var(--coral-text);
}
.chip.act:hover {
  border-color: color-mix(in oklab, currentColor 35%, transparent);
}
</style>
