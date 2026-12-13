<script setup lang="ts">
// Site detail header: favicon, name + alias edit, ignore badge, domain (click copies), web category select, actions.
import { computed } from "vue";
import { useRouter } from "vue-router";
import { api, type IgnoreState, type WebSite } from "../../lib/api";
import { fail, state, toast, webCategoryOf } from "../../lib/store";
import { dur } from "../../lib/time";
import { clearSiteData, editSiteAlias, siteMenu, siteName, toggleIgnoreSite } from "../../lib/actions";
import { copyText, openMenu } from "../../lib/ui";
import { Avatar, Badge, Button, IconButton, Select, type SelectOption } from "../ui";
import { avatarName } from "../web/webUtil";

const props = defineProps<{ site: WebSite; ig: IgnoreState | null }>();
const emit = defineEmits<{ changed: []; cleared: [] }>();
const router = useRouter();

const name = computed(() => siteName(props.site));
const catOptions = computed<SelectOption<number>[]>(() => [
  { value: 0, label: "未分类", color: "#a1a1aa" },
  ...state.webCategories.map((c) => ({ value: c.id, label: c.name, color: webCategoryOf(c.id).color })),
]);

async function setCategory(v: string | number | null) {
  const id = Number(v ?? 0);
  if (id === props.site.categoryId) return;
  try {
    await api.setSiteCategory([props.site.id], id);
    toast("已更新分类");
    emit("changed");
  } catch (e) {
    fail(e);
  }
}
async function editAlias() {
  if (await editSiteAlias(props.site)) emit("changed");
}
function copyDomain() {
  copyText(props.site.domain).then(() => toast("已复制"), fail);
}
function open() {
  api.openUrl(props.site.domain).catch(fail);
}
async function toggleIgnore() {
  await toggleIgnoreSite(props.site, !props.ig?.ignored);
  emit("changed");
}
async function clear() {
  if (await clearSiteData(props.site)) emit("cleared");
}
function moreMenu(e: MouseEvent) {
  openMenu(e, [
    { label: "复制域名", icon: "copy", run: copyDomain },
    { label: "设置别名", icon: "edit", run: editAlias },
    "-",
    { label: "清空统计", icon: "trash", danger: true, run: clear },
  ]);
}
function ctx(e: MouseEvent) {
  // Context menu of the whole header = the shared site menu (reload everything afterwards).
  if ((e.target as HTMLElement).closest("button, .ui-sel, input")) return;
  e.preventDefault();
  siteMenu(e, props.site, router, () => emit("cleared")).catch(fail);
}
</script>

<template>
  <section class="sh" @contextmenu="ctx">
    <Avatar kind="site" :file="site.iconFile" :name="avatarName(site.domain)" :size="32" />
    <div class="info">
      <div class="l1">
        <h1 class="nm truncate" :title="name">{{ name }}</h1>
        <IconButton icon="edit" size="sm" title="设置别名" @click="editAlias" />
        <Badge v-if="ig?.ignored" variant="warning" size="sm" dot>{{ ig.byRegex ? "被正则忽略" : "已忽略" }}</Badge>
      </div>
      <div class="l2">
        <button class="domain mono truncate" :title="`${site.domain}（点击复制）`" @click="copyDomain">{{ site.domain }}</button>
        <span class="sep">·</span>
        <Select
          class="cat"
          :model-value="site.categoryId"
          :options="catOptions"
          size="sm"
          :width="132"
          @update:model-value="setCategory"
        />
        <span class="sep">·</span>
        <span class="total tnum">累计 {{ dur(site.duration) }}</span>
      </div>
    </div>
    <div class="acts">
      <Button size="sm" icon="external" @click="open">打开</Button>
      <Button v-if="!ig?.byRegex" size="sm" :icon="ig?.ignored ? 'eye' : 'eyeoff'" @click="toggleIgnore">
        {{ ig?.ignored ? "取消忽略" : "忽略" }}
      </Button>
      <IconButton icon="more" variant="outline" size="sm" title="更多" @click="moreMenu" />
    </div>
  </section>
</template>

<style scoped>
.sh {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  background:
    radial-gradient(120% 180% at 0% 0%, var(--primary-softer), transparent 55%),
    var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  min-width: 0;
}
.info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.l1,
.l2 {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.nm {
  font-size: var(--fs-lg);
  font-weight: var(--fw-semibold);
  line-height: var(--lh-snug);
  font-family: var(--font-display);
}
.l2 {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.domain {
  max-width: 320px;
  color: var(--muted-foreground);
  font-size: 11px;
  border-radius: var(--radius-sm);
  padding: 0 2px;
  cursor: copy;
}
.domain:hover {
  color: var(--foreground);
  background: var(--hover);
}
.sep {
  color: var(--subtle-foreground);
}
.total {
  white-space: nowrap;
}
.acts {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
</style>
