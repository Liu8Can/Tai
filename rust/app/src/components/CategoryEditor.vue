<script setup lang="ts">
// Create / edit dialog for app and web categories (built on ui/Dialog).
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { t } from "../i18n";
import { api, emojiIconFile, iconUrl, EMOJI_COUNT, type Category, type WebCategory } from "../lib/api";
import { fail, loadCategories, state, toast } from "../lib/store";
import { reminderNote } from "../lib/reminders";
import { confirm } from "../lib/ui";
import { normalizeColor, parseRgb, resolveColor } from "../lib/charts";
import { oklch } from "../lib/palette";
import Icon from "./Icon.vue";
import { Button, Dialog, IconButton, Input, Switch } from "./ui";

const props = defineProps<{ kind: "app" | "web"; value: Category | WebCategory | null }>();
/** `id` = the saved category's id (new or edited); absent after a delete or cancel. */
const emit = defineEmits<{ close: [saved: boolean, id?: number] }>();

/** Fixed hue swatches (stored values, not chrome): 12 saturated OKLCH hues 30° apart (chroma 0.17, never pastel —
 *  design/12 §2) plus a neutral, generated once so a category can keep a stable colour across palette rolls. The
 *  display layer (lib/charts normalizeColor) evens out lightness for both themes. The live palette row (below) is
 *  listed first and is the default for a new category. */
const HUES = ["red", "orange", "amber", "yellow", "lime", "green", "teal", "cyan", "blue", "indigo", "purple", "magenta"] as const;
const SWATCHES = [
  ...HUES.map((n, i) => ({ c: oklch(0.64, 0.17, 25 + i * 30), n: `color.${n}` as const })),
  { c: oklch(0.55, 0.012, 286), n: "color.gray" as const },
];
/** The 8 chart colours of the current (random) palette, resolved to hex so they can be stored in the DB. */
const toHex = (css: string) => {
  const [r, g, b] = parseRgb(resolveColor(css));
  return "#" + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
};
const paletteSwatches = ref<{ c: string; n: number }[]>([]);
const readPalette = () =>
  (paletteSwatches.value = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ c: toHex(`var(--chart-${i})`), n: i })));
/** colours already used by the other categories of this kind (web categories must be unique) */
const used = () =>
  new Set(
    (props.kind === "app" ? state.categories : state.webCategories)
      .filter((c) => c.id !== props.value?.id)
      .map((c) => c.color.toLowerCase()),
  );
onMounted(() => {
  readPalette();
  // a new category defaults to the first palette colour no other category uses
  if (!editing) {
    const u = used();
    const pick = paletteSwatches.value.find((s) => !u.has(s.c)) ?? SWATCHES.find((s) => !u.has(s.c));
    if (pick) form.color = pick.c;
  }
  window.addEventListener("tai:palette", readPalette);
});
onBeforeUnmount(() => window.removeEventListener("tai:palette", readPalette));

const v = props.value as Partial<Category> | null;
const editing = !!v?.id;
const form = reactive({
  id: v?.id ?? 0,
  name: v?.name ?? "",
  iconFile: v?.iconFile || emojiIconFile(1 + ((Math.random() * EMOJI_COUNT) | 0)),
  color: v?.color || SWATCHES[(Math.random() * HUES.length) | 0].c,
  isDirectoryMatch: v?.isDirectoryMatch ?? false,
  directories: [...(v?.directories ?? [])],
});

const open = ref(true);
const saving = ref(false);
const pickingIcon = ref(false);
const invalid = ref(false);
let saved = false;
let savedId: number | undefined;
let suspended = false;

const isPreset = computed(() => [...SWATCHES, ...paletteSwatches.value].some((s) => s.c === form.color.toLowerCase()));
/** what the rest of the app will display (DB colour through lib/charts normalizeColor) */
const shown = computed(() => (/^#[0-9a-f]{6}$/i.test(form.color) ? normalizeColor(form.color) : form.color));
const kind = props.kind === "app" ? "app" : "site";
const title = computed(() => t(editing ? "catEdit.title.edit" : "catEdit.title.new"));
const description = computed(() => (editing ? undefined : t(`catEdit.desc.${kind}`)));

function onClosed() {
  if (suspended) return;
  // let the leave transition play before the parent unmounts us
  setTimeout(() => emit("close", saved, savedId), 140);
}

function pickEmoji(i: number) {
  form.iconFile = emojiIconFile(i);
  pickingIcon.value = false;
}

async function addDir() {
  try {
    const d = await openDialog({ directory: true, multiple: false, title: t("catEdit.pickFolder") });
    if (typeof d === "string" && d && !form.directories.includes(d)) form.directories.push(d);
  } catch (e) {
    fail(e);
  }
}

async function save() {
  const name = form.name.trim();
  if (!name) {
    invalid.value = true;
    toast(t("catEdit.needName"), "error");
    return;
  }
  saving.value = true;
  try {
    if (props.kind === "app") {
      savedId = await api.saveCategory({
        id: form.id,
        name,
        iconFile: form.iconFile,
        color: form.color,
        isDirectoryMatch: form.isDirectoryMatch,
        directories: form.directories,
      });
    } else {
      savedId = await api.saveWebCategory({ id: form.id, name, iconFile: form.iconFile, color: form.color });
    }
    await loadCategories();
    toast(editing ? t("common.saved") : t("catEdit.created", { name }));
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
  const ok = await confirm(t("catEdit.delete.title"), t(`catEdit.delete.${kind}`, { name: v?.name ?? form.name, note: reminderNote(kind, form.id) }), { ok: t("common.delete"), danger: true });
  if (!ok) {
    open.value = true;
    await nextTick();
    suspended = false;
    return;
  }
  suspended = false;
  try {
    savedId = undefined;
    if (props.kind === "app") await api.deleteCategory(form.id);
    else await api.deleteWebCategory(form.id);
    await loadCategories();
    toast(t("common.deleted"));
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
        <label class="fl">{{ t('catEdit.name') }}</label>
        <div class="fc row-6">
          <button
            type="button"
            class="emo-btn"
            :class="{ on: pickingIcon }"
            :style="{ '--c': shown }"
            :title="t('catEdit.pickIcon')"
            @click="pickingIcon = !pickingIcon"
          >
            <img v-if="iconUrl(form.iconFile)" :src="iconUrl(form.iconFile)" alt="" />
            <Icon v-else name="tag" :size="14" />
            <i class="csq" />
          </button>
          <Input
            v-model="form.name"
            class="grow"
            :placeholder="t('catEdit.namePlaceholder')"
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
        <div v-if="pickingIcon" class="emojis" role="listbox" :aria-label="t('catEdit.icon')">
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
      <div class="fr top">
        <label class="fl">{{ t('catEdit.color') }}</label>
        <div class="fc">
          <div v-if="paletteSwatches.length" class="swatches">
            <span class="pl">{{ t('catEdit.palette') }}</span>
            <button
              v-for="s in paletteSwatches"
              :key="s.n"
              type="button"
              class="sw"
              :class="{ on: form.color.toLowerCase() === s.c }"
              :style="{ background: s.c }"
              :title="t('catEdit.paletteN', { n: s.n })"
              @click="form.color = s.c"
            />
          </div>
          <div class="swatches more">
            <span class="pl">{{ t('common.more') }}</span>
            <button
              v-for="s in SWATCHES"
              :key="s.c"
              type="button"
              class="sw"
              :class="{ on: form.color.toLowerCase() === s.c }"
              :style="{ background: s.c }"
              :title="t(s.n)"
              @click="form.color = s.c"
            />
            <label class="sw custom" :class="{ on: !isPreset }" :style="!isPreset ? { background: shown } : undefined" :title="t('catEdit.customColor')">
              <Icon v-if="isPreset" name="plus" :size="10" :stroke="2.5" />
              <input v-model="form.color" type="color" />
            </label>
          </div>
        </div>
      </div>

      <!-- directory match (apps only) -->
      <template v-if="kind === 'app'">
        <div class="fr">
          <label class="fl">{{ t('catEdit.folders') }}</label>
          <div class="fc row">
            <span class="hint">{{ t('catEdit.foldersHint') }}</span>
            <Switch v-model="form.isDirectoryMatch" size="sm" class="ml-auto" />
          </div>
        </div>
        <div v-if="form.isDirectoryMatch" class="dirs">
          <div v-for="(d, i) in form.directories" :key="d" class="dir">
            <Icon name="folder" :size="12" class="dic" />
            <span class="mono truncate" :title="d">{{ d }}</span>
            <IconButton icon="x" size="sm" :title="t('common.remove')" danger @click="form.directories.splice(i, 1)" />
          </div>
          <div v-if="!form.directories.length" class="dempty">{{ t('catEdit.noFolders') }}</div>
          <Button size="sm" icon="folderopen" class="add-dir" @click="addDir">{{ t('catEdit.addFolder') }}</Button>
        </div>
      </template>
    </div>

    <template #footer>
      <Button v-if="editing" variant="ghost" icon="trash" class="del" :disabled="saving" @click="remove">{{ t('common.delete') }}</Button>
      <Button :disabled="saving" @click="open = false">{{ t('common.cancel') }}</Button>
      <Button variant="primary" :loading="saving" @click="save">{{ t(editing ? 'common.save' : 'common.create') }}</Button>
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
  font-size: 12px;
  font-weight: 500;
  color: var(--foreground);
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
  position: relative;
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 6px;
  display: grid;
  place-items: center;
  border: 1px solid var(--input);
  background: var(--card);
  transition: border-color var(--dur-1), background var(--dur-1);
}
.emo-btn:hover {
  background: var(--muted);
}
.emo-btn.on {
  border-color: var(--foreground);
}
/* the chosen colour: a small square in the corner */
.csq {
  position: absolute;
  right: -3px;
  bottom: -3px;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: var(--c);
  box-shadow: 0 0 0 2px var(--card);
}
.emo-btn img {
  width: 16px;
  height: 16px;
}
.emojis {
  display: grid;
  grid-template-columns: repeat(auto-fill, 28px);
  justify-content: space-between;
  gap: 2px;
  padding: 6px;
  margin-left: 66px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--muted);
  overflow: hidden;
}
.em {
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
  display: grid;
  place-items: center;
  transition: background var(--dur-1);
}
.em:hover {
  background: var(--hover-strong);
}
.em.on {
  background: var(--card);
  outline: 1px solid var(--foreground);
  outline-offset: -1px;
}
.em img {
  width: 18px;
  height: 18px;
}
.grid-enter-active,
.grid-leave-active {
  transition: opacity var(--dur-3) var(--ease-out);
}
.grid-enter-from,
.grid-leave-to {
  opacity: 0;
}
@media (max-width: 460px) {
  .emojis {
    margin-left: 0;
  }
}
.fr.top {
  align-items: flex-start;
  padding-top: 6px;
}
.fr.top .fl {
  line-height: 18px;
}
.swatches {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.swatches.more {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}
.pl {
  width: 48px;
  flex: none;
  font-size: 12px;
  color: var(--muted-foreground);
}
.sw {
  position: relative;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  flex: none;
  cursor: pointer;
  outline: 1.5px solid transparent;
  outline-offset: 2px;
  transition: outline-color var(--dur-1), opacity var(--dur-1);
}
.sw:hover {
  opacity: 0.85;
}
.sw.on {
  outline-color: var(--foreground);
}
/* custom colour: neutral dashed swatch */
.sw.custom {
  display: grid;
  place-items: center;
  overflow: hidden;
  color: var(--muted-foreground);
  background: var(--muted);
  border: 1px dashed var(--input-strong, var(--border));
}
.sw.custom.on {
  border-style: solid;
  border-color: transparent;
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
  font-size: 12px;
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
  height: 30px;
  padding: 0 2px 0 8px;
  border-radius: 6px;
  border: 1px solid var(--border);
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
