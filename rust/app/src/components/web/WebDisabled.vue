<script setup lang="ts">
// Notice shown when web tracking is off: one click enables it (config.General.IsWebEnabled).
import { computed, ref } from "vue";
import type { WebCoverage } from "../../lib/insights";
import { dur } from "../../lib/time";
import { useRouter } from "vue-router";
import { fail, saveConfig, state, toast } from "../../lib/store";
import Icon from "../Icon.vue";
import { Button } from "../ui";

const props = defineProps<{ coverage?: WebCoverage | null }>();
const router = useRouter();
/** Browser foreground time in the period that is not broken down by site (tracking is off). */
const untracked = computed(() => {
  const c = props.coverage;
  return c ? Math.max(0, c.browserSeconds - c.webSeconds) : 0;
});
const busy = ref(false);

async function enable() {
  const cfg = state.config;
  if (!cfg) return;
  busy.value = true;
  try {
    await saveConfig({ ...cfg, General: { ...cfg.General, IsWebEnabled: true } });
    toast("已开启网站统计");
  } catch (e) {
    fail(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="notice">
    <span class="ic"><Icon name="globe" :size="16" /></span>
    <div class="txt">
      <div class="t">网站统计未开启</div>
      <div class="d truncate">
        <template v-if="untracked >= 600">本期浏览器中有 <b class="tnum">{{ dur(untracked) }}</b> 没有细分到网站 · </template>开启后通过浏览器扩展记录网页浏览时长（Chrome / Edge / Firefox）
      </div>
    </div>
    <Button size="sm" variant="ghost" @click="router.push('/settings')">设置</Button>
    <Button size="sm" variant="primary" :loading="busy" :disabled="!state.config" @click="enable">开启</Button>
  </div>
</template>

<style scoped>
.notice {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 10px 14px;
  border: 1px solid color-mix(in oklab, var(--primary) 30%, var(--border));
  background: linear-gradient(90deg, var(--primary-softer), transparent 70%), var(--card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.ic {
  width: 30px;
  height: 30px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-md);
  background: var(--primary-soft);
  color: var(--primary-text);
}
.txt {
  flex: 1;
  min-width: 0;
}
.t {
  font-weight: 600;
  font-size: var(--fs-base);
}
.d {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  margin-top: 1px;
}
.d b {
  font-weight: var(--fw-semibold);
  color: var(--coral-text);
}
</style>
