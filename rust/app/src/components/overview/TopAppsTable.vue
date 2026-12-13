<script setup lang="ts">
// 应用排行: rows N+1…N+M of appUsage (continues after the frequent strip).
import { computed } from "vue";
import { useRouter } from "vue-router";
import type { App, AppUsage } from "../../lib/api";
import { displayName } from "../../lib/actions";
import { categoryOf } from "../../lib/store";
import { dur } from "../../lib/time";
import { Avatar, Button, Card, ColorDot, DataTable, Meter, type Column } from "../ui";
import type { Mode, PeriodWords } from "./util";

const props = defineProps<{
  mode: Mode;
  words: PeriodWords;
  /** yyyy-MM-dd: link "全部应用" to this day/week (past period shown). */
  anchor?: string;
  rows: AppUsage[];
  offset: number;
  total: number;
  loading?: boolean;
}>();
const emit = defineEmits<{ menu: [app: App, ev: MouseEvent] }>();
const router = useRouter();

interface Row {
  id: number;
  rank: number;
  app: App;
  seconds: number;
  share: number;
  color: string;
  cat: string;
}
const data = computed<Row[]>(() =>
  props.rows.map((u, i) => ({
    id: u.app.id,
    rank: props.offset + i + 1,
    app: u.app,
    seconds: u.seconds,
    share: props.total > 0 ? u.seconds / props.total : 0,
    color: u.app.categoryId ? categoryOf(u.app.categoryId).color : "var(--chart-uncategorized)",
    cat: categoryOf(u.app.categoryId).name,
  })),
);
const maxShare = computed(() => Math.max(0.0001, ...data.value.map((r) => r.share)));

const columns: Column<Row>[] = [
  { key: "rank", title: "#", width: 28, align: "center" },
  { key: "app", title: "应用", minWidth: 140 },
  { key: "meter", title: "占比", width: 130 },
  { key: "seconds", title: "时长", width: 72, align: "right" },
  { key: "share", title: "", width: 44, align: "right" },
];
</script>

<template>
  <Card title="应用排行" :description="words.cur" padding="none" fill class="tat">
    <template #header-right>
      <Button size="sm" variant="ghost" icon-right="right" @click="router.push(`/apps?p=${mode}${anchor ? `&d=${anchor}` : ''}`)">全部应用</Button>
    </template>
    <DataTable
      :rows="data"
      :columns="columns"
      row-key="id"
      dense
      clickable
      hide-header
      :loading="loading && !rows.length"
      empty-text="这段时间没有更多应用"
      @row-click="(r: Row) => router.push(`/app/${r.id}`)"
      @row-contextmenu="(r: Row, e: MouseEvent) => emit('menu', r.app, e)"
    >
      <template #cell-rank="{ row }"><span class="faint tnum rk">{{ row.rank }}</span></template>
      <template #cell-app="{ row }">
        <span class="app">
          <Avatar :file="row.app.iconFile" :name="displayName(row.app)" :size="16" />
          <span class="truncate">{{ displayName(row.app) }}</span>
          <ColorDot :color="row.color" :size="6" :title="row.cat" />
        </span>
      </template>
      <template #cell-meter="{ row }">
        <Meter :value="row.share" :max="maxShare" :color="row.color" :height="4" :title="`占 ${Math.round(row.share * 100)}%`" />
      </template>
      <template #cell-seconds="{ row }">{{ dur(row.seconds, true) }}</template>
      <template #cell-share="{ row }">
        <span class="faint">{{ row.share >= 0.01 ? Math.round(row.share * 100) + "%" : "<1%" }}</span>
      </template>
    </DataTable>
  </Card>
</template>

<style scoped>
.tat :deep(.bd) {
  padding: 0 6px 6px;
}
.rk {
  font-size: var(--fs-xs);
}
.app {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
</style>
