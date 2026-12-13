<script setup lang="ts">
// One dense category tile: emoji, name, member count, window time + delta + share meter, daily sparkline.
import { computed } from "vue";
import { iconUrl } from "../../lib/api";
import { change, dur } from "../../lib/time";
import { durShort } from "../../lib/charts";
import Icon from "../Icon.vue";
import { IconButton, Meter } from "../ui";
import { Sparkline } from "../charts";
import { kindNoun, type Kind } from "./data";

const props = defineProps<{
  kind: Kind;
  id: number;
  name: string;
  color: string;
  iconFile?: string;
  count: number;
  seconds: number;
  /** same-length previous window (for the delta chip) */
  prev?: number;
  /** window total across all categories */
  total: number;
  /** short window label: 本周 / 7 天 / 30 天 */
  label?: string;
  prevLabel?: string;
  spark: number[];
  directoryMatch?: boolean;
  /** pulse when hovered from the overview legend */
  highlight?: boolean;
}>();
const emit = defineEmits<{ open: []; menu: [e: MouseEvent] }>();

const uncat = computed(() => props.id === 0);
const share = computed(() => (props.total > 0 ? Math.round((props.seconds / props.total) * 100) : 0));
const src = computed(() => iconUrl(props.iconFile));
const sparkTitle = computed(() => `近 ${props.spark.length} 天 · 共 ${dur(props.spark.reduce((a, b) => a + b, 0))}`);
const delta = computed(() => (props.prev === undefined ? undefined : change(props.seconds, props.prev)));
const deltaTitle = computed(() => `${props.prevLabel ?? "上期"} ${dur(props.prev ?? 0)}`);

function onMenu(e: MouseEvent) {
  if (uncat.value) return;
  emit("menu", e);
}
</script>

<template>
  <div
    class="cc"
    :class="{ uncat, hl: highlight }"
    :style="{ '--c': color }"
    role="button"
    tabindex="0"
    @click="emit('open')"
    @keydown.enter="emit('open')"
    @contextmenu.prevent="onMenu"
  >
    <div class="r1">
      <span class="emo">
        <img v-if="src" :src="src" alt="" />
        <Icon v-else :name="uncat ? 'inbox' : 'tag'" :size="13" />
      </span>
      <span class="nm truncate" :title="name">{{ name }}</span>
      <IconButton v-if="!uncat" class="more" icon="more" size="sm" title="更多操作" @click.stop="emit('menu', $event)" />
    </div>
    <div class="r2 truncate">
      {{ count }} 个{{ kindNoun(kind) }}<template v-if="directoryMatch"> · 目录匹配</template>
    </div>
    <div class="r3">
      <span class="wk tnum">{{ label ?? "本周" }} <b>{{ seconds > 0 ? durShort(seconds) : "—" }}</b></span>
      <span v-if="delta !== undefined && (seconds > 0 || (prev ?? 0) > 0)" class="dl tnum" :title="deltaTitle">
        <template v-if="delta === null">新</template>
        <template v-else-if="delta === 0">持平</template>
        <template v-else><i :class="delta > 0 ? 'up' : 'down'">{{ delta > 0 ? "▲" : "▼" }}</i>{{ Math.abs(delta) }}%</template>
      </span>
      <span class="pc tnum">{{ share }}%</span>
    </div>
    <Meter :value="seconds" :max="total || 1" :color="color" :height="3" :title="`占${label ?? '本周'} ${share}%`" />
    <div class="sp" :title="sparkTitle">
      <Sparkline :values="spark" :height="22" :color="color" :stroke-width="1.25" />
    </div>
  </div>
</template>

<style scoped>
.cc {
  position: relative;
  height: 118px;
  padding: 10px 10px 8px 12px;
  border-radius: var(--radius-lg);
  background: var(--card);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-card);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  cursor: pointer;
  transition: border-color var(--dur-1), box-shadow var(--dur-2), transform var(--dur-2) var(--ease-out);
}
/* left colour bar: a pseudo-element, because dark --shadow-card is `none` and `none, inset …` is invalid */
.cc::before {
  content: "";
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--c);
}
.cc:hover {
  border-color: var(--input-strong);
  box-shadow: var(--shadow-sm);
}
.cc:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 1px;
}
.cc.hl {
  border-color: color-mix(in oklab, var(--c) 55%, var(--border));
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--c) 14%, transparent);
}
.cc.uncat {
  border-style: dashed;
  box-shadow: none;
  background: transparent;
}
.cc.uncat::before {
  display: none;
}
.cc.uncat:hover {
  background: var(--card);
}
.r1 {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 24px;
  min-width: 0;
}
.emo {
  width: 24px;
  height: 24px;
  flex: none;
  border-radius: 6px;
  display: grid;
  place-items: center;
  background: color-mix(in oklab, var(--c) 15%, transparent);
  color: var(--muted-foreground);
}
.emo img {
  width: 16px;
  height: 16px;
}
.nm {
  flex: 1;
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: var(--lh-snug);
}
.more {
  opacity: 0;
  transition: opacity var(--dur-1);
}
.cc:hover .more,
.more:focus-visible {
  opacity: 1;
}
.r2 {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  line-height: 16px;
}
.r3 {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-top: 2px;
  font-size: 12px;
  color: var(--muted-foreground);
}
.r3 b {
  color: var(--foreground);
  font-weight: 600;
}
.dl {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  white-space: nowrap;
}
.dl i {
  font-style: normal;
  font-size: 9px;
  margin-right: 1px;
}
.dl i.up {
  color: var(--primary-text);
}
.dl i.down {
  color: var(--coral-text);
}
.pc {
  margin-left: auto;
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.sp {
  margin-top: auto;
  height: 22px;
}
</style>
