<script setup lang="ts">
// Create / edit dialog for app and web categories (built on ui/Dialog).
import { computed, nextTick, reactive, ref } from "vue";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { api, emojiIconFile, iconUrl, EMOJI_COUNT, type Category, type WebCategory } from "../lib/api";
import { fail, loadCategories, toast } from "../lib/store";
import { confirm } from "../lib/ui";
import Icon from "./Icon.vue";
import { Button, Dialog, IconButton, Input, Switch } from "./ui";

const props = defineProps<{ kind: "app" | "web"; value: Category | WebCategory | null }>();
const emit = defineEmits<{ close: [saved: boolean] }>();

/** 8 categorical hues (01/02 palette order) + cyan, pink, indigo, neutral. */
const SWATCHES = [
  { c: "#0d9488", n: "青绿" },
  { c: "#8b5cf6", n: "紫罗兰" },
  { c: "#f59e0b", n: "琥珀" },
  { c: "#0ea5e9", n: "天蓝" },
  { c: "#f43f5e", n: "玫红" },
  { c: "#84cc16", n: "青柠" },
  { c: "#f97316", n: "橙" },
  { c: "#64748b", n: "石板灰" },
  { c: "#06b6d4", n: "青" },
  { c: "#ec4899", n: "粉" },
  { c: "#6366f1", n: "靛蓝" },
  { c: "#71717a", n: "中性灰" },
];

const v = props.value as Partial<Category> | null;
const editing = !!v?.id;
const form = reactive({
  id: v?.id ?? 0,
  name: v?.name ?? "",
  iconFile: v?.iconFile || emojiIconFile(1 + ((Math.random() * EMOJI_COUNT) | 0)),
  color: v?.color || SWATCHES[(Math.random() * 8) | 0].c,
  isDirectoryMatch: v?.isDirectoryMatch ?? false,
  directories: [...(v?.directories ?? [])],
});

const open = ref(true);
const saving = ref(false);
const pickingIcon = ref(false);
const invalid = ref(false);
let saved = false;
let suspended = false;

const isPreset = computed(() => SWATCHES.some((s) => s.c === form.color.toLowerCase()));
const noun = props.kind === "app" ? "应用" : "网站";
const title = editing ? "编辑分类" : "新建分类";
const description = editing ? undefined : `新建一个${noun}分类，之后可在分类中添加${noun}`;

function onClosed() {
  if (suspended) return;
  // let the leave transition play before the parent unmounts us
  setTimeout(() => emit("close", saved), 140);
}

function pickEmoji(i: number) {
  form.iconFile = emojiIconFile(i);
  pickingIcon.value = false;
}

async function addDir() {
  try {
    const d = await openDialog({ directory: true, multiple: false, title: "选择要匹配的目录" });
    if (typeof d === "string" && d && !form.directories.includes(d)) form.directories.push(d);
  } catch (e) {
    fail(e);
  }
}

async function save() {
  const name = form.name.trim();
  if (!name) {
    invalid.value = true;
    toast("请输入分类名称", "error");
    return;
  }
  saving.value = true;
  try {
    if (props.kind === "app") {
      await api.saveCategory({
        id: form.id,
        name,
        iconFile: form.iconFile,
        color: form.color,
        isDirectoryMatch: form.isDirectoryMatch,
        directories: form.directories,
      });
    } else {
      await api.saveWebCategory({ id: form.id, name, iconFile: form.iconFile, color: form.color });
    }
    await loadCategories();
    toast(editing ? "已保存" : `已创建分类「${name}」`);
    saved = true;
    open.value = false;
  } catch (e) {
    fail(e);
  } finally {
    saving.value = false;
  }
}

async function remove() {
  // The imperative confirm dialog is mounted before us and would render underneath; hide ourselves meanwhile.
  suspended = true;
  open.value = false;
  const ok = await confirm("删除分类", `确定删除「${v?.name ?? form.name}」吗？其中的${noun}将变为未分类。`, { ok: "删除", danger: true });
  if (!ok) {
    open.value = true;
    await nextTick();
    suspended = false;
    return;
  }
  suspended = false;
  try {
    if (props.kind === "app") await api.deleteCategory(form.id);
    else await api.deleteWebCategory(form.id);
    await loadCategories();
    toast("已删除");
    saved = true;
  } catch (e) {
    fail(e);
  }
  onClosed();
}
</script>

<template>
  <Dialog v-model:open="open" :title="title" :description="description" :width="400" :busy="saving" @close="onClosed">
    <div class="form">
      <!-- name + icon -->
      <div class="fr">
        <label class="fl">名称</label>
        <div class="fc row-6">
          <button
            type="button"
            class="emo-btn"
            :class="{ on: pickingIcon }"
            :style="{ '--c': form.color }"
            title="选择图标"
            @click="pickingIcon = !pickingIcon"
          >
            <img v-if="iconUrl(form.iconFile)" :src="iconUrl(form.iconFile)" alt="" />
            <Icon v-else name="tag" :size="14" />
          </button>
          <Input
            v-model="form.name"
            class="grow"
            placeholder="例如：开发、娱乐、学习"
            :maxlength="20"
            :invalid="invalid"
            autofocus
            @update:model-value="invalid = false"
            @enter="save"
          >
            <template #suffix><span class="cnt tnum">{{ form.name.length }}/20</span></template>
          </Input>
        </div>
      </div>

      <!-- emoji grid (inline: a Popover would render under the dialog mask) -->
      <Transition name="grid">
        <div v-if="pickingIcon" class="emojis" role="listbox" aria-label="图标">
          <button
            v-for="i in EMOJI_COUNT"
            :key="i"
            type="button"
            class="em"
            :class="{ on: form.iconFile === emojiIconFile(i) }"
            :aria-selected="form.iconFile === emojiIconFile(i)"
            @click="pickEmoji(i)"
          >
            <img :src="`/emoji/${i}.png`" alt="" loading="lazy" />
          </button>
        </div>
      </Transition>

      <!-- colour -->
      <div class="fr">
        <label class="fl">颜色</label>
        <div class="fc swatches">
          <button
            v-for="s in SWATCHES"
            :key="s.c"
            type="button"
            class="sw"
            :class="{ on: form.color.toLowerCase() === s.c }"
            :style="{ background: s.c }"
            :title="s.n"
            @click="form.color = s.c"
          />
          <label class="sw custom" :class="{ on: !isPreset }" :style="!isPreset ? { background: form.color } : undefined" title="自定义颜色">
            <Icon v-if="isPreset" name="plus" :size="10" :stroke="2.5" />
            <input v-model="form.color" type="color" />
          </label>
        </div>
      </div>

      <!-- directory match (apps only) -->
      <template v-if="kind === 'app'">
        <div class="fr">
          <label class="fl">目录匹配</label>
          <div class="fc row">
            <span class="hint">新应用位于以下目录时自动归入此分类</span>
            <Switch v-model="form.isDirectoryMatch" size="sm" class="ml-auto" />
          </div>
        </div>
        <div v-if="form.isDirectoryMatch" class="dirs">
          <div v-for="(d, i) in form.directories" :key="d" class="dir">
            <Icon name="folder" :size="12" class="dic" />
            <span class="mono truncate" :title="d">{{ d }}</span>
            <IconButton icon="x" size="sm" title="移除" danger @click="form.directories.splice(i, 1)" />
          </div>
          <div v-if="!form.directories.length" class="dempty">还没有目录</div>
          <Button size="sm" icon="folderopen" class="add-dir" @click="addDir">添加目录</Button>
        </div>
      </template>
    </div>

    <template #footer>
      <Button v-if="editing" variant="ghost" icon="trash" class="del" :disabled="saving" @click="remove">删除</Button>
      <Button :disabled="saving" @click="open = false">取消</Button>
      <Button variant="primary" :loading="saving" @click="save">{{ editing ? "保存" : "创建" }}</Button>
    </template>
  </Dialog>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.fr {
  display: flex;
  align-items: center;
  min-height: 36px;
  gap: 10px;
}
.fl {
  width: 56px;
  flex: none;
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.fc {
  flex: 1;
  min-width: 0;
}
.grow {
  flex: 1;
  min-width: 0;
}
.cnt {
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
  margin-left: 6px;
}
.emo-btn {
  width: 26px;
  height: 26px;
  flex: none;
  border-radius: var(--radius-md);
  display: grid;
  place-items: center;
  border: 1px solid var(--input);
  background: color-mix(in oklab, var(--c) 15%, transparent);
  transition: border-color var(--dur-1), box-shadow var(--dur-1);
}
.emo-btn:hover {
  border-color: var(--input-strong);
}
.emo-btn.on {
  border-color: var(--ring);
  box-shadow: 0 0 0 3px var(--ring-soft);
}
.emo-btn img {
  width: 16px;
  height: 16px;
}
.emojis {
  display: grid;
  grid-template-columns: repeat(11, 28px);
  justify-content: space-between;
  gap: 2px;
  padding: 6px;
  margin-left: 66px;
  border-radius: var(--radius-md);
  background: var(--muted);
  overflow: hidden;
}
.em {
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
  display: grid;
  place-items: center;
  transition: background var(--dur-1), transform var(--dur-1);
}
.em:hover {
  background: var(--hover-strong);
}
.em.on {
  background: var(--primary-soft);
  box-shadow: inset 0 0 0 1px var(--primary);
}
.em img {
  width: 18px;
  height: 18px;
}
.grid-enter-active,
.grid-leave-active {
  transition: opacity var(--dur-2) var(--ease-out), transform var(--dur-2) var(--ease-out);
}
.grid-enter-from,
.grid-leave-to {
  opacity: 0;
  transform: translateY(-3px);
}
@media (max-width: 460px) {
  .emojis {
    margin-left: 0;
  }
}
.swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.sw {
  position: relative;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  flex: none;
  cursor: pointer;
  transition: transform var(--dur-1) var(--ease-out), box-shadow var(--dur-1);
}
.sw:hover {
  transform: scale(1.12);
}
.sw.on {
  box-shadow: 0 0 0 2px var(--popover), 0 0 0 3.5px var(--foreground);
}
.sw.custom {
  display: grid;
  place-items: center;
  overflow: hidden;
  color: #fff;
  background: conic-gradient(#f43f5e, #f59e0b, #84cc16, #06b6d4, #6366f1, #ec4899, #f43f5e);
}
.sw.custom input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}
.hint {
  font-size: var(--fs-xs);
  color: var(--muted-foreground);
}
.dirs {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-left: 66px;
  align-items: stretch;
}
.dir {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 2px 0 8px;
  border-radius: var(--radius-sm);
  background: var(--muted);
  font-size: var(--fs-xs);
  min-width: 0;
}
.dir .truncate {
  flex: 1;
}
.dic {
  color: var(--muted-foreground);
  flex: none;
}
.dempty {
  font-size: var(--fs-xs);
  color: var(--subtle-foreground);
  padding: 2px 0;
}
.add-dir {
  align-self: flex-start;
  margin-top: 2px;
}
.del {
  margin-right: auto;
  color: var(--destructive);
}
.del:hover {
  background: var(--destructive-soft);
  color: var(--destructive);
}
</style>
