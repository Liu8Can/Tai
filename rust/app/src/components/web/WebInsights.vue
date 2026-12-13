<script setup lang="ts">
// 3 web insight cards (03-insights §6 placement "web"), built by page-overview's insight modules.
import { computed, ref, watch } from "vue";
import { state } from "../../lib/store";
import { rangeOf, today, ymd, type Period } from "../../lib/time";
import { Card } from "../ui";
import { fetchInsightInput } from "../overview/insightData";
import { buildInsights, selectInsights, type InsightCard, type RangeKind } from "../overview/insightRules";
import InsightList from "../overview/InsightList.vue";

const props = defineProps<{ period: Period; anchor: Date; enabled: boolean }>();

// day/week follow the PeriodNav; month/year use the week ending at the period's last day ≤ today.
const target = computed<{ kind: RangeKind; anchor: Date }>(() => {
  if (props.period === "day" || props.period === "week") return { kind: props.period, anchor: props.anchor };
  const end = rangeOf(props.period, props.anchor).end;
  const t = today();
  return { kind: "week", anchor: end > t ? t : end };
});
const isCurrent = computed(() => {
  const r = rangeOf(target.value.kind, target.value.anchor);
  const t = today();
  return r.start <= t && t <= r.end;
});
const title = computed(() =>
  target.value.kind === "day" ? (isCurrent.value ? "今日洞察" : "当日洞察") : isCurrent.value ? "本周洞察" : "当周洞察",
);
const desc = computed(() =>
  props.period === "month" || props.period === "year" ? "根据所选时段最后一周的网页数据自动生成" : "根据网页浏览数据自动生成",
);

const cards = ref<InsightCard[]>([]);
const loading = ref(true);
let seq = 0;
let lastFetch = 0;

async function load() {
  const s = ++seq;
  loading.value = true;
  try {
    const input = await fetchInsightInput(target.value.kind, { anchor: target.value.anchor, scope: "web" });
    if (s !== seq) return;
    cards.value = selectInsights(buildInsights(input), "web");
    lastFetch = Date.now();
  } catch {
    if (s === seq) cards.value = [];
  } finally {
    if (s === seq) loading.value = false;
  }
}

watch(
  () => [target.value.kind, ymd(target.value.anchor), props.enabled],
  () => load(),
  { immediate: true },
);
// tick refreshes throttled to once per 60 s, only for the current period
watch(
  () => state.tick,
  () => {
    if (isCurrent.value && Date.now() - lastFetch >= 60_000) load();
  },
);
</script>

<template>
  <Card v-if="loading || cards.length" :title="title" :description="desc">
    <InsightList :cards="cards" :loading="loading" :columns="3" :skeleton-count="3" />
  </Card>
</template>
