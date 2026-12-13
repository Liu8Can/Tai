<script setup lang="ts">
// Overview hero: total screen time + delta + trend sparkline + top app.
import { computed } from "vue";
import { useRouter } from "vue-router";
import type { App, AppUsage } from "../../lib/api";
import { displayName } from "../../lib/actions";
import { change, dur } from "../../lib/time";
import { Avatar, Skeleton } from "../ui";
import { Sparkline } from "../charts";
import type { Mode, PeriodWords } from "./util";

const props = defineProps<{
  mode: Mode;
  words: PeriodWords;
  total: number;
  prevTotal: number;
  appCount: number;
  top: AppUsage | null;
  trend: number[];
  /** Label under the sparkline start, e.g. "近 14 天". */
  trendLabel: string;
  loading?: boolean;
}>();
const emit = defineEmits<{ menu: [app: App, ev: MouseEvent] }>();
const router = useRouter();

const delta = computed(() => change(props.total, props.prevTotal));
const trendAvg = computed(() => {
  const past = props.trend.slice(0, -1).filter((v) => v > 0);
  return past.length ? past.reduce((a, b) => a + b, 0) / past.length : 0;
});
</script>

<template>
  <section class="hero">
    <div class="lb">{{ words.cur }}屏幕时间</div>
    <div class="r-num">
      <Skeleton v-if="loading" :width="150" :height="30" />
      <template v-else>
        <span class="big">{{ dur(total) }}</span>
        <span class="delta tnum" :title="`${words.prev} ${dur(prevTotal)}`">
          <template v-if="delta === null"><b class="up">新</b></template>
          <template v-else-if="delta === 0">持平</template>
          <template v-else>
            <b :class="delta > 0 ? 'up' : 'down'">{{ delta > 0 ? "▲" : "▼" }}</b> {{ Math.abs(delta) }}%
          </template>
          <span class="faint">比{{ words.prev }}</span>
        </span>
      </template>
    </div>
    <div class="sub faint tnum">
      <template v-if="!loading">
        {{ appCount }} 个应用<template v-if="trendAvg"> · {{ mode === "day" ? "日均" : "周均" }} {{ dur(trendAvg, true) }}</template>
      </template>
    </div>
    <div class="spark">
      <Skeleton v-if="loading" :height="36" :radius="6" />
      <Sparkline v-else :values="trend" :height="36" />
      <div class="axis faint"><span>{{ trendLabel }}</span><span>{{ words.noun }}</span></div>
    </div>
    <div class="top">
      <span class="faint">最常用</span>
      <Skeleton v-if="loading" :width="120" :height="14" />
      <button
        v-else-if="top"
        type="button"
        class="top-app"
        :title="`查看「${displayName(top.app)}」详情`"
        @click="router.push(`/app/${top.app.id}`)"
        @contextmenu.prevent="emit('menu', top.app, $event)"
      >
        <Avatar :file="top.app.iconFile" :name="displayName(top.app)" :size="16" />
        <span class="truncate nm">{{ displayName(top.app) }}</span>
        <span class="tnum muted">{{ dur(top.seconds, true) }}</span>
      </button>
      <span v-else class="muted">还没有记录</span>
    </div>
  </section>
</template>

<style scoped>
.hero {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  background:
    radial-gradient(120% 90% at 100% 0%, var(--primary-softer), transparent 65%),
    var(--card);
  overflow: hidden;
}
.lb {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.r-num {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-top: 4px;
  min-height: 34px;
}
.big {
  font-family: var(--font-display);
  font-size: 30px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.delta {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  white-space: nowrap;
}
.delta b {
  font-weight: 600;
  font-size: 10px;
}
.delta b.up {
  color: var(--primary-text);
}
.delta b.down {
  color: var(--coral-text);
}
.sub {
  font-size: var(--fs-xs);
  min-height: 16px;
  margin-top: 2px;
}
.spark {
  margin-top: auto;
  padding-top: 8px;
}
.axis {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  margin-top: 2px;
}
.top {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border-soft);
  font-size: var(--fs-sm);
  height: 30px;
}
.top-app {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 2px 6px;
  margin-left: -2px;
  border-radius: var(--radius-sm);
  font: inherit;
  color: var(--foreground);
  background: transparent;
  cursor: pointer;
}
.top-app:hover {
  background: var(--hover);
}
.nm {
  font-weight: 500;
}
</style>
