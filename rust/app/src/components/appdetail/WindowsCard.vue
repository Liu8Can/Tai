<script setup lang="ts">
// 用过哪些窗口: the windows of the period (same title = one row, most time first), then 其他窗口 (windows without a title of
// their own), then 「以前用过的 · 全部记录」. The list scrolls (virtualised, 26 px rows). A click or a right click opens the
// menu: copy the title, delete what is recorded of it. Shares its place with 占电脑时间 / the dots: the page passes the
// switch in `tools`.
import { computed, ref, watch } from "vue";
import { t, tn } from "../../i18n";
import { api, type AppWindows, type WindowRow } from "../../lib/api";
import { normText } from "../../lib/catalog";
import { hideTip, showTip, tip, tipRow, tipTitle } from "../../lib/charts";
import { dur, md, periodWithin, ymdShort } from "../../lib/detail";
import { fail, toast } from "../../lib/store";
import type { Sel } from "../../lib/time";
import { confirm, copyText, openMenu } from "../../lib/ui";
import { SearchInput } from "../ui";
import DCard from "./DCard.vue";
import { narrow } from "./geo";

const props = defineProps<{ sel: Sel; appId: number; /** of the app */ name: string; windows: AppWindows; busy?: boolean }>();
const emit = defineEmits<{ changed: [] }>();

const ROW = 26;
const HEAD = 24;
const q = ref("");
const needle = computed(() => normText(q.value));
const hit = (r: WindowRow) => normText(r.name).includes(needle.value);
const searchable = computed(() => props.windows.count + props.windows.olderCount > 20);
watch(searchable, (on) => on || (q.value = ""));

/** w = of the period, x = other windows, h = the line above the older ones, o = older */
type Item = { k: "w" | "o"; r: WindowRow } | { k: "x" } | { k: "h"; n: number };
const now = computed(() => (needle.value ? props.windows.rows.filter(hit) : props.windows.rows));
const items = computed<Item[]>(() => {
  const w = props.windows;
  const older = needle.value ? w.older.filter(hit) : w.older;
  const out: Item[] = now.value.map((r) => ({ k: "w", r }));
  if (w.otherSecs > 0 && !needle.value) out.push({ k: "x" });
  if (older.length) {
    out.push({ k: "h", n: needle.value ? older.length : w.olderCount });
    for (const r of older) out.push({ k: "o", r });
  }
  return out;
});
/** the period has none, older ones follow */
const onlyOlder = computed(() => !needle.value && items.value[0]?.k === "h");

const scroller = ref<HTMLElement>();
const top = ref(0);
watch([needle, () => props.sel], () => {
  top.value = 0;
  if (scroller.value) scroller.value.scrollTop = 0;
});
function visible(h: number) {
  const from = Math.max(0, Math.floor(top.value / ROW) - 8);
  return items.value.slice(from, from + Math.ceil(h / ROW) + 16).map((it, i) => ({ it, top: (from + i) * ROW }));
}
const keyOf = (it: Item) => (it.k === "w" || it.k === "o" ? it.k + it.r.name : it.k);
const hour = (last: string) => t("clock.h", { h: Number(last.slice(11, 13)) });
const lastText = (r: WindowRow, old: boolean) => (props.sel.period === "day" && !old ? hour(r.last) : ymdShort(r.last.slice(0, 10)));

const foot = computed(() => {
  const w = props.windows;
  const period = periodWithin(props.sel);
  if (!w.count) return [t("detail.win.none", { period })];
  const top3 = w.rows.slice(0, 3).reduce((a, r) => a + r.secs, 0);
  const rest = w.appSecs - w.namedSecs - w.otherSecs;
  return [
    [
      tn("detail.win.foot", w.count, { period }),
      w.count > 3 ? t("detail.win.top3", { p: Math.round((100 * top3) / (w.namedSecs + w.otherSecs)) }) : "",
      rest >= 60 ? t("detail.win.noTitle", { dur: dur(rest) }) : "",
    ]
      .filter(Boolean)
      .join(" · "),
  ];
});

function hover(e: MouseEvent, r: WindowRow, old: boolean) {
  showTip(
    e,
    tip(
      tipTitle(r.name),
      tipRow(null, t(old ? "detail.win.usedAll" : "detail.used.app"), dur(r.secs), { strong: true }),
      tipRow(null, t("detail.win.last"), t("detail.pages.lastAt", { date: md(r.last.slice(0, 10)), time: hour(r.last) })),
    ),
  );
}
async function remove(r: WindowRow) {
  const window = r.name.length > 80 ? r.name.slice(0, 79) + "…" : r.name;
  if (!(await confirm(t("detail.win.delete"), t("detail.win.delete.ask", { window, app: props.name }), { ok: t("common.delete"), danger: true }))) return;
  try {
    await api.deleteWindow(props.appId, r.name);
    toast(t("common.deleted"));
    emit("changed");
  } catch (e) {
    fail(e);
  }
}
function menu(e: MouseEvent, r: WindowRow) {
  e.preventDefault();
  hideTip();
  openMenu(e, [
    { label: t("apps.page.copyTitle"), icon: "copy", run: () => copyText(r.name).then(() => toast(t("common.copied"))) },
    { label: t("detail.win.delete"), icon: "trash", danger: true, run: () => remove(r) },
  ]);
}
</script>

<template>
  <DCard :desc="t('detail.win.desc')" :foot="foot" :busy="busy">
    <template #title>{{ t("detail.win.title") }}</template>
    <template #tools>
      <SearchInput v-if="searchable" v-model="q" size="sm" :width="narrow ? 104 : 132" :placeholder="t('detail.win.search')" />
      <slot name="tools" />
    </template>
    <template #default="{ h }">
      <div v-if="!items.length" class="none">{{ needle ? t("detail.win.notFound") : t("detail.win.none", { period: periodWithin(sel) }) }}</div>
      <template v-else>
        <div class="row th">
          <span class="nm">{{ t("detail.win.window") }}</span><span class="num">{{ t("common.duration") }}</span><span class="num">{{ t("detail.win.last") }}</span>
        </div>
        <div ref="scroller" class="list scroll-thin" :style="{ height: h - HEAD + 'px' }" @scroll.passive="top = ($event.target as HTMLElement).scrollTop">
          <div v-if="onlyOlder" class="none sm">{{ t("detail.win.noneBelow", { period: periodWithin(sel) }) }}</div>
          <div class="inner" :style="{ height: items.length * ROW + 'px' }">
            <template v-for="{ it, top: y } in visible(h - HEAD)" :key="keyOf(it)">
              <div v-if="it.k === 'h'" class="row sub" :style="{ top: y + 'px' }">
                <span class="nm">{{ t("detail.win.older", { n: it.n }) }}</span>
              </div>
              <div v-else-if="it.k === 'x'" class="row old" :style="{ top: y + 'px' }">
                <span class="nm">{{ t("rs.otherWindows") }}</span><span class="num"><b>{{ dur(windows.otherSecs) }}</b></span>
              </div>
              <div
                v-else
                class="row win"
                :class="{ old: it.k === 'o' }"
                :style="{ top: y + 'px' }"
                @mousemove="hover($event, it.r, it.k === 'o')"
                @mouseleave="hideTip"
                @click="menu($event, it.r)"
                @contextmenu="menu($event, it.r)"
              >
                <span class="nm">{{ it.r.name }}</span>
                <span class="num"><b>{{ dur(it.r.secs) }}</b></span>
                <span class="num lt">{{ lastText(it.r, it.k === "o") }}</span>
              </div>
            </template>
          </div>
        </div>
      </template>
    </template>
  </DCard>
</template>

<style scoped>
.list {
  overflow-y: auto;
  overflow-x: hidden;
}
.inner {
  position: relative;
}
.inner .row {
  position: absolute;
  left: 0;
  right: 0;
}
.row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 58px 64px;
  align-items: center;
  gap: 6px;
  height: 26px;
  font-size: 12px;
  border-bottom: 1px solid var(--border-soft);
}
.row.win {
  cursor: pointer;
}
.row.win:hover {
  background: var(--hover);
}
.row.th {
  height: 24px;
  font-size: 11px;
  color: var(--muted-foreground);
  border-bottom: 1px solid var(--border);
}
.row.sub {
  grid-template-columns: minmax(0, 1fr);
  align-items: end;
  padding-bottom: 3px;
  font-size: 11px;
  color: var(--muted-foreground);
  border-bottom: 1px solid var(--border);
}
.nm {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.num {
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.num b {
  font-weight: 600;
}
.num.lt {
  color: var(--muted-foreground);
}
.old .nm {
  color: var(--muted-foreground);
}
.old .num b {
  font-weight: 500;
}
.none {
  padding: 18px 0;
  text-align: center;
  font-size: 12px;
  color: var(--subtle-foreground);
}
.none.sm {
  padding: 8px 0;
  font-size: 11.5px;
}
@media (max-width: 1199px) {
  .row {
    grid-template-columns: minmax(0, 1fr) 52px 56px;
    font-size: 11.5px;
  }
}
</style>
