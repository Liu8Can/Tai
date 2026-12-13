<script setup lang="ts">
// One dense line of auto insights for the 分类 page: top share, risers / fallers vs the previous window,
// total change, 未分类 share, categories without members. Chips are clickable where a target exists.
import { computed } from "vue";
import { change, dur } from "../../lib/time";
import { durShort } from "../../lib/charts";
import Icon from "../Icon.vue";
import { Skeleton } from "../ui";

export interface InsightCat {
  id: number;
  name: string;
  color: string;
  count: number;
  seconds: number;
  prev: number;
}
const props = defineProps<{
  cats: InsightCat[];
  total: number;
  prevTotal: number;
  /** 本周 / 近 7 天 … */
  label: string;
  /** 上周同期 / 上一周期 */
  prevLabel: string;
  noun: string;
  loading?: boolean;
}>();
const emit = defineEmits<{ open: [id: number] }>();

interface Chip {
  id: string;
  tone: "primary" | "coral" | "neutral";
  icon: string;
  text: string;
  title?: string;
  dot?: string;
  target?: number;
}
const MIN_DIFF = 10 * 60;
const pct = (s: number, t: number) => (t > 0 ? Math.round((s / t) * 100) : 0);

const chips = computed<Chip[]>(() => {
  const out: Chip[] = [];
  const t = props.total;
  if (!(t > 0)) return out;
  const real = props.cats.filter((c) => c.id !== 0);

  // total vs previous window
  const ch = change(t, props.prevTotal);
  out.push({
    id: "total",
    tone: "neutral",
    icon: "clock",
    text:
      ch === null
        ? `${props.label}共 ${durShort(t)}`
        : ch === 0
          ? `${props.label}共 ${durShort(t)} · 与${props.prevLabel}持平`
          : `${props.label}共 ${durShort(t)} · ${ch > 0 ? "▲" : "▼"}${Math.abs(ch)}% 较${props.prevLabel}`,
    title: `${props.prevLabel} ${dur(props.prevTotal)}`,
  });

  // dominant category
  const top = [...real].sort((a, b) => b.seconds - a.seconds)[0];
  if (top && top.seconds > 0) {
    out.push({
      id: "top",
      tone: "primary",
      icon: "pie",
      dot: top.color,
      text: `${top.name}占 ${pct(top.seconds, t)}%`,
      title: `${top.name} · ${dur(top.seconds)}`,
      target: top.id,
    });
  }

  // biggest riser / faller (absolute change, ignoring tiny moves)
  const moves = props.cats
    .map((c) => ({ c, d: c.seconds - c.prev }))
    .filter((m) => Math.abs(m.d) >= MIN_DIFF);
  const up = moves.filter((m) => m.d > 0).sort((a, b) => b.d - a.d)[0];
  const down = moves.filter((m) => m.d < 0).sort((a, b) => a.d - b.d)[0];
  if (up) {
    const p = change(up.c.seconds, up.c.prev);
    out.push({
      id: "up",
      tone: "primary",
      icon: "arrow-up-right",
      dot: up.c.color,
      text: `${up.c.name} +${durShort(up.d)}${p !== null ? `（${p}%）` : ""}`,
      title: `较${props.prevLabel}增加 ${dur(up.d)}`,
      target: up.c.id,
    });
  }
  if (down) {
    out.push({
      id: "down",
      tone: "coral",
      icon: "trend-down",
      dot: down.c.color,
      text: `${down.c.name} −${durShort(-down.d)}`,
      title: `较${props.prevLabel}减少 ${dur(-down.d)}`,
      target: down.c.id,
    });
  }

  // uncategorised share
  const un = props.cats.find((c) => c.id === 0);
  const unPct = un ? pct(un.seconds, t) : 0;
  if (un && unPct >= 5) {
    out.push({
      id: "uncat",
      tone: "coral",
      icon: "inbox",
      text: `未分类占 ${unPct}% · 去归类`,
      title: `${un.count} 个${props.noun}未分类，共 ${dur(un.seconds)}`,
      target: 0,
    });
  }

  // categories with no members
  const bare = real.filter((c) => c.count === 0);
  if (bare.length) {
    out.push({
      id: "bare",
      tone: "neutral",
      icon: "layers",
      text: bare.length === 1 ? `「${bare[0].name}」还没有成员` : `${bare.length} 个分类还没有成员`,
      target: bare.length === 1 ? bare[0].id : undefined,
    });
  }
  return out;
});
</script>

<template>
  <div class="ci-line">
    <Icon name="sparkles" :size="13" class="lead" />
    <template v-if="loading">
      <Skeleton v-for="i in 4" :key="i" :width="90 + i * 14" :height="18" :radius="9" />
    </template>
    <template v-else-if="chips.length">
      <button
        v-for="c in chips"
        :key="c.id"
        type="button"
        class="chip"
        :class="[`t-${c.tone}`, { act: c.target !== undefined }]"
        :title="c.title"
        :disabled="c.target === undefined"
        @click="c.target !== undefined && emit('open', c.target)"
      >
        <i v-if="c.dot" class="dot" :style="{ background: c.dot }" />
        <Icon v-else :name="c.icon" :size="11" />
        <span class="tx">{{ c.text }}</span>
      </button>
    </template>
    <span v-else class="none">{{ label }}还没有记录</span>
  </div>
</template>

<style scoped>
.ci-line {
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
  gap: 5px;
  height: 20px;
  padding: 0 8px;
  border-radius: var(--radius-full);
  border: 1px solid transparent;
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  white-space: nowrap;
  min-width: 0;
  flex: none;
  transition: border-color var(--dur-1), background var(--dur-1);
}
.chip:disabled {
  cursor: default;
}
.chip.act:hover {
  border-color: color-mix(in oklab, currentColor 35%, transparent);
}
.tx {
  overflow: hidden;
  text-overflow: ellipsis;
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  flex: none;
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
.none {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
</style>
