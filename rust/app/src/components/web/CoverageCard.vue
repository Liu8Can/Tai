<script setup lang="ts">
// 记录覆盖率: CoverageGauge + up to 3 browsers (foreground time) + low-coverage note.
import { computed } from "vue";
import { useRouter } from "vue-router";
import type { WebCoverage } from "../../lib/insights";
import { dur } from "../../lib/time";
import { appMenu, displayName } from "../../lib/actions";
import { Avatar, Card, Skeleton } from "../ui";
import { CoverageGauge } from "../charts";

const props = defineProps<{ coverage: WebCoverage | null; loading?: boolean }>();
const H = 170; // same chart height as 时段分布 next to it
const router = useRouter();

const cov = computed<WebCoverage>(() => props.coverage ?? { browserSeconds: 0, webSeconds: 0, browsers: [] });
const browsers = computed(() => [...cov.value.browsers].sort((a, b) => b.seconds - a.seconds).slice(0, 3));
const maxB = computed(() => Math.max(1, ...browsers.value.map((b) => b.seconds)));
const ratio = computed(() => (cov.value.browserSeconds > 0 ? cov.value.webSeconds / cov.value.browserSeconds : null));
const low = computed(() => ratio.value != null && ratio.value < 0.6);

function open(b: WebCoverage["browsers"][number]) {
  if (b.app) router.push(`/app/${b.app.id}`);
}
function menu(e: MouseEvent, b: WebCoverage["browsers"][number]) {
  if (b.app) appMenu(e, b.app, router);
}
</script>

<template>
  <Card title="记录覆盖率" description="扩展记录 / 浏览器前台时长" fill body-class="cov-bd">
    <template v-if="loading">
      <Skeleton class="g" :height="H" />
      <div class="side"><Skeleton :height="12" :count="3" /></div>
    </template>
    <template v-else>
      <!-- gauge left, browsers right: the centred 128px gauge left ~70% of the card blank and its sub-label hit the arc -->
      <div class="g"><CoverageGauge :coverage="cov" :height="H" /></div>
      <div class="side">
        <div v-if="cov.browserSeconds === 0" class="none">本期没有检测到浏览器使用</div>
        <template v-else>
          <div class="cap">浏览器前台时长</div>
          <ul class="blist">
            <li
              v-for="b in browsers"
              :key="b.name"
              :class="{ link: !!b.app }"
              :title="b.app ? `${displayName(b.app)} · 前台 ${dur(b.seconds)}` : b.name"
              @click="open(b)"
              @contextmenu.prevent="menu($event, b)"
            >
              <Avatar :file="b.app?.iconFile" :name="b.app ? displayName(b.app) : b.name" :size="14" />
              <span class="nm truncate">{{ b.app ? displayName(b.app) : b.name }}</span>
              <span class="bar"><i :style="{ width: (b.seconds / maxB) * 100 + '%' }" /></span>
              <span class="tm tnum">{{ dur(b.seconds, true) }}</span>
            </li>
          </ul>
        </template>
        <div v-if="low" class="note">部分浏览器可能未安装扩展</div>
      </div>
    </template>
  </Card>
</template>

<style scoped>
:deep(.cov-bd) {
  display: flex;
  align-items: center;
  gap: 14px;
}
.g {
  flex: 0 0 auto;
  width: min(210px, 44%);
}
.side {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cap {
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
  padding: 0 4px;
}
.none {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  padding: 4px;
}
.blist {
  list-style: none;
  margin: 0;
  padding: 0;
}
.blist li {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 22px;
  padding: 0 4px;
  border-radius: var(--radius-sm);
  font-size: var(--fs-sm);
}
.blist li.link {
  cursor: pointer;
}
.blist li.link:hover {
  background: var(--hover);
}
.nm {
  flex: 1;
}
.bar {
  width: 56px;
  height: 3px;
  border-radius: 2px;
  background: var(--muted);
  overflow: hidden;
  flex: none;
}
.bar i {
  display: block;
  height: 100%;
  background: var(--chart-axis);
  border-radius: 2px;
}
.tm {
  width: 52px;
  text-align: right;
  color: var(--muted-foreground);
  flex: none;
}
.note {
  font-size: var(--fs-xs);
  color: var(--coral-text);
  background: var(--coral-soft);
  border-radius: var(--radius-sm);
  padding: 2px 6px;
  align-self: flex-start;
}
</style>
