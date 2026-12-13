// Small global store: config, categories, tracker status, live refresh tick, toasts.
import { reactive, ref, watch } from "vue";
import { listen } from "@tauri-apps/api/event";
import { api, isTauri, type Category, type Config, type Status, type WebCategory } from "./api";

export const state = reactive({
  config: null as Config | null,
  categories: [] as Category[],
  webCategories: [] as WebCategory[],
  status: { state: "idle", process: null } as Status,
  /** Bumped whenever the tracker writes data; pages re-query on change. */
  tick: 0,
  dark: false,
});

export const toasts = ref<{ id: number; text: string; kind: "info" | "error" }[]>([]);
let toastId = 0;
export function toast(text: string, kind: "info" | "error" = "info") {
  const id = ++toastId;
  toasts.value.push({ id, text, kind });
  setTimeout(() => (toasts.value = toasts.value.filter((t) => t.id !== id)), kind === "error" ? 5000 : 2500);
}
export function fail(e: unknown) {
  toast(typeof e === "string" ? e : e instanceof Error ? e.message : JSON.stringify(e), "error");
}

export async function loadCategories() {
  [state.categories, state.webCategories] = await Promise.all([api.categories(), api.webCategories()]);
}

export function categoryOf(id: number): { name: string; color: string; iconFile: string } {
  const c = state.categories.find((c) => c.id === id);
  return c ?? { name: "未分类", color: "#a1a1aa", iconFile: "" };
}
export function webCategoryOf(id: number): { name: string; color: string; iconFile: string } {
  const c = state.webCategories.find((c) => c.id === id);
  return c ?? { name: "未分类", color: "#a1a1aa", iconFile: "" };
}

export async function saveConfig(c: Config) {
  await api.saveConfig(c);
  state.config = JSON.parse(JSON.stringify(c));
}

// ------------------------------------------------------------------ theme

const media = window.matchMedia("(prefers-color-scheme: dark)");

export const LEGACY_ACCENTS = ["#2b20d9", "#5b4bff"];
/** Value Settings writes for the "默认（青绿）" swatch. Keeps the C# app happy (valid color) while meaning "unset". */
export const DEFAULT_ACCENT_VALUE = "#2b20d9";
export function isCustomAccent(c: string | undefined | null): boolean {
  return !!c && /^#[0-9a-f]{6}$/i.test(c) && !LEGACY_ACCENTS.includes(c.toLowerCase());
}

function applyTheme() {
  const g = state.config?.General;
  const mode = g?.Theme ?? 2;
  state.dark = mode === 1 || (mode === 2 && media.matches);
  const root = document.documentElement;
  root.classList.toggle("dark", state.dark);
  const custom = isCustomAccent(g?.ThemeColor);
  root.classList.toggle("custom-accent", custom);
  if (custom) root.style.setProperty("--user-accent", g!.ThemeColor);
  else root.style.removeProperty("--user-accent");
  root.style.removeProperty("--accent"); // old code set it inline; it would shadow the alias
}

media.addEventListener("change", applyTheme);
watch(() => [state.config?.General.Theme, state.config?.General.ThemeColor], applyTheme);

// ------------------------------------------------------------------ boot

export async function boot() {
  applyTheme();
  if (!isTauri) return;
  state.config = await api.config();
  applyTheme();
  await loadCategories();
  state.status = await api.status();
  let pending = false;
  await listen("tai://updated", () => {
    // Coalesce bursts (one write per segment) into one refresh.
    if (pending) return;
    pending = true;
    setTimeout(() => {
      pending = false;
      state.tick++;
    }, 800);
  });
  setInterval(async () => {
    try {
      state.status = await api.status();
    } catch {
      /* ignore */
    }
  }, 3000);
}
