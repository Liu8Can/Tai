<script setup lang="ts">
// Pick apps / sites to add to a category: search, "only uncategorised", multi-select with shift ranges.
import { computed, ref } from "vue";
import { categoryOf, fail, toast, webCategoryOf } from "../../lib/store";
import { durShort } from "../../lib/charts";
import { Avatar, Badge, Button, Checkbox, Dialog, EmptyState, SearchInput } from "../ui";
import { assignCategory, kindNoun, matchItem, type Kind, type MemberItem } from "./data";

const props = defineProps<{ kind: Kind; categoryId: number; categoryName: string; items: MemberItem[] }>();
const emit = defineEmits<{ close: [added: number] }>();

const open = ref(true);
const q = ref("");
const onlyUncat = ref(true);
const picked = ref(new Set<number>());
const busy = ref(false);
let anchor = -1;
let added = 0;

const noun = kindNoun(props.kind);
const catOf = (id: number) => (props.kind === "app" ? categoryOf(id) : webCategoryOf(id));

const pool = computed(() => props.items.filter((i) => i.categoryId !== props.categoryId));
const uncatCount = computed(() => pool.value.filter((i) => i.categoryId === 0).length);
const list = computed(() =>
  pool.value
    .filter((i) => (!onlyUncat.value || i.categoryId === 0) && matchItem(i, q.value))
    .sort((a, b) => b.total - a.total),
);
const allOn = computed(() => list.value.length > 0 && list.value.every((i) => picked.value.has(i.id)));
const someOn = computed(() => !allOn.value && list.value.some((i) => picked.value.has(i.id)));

function toggleRow(i: MemberItem, idx: number, e: MouseEvent) {
  const s = new Set(picked.value);
  if (e.shiftKey && anchor >= 0 && anchor < list.value.length) {
    const on = !s.has(i.id) || s.has(list.value[anchor].id);
    const [a, b] = anchor < idx ? [anchor, idx] : [idx, anchor];
    for (let k = a; k <= b; k++) on ? s.add(list.value[k].id) : s.delete(list.value[k].id);
  } else {
    s.has(i.id) ? s.delete(i.id) : s.add(i.id);
  }
  anchor = idx;
  picked.value = s;
}
function toggleAll() {
  const s = new Set(picked.value);
  const on = !allOn.value;
  for (const i of list.value) on ? s.add(i.id) : s.delete(i.id);
  picked.value = s;
}

async function confirmAdd() {
  const ids = [...picked.value];
  if (!ids.length) return;
  busy.value = true;
  try {
    await assignCategory(props.kind, ids, props.categoryId);
    toast(`已添加 ${ids.length} 项`);
    added = ids.length;
    open.value = false;
  } catch (e) {
    fail(e);
  } finally {
    busy.value = false;
  }
}
function onClosed() {
  setTimeout(() => emit("close", added), 140);
}
</script>

<template>
  <Dialog
    v-model:open="open"
    :title="`添加${noun}到「${categoryName}」`"
    :width="520"
    :busy="busy"
    @close="onClosed"
  >
    <div class="top">
      <SearchInput v-model="q" :placeholder="`搜索${noun}名称、${kind === 'app' ? '进程' : '域名'}`" :width="'100%'" class="grow" :debounce="80" />
      <Checkbox v-model="onlyUncat">只看未分类 <span class="faint tnum">{{ uncatCount }}</span></Checkbox>
    </div>
    <div class="lhead">
      <Checkbox :model-value="allOn" :indeterminate="someOn" :disabled="!list.length" title="全选" @update:model-value="toggleAll" />
      <span class="tnum">{{ list.length }} 个可添加</span>
      <span class="ml-auto">累计时长</span>
    </div>
    <div class="list scroll-thin">
      <div
        v-for="(i, idx) in list"
        :key="i.id"
        class="ci"
        :class="{ on: picked.has(i.id) }"
        role="option"
        :aria-selected="picked.has(i.id)"
        @click="toggleRow(i, idx, $event)"
        @mousedown.shift.prevent
      >
        <Checkbox class="rcb" :model-value="picked.has(i.id)" tabindex="-1" />
        <Avatar :kind="kind === 'app' ? 'app' : 'site'" :file="i.icon" :name="i.name" :size="16" />
        <span class="nm truncate" :title="i.name">{{ i.name }}</span>
        <span v-if="i.sub && i.sub !== i.name" class="sub truncate">{{ i.sub }}</span>
        <Badge v-if="i.categoryId" size="sm" :color="catOf(i.categoryId).color" class="bd">{{ catOf(i.categoryId).name }}</Badge>
        <span class="tt tnum">{{ i.total > 0 ? durShort(i.total) : "—" }}</span>
      </div>
      <EmptyState
        v-if="!list.length"
        size="sm"
        :title="q || onlyUncat ? `没有匹配的${noun}` : `没有可添加的${noun}`"
      />
    </div>
    <template #footer>
      <span class="sel tnum">已选 {{ picked.size }} 项<template v-if="picked.size"> · <a href="#" @click.prevent="picked = new Set()">清空</a></template></span>
      <Button :disabled="busy" @click="open = false">取消</Button>
      <Button variant="primary" :disabled="!picked.size" :loading="busy" @click="confirmAdd">添加</Button>
    </template>
  </Dialog>
</template>

<style scoped>
.top {
  display: flex;
  align-items: center;
  gap: 10px;
}
.grow {
  flex: 1;
  min-width: 0;
}
.faint {
  color: var(--subtle-foreground);
  font-size: var(--fs-xs);
}
.lhead {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 22px;
  padding: 0 12px;
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
  border-bottom: 1px solid var(--border-soft);
  margin-bottom: -8px;
}
.list {
  max-height: 60vh;
  min-height: 180px;
  overflow-x: hidden;
  overflow-y: auto;
}
.ci {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 12px 0 12px;
  border-radius: var(--radius-sm);
  font-size: var(--fs-base);
  cursor: pointer;
  min-width: 0;
}
.ci:hover {
  background: var(--hover);
}
.ci.on {
  background: var(--primary-softer);
}
.rcb {
  pointer-events: none;
}
.nm {
  flex: 0 1 auto;
  max-width: 45%;
}
.sub {
  flex: 1 1 0;
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.bd {
  flex: none;
  max-width: 96px;
  overflow: hidden;
}
.tt {
  margin-left: auto;
  flex: none;
  width: 56px;
  text-align: right;
  font-size: 12px;
  color: var(--muted-foreground);
}
.sel {
  margin-right: auto;
  align-self: center;
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
</style>
