<script setup lang="ts">
// 导入数据, from a 1.x folder or a backup file (one instance, App.vue). At start-up: no marker + a fresh 2.0 (nothing older than 7 days) + a usable
// 1.x folder (readable, not empty) found → open by itself. Settings › 数据 opens it through lib/legacy.ts and always
// scans. Whenever 2.0 has any records, the dialog warns that they will be replaced (a backup is made first).
// Step "pick": the found folders and what was chosen by hand (radio when several), 选择文件夹… / 选择备份文件… under them,
// 导入 / 不用了 below. Step "done" (only when 1.x's
// autostart still points at the imported folder): offer to turn it off. Every success ends with a page reload so all
// cached views refetch; the toast survives the reload through sessionStorage.
import { computed, onMounted, ref, watch } from "vue";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { t as tx, tn } from "../i18n";
import { dateText } from "../i18n/fmt";
import { api, isTauri, type LegacyCandidate } from "../lib/api";
import { fileSize } from "../lib/backup";
import { errText } from "../lib/err";
import { legacyDialog } from "../lib/legacy";
import { fail, toast } from "../lib/store";
import Icon from "./Icon.vue";
import { Button, Dialog } from "./ui";

const TOAST_KEY = "tai.legacyToast";

const open = ref(false);
const manual = ref(false);
const step = ref<"pick" | "done">("pick");
const scanning = ref(false);
const list = ref<LegacyCandidate[]>([]);
const selected = ref("");
const busy = ref(false);
const checking = ref(false);
const pickError = ref("");
const importError = ref("");
/** 2.0 already has records (the import replaces them; a backup is made first). */
const hasRows = ref(false);
const autostartMsg = ref<"" | "off" | "denied">("");
const disabling = ref(false);

const current = computed(() => list.value.find((c) => c.dir === selected.value) ?? null);
/** Readable and not empty: importing an empty 1.x would only wipe 2.0's records. */
const usable = (c: LegacyCandidate) => !c.error && c.days > 0;
const canImport = computed(() => !!current.value && !current.value.running && usable(current.value) && !busy.value);
const title = computed(() => {
  if (step.value === "done") return tx("legacy.title.done");
  return tx(manual.value || scanning.value || !list.value.length ? "legacy.title.manual" : "legacy.title.found");
});

const best = (cs: LegacyCandidate[]) => cs.find(usable) ?? cs[0];

const day = (s: string | null) => (s ? dateText("date.ymdNum", s) : "");
function facts(c: LegacyCandidate) {
  if (c.error) return tx("legacy.unreadable");
  if (!c.days) return tx("legacy.empty", { size: fileSize(c.dbBytes) });
  const range = c.firstDay === c.lastDay ? day(c.firstDay) : tx("date.range.spaced", { a: day(c.firstDay), b: day(c.lastDay) });
  return `${tn("period.rangeDays", c.days, { range })} · ${fileSize(c.dbBytes)}`;
}
/** Truncate in the middle so both the drive and the folder name stay visible. */
function mid(s: string, max = 52) {
  if (s.length <= max) return s;
  const head = Math.ceil((max - 1) * 0.45);
  return `${s.slice(0, head)}…${s.slice(s.length - (max - 1 - head))}`;
}

function setList(cs: LegacyCandidate[]) {
  list.value = cs;
  if (!cs.some((c) => c.dir === selected.value)) selected.value = best(cs)?.dir ?? "";
}

function reset() {
  step.value = "pick";
  pickError.value = "";
  importError.value = "";
  autostartMsg.value = "";
}

/** Start-up check: only a never-decided, fresh 2.0 is asked. */
async function autoCheck() {
  try {
    const st = await api.legacyStatus();
    if (st.state || !st.fresh || open.value) return;
    const cs = await api.legacyScan();
    if (!cs.some(usable) || open.value) return;
    reset();
    manual.value = false;
    hasRows.value = st.hasRows;
    setList(cs);
    open.value = true;
  } catch (e) {
    console.error("legacy check failed", e);
  }
}

async function openManual() {
  reset();
  manual.value = true;
  open.value = true;
  scanning.value = true;
  try {
    const [st, cs] = await Promise.all([api.legacyStatus(), api.legacyScan()]);
    hasRows.value = st.hasRows;
    setList(cs);
  } catch (e) {
    fail(e);
  } finally {
    scanning.value = false;
  }
}

watch(
  () => legacyDialog.req,
  () => {
    if (!busy.value) openManual();
  },
);

onMounted(() => {
  const t = sessionStorage.getItem(TOAST_KEY);
  if (t) {
    sessionStorage.removeItem(TOAST_KEY);
    t.split("\n").forEach((line) => toast(line));
  }
  if (isTauri) autoCheck();
});

/** 重新检查: re-read the selected folder (running state, stats). */
async function recheck() {
  const c = current.value;
  if (!c) return;
  checking.value = true;
  try {
    const fresh = await api.legacyInspect(c.dir);
    list.value = list.value.map((x) => (x.dir === c.dir ? fresh : x));
    if (fresh.running) toast(tx("legacy.stillRunning"), "error");
  } catch (e) {
    fail(e);
  } finally {
    checking.value = false;
  }
}

async function pick(file: boolean) {
  pickError.value = "";
  const dir = await openDialog(
    file ? { title: tx("legacy.chooseFileTitle"), filters: [{ name: "Tai", extensions: ["db"] }] } : { directory: true, title: tx("legacy.chooseTitle") },
  );
  if (typeof dir !== "string") return;
  try {
    const c = await api.legacyInspect(dir);
    const key = c.dir.toLowerCase();
    list.value = [c, ...list.value.filter((x) => x.dir.toLowerCase() !== key)];
    selected.value = c.dir;
  } catch (e) {
    pickError.value = errText(e);
  }
}

let doneText = "";
/** A second toast: reminders whose target is gone. */
let lostText = "";
function finish() {
  sessionStorage.setItem(TOAST_KEY, [doneText, lostText].filter(Boolean).join("\n"));
  location.reload();
}

async function doImport() {
  const c = current.value;
  if (!c || !canImport.value) return;
  busy.value = true;
  importError.value = "";
  try {
    const r = await api.legacyImport(c.dir);
    doneText = tn(r.backup ? "legacy.doneBackup" : "legacy.done", r.days);
    lostText = r.remindersLost ? tn("legacy.remindersLost", r.remindersLost) : "";
    // The autostart step's lead text confirms success; the toast comes after the reload.
    if (r.autostart) {
      step.value = "done";
    } else {
      finish();
    }
  } catch (e) {
    importError.value = errText(e);
    // The folder may have started running meanwhile: refresh its state.
    api.legacyInspect(c.dir).then((x) => (list.value = list.value.map((y) => (y.dir === c.dir ? x : y)))).catch(() => {});
  } finally {
    busy.value = false;
  }
}

async function disableAutostart() {
  disabling.value = true;
  try {
    autostartMsg.value = (await api.legacyDisableAutostart()) ? "off" : "denied";
  } catch {
    autostartMsg.value = "denied";
  } finally {
    disabling.value = false;
  }
}

async function dismiss() {
  if (!manual.value) {
    try {
      await api.legacyDismiss();
    } catch (e) {
      fail(e);
    }
  }
  open.value = false;
}

function onClosed() {
  // Closing the second step still has to show the imported data.
  if (step.value === "done") finish();
}
</script>

<template>
  <Dialog
    v-model:open="open"
    :title="title"
    :width="460"
    :busy="busy"
    :close-on-mask="false"
    @close="onClosed"
  >
    <template v-if="step === 'pick'">
      <p class="lead">{{ tx(current?.file ? 'legacy.leadFile' : 'legacy.lead') }}</p>

      <div v-if="scanning" class="empty"><span class="spin" />{{ tx('legacy.scanning') }}</div>
      <div v-else-if="!list.length" class="empty">{{ tx('legacy.noFolder') }}</div>
      <div v-else class="list" role="radiogroup">
        <button
          v-for="c in list"
          :key="c.dir"
          type="button"
          class="cand"
          role="radio"
          :aria-checked="c.dir === selected"
          :class="{ on: c.dir === selected, single: list.length === 1 }"
          :disabled="busy"
          @click="selected = c.dir"
        >
          <span v-if="list.length > 1" class="radio" />
          <span class="txt">
            <span class="path mono" :title="c.dir">{{ mid(c.dir) }}</span>
            <span class="facts tnum" :class="{ bad: !!c.error }">{{ facts(c) }}</span>
          </span>
        </button>
      </div>

      <div v-if="!scanning" class="more">
        <Button size="sm" icon="folderopen" :disabled="busy" @click="pick(false)">{{ tx('legacy.choose') }}</Button>
        <Button size="sm" icon="database" :disabled="busy" @click="pick(true)">{{ tx('legacy.chooseFile') }}</Button>
      </div>

      <div v-if="current?.running" class="note warn">
        <Icon name="alert" :size="13" />
        <span class="grow">{{ tx('legacy.running') }}</span>
        <Button size="sm" variant="outline" icon="refresh" :loading="checking" @click="recheck">{{ tx('legacy.check') }}</Button>
      </div>
      <div v-if="hasRows && list.length" class="note warn">
        <Icon name="alert" :size="13" />
        <span>{{ tx('legacy.replaces') }}</span>
      </div>
      <div v-if="pickError" class="note err"><Icon name="alert" :size="13" /><span>{{ pickError }}</span></div>
      <div v-if="importError" class="note err"><Icon name="alert" :size="13" /><span>{{ importError }}</span></div>
    </template>

    <template v-else>
      <p class="lead">{{ tx('legacy.doneLead', { text: doneText }) }}</p>
      <div v-if="autostartMsg !== 'off'" class="note warn">
        <Icon name="alert" :size="13" />
        <span>{{ tx('legacy.autostartOn') }}</span>
      </div>
      <div v-if="autostartMsg === 'off'" class="note ok"><Icon name="check" :size="13" /><span>{{ tx('legacy.autostartOff') }}</span></div>
      <div v-if="autostartMsg === 'denied'" class="note err">
        <Icon name="alert" :size="13" /><span>{{ tx('legacy.autostartDenied') }}</span>
      </div>
    </template>

    <template #footer>
      <template v-if="step === 'pick'">
        <Button variant="ghost" :disabled="busy" @click="dismiss">{{ tx(manual ? 'common.cancel' : 'legacy.noThanks') }}</Button>
        <Button variant="primary" icon="download" :loading="busy" :disabled="!canImport" @click="doImport">
          {{ tx(busy ? 'legacy.importing' : 'legacy.import') }}
        </Button>
      </template>
      <template v-else>
        <Button v-if="autostartMsg !== 'off'" icon="power" :loading="disabling" @click="disableAutostart">{{ tx('legacy.disable') }}</Button>
        <Button variant="primary" @click="finish">{{ tx('common.done') }}</Button>
      </template>
    </template>
  </Dialog>
</template>

<style scoped>
.lead {
  font-size: var(--fs-base);
  color: var(--muted-foreground);
}
.empty {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 12px;
  border: 1px dashed var(--border);
  border-radius: var(--radius-lg);
  font-size: var(--fs-base);
  color: var(--muted-foreground);
}
.list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.more {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.cand {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 9px 12px;
  text-align: left;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
  color: var(--foreground);
  transition: border-color var(--dur-1), background-color var(--dur-1);
}
.cand:hover:not(.single) {
  background: var(--muted);
}
.cand.on:not(.single) {
  border-color: var(--ring);
}
.cand.single {
  cursor: default;
}
.cand:focus-visible {
  outline: none;
  box-shadow: 0 0 0 1px var(--background), 0 0 0 3px var(--ring);
}
.radio {
  flex: none;
  width: 14px;
  height: 14px;
  margin-top: 1px;
  border-radius: 50%;
  border: 1px solid var(--input, var(--border));
  background: var(--background);
}
.cand.on .radio {
  border: 4px solid var(--btn-primary);
}
.txt {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.path {
  font-size: var(--fs-base);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.facts {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.facts.bad {
  color: var(--destructive);
}
.note {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--radius-md);
  font-size: var(--fs-base);
}
.note .grow {
  flex: 1;
  min-width: 0;
}
.note.warn {
  background: var(--warning-soft);
  color: var(--warning);
}
.note.err {
  background: var(--destructive-soft);
  color: var(--destructive);
}
.note.ok {
  background: var(--muted);
  color: var(--foreground);
}
.spin {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1.5px solid currentColor;
  border-right-color: transparent;
  animation: lg-spin 600ms linear infinite;
}
@keyframes lg-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
