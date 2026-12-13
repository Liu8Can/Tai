<script setup lang="ts">
// 热门网页: top 12 pages by time. Click opens the URL; right-click menu.
import { computed } from "vue";
import { useRouter } from "vue-router";
import { api } from "../../lib/api";
import type { TopPage } from "../../lib/insights";
import { fail, toast } from "../../lib/store";
import { dur } from "../../lib/time";
import { copyText, openMenu } from "../../lib/ui";
import { Avatar, Card, Meter, Skeleton } from "../ui";
import { avatarName, shortTime } from "./webUtil";

const props = defineProps<{ pages: TopPage[]; loading?: boolean }>();
const router = useRouter();

const max = computed(() => Math.max(1, ...props.pages.map((p) => p.seconds)));
const titleOf = (p: TopPage) => p.title?.trim() || p.url;
const pathOf = (p: TopPage) => {
  try {
    const u = new URL(p.url);
    return u.hostname + (u.pathname === "/" ? "" : u.pathname);
  } catch {
    return p.domain;
  }
};

function open(p: TopPage) {
  api.openUrl(p.url).catch(fail);
}
function menu(e: MouseEvent, p: TopPage) {
  openMenu(e, [
    { label: "打开网页", icon: "external", run: () => open(p) },
    { label: "复制网址", icon: "copy", run: () => copyText(p.url).then(() => toast("已复制"), fail) },
    { label: "复制标题", icon: "copy", disabled: !p.title, run: () => copyText(p.title).then(() => toast("已复制"), fail) },
    "-",
    { label: "查看网站", icon: "chart", disabled: !p.siteId, run: () => router.push(`/site/${p.siteId}`) },
  ]);
}
</script>

<template>
  <Card title="热门网页" :description="pages.length ? `前 ${pages.length} 个 · 按停留时长` : undefined" fill>
    <Skeleton v-if="loading" :height="16" :count="7" />
    <div v-else-if="!pages.length" class="none">暂无</div>
    <ol v-else class="list scroll-thin" :style="{ '--rows': Math.ceil(pages.length / 2) }">
      <li
        v-for="(p, i) in pages"
        :key="p.url"
        :title="`${titleOf(p)}\n${p.url}\n最近访问 ${shortTime(p.lastVisit)}`"
        @click="open(p)"
        @contextmenu.prevent="menu($event, p)"
      >
        <span class="rk tnum">{{ i + 1 }}</span>
        <Avatar kind="site" :file="p.siteIcon" :name="avatarName(p.domain)" :size="14" />
        <span class="tt truncate">
          <span class="ttl">{{ titleOf(p) }}</span>
          <span class="dm">{{ pathOf(p) }}</span>
        </span>
        <Meter class="mt" :value="p.seconds" :max="max" :height="3" />
        <span class="sec tnum">{{ dur(p.seconds, true) }}</span>
        <span class="vs tnum">{{ p.visits }} 次</span>
      </li>
    </ol>
  </Card>
</template>

<style scoped>
.none {
  height: 120px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--muted-foreground);
}
.list {
  list-style: none;
  margin: 0 -6px;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}
li {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 28px;
  padding: 0 6px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}
li:hover {
  background: var(--hover);
}
li:hover .ttl {
  color: var(--primary-text);
}
.rk {
  width: 14px;
  text-align: right;
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
  flex: none;
}
.tt {
  flex: 1;
  font-size: 12px;
}
.ttl {
  transition: color var(--dur-1);
}
.dm {
  margin-left: 6px;
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.mt {
  width: 60px;
  flex: none;
}
.sec {
  width: 52px;
  text-align: right;
  font-size: 12px;
  flex: none;
}
.vs {
  width: 44px;
  text-align: right;
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
  flex: none;
}
/* W: sits next to the 220px treemap → scroll; R/N: full width → two columns, ranked top-down */
@media (min-width: 1180px) {
  .list {
    max-height: 224px;
    overflow-y: auto;
  }
}
@media (min-width: 900px) and (max-width: 1179px) {
  .list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: repeat(var(--rows), 28px);
    grid-auto-flow: column;
    column-gap: 16px;
  }
}
</style>
