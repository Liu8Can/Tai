<script setup lang="ts">
// Editable list of strings: add / remove / double-click to edit, optional JSON import/export
// (C#-compatible `string[]`). File IO goes through backend commands (read_text_file / write_text_file)
// so no fs plugin or broad permissions are needed.
import { computed, ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { fail, toast } from "../lib/store";
import { Badge, Button, IconButton, Input, Tooltip } from "./ui";
import Icon from "./Icon.vue";

const props = withDefaults(
  defineProps<{
    placeholder?: string;
    hint?: string;
    /** Show JSON import/export buttons. */
    io?: boolean;
    /** Default file name for export. */
    fileName?: string;
    /** Flag entries that contain regex metacharacters with a「正则」badge. */
    regex?: boolean;
    emptyText?: string;
    maxHeight?: number;
  }>(),
  { io: false, fileName: "list.json", regex: true, emptyText: "空", maxHeight: 160 },
);
const list = defineModel<string[]>({ required: true });
const emit = defineEmits<{ changed: [] }>();

const draft = ref("");
const inputRef = ref<InstanceType<typeof Input>>();

const META = /[\^$.*+?()[\]{}|\\]/;
function kind(v: string): "plain" | "regex" | "bad" {
  if (!props.regex || !META.test(v)) return "plain";
  try {
    new RegExp(v);
    return "regex";
  } catch {
    return "bad";
  }
}
const items = computed(() => list.value.map((v) => ({ v, k: kind(v) })));

function add() {
  const parts = draft.value
    .split(/[\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) return;
  const fresh = [...new Set(parts)].filter((p) => !list.value.includes(p));
  if (!fresh.length) {
    toast("已存在", "error");
    return;
  }
  list.value = [...list.value, ...fresh];
  draft.value = "";
  emit("changed");
}
function remove(i: number) {
  list.value = list.value.filter((_, j) => j !== i);
  emit("changed");
}
function edit(i: number) {
  if (draft.value.trim()) return toast("请先添加或清空输入框中的内容", "error");
  draft.value = list.value[i];
  remove(i);
  inputRef.value?.focus();
}

const readFile = (path: string) => invoke<string>("read_text_file", { path });
const writeFile = (path: string, content: string) => invoke<void>("write_text_file", { path, content });

async function importJson() {
  try {
    const path = await open({ filters: [{ name: "JSON", extensions: ["json"] }], multiple: false });
    if (typeof path !== "string") return;
    const text = await readFile(path);
    const arr = JSON.parse(text.replace(/^﻿/, ""));
    if (!Array.isArray(arr) || arr.some((x) => typeof x !== "string")) throw new Error("文件格式不正确，应为字符串数组");
    const merged = [...new Set([...list.value, ...arr.map((s: string) => s.trim()).filter(Boolean)])];
    const added = merged.length - list.value.length;
    list.value = merged;
    emit("changed");
    toast(added ? `已导入 ${added} 项` : "没有新的条目");
  } catch (e) {
    fail(e);
  }
}
async function exportJson() {
  try {
    const path = await save({ filters: [{ name: "JSON", extensions: ["json"] }], defaultPath: props.fileName });
    if (!path) return;
    await writeFile(path, JSON.stringify(list.value, null, 2));
    toast(`已导出 ${list.value.length} 项`);
  } catch (e) {
    fail(e);
  }
}
</script>

<template>
  <div class="sl">
    <div class="add">
      <Input ref="inputRef" v-model="draft" class="inp" size="sm" :placeholder="placeholder" @enter="add" @escape="draft = ''" />
      <Button icon="plus" size="sm" :disabled="!draft.trim()" @click="add">添加</Button>
      <template v-if="io">
        <span class="sep" />
        <IconButton icon="upload" size="sm" title="从 JSON 导入" variant="outline" @click="importJson" />
        <IconButton icon="download" size="sm" title="导出为 JSON" variant="outline" :disabled="!list.length" @click="exportJson" />
      </template>
    </div>
    <div v-if="hint" class="hint">{{ hint }}</div>
    <div class="box" :style="{ maxHeight: maxHeight + 'px' }">
      <span
        v-for="(it, i) in items"
        :key="it.v"
        class="chip"
        :class="{ bad: it.k === 'bad' }"
        :title="it.k === 'bad' ? '正则表达式可能无效 · 双击编辑' : '双击编辑'"
        @dblclick="edit(i)"
      >
        <span class="tx">{{ it.v }}</span>
        <span v-if="it.k === 'regex'" class="rx">正则</span>
        <span v-else-if="it.k === 'bad'" class="rx bad">无效</span>
        <button type="button" class="x" title="移除" @click.stop="remove(i)"><Icon name="close" :size="10" /></button>
      </span>
      <span v-if="!list.length" class="empty">{{ emptyText }}</span>
    </div>
    <div v-if="list.length" class="foot">
      <Tooltip content="条目包含 ^ $ . * + ? ( ) [ ] { } | \ 等字符时按正则表达式匹配">
        <Badge size="sm" variant="outline">{{ list.length }} 项</Badge>
      </Tooltip>
    </div>
  </div>
</template>

<style scoped>
.sl {
  min-width: 0;
  width: 100%;
}
.add {
  display: flex;
  align-items: center;
  gap: 6px;
}
.inp {
  flex: 1;
  min-width: 0;
  max-width: 420px;
}
.sep {
  width: 1px;
  height: 16px;
  margin: 0 2px;
  background: var(--border);
}
.hint {
  margin-top: 4px;
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
}
.box {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 4px;
  margin-top: 6px;
  overflow-y: auto;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  height: 22px;
  padding: 0 2px 0 7px;
  border-radius: var(--radius-sm);
  background: var(--muted);
  border: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  color: var(--foreground);
  cursor: default;
  user-select: text;
}
.chip.bad {
  border-color: color-mix(in oklab, var(--coral) 55%, transparent);
}
.tx {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.rx {
  flex: none;
  height: 14px;
  padding: 0 3px;
  border-radius: 3px;
  font-family: var(--font);
  font-size: 10px;
  line-height: 14px;
  color: var(--primary-text);
  background: var(--primary-soft);
}
.rx.bad {
  color: var(--coral-text);
  background: var(--coral-soft);
}
.x {
  flex: none;
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--subtle-foreground);
  transition: background var(--dur-1), color var(--dur-1);
}
.x:hover {
  background: var(--destructive-soft);
  color: var(--destructive);
}
.empty {
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
  line-height: 20px;
}
.foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 4px;
}
</style>
