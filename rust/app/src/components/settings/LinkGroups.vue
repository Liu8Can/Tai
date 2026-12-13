<script setup lang="ts">
// Link groups editor: each group = name + process list. Mutates the bound array in place (deep-watched by Settings).
import type { Link } from "../../lib/api";
import { confirm } from "../../lib/ui";
import { Badge, Button, EmptyState, IconButton, Input } from "../ui";
import StringList from "../StringList.vue";

const links = defineModel<Link[]>({ required: true });

function nextName(): string {
  let n = 1;
  while (links.value.some((l) => l.Name === `新的关联${n}`)) n++;
  return `新的关联${n}`;
}
function add() {
  links.value.push({ Name: nextName(), ProcessList: [] });
}
async function remove(i: number) {
  const l = links.value[i];
  if (await confirm("删除关联", `确定删除「${l.Name}」吗？`, { ok: "删除", danger: true })) links.value.splice(i, 1);
}
function dupName(i: number): boolean {
  const n = links.value[i].Name.trim();
  return !n || links.value.some((l, j) => j !== i && l.Name.trim() === n);
}
</script>

<template>
  <div class="lg">
    <div v-for="(l, i) in links" :key="i" class="grp">
      <div class="gh">
        <Input
          v-model="l.Name"
          size="sm"
          class="name"
          :maxlength="20"
          :invalid="dupName(i)"
          placeholder="关联名称"
        />
        <Badge size="sm" variant="outline" class="tnum">{{ l.ProcessList.length }} 个应用</Badge>
        <span v-if="dupName(i)" class="warn">{{ l.Name.trim() ? "名称重复" : "名称不能为空" }}</span>
        <IconButton icon="trash" title="删除关联" size="sm" danger class="del" @click="remove(i)" />
      </div>
      <StringList v-model="l.ProcessList" placeholder="进程名，如 Code" :regex="false" empty-text="添加至少两个进程名才会生效" />
    </div>
    <EmptyState v-if="!links.length" size="sm" icon="link" title="还没有关联，例如把 Code 与 WindowsTerminal 放在一组" />
    <div class="ft">
      <Button size="sm" icon="plus" @click="add">新建关联</Button>
    </div>
  </div>
</template>

<style scoped>
.lg {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 0 10px;
}
.grp {
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: color-mix(in oklab, var(--muted) 40%, transparent);
}
.gh {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}
.name {
  width: 180px;
  font-weight: 600;
}
.warn {
  font-size: var(--fs-xs);
  color: var(--destructive);
}
.del {
  margin-left: auto;
}
.ft {
  display: flex;
}
</style>
