<script setup lang="ts">
// Hour drill-down list: top 8 apps used in one hour (api.appUsageInHour).
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { api, type AppUsage } from "../../lib/api";
import { appMenu, displayName } from "../../lib/actions";
import { fail } from "../../lib/store";
import { dur } from "../../lib/time";
import { Avatar, Skeleton } from "../ui";
import { pad2 } from "./useWindowWidth";

const props = defineProps<{ date: string; hour: number }>();
const emit = defineEmits<{ close: [] }>();
const router = useRouter();

const list = ref<AppUsage[] | null>(null);
let seq = 0;
watch(
  () => [props.date, props.hour],
  async () => {
    const my = ++seq;
    list.value = null;
    try {
      const r = await api.appUsageInHour(`${props.date} ${pad2(props.hour)}:00:00`);
      if (my === seq) list.value = r.slice().sort((a, b) => b.seconds - a.seconds);
    } catch (e) {
      if (my === seq) list.value = [];
      fail(e);
    }
  },
  { immediate: true },
);
const total = computed(() => (list.value ?? []).reduce((s, u) => s + u.seconds, 0));
const top = computed(() => (list.value ?? []).slice(0, 8));

function open(u: AppUsage) {
  emit("close");
  router.push(`/app/${u.app.id}`);
}
function menu(e: MouseEvent, u: AppUsage) {
  appMenu(e, u.app, router);
}
</script>

<template>
  <div class="ha">
    <div class="hd">
      <span class="t tnum">{{ pad2(hour) }}:00 – {{ pad2(hour + 1) }}:00</span>
      <span v-if="list && list.length" class="s tnum">共 {{ dur(total, true) }} · {{ list.length }} 个应用</span>
    </div>
    <div v-if="!list" class="sk"><Skeleton :count="3" :height="14" /></div>
    <div v-else-if="!top.length" class="empty">这一小时没有记录</div>
    <div v-else class="rows">
      <button v-for="u in top" :key="u.app.id" class="row" @click="open(u)" @contextmenu.prevent="menu($event, u)">
        <Avatar :file="u.app.iconFile" :name="displayName(u.app)" :size="16" />
        <span class="nm truncate">{{ displayName(u.app) }}</span>
        <span class="tm tnum">{{ dur(u.seconds, true) }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.ha {
  padding: 4px;
}
.hd {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 8px 6px;
  border-bottom: 1px solid var(--border-soft);
  margin-bottom: 4px;
}
.t {
  font-weight: var(--fw-semibold);
  font-size: var(--fs-base);
}
.s {
  margin-left: auto;
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.sk {
  padding: 6px 8px 8px;
}
.empty {
  padding: 14px 8px;
  text-align: center;
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.rows {
  display: flex;
  flex-direction: column;
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 26px;
  padding: 0 8px;
  border-radius: var(--radius-sm);
  text-align: left;
  font-size: var(--fs-base);
}
.row:hover {
  background: var(--hover);
}
.nm {
  flex: 1;
}
.tm {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
</style>
