<script setup lang="ts">
// Horizontal strip of the N most used apps (config IndexPageFrequentUseNum + 1).
import { useRouter } from "vue-router";
import type { App, AppUsage } from "../../lib/api";
import { displayName } from "../../lib/actions";
import { categoryOf } from "../../lib/store";
import { dur } from "../../lib/time";
import { Avatar, Meter, Skeleton } from "../ui";

defineProps<{ items: AppUsage[]; total: number; count: number; loading?: boolean }>();
const emit = defineEmits<{ menu: [app: App, ev: MouseEvent] }>();
const router = useRouter();
const color = (a: App) => (a.categoryId ? categoryOf(a.categoryId).color : "var(--chart-uncategorized)");
const pct = (s: number, t: number) => (t > 0 ? Math.round((s / t) * 100) : 0);
</script>

<template>
  <section class="fs" :style="{ '--n': count }">
    <template v-if="loading && !items.length">
      <Skeleton v-for="k in count" :key="k" class="sk" :height="40" :radius="6" />
    </template>
    <div v-else-if="!items.length" class="empty-line">还没有记录，去用会儿电脑吧</div>
    <button
      v-for="(u, i) in items"
      v-else
      :key="u.app.id"
      type="button"
      class="it"
      :title="`${displayName(u.app)} · ${dur(u.seconds)} · 占 ${pct(u.seconds, total)}%`"
      @click="router.push(`/app/${u.app.id}`)"
      @contextmenu.prevent="emit('menu', u.app, $event)"
    >
      <Avatar :file="u.app.iconFile" :name="displayName(u.app)" :size="24" />
      <span class="tx">
        <span class="nm truncate">{{ displayName(u.app) }}</span>
        <span class="tm tnum">{{ dur(u.seconds, true) }}<span class="pc">{{ pct(u.seconds, total) }}%</span></span>
      </span>
      <span class="rk tnum">#{{ i + 1 }}</span>
      <Meter class="mt" :value="u.seconds" :max="total || 1" :height="2" :color="color(u.app)" :track="false" />
    </button>
    <div v-if="!loading && items.length && items.length < count" class="rest faint">
      {{ items.length === 1 ? "目前只用了这 1 个应用" : `目前只用了这 ${items.length} 个应用` }}
    </div>
  </section>
</template>

<style scoped>
.fs {
  display: flex;
  gap: 4px;
  min-width: 0;
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}
.sk {
  flex: 1 1 0;
  min-width: 120px;
}
/* one slot per configured app, so a lone app does not stretch over the whole row */
.it {
  position: relative;
  flex: 0 1 calc((100% - (var(--n) - 1) * 4px) / var(--n));
  min-width: 120px;
  height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px 0 8px;
  border-radius: var(--radius-md);
  background: transparent;
  font: inherit;
  color: var(--foreground);
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  transition: background var(--dur-1, 0.12s);
}
.it + .it::before {
  content: "";
  position: absolute;
  left: -2px;
  top: 10px;
  bottom: 10px;
  width: 1px;
  background: var(--border-soft);
}
.it:hover {
  background: var(--muted);
}
.it:hover::before,
.it:hover + .it::before {
  opacity: 0;
}
.tx {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
  line-height: 1.25;
}
.nm {
  font-size: 12px;
  font-weight: 500;
}
.tm {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.pc {
  margin-left: 6px;
  font-size: 10.5px;
  color: var(--subtle-foreground);
}
.rk {
  position: absolute;
  top: 4px;
  right: 6px;
  font-size: 10px;
  color: var(--subtle-foreground);
}
.mt {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 3px;
}
.rest {
  flex: 1;
  min-width: 0;
  align-self: center;
  padding-left: 12px;
  border-left: 1px dashed var(--border-soft);
  font-size: var(--fs-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.empty-line {
  flex: 1;
  height: 44px;
  display: grid;
  place-items: center;
  font-size: 12px;
  color: var(--muted-foreground);
}
</style>
