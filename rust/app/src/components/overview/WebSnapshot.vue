<script setup lang="ts">
// Web mini panel: total, category donut, top 5 sites (or a notice when web tracking is off).
import { computed } from "vue";
import { useRouter } from "vue-router";
import type { CategoryTotal, SiteUsage, WebSite, WebSummary } from "../../lib/api";
import { siteName } from "../../lib/actions";
import { webCategoryOf } from "../../lib/store";
import { addDays, change, dur, parseYmd, today, weekStart, ymd } from "../../lib/time";
import Icon from "../Icon.vue";
import { Avatar, Button, Card, Meter, Skeleton } from "../ui";
import { Donut } from "../charts";
import { collapseOther, colorForCategory, webCats } from "../../lib/charts";
import type { Mode, PeriodWords } from "./util";

const props = defineProps<{
  mode: Mode;
  words: PeriodWords;
  /** yyyy-MM-dd: link "view all" to this day/week (past period shown). */
  anchor?: string;
  enabled: boolean;
  summary: WebSummary | null;
  catTotals: CategoryTotal[];
  sites: SiteUsage[];
  loading?: boolean;
}>();
const emit = defineEmits<{ menu: [site: WebSite, ev: MouseEvent] }>();
const router = useRouter();

const total = computed(() => props.summary?.totalSeconds ?? 0);
const prevTotal = computed(() => props.summary?.prevTotalSeconds ?? 0);
/** A day of the previous period (yesterday / last week's Sunday) for the "look at the previous period" link. */
const prevAnchor = computed(() => {
  const base = parseYmd(props.anchor ?? ymd(today()));
  return ymd(props.mode === "day" ? addDays(base, -1) : addDays(weekStart(base), -1));
});
const delta = computed(() => change(total.value, props.summary?.prevTotalSeconds ?? 0));
const items = computed(() => {
  const cats = webCats();
  const all = props.catTotals
    .filter((c) => c.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds)
    .map((c) => ({ id: c.categoryId, name: webCategoryOf(c.categoryId).name, value: c.seconds, color: colorForCategory(c.categoryId, cats) }));
  return collapseOther(all, 6);
});
const catSum = computed(() => items.value.reduce((s, x) => s + x.value, 0));
const maxSite = computed(() => Math.max(1, ...props.sites.map((s) => s.seconds)));
const pct = (v: number, t: number) => (t > 0 ? Math.round((v / t) * 100) : 0);
</script>

<template>
  <Card title="网站" :description="`${words.cur}浏览`" fill class="ws">
    <template #header-right>
      <Button size="sm" variant="ghost" icon-right="right" @click="router.push(`/web?p=${mode}${anchor ? `&d=${anchor}` : ''}`)">查看全部</Button>
    </template>

    <div v-if="!enabled" class="off">
      <span class="off-ic"><Icon name="globe" :size="16" /></span>
      <div class="off-t">网站统计未开启</div>
      <div class="off-d">开启后配合浏览器扩展，可按网站和网页细分浏览时间。</div>
      <Button size="sm" variant="primary" @click="router.push({ path: '/settings', hash: '#web' })">去开启</Button>
    </div>

    <div v-else-if="loading && !summary" class="sk-wrap">
      <Skeleton :width="120" :height="20" />
      <div class="row"><Skeleton circle :height="72" /><Skeleton :count="3" /></div>
      <Skeleton :count="4" :height="14" />
    </div>

    <div v-else-if="!total" class="none">
      <span class="off-ic"><Icon name="globe" :size="16" /></span>
      <template v-if="prevTotal > 0">
        <span>{{ words.noun }}还没有浏览记录</span>
        <span class="faint tnum">{{ words.prev }}浏览了 {{ dur(prevTotal) }} · {{ summary?.prevSites ?? 0 }} 个网站</span>
        <Button size="sm" variant="ghost" icon-right="right" @click="router.push(`/web?p=${mode}&d=${prevAnchor}`)">看{{ words.prev }}</Button>
      </template>
      <template v-else>
        <span>还没有网页记录</span>
        <span class="faint">请确认浏览器扩展已安装</span>
      </template>
    </div>

    <div v-else class="body">
      <div class="top">
        <span class="tot tnum">{{ dur(total) }}</span>
        <span class="faint small tnum">{{ summary?.sites ?? 0 }} 个网站 · {{ summary?.pages ?? 0 }} 个网页</span>
        <span v-if="delta !== null && delta !== 0" class="dl tnum">
          <b :class="delta > 0 ? 'up' : 'down'">{{ delta > 0 ? "▲" : "▼" }}</b>{{ Math.abs(delta) }}%
        </span>
      </div>
      <div class="mid">
        <Donut :items="items" :size="72" @pick="(id: number) => router.push(`/categories/web/${id}`)" />
        <ul class="legend">
          <li v-for="it in items.slice(0, 4)" :key="it.id" :title="`${it.name} · ${dur(it.value)}`">
            <i :style="{ background: it.color }" />
            <span class="truncate">{{ it.name }}</span>
            <span class="faint tnum">{{ pct(it.value, catSum) }}%</span>
          </li>
        </ul>
      </div>
      <div class="sites">
        <button
          v-for="s in sites"
          :key="s.site.id"
          type="button"
          class="site"
          :title="`${siteName(s.site)} · ${dur(s.seconds)}`"
          @click="router.push(`/site/${s.site.id}`)"
          @contextmenu.prevent="emit('menu', s.site, $event)"
        >
          <Avatar kind="site" :file="s.site.iconFile" :name="siteName(s.site)" :size="16" />
          <span class="nm truncate">{{ siteName(s.site) }}</span>
          <Meter class="mt" :value="s.seconds" :max="maxSite" :height="3" />
          <span class="tm tnum">{{ dur(s.seconds, true) }}</span>
        </button>
      </div>
    </div>
  </Card>
</template>

<style scoped>
.ws {
  min-height: 236px;
}
.off,
.none {
  height: 100%;
  min-height: 150px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  text-align: center;
  font-size: 12px;
  color: var(--muted-foreground);
}
.off-ic {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--muted);
}
.off-t {
  color: var(--foreground);
  font-weight: 500;
}
.off-d {
  max-width: 220px;
  font-size: var(--fs-xs);
  margin-bottom: 4px;
}
.sk-wrap {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sk-wrap .row {
  gap: 12px;
}
.body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.top {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}
.tot {
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.dl {
  margin-left: auto;
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.dl b {
  font-size: 9px;
  margin-right: 2px;
}
.dl b.up {
  color: var(--primary-text);
}
.dl b.down {
  color: var(--coral-text);
}
.mid {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}
.legend {
  flex: 1;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: var(--fs-xs);
}
.legend li {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.legend li .truncate {
  flex: 1;
}
.legend i {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
.sites {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--border-soft);
  padding-top: 4px;
}
.site {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 22px;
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
.site:hover {
  background: var(--hover);
}
.nm {
  flex: 1;
}
.mt {
  flex: none;
  width: 40px;
}
.tm {
  flex: none;
  width: 48px;
  text-align: right;
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
</style>
