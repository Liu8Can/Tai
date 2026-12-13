<script setup lang="ts">
// 分类成员: members of one app / web category — summary strip (time, share, change, daily bars), table with
// bulk move/remove and an add-members dialog.
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, iconUrl, type App, type Category, type WebCategory, type WebSite } from "../lib/api";
import { state, categoryOf, webCategoryOf, fail, toast } from "../lib/store";
import { appMenu, siteMenu } from "../lib/actions";
import { change, dur, parseYmd, ymd } from "../lib/time";
import { durShort, mixColor, tokens, hoursFromVisits } from "../lib/charts";
import { insights } from "../lib/insights";
import CategoryEditor from "../components/CategoryEditor.vue";
import Icon from "../components/Icon.vue";
import {
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  ColorDot,
  DataTable,
  EmptyState,
  IconButton,
  Meter,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  type Column,
  type SortState,
} from "../components/ui";
import { appCats, webCats, ClockRing, Donut, MiniBars, Sparkline, type DonutItem } from "../components/charts";
import AddMembersDialog from "../components/categories/AddMembersDialog.vue";
import {
  appItem,
  assignCategory,
  kindNoun,
  matchItem,
  rangeInfo,
  RANGE_KEY,
  RANGES,
  savedRange,
  seriesOf,
  siteItem,
  type Kind,
  type MemberItem,
  type RangeKey,
} from "../components/categories/data";

const route = useRoute();
const router = useRouter();
const kind: Kind = route.params.kind === "web" ? "web" : "app";
const catId = Number(route.params.id) || 0;
const noun = kindNoun(kind);

const range = ref<RangeKey>(savedRange());
watch(range, (v) => sessionStorage.setItem(RANGE_KEY, v));
const rinfo = computed(() => rangeInfo(range.value));

const all = ref<MemberItem[]>([]);
const week = ref(new Map<number, number>());
/** daily seconds of this category over the trend window + their dates */
const daily = ref<number[]>([]);
const days = ref<string[]>([]);
const catSec = ref(0);
const catPrev = ref(0);
/** member id → daily seconds over the trend window (members with usage only) */
const trends = ref(new Map<number, number[]>());
/** category average seconds per hour-of-day over the window (top members) */
const hourAvg = ref<number[]>([]);
const hourLoading = ref(true);
const allSec = ref(0);
const loading = ref(true);
const loadFailed = ref(false);
const q = ref("");
const selected = ref(new Set<number>());
const adding = ref(false);
const editing = ref(false);
const moveTo = ref<number | null>(null);
let seq = 0;

const category = computed<Category | WebCategory | null>(() =>
  catId ? ((kind === "app" ? state.categories : state.webCategories).find((c) => c.id === catId) ?? null) : null,
);
const meta = computed(() => (kind === "app" ? categoryOf(catId) : webCategoryOf(catId)));
const color = computed(() => (kind === "app" ? appCats() : webCats()).find((c) => c.id === catId)?.color ?? meta.value.color);
// categories are loaded at boot (before the app mounts), so an unknown id really is gone
const missing = computed(() => catId !== 0 && !category.value && !!state.config);
const dirMatch = computed(() => {
  const c = category.value as Category | null;
  return kind === "app" && c?.isDirectoryMatch ? c.directories : null;
});

const sumOf = (rows: { categoryId: number; seconds: number }[], id?: number) =>
  rows.reduce((a, r) => (id === undefined || r.categoryId === id ? a + r.seconds : a), 0);

async function load(silent = false) {
  const my = ++seq;
  try {
    const r = rinfo.value;
    const [s, e, ps, pe, ts] = [ymd(r.s), ymd(r.e), ymd(r.ps), ymd(r.pe), ymd(r.ts)];
    if (kind === "app") {
      const [apps, usage, tot, prev, ser, tr] = await Promise.all([
        api.allApps(),
        api.appUsage(s, e),
        api.categoryTotals(s, e),
        api.categoryTotals(ps, pe),
        api.categorySeries("day", ts, e),
        insights.appTrends(ts, e, 200).catch(() => []),
      ]);
      if (my !== seq) return;
      all.value = apps.map(appItem);
      trends.value = new Map(tr.map((t) => [t.app.id, t.series]));
      week.value = new Map(usage.map((u) => [u.app.id, u.seconds]));
      [catSec.value, catPrev.value, allSec.value] = [sumOf(tot, catId), sumOf(prev, catId), sumOf(tot)];
      daily.value = seriesOf(ser, catId);
      days.value = ser.map((b) => b.time);
    } else {
      const [sites, usage, tot, prev, ser, tr] = await Promise.all([
        api.allSites(),
        api.siteUsage(s, e),
        api.webCategoryTotals(s, e),
        api.webCategoryTotals(ps, pe),
        api.webCategorySeries(ts, e),
        insights.siteTrends(ts, e, 200).catch(() => []),
      ]);
      if (my !== seq) return;
      all.value = sites.map(siteItem);
      trends.value = new Map(tr.map((t) => [t.site.id, t.series]));
      week.value = new Map(usage.map((u) => [u.site.id, u.seconds]));
      [catSec.value, catPrev.value, allSec.value] = [sumOf(tot, catId), sumOf(prev, catId), sumOf(tot)];
      daily.value = seriesOf(ser, catId);
      days.value = ser.map((b) => b.time);
    }
    loadFailed.value = false;
    loadHours(my);
  } catch (err) {
    if (my !== seq) return;
    if (!silent) {
      fail(err);
      loadFailed.value = !all.value.length;
    }
  } finally {
    if (my === seq) loading.value = false;
  }
}
/** Hour-of-day profile of the category = sum of its top members' profiles (secondary, non-blocking). */
const HOUR_MEMBERS = 8;
async function loadHours(my: number) {
  const r = rinfo.value;
  const [s, e] = [ymd(r.s), ymd(r.e)];
  const top = [...members.value].filter((m) => m.week > 0).sort((a, b) => b.week - a.week).slice(0, HOUR_MEMBERS);
  if (!top.length) {
    hourAvg.value = [];
    hourLoading.value = false;
    return;
  }
  try {
    const rows =
      kind === "app"
        ? await Promise.all(top.map((m) => insights.hourProfile(s, e, m.id)))
        : await Promise.all(
            top.map((m) => api.pageVisits(s, e, m.id).then((v) => hoursFromVisits(v).map((x) => x / r.days))),
          );
    if (my !== seq) return;
    hourAvg.value = Array.from({ length: 24 }, (_, h) => rows.reduce((a, row) => a + (row[h] ?? 0), 0));
  } catch {
    if (my === seq) hourAvg.value = [];
  } finally {
    if (my === seq) hourLoading.value = false;
  }
}
onMounted(() => load());
watch(() => state.tick, () => load(true));
watch(range, () => load(true));

interface Row extends MemberItem { week: number }
const members = computed<Row[]>(() =>
  all.value.filter((i) => i.categoryId === catId).map((i) => ({ ...i, week: week.value.get(i.id) ?? 0 })),
);
const rows = computed(() => members.value.filter((i) => matchItem(i, q.value)));
const weekSum = computed(() => members.value.reduce((s, i) => s + i.week, 0));
/** category time in the window: category totals when available, member sum otherwise */
const winSec = computed(() => catSec.value || weekSum.value);
const share = computed(() => (allSec.value > 0 ? Math.round((winSec.value / allSec.value) * 100) : 0));
const delta = computed(() => change(winSec.value, catPrev.value));
const topMember = computed(() => [...members.value].sort((a, b) => b.week - a.week)[0] ?? null);
const topShare = computed(() =>
  topMember.value && weekSum.value > 0 ? Math.round((topMember.value.week / weekSum.value) * 100) : 0,
);
const activeDays = computed(() => daily.value.filter((v) => v > 0).length);
const dailyAvg = computed(() => (activeDays.value ? daily.value.reduce((a, b) => a + b, 0) / activeDays.value : 0));
const W = ["日", "一", "二", "三", "四", "五", "六"];
const dayLabels = computed(() =>
  days.value.map((t, i) => {
    const d = parseYmd(t);
    const n = days.value.length;
    const step = n > 16 ? 5 : 2;
    return i === n - 1 ? "今" : (n - 1 - i) % step === 0 ? `${d.getDate()}` : "";
  }),
);
const dayTitles = computed(() =>
  days.value.map((t, i) => {
    const d = parseYmd(t);
    return `${d.getMonth() + 1}月${d.getDate()}日 周${W[d.getDay()]} · ${dur(daily.value[i] ?? 0)}`;
  }),
);
// 成员构成: the top members in shades of the category colour, the rest folded into 其他
const DONUT_MAX = 5;
const donutItems = computed<DonutItem[]>(() => {
  const t = tokens();
  const used = [...members.value].filter((m) => m.week > 0).sort((a, b) => b.week - a.week);
  const head = used.slice(0, DONUT_MAX);
  const rest = used.slice(DONUT_MAX).reduce((a, m) => a + m.week, 0);
  const shade = (i: number) => mixColor(color.value, t.card, 1 - i * (0.62 / DONUT_MAX));
  const items = head.map((m, i) => ({ id: m.id, name: m.name, value: m.week, color: shade(i) }));
  if (rest > 0) items.push({ id: -1, name: "其他", value: rest, color: t.other });
  return items;
});
const usedCount = computed(() => members.value.filter((m) => m.week > 0).length);
const donutRows = computed(() => donutItems.value.slice(0, DONUT_MAX + 1));
const donutPct = (v: number) => (weekSum.value > 0 ? Math.round((v / weekSum.value) * 100) : 0);
function pickDonut(id: number) {
  const m = members.value.find((x) => x.id === id);
  if (m) openRow(m);
}

// 星期分布: average per weekday over the trend window (Monday first)
const WD = ["一", "二", "三", "四", "五", "六", "日"];
const weekday = computed(() => {
  const sum = new Array(7).fill(0);
  const cnt = new Array(7).fill(0);
  days.value.forEach((t, i) => {
    const w = (parseYmd(t).getDay() + 6) % 7;
    sum[w] += daily.value[i] ?? 0;
    cnt[w] += 1;
  });
  return sum.map((v, i) => (cnt[i] ? v / cnt[i] : 0));
});
const wdPeak = computed(() => {
  const v = weekday.value;
  return v.some((x) => x > 0) ? v.reduce((bi, x, i, a) => (x > a[bi] ? i : bi), 0) : null;
});
const wdTitles = computed(() => weekday.value.map((v, i) => `周${WD[i]} · 日均 ${dur(v)}`));
const weekendShare = computed(() => {
  const v = weekday.value;
  const all = v.reduce((a, b) => a + b, 0);
  return all > 0 ? Math.round(((v[5] + v[6]) / all) * 100) : 0;
});

const hourPeak = computed(() => {
  const v = hourAvg.value;
  return v.some((x) => x > 0) ? v.reduce((bi, x, i, a) => (x > a[bi] ? i : bi), 0) : null;
});
/** hours of the day with ≥ 1 min average use */
const activeHours = computed(() => hourAvg.value.filter((v) => v >= 60).length);
const hourBand = computed(() => {
  const v = hourAvg.value;
  const seg = (a: number, b: number) => v.slice(a, b).reduce((x, y) => x + y, 0);
  const all = seg(0, 24);
  if (!(all > 0)) return "";
  const parts = [
    { n: "上午", s: seg(6, 12) },
    { n: "下午", s: seg(12, 18) },
    { n: "晚上", s: seg(18, 24) },
    { n: "深夜", s: seg(0, 6) },
  ].sort((a, b) => b.s - a.s);
  return `${parts[0].n}最集中 · 占 ${Math.round((parts[0].s / all) * 100)}%`;
});

function pickDay(i: number) {
  const t = days.value[i];
  if (!t) return;
  router.push(kind === "app" ? `/apps?p=day&d=${t.slice(0, 10)}` : `/web?p=day&d=${t.slice(0, 10)}`);
}

// drop selections that are no longer visible members
watch(rows, (r) => {
  if (!selected.value.size) return;
  const ids = new Set(r.map((x) => x.id));
  const next = new Set([...selected.value].filter((id) => ids.has(id)));
  if (next.size !== selected.value.size) selected.value = next;
});
const allOn = computed(() => rows.value.length > 0 && rows.value.every((r) => selected.value.has(r.id)));
const someOn = computed(() => !allOn.value && rows.value.some((r) => selected.value.has(r.id)));
function toggleAll() {
  selected.value = allOn.value ? new Set() : new Set(rows.value.map((r) => r.id));
}
function toggle(id: number) {
  const s = new Set(selected.value);
  s.has(id) ? s.delete(id) : s.add(id);
  selected.value = s;
}

// must be a stable reference: DataTable watches defaultSort and resets the user's sort when it changes
const DEFAULT_SORT: SortState = { key: "total", dir: "desc" };
const columns = computed<Column<Row>[]>(() => [
  { key: "sel", title: "", width: 36, ellipsis: false },
  { key: "name", title: "名称", sortable: true, minWidth: 200 },
  { key: "week", title: rinfo.value.label, width: 84, align: "right", sortable: true },
  { key: "share", title: "占比", width: 120, sort: (a, b) => a.week - b.week, sortable: true },
  { key: "trend", title: `近 ${daily.value.length || 14} 天`, width: 116, ellipsis: false },
  { key: "total", title: "累计", width: 90, align: "right", sortable: true },
  { key: "ops", title: "", width: catId ? 64 : 12, ellipsis: false },
]);

const moveOptions = computed(() => [
  ...(kind === "app" ? appCats() : webCats())
    .filter((c) => c.id !== catId && c.id !== 0)
    .map((c) => ({ value: c.id, label: c.name, color: c.color })),
  ...(catId ? [{ value: 0, label: "未分类", color: "#a1a1aa" }] : []),
]);

async function move(ids: number[], to: number, msg?: string) {
  if (!ids.length) return;
  try {
    await assignCategory(kind, ids, to);
    toast(msg ?? `已移动 ${ids.length} 项`);
    selected.value = new Set();
    await load(true);
  } catch (e) {
    fail(e);
  }
}
async function onMove(v: string | number | null) {
  if (v === null || v === undefined) return;
  await move([...selected.value], Number(v));
  moveTo.value = null;
}

function openRow(r: Row) {
  router.push(kind === "app" ? `/app/${r.id}` : `/site/${r.id}`);
}
function rowMenu(r: Row, e: MouseEvent) {
  if (kind === "app") appMenu(e, r.raw as App, router, () => load(true)).catch(fail);
  else siteMenu(e, r.raw as WebSite, router, () => load(true)).catch(fail);
}
function back() {
  if (history.state?.back) router.back();
  else router.push(`/categories?k=${kind}`);
}
function onAddClose(n: number) {
  adding.value = false;
  if (n) load(true);
}
function onEditClose() {
  editing.value = false;
  // deleted from inside the editor → leave
  if (catId && !category.value) router.replace(`/categories?k=${kind}`);
}
const emptyTitle = computed(() =>
  q.value ? `没有匹配的${noun}` : catId ? "这个分类还没有成员" : `所有${noun}都已分类`,
);
</script>

<template>
  <div class="page">
    <div class="page-header">
      <IconButton icon="left" title="返回" @click="back" />
      <span class="emo" :style="{ '--c': color }">
        <img v-if="iconUrl(meta.iconFile)" :src="iconUrl(meta.iconFile)" alt="" />
        <Icon v-else :name="catId ? 'tag' : 'inbox'" :size="13" />
      </span>
      <h1 class="page-title truncate">{{ meta.name }}</h1>
      <ColorDot :color="color" :size="7" />
      <span class="page-subtitle tnum">
        <template v-if="loading">加载中…</template>
        <template v-else>{{ members.length }} 个{{ noun }} · {{ rinfo.label }} {{ winSec > 0 ? durShort(winSec) : "0m" }}</template>
      </span>
      <div class="spacer" />
      <Segmented v-if="!missing" v-model="range" :options="RANGES" size="sm" />
      <Button v-if="catId && category" size="sm" icon="edit" @click="editing = true">编辑</Button>
      <Button v-if="catId && category" variant="primary" size="sm" icon="plus" @click="adding = true">添加{{ noun }}</Button>
    </div>

    <EmptyState v-if="missing" icon="layers" title="分类不存在或已被删除" class="nf">
      <template #action><Button size="sm" @click="router.push(`/categories?k=${kind}`)">返回分类列表</Button></template>
    </EmptyState>

    <section v-if="!missing" class="sum">
      <div class="kp">
        <div class="k">
          <span class="kl">{{ rinfo.label }}时长</span>
          <Skeleton v-if="loading" :width="70" :height="18" />
          <span v-else class="kv tnum">{{ winSec > 0 ? durShort(winSec) : "—" }}</span>
          <span v-if="!loading" class="ks tnum">
            <template v-if="delta === null">{{ winSec > 0 ? "新增" : "—" }}</template>
            <template v-else-if="delta === 0">与{{ rinfo.prevLabel }}持平</template>
            <template v-else>
              <i :class="delta > 0 ? 'up' : 'down'">{{ delta > 0 ? "▲" : "▼" }} {{ Math.abs(delta) }}%</i> 较{{ rinfo.prevLabel }}
            </template>
          </span>
        </div>
        <div class="k">
          <span class="kl">占全部{{ noun }}</span>
          <Skeleton v-if="loading" :width="50" :height="18" />
          <span v-else class="kv tnum">{{ share }}<small>%</small></span>
          <Meter v-if="!loading" :value="share" :max="100" :color="color" :height="3" class="km" />
        </div>
        <div class="k">
          <span class="kl">日均（活跃日）</span>
          <Skeleton v-if="loading" :width="60" :height="18" />
          <span v-else class="kv tnum">{{ dailyAvg > 0 ? durShort(dailyAvg) : "—" }}</span>
          <span v-if="!loading" class="ks tnum">近 {{ daily.length }} 天活跃 {{ activeDays }} 天</span>
        </div>
        <div class="k">
          <span class="kl">最常用</span>
          <Skeleton v-if="loading" :width="90" :height="18" />
          <template v-else-if="topMember && topMember.week > 0">
            <button type="button" class="kt" :title="topMember.name" @click="openRow(topMember)">
              <Avatar :kind="kind === 'app' ? 'app' : 'site'" :file="topMember.icon" :name="topMember.name" :size="16" />
              <span class="truncate">{{ topMember.name }}</span>
            </button>
            <span class="ks tnum">{{ durShort(topMember.week) }} · 占本分类 {{ topShare }}%</span>
          </template>
          <span v-else class="kv muted">—</span>
        </div>
      </div>
      <div class="tr">
        <div class="trh">
          <span>每日时长</span>
          <Badge v-if="!loading && daily.length" size="sm" variant="outline">近 {{ daily.length }} 天</Badge>
        </div>
        <Skeleton v-if="loading" :height="64" :radius="4" />
        <MiniBars
          v-else
          :values="daily"
          :labels="dayLabels"
          :titles="dayTitles"
          :height="64"
          :color="color"
          @pick="pickDay"
        />
      </div>
    </section>

    <div v-if="!missing" class="ins">
      <Card title="成员构成" :description="`${rinfo.label} · 按时长`" class="ic">
        <div class="dn">
          <Skeleton v-if="loading" :width="112" :height="112" :radius="56" />
          <Donut
            v-else
            :items="donutItems"
            :size="112"
            :center-sub="`${usedCount} 个在用`"
            :empty-text="`${rinfo.label}没有记录`"
            @pick="pickDonut"
          />
          <div class="dl">
            <template v-if="loading">
              <Skeleton v-for="i in 4" :key="i" :height="10" :width="`${90 - i * 12}%`" />
            </template>
            <template v-else-if="donutRows.length">
              <button
                v-for="r in donutRows"
                :key="r.id"
                type="button"
                class="dr"
                :disabled="r.id < 0"
                :title="`${r.name} · ${dur(r.value)}`"
                @click="pickDonut(r.id)"
              >
                <ColorDot :color="r.color" shape="square" :size="8" />
                <span class="truncate">{{ r.name }}</span>
                <span class="tnum dv">{{ durShort(r.value) }}</span>
                <span class="tnum dp">{{ donutPct(r.value) }}%</span>
              </button>
            </template>
            <span v-else class="faint fs-xs">{{ rinfo.label }}没有{{ noun }}使用记录</span>
          </div>
        </div>
      </Card>
      <Card title="时段分布" :description="hourBand || `${rinfo.label} · 日均每小时`" class="ic">
        <div class="cr">
          <Skeleton v-if="loading || hourLoading" :width="128" :height="128" :radius="64" />
          <ClockRing v-else :values="hourAvg" mode="avg" :size="128" center="peak" empty-text="没有记录" />
          <div class="cs">
            <div class="cl">高峰时段</div>
            <div class="cv tnum">{{ hourPeak === null ? "—" : `${hourPeak}:00–${hourPeak + 1}:00` }}</div>
            <div class="cl">高峰日均</div>
            <div class="cv tnum">{{ hourPeak === null ? "—" : durShort(hourAvg[hourPeak]) }}</div>
            <div class="cl">活跃时段</div>
            <div class="cv tnum">{{ activeHours }} 小时</div>
            <div class="cl">统计成员</div>
            <div class="cv tnum">{{ usedCount > HOUR_MEMBERS ? `前 ${HOUR_MEMBERS} 个` : `${usedCount} 个` }}</div>
          </div>
        </div>
      </Card>
      <Card
        title="星期分布"
        :description="wdPeak === null ? `近 ${daily.length} 天 · 日均` : `周${WD[wdPeak]}最多 · 周末占 ${weekendShare}%`"
        class="ic"
      >
        <Skeleton v-if="loading" :height="112" :radius="4" />
        <MiniBars
          v-else
          :values="weekday"
          :labels="WD"
          :titles="wdTitles"
          :highlight="wdPeak ?? undefined"
          :height="112"
          :color="color"
          :empty-text="`近 ${daily.length} 天没有记录`"
        />
      </Card>
    </div>

    <Card v-if="!missing" padding="none" class="tbl-card">
      <template #header-left>
        <SearchInput v-model="q" :placeholder="`搜索${noun}名称、${kind === 'app' ? '进程' : '域名'}`" :width="220" size="sm" hotkey />
        <Transition name="bulk">
          <div v-if="selected.size" class="bulk">
            <span class="tnum">已选 <b>{{ selected.size }}</b></span>
            <Select
              v-model="moveTo"
              :options="moveOptions"
              placeholder="移动到…"
              size="sm"
              :width="140"
              searchable
              @change="onMove"
            />
            <Button v-if="catId" size="sm" variant="ghost" icon="x" @click="move([...selected], 0, `已移出 ${selected.size} 项`)">移出</Button>
            <Button size="sm" variant="ghost" @click="selected = new Set()">取消选择</Button>
          </div>
        </Transition>
      </template>
      <template #header-right>
        <span v-if="!selected.size && !loading" class="count tnum">{{ rows.length }} / {{ members.length }}</span>
      </template>

      <div v-if="dirMatch" class="dirs" :title="dirMatch.join('\n')">
        <Icon name="folder" :size="12" />
        <span class="dl">目录匹配：</span>
        <span class="mono truncate">{{ dirMatch.length ? dirMatch.join(", ") : "未设置目录" }}</span>
      </div>

      <div v-if="loading" class="sk">
        <div v-for="i in 8" :key="i" class="skr">
          <Skeleton :width="14" :height="14" />
          <Skeleton :width="18" :height="18" :radius="4" />
          <Skeleton :width="`${30 + ((i * 17) % 30)}%`" :height="10" />
          <span class="spacer" />
          <Skeleton :width="48" :height="10" />
          <Skeleton :width="56" :height="10" />
        </div>
      </div>
      <EmptyState v-else-if="loadFailed" icon="alert" title="加载失败">
        <template #action><Button size="sm" icon="refresh" @click="load()">重试</Button></template>
      </EmptyState>
      <DataTable
        v-else
        :rows="rows"
        :columns="columns"
        row-key="id"
        clickable
        :default-sort="DEFAULT_SORT"
        @row-click="openRow"
        @row-contextmenu="rowMenu"
      >
        <template #header-sel>
          <Checkbox :model-value="allOn" :indeterminate="someOn" :disabled="!rows.length" @update:model-value="toggleAll" @click.stop />
        </template>
        <template #cell-sel="{ row }">
          <span class="cb" @click.stop="toggle(row.id)">
            <Checkbox class="nopt" :model-value="selected.has(row.id)" tabindex="-1" />
          </span>
        </template>
        <template #cell-name="{ row }">
          <span class="nm" :class="{ sel: selected.has(row.id) }">
            <Avatar :kind="kind === 'app' ? 'app' : 'site'" :file="row.icon" :name="row.name" :size="18" />
            <span class="nt truncate" :title="row.name">{{ row.name }}</span>
            <span v-if="row.sub && row.sub !== row.name" class="ns truncate" :title="row.sub">{{ row.sub }}</span>
          </span>
        </template>
        <template #cell-week="{ row }">
          <span v-if="row.week > 0">{{ durShort(row.week) }}</span>
          <span v-else class="faint">—</span>
        </template>
        <template #cell-share="{ row }">
          <span class="sh">
            <Meter :value="row.week" :max="weekSum || 1" :color="color" :height="3" class="shm" />
            <span class="shp tnum">{{ weekSum > 0 && row.week > 0 ? Math.round((row.week / weekSum) * 100) + "%" : "" }}</span>
          </span>
        </template>
        <template #cell-trend="{ row }">
          <Sparkline
            v-if="trends.get(row.id)?.some((x) => x > 0)"
            :values="trends.get(row.id) ?? []"
            :height="18"
            :color="color"
            :stroke-width="1.25"
          />
          <span v-else class="faint">—</span>
        </template>
        <template #cell-total="{ row }">
          <span :title="dur(row.total)">{{ durShort(row.total) }}</span>
        </template>
        <template #cell-ops="{ row }">
          <span v-if="catId" class="ops">
            <IconButton icon="close" size="sm" title="移出此分类" danger @click.stop="move([row.id], 0, '已移出')" />
          </span>
        </template>
        <template #empty>
          <EmptyState :icon="q ? 'search' : catId ? 'layers' : 'check-circle'" :title="emptyTitle" size="md">
            <template v-if="!q && catId" #action>
              <Button variant="primary" size="sm" icon="plus" @click="adding = true">添加{{ noun }}</Button>
            </template>
            <template v-else-if="q" #action>
              <Button size="sm" variant="ghost" @click="q = ''">清除搜索</Button>
            </template>
          </EmptyState>
        </template>
      </DataTable>
    </Card>

    <AddMembersDialog
      v-if="adding"
      :kind="kind"
      :category-id="catId"
      :category-name="meta.name"
      :items="all"
      @close="onAddClose"
    />
    <CategoryEditor v-if="editing && category" :kind="kind" :value="category" @close="onEditClose" />
  </div>
</template>

<style scoped>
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
.page-title {
  max-width: 280px;
}
.nf {
  margin-top: 40px;
}
.page > .sum,
.page > .ins,
.page > .tbl-card {
  margin-bottom: 12px;
}
/* insight row on the 12-col grid: 3 × span-4 */
.ins {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: var(--grid-gap);
}
.ic {
  grid-column: span 4;
}
.dn {
  display: flex;
  align-items: center;
  gap: 14px;
  height: 112px;
}
.dl {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.dr {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto 30px;
  align-items: center;
  gap: 6px;
  height: 18px;
  padding: 0 4px;
  border-radius: var(--radius-sm);
  font-size: var(--fs-xs);
  text-align: left;
  color: var(--foreground);
}
.dr:not(:disabled):hover {
  background: var(--hover);
}
.dr:disabled {
  color: var(--muted-foreground);
  cursor: default;
}
.dv {
  color: var(--muted-foreground);
}
.dp {
  text-align: right;
  color: var(--subtle-foreground);
}
.cr {
  display: flex;
  align-items: center;
  gap: 18px;
  height: 128px;
  margin: -8px 0 -8px;
}
.cr > :first-child {
  margin: 0;
  flex: none;
}
.cs {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 12px;
  row-gap: 4px;
  align-items: baseline;
}
.cl {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.cv {
  font-size: var(--fs-base);
  font-weight: 600;
  color: var(--foreground);
}
@media (max-width: 1100px) {
  .ic {
    grid-column: span 6;
  }
  .ic:last-child {
    grid-column: span 12;
  }
}
.sum {
  display: grid;
  grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
  gap: 16px;
  padding: 12px 14px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.kp {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.k {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding-left: 10px;
  border-left: 1px solid var(--border-soft);
}
.k:first-child {
  padding-left: 0;
  border-left: 0;
}
.kl {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.kv {
  font-size: var(--fs-xl);
  font-weight: 600;
  line-height: 26px;
  white-space: nowrap;
}
.kv small {
  font-size: var(--fs-base);
  font-weight: 500;
  color: var(--muted-foreground);
  margin-left: 1px;
}
.kv.muted {
  color: var(--subtle-foreground);
}
.ks {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ks i {
  font-style: normal;
}
.ks i.up {
  color: var(--primary-text);
}
.ks i.down {
  color: var(--coral-text);
}
.km {
  margin-top: 6px;
  max-width: 120px;
}
.kt {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  min-width: 0;
  font-size: var(--fs-md);
  font-weight: 600;
  text-align: left;
  color: var(--foreground);
}
.kt:hover {
  color: var(--primary-text);
}
.tr {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding-left: 16px;
  border-left: 1px solid var(--border-soft);
}
.trh {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  margin-bottom: -10px;
}
.sh {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
}
.shm {
  flex: 1;
}
.shp {
  width: 30px;
  text-align: right;
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
@media (max-width: 1179px) {
  .sum {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .tr {
    padding-left: 0;
    border-left: 0;
  }
}
.tbl-card :deep(.hd) {
  min-height: 26px;
  padding-bottom: 0;
}
.bulk {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 8px;
  padding-left: 10px;
  border-left: 1px solid var(--border);
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  white-space: nowrap;
}
.bulk b {
  color: var(--foreground);
  font-weight: 600;
}
.bulk-enter-active,
.bulk-leave-active {
  transition: opacity var(--dur-2) var(--ease-out), transform var(--dur-2) var(--ease-out);
}
.bulk-enter-from,
.bulk-leave-to {
  opacity: 0;
  transform: translateX(-4px);
}
.count {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.dirs {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  margin: 0 14px 4px;
  padding: 0 10px;
  border-radius: var(--radius-md);
  background: var(--muted);
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  min-width: 0;
}
.dl {
  flex: none;
}
.dirs .mono {
  color: var(--foreground);
}
.sk {
  display: flex;
  flex-direction: column;
  padding: 6px 14px 10px;
}
.skr {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 30px;
  border-bottom: 1px solid var(--border-soft);
}
.skr:last-child {
  border-bottom: 0;
}
.cb {
  width: 100%;
  display: inline-flex;
  align-items: center;
  height: 100%;
  padding: 6px 6px 6px 0;
  cursor: pointer;
}
.nopt {
  pointer-events: none;
}
.nm {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.nt {
  flex: 0 1 auto;
}
.ns {
  flex: 1 1 0;
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.faint {
  color: var(--subtle-foreground);
}
.ops {
  display: inline-flex;
  justify-content: flex-end;
  width: 100%;
  opacity: 0;
  transition: opacity var(--dur-1);
}
.tbl-card :deep(tr:hover) .ops,
.ops:focus-within {
  opacity: 1;
}
</style>
