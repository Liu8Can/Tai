<script setup lang="ts">
// 设置 › 提醒 (#416): one row per rule (target icon + name, today's time, minutes, switch, delete), then「添加提醒」.
// Switch and delete edit the bound array in place (deep-watched by Settings); the minutes and new rules go through the
// shared dialog (lib/reminders.ts).
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { api, type Reminder, type ReminderInfo } from "../../lib/api";
import { fail, state } from "../../lib/store";
import { KIND_LABEL, openReminder } from "../../lib/reminders";
import { dur } from "../../lib/time";
import { confirm } from "../../lib/ui";
import { Button, IconButton, Switch } from "../ui";
import Icon from "../Icon.vue";
import TargetIcon from "../TargetIcon.vue";
import SettingRow from "./SettingRow.vue";

const props = defineProps<{ webOn: boolean }>();
const rules = defineModel<Reminder[]>({ required: true });

const infos = ref(new Map<number, ReminderInfo>());
/** Windows shows no notifications. */
const blocked = ref(false);
async function load() {
  try {
    const s = await api.reminderState(rules.value);
    infos.value = new Map(s.rules.map((i) => [i.id, i]));
    blocked.value = s.blocked;
  } catch {
    /* logged by the backend; the rows fall back to the stored name */
  }
}
watch(() => [rules.value.map((r) => r.Id).join(), state.tick, state.config?.Behavior.IgnoreProcessList.join("\n")], load, { immediate: true });
// back from the Windows settings
onMounted(() => window.addEventListener("focus", load));
onBeforeUnmount(() => window.removeEventListener("focus", load));

const nameOf = (r: Reminder) => infos.value.get(r.Id)?.name || r.Name;
function about(r: Reminder): string {
  const kind = KIND_LABEL[r.Kind];
  const i = infos.value.get(r.Id);
  if (!i) return kind;
  if (i.missing) return `找不到这个${kind}了，不会再提醒`;
  if (i.ignored) return `${kind} · 已忽略，不会提醒`;
  if (!props.webOn && (r.Kind === "site" || r.Kind === "siteCategory")) return `${kind} · 网站统计没有打开，不会提醒`;
  return `${kind} · 今天 ${dur(i.seconds)}${i.fired ? " · 已提醒" : ""}`;
}
function edit(r: Reminder) {
  const i = infos.value.get(r.Id);
  openReminder({ kind: r.Kind, id: r.TargetId, name: nameOf(r), iconFile: i?.iconFile ?? "", color: i?.color }, true);
}
async function remove(r: Reminder) {
  if (await confirm("删除提醒", `确定删除「${nameOf(r)}」的提醒吗？`, { ok: "删除", danger: true })) {
    rules.value = rules.value.filter((x) => x.Id !== r.Id);
  }
}
</script>

<template>
  <SettingRow v-if="blocked" icon="alert" tone="danger" label="Windows 通知没有打开" description="在 Windows 设置里打开通知后，提醒才会弹出" keywords="提醒 通知">
    <template #control><Button size="sm" @click="api.openPath('ms-settings:notifications').catch(fail)">打开通知设置</Button></template>
  </SettingRow>
  <SettingRow v-for="r in rules" :key="r.Id" :description="about(r)" :keywords="`提醒 通知 ${nameOf(r)}`">
    <template #icon>
      <TargetIcon :id="r.TargetId" :kind="r.Kind" :name="nameOf(r)" :icon-file="infos.get(r.Id)?.iconFile ?? ''" :color="infos.get(r.Id)?.color" :size="22" />
    </template>
    <template #label><span class="truncate" :title="nameOf(r)">{{ nameOf(r) }}</span></template>
    <template #control>
      <Button size="sm" variant="ghost" title="改时长" :disabled="infos.get(r.Id)?.missing" @click="edit(r)">每天 {{ r.Minutes }} 分钟</Button>
      <Switch v-model="r.Enabled" size="sm" />
      <IconButton icon="trash" title="删除提醒" size="sm" danger @click="remove(r)" />
    </template>
  </SettingRow>
  <SettingRow keywords="添加提醒 新建 通知 时长 上限 限制" clickable class="add" @click="openReminder()">
    <template #label><span class="add-l"><Icon name="plus" :size="14" />添加提醒</span></template>
  </SettingRow>
</template>

<style scoped>
.add-l {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.add :deep(.chev) {
  display: none;
}
</style>
