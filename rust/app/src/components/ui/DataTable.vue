<script setup lang="ts" generic="T">
import { computed, ref, watch } from "vue";
import Icon from "../Icon.vue";
import EmptyState from "./EmptyState.vue";
import Skeleton from "./Skeleton.vue";
import type { Column, SortState } from "./types";

const props = withDefaults(
  defineProps<{
    rows: T[];
    columns: Column<T>[];
    rowKey: string | ((row: T, index: number) => string | number);
    dense?: boolean;
    maxHeight?: number | string;
    emptyText?: string;
    loading?: boolean;
    defaultSort?: SortState | null;
    clickable?: boolean;
    activeKey?: string | number | null;
    hideHeader?: boolean;
    striped?: boolean;
  }>(),
  {
    dense: false,
    emptyText: "暂无数据",
    loading: false,
    defaultSort: null,
    clickable: false,
    activeKey: null,
    hideHeader: false,
    striped: false,
  },
);
const emit = defineEmits<{
  "row-click": [row: T];
  "row-contextmenu": [row: T, e: MouseEvent];
  "sort-change": [sort: SortState | null];
}>();
defineSlots<
  {
    [K in `cell-${string}`]?: (p: { row: T; index: number }) => any;
  } & {
    [K in `header-${string}`]?: (p: { column: Column<T> }) => any;
  } & {
    empty?: () => any;
    footer?: () => any;
  }
>();

const sort = ref<SortState | null>(props.defaultSort ?? null);
watch(
  () => props.defaultSort,
  (d) => (sort.value = d ?? null),
);

const keyOf = (row: T, i: number): string | number =>
  typeof props.rowKey === "function" ? props.rowKey(row, i) : ((row as any)[props.rowKey] as string | number);

function cmp(col: Column<T>) {
  if (col.sort) return col.sort;
  return (a: T, b: T) => {
    const x = (a as any)[col.key];
    const y = (b as any)[col.key];
    if (typeof x === "number" && typeof y === "number") return x - y;
    if (x == null && y == null) return 0;
    if (x == null) return -1;
    if (y == null) return 1;
    return String(x).localeCompare(String(y), "zh-CN");
  };
}
const shown = computed(() => {
  const s = sort.value;
  const col = s && props.columns.find((c) => c.key === s.key);
  if (!s || !col) return props.rows;
  const c = cmp(col);
  const arr = props.rows.slice();
  arr.sort(s.dir === "asc" ? c : (a, b) => c(b, a));
  return arr;
});

function clickHeader(col: Column<T>) {
  if (!col.sortable) return;
  const s = sort.value;
  let next: SortState | null;
  if (!s || s.key !== col.key) next = { key: col.key, dir: "desc" };
  else if (s.dir === "desc") next = { key: col.key, dir: "asc" };
  else {
    const d = props.defaultSort;
    next = d && d.key !== col.key ? d : null;
  }
  sort.value = next;
  emit("sort-change", next);
}

const px = (v: number | string | undefined) => (v === undefined ? undefined : typeof v === "number" ? v + "px" : v);
const wrapStyle = computed(() => (props.maxHeight !== undefined ? { maxHeight: px(props.maxHeight), overflowY: "auto" as const } : undefined));
function cellText(col: Column<T>, row: T) {
  const v = col.format ? col.format(row) : (row as any)[col.key];
  return v ?? "";
}
function onCtx(row: T, e: MouseEvent) {
  e.preventDefault();
  emit("row-contextmenu", row, e);
}
</script>

<template>
  <div class="ui-dt" :class="{ dense, clickable, striped, scroll: maxHeight !== undefined }">
    <div class="wrap scroll-thin" :style="wrapStyle">
      <table>
        <colgroup>
          <col v-for="c in columns" :key="c.key" :style="{ width: px(c.width), minWidth: px(c.minWidth) }" />
        </colgroup>
        <thead v-if="!hideHeader">
          <tr>
            <th
              v-for="c in columns"
              :key="c.key"
              :class="[`a-${c.align ?? 'left'}`, { sortable: c.sortable, sorted: sort?.key === c.key }]"
              :title="c.headerTitle"
              :aria-sort="sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined"
              @click="clickHeader(c)"
            >
              <span class="th">
                <slot :name="`header-${c.key}`" :column="c">
                  <span class="truncate">{{ c.title }}</span>
                </slot>
                <Icon
                  v-if="c.sortable"
                  class="si"
                  :name="sort?.key === c.key ? (sort.dir === 'asc' ? 'arrow-up' : 'arrow-down') : 'chevrons-up-down'"
                  :size="11"
                />
              </span>
            </th>
          </tr>
        </thead>
        <tbody v-if="loading">
          <tr v-for="i in 6" :key="'sk' + i" class="sk">
            <td v-for="c in columns" :key="c.key" :class="`a-${c.align ?? 'left'}`">
              <Skeleton :width="c.align === 'right' ? '60%' : '80%'" :height="10" />
            </td>
          </tr>
        </tbody>
        <tbody v-else>
          <tr
            v-for="(row, i) in shown"
            :key="keyOf(row, i)"
            :class="{ active: activeKey !== null && keyOf(row, i) === activeKey }"
            @click="emit('row-click', row)"
            @contextmenu="onCtx(row, $event)"
          >
            <td
              v-for="c in columns"
              :key="c.key"
              :class="[`a-${c.align ?? 'left'}`, { tnum: c.align === 'right', clip: c.ellipsis !== false }]"
            >
              <slot :name="`cell-${c.key}`" :row="row" :index="i">{{ cellText(c, row) }}</slot>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="!loading && !shown.length" class="empty">
        <slot name="empty"><EmptyState size="sm" :title="emptyText" /></slot>
      </div>
    </div>
    <div v-if="$slots.footer" class="foot"><slot name="footer" /></div>
  </div>
</template>

<style scoped>
.ui-dt {
  min-width: 0;
  width: 100%;
}
table {
  table-layout: fixed;
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: var(--fs-base);
}
th {
  height: 26px;
  padding: 0 8px;
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--muted-foreground);
  text-align: left;
  white-space: nowrap;
  border-bottom: 1px solid var(--border);
  background: var(--card);
}
.scroll th {
  position: sticky;
  top: 0;
  z-index: var(--z-sticky);
}
th.sortable {
  cursor: pointer;
}
th.sortable:hover,
th.sorted {
  color: var(--foreground);
}
.th {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 100%;
  min-width: 0;
  vertical-align: middle;
}
.si {
  opacity: 0;
  transition: opacity var(--dur-1);
}
th.sortable:hover .si {
  opacity: 0.5;
}
th.sorted .si {
  opacity: 1;
}
td {
  height: 30px;
  padding: 0 8px;
  border-bottom: 1px solid var(--border-soft);
  vertical-align: middle;
}
.dense td {
  height: 26px;
}
td.clip {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
th:first-child,
td:first-child {
  padding-left: 14px;
}
th:last-child,
td:last-child {
  padding-right: 14px;
}
.a-right {
  text-align: right;
}
.a-right .th {
  flex-direction: row-reverse;
}
.a-center {
  text-align: center;
}
tbody tr:last-child td {
  border-bottom: 0;
}
tbody tr:not(.sk):hover td {
  background: var(--hover);
}
.striped tbody tr:nth-child(even) td {
  background: color-mix(in oklab, var(--muted) 50%, transparent);
}
tbody tr.active td,
tbody tr.active:hover td {
  background: var(--primary-softer);
}
.clickable tbody tr:not(.sk) {
  cursor: pointer;
}
.foot {
  border-top: 1px solid var(--border-soft);
}
</style>
