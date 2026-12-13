<script setup lang="ts">
// 专注时段: SessionStrip (1 day or 7 days) + list of today's blocks.
import { computed } from "vue";
import { useRouter } from "vue-router";
import type { App } from "../../lib/api";
import type { FocusBlock } from "../../lib/insights";
import { displayName } from "../../lib/actions";
import { dur } from "../../lib/time";
import { Avatar, Card, Skeleton } from "../ui";
import { SessionStrip } from "../charts";
import { hh2, sumBy, type Mode, type PeriodWords } from "./util";

const props = defineProps<{ mode: Mode; words: PeriodWords; days: string[]; blocks: FocusBlock[]; loading?: boolean }>();
const emit = defineEmits<{ menu: [app: App, ev: MouseEvent] }>();
const router = useRouter();

const list = computed(() =>
  props.mode === "day"
    ? [...props.blocks].sort((a, b) => b.endHour - b.startHour - (a.endHour - a.startHour) || b.seconds - a.seconds).slice(0, 4).sort((a, b) => a.startHour - b.startHour)
    : [],
);
const total = computed(() => sumBy(props.blocks, (b) => b.seconds));
const stripH = computed(() => props.days.length * ((props.days.length === 1 ? 22 : 12) + 4) + 18);

function pick(b: FocusBlock) {
  if (b.topApp) router.push(`/app/${b.topApp.id}`);
}
</script>

<template>
  <Card title="专注时段" description="连续 ≥20 分钟/小时" fill>
    <template #header-right>
      <span v-if="blocks.length" class="faint small tnum">{{ blocks.length }} 段 · {{ dur(total, true) }}</span>
    </template>
    <Skeleton v-if="loading && !blocks.length" :height="stripH" :radius="6" />
    <SessionStrip v-else :blocks="blocks" :days="days" :empty-text="`${words.noun}还没有专注时段`" @pick="pick" />
    <ul v-if="list.length" class="fl">
      <li v-for="b in list" :key="`${b.date}-${b.startHour}`">
        <button
          type="button"
          class="it"
          :disabled="!b.topApp"
          @click="pick(b)"
          @contextmenu.prevent="b.topApp && emit('menu', b.topApp, $event)"
        >
          <span class="when tnum">{{ hh2(b.startHour) }}–{{ hh2(b.endHour) }}</span>
          <span class="d faint tnum">{{ dur(b.seconds, true) }}</span>
          <template v-if="b.topApp">
            <Avatar :file="b.topApp.iconFile" :name="displayName(b.topApp)" :size="14" />
            <span class="nm truncate">{{ displayName(b.topApp) }}</span>
          </template>
        </button>
      </li>
    </ul>
  </Card>
</template>

<style scoped>
.fl {
  list-style: none;
  margin: 8px 0 0;
  padding: 6px 0 0;
  border-top: 1px solid var(--border-soft);
}
.it {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 24px;
  padding: 0 4px;
  margin: 0 -4px;
  border-radius: var(--radius-sm);
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--foreground);
  text-align: left;
  cursor: pointer;
}
.it:disabled {
  cursor: default;
}
.it:not(:disabled):hover {
  background: var(--hover);
}
.when {
  flex: none;
  width: 84px;
  font-weight: 500;
}
.d {
  flex: none;
  width: 44px;
  font-size: var(--fs-sm);
}
.nm {
  flex: 1;
}
</style>
