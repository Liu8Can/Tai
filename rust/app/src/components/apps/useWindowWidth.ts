// Reactive window width (for breakpoint-dependent props such as chart heights and hidden table columns).
import { onBeforeUnmount, onMounted, ref } from "vue";

export function useWindowWidth() {
  const w = ref(window.innerWidth);
  const on = () => (w.value = window.innerWidth);
  onMounted(() => window.addEventListener("resize", on, { passive: true }));
  onBeforeUnmount(() => window.removeEventListener("resize", on));
  return w;
}

/** Same filter as 03-insights: background/system processes never headline an insight. */
const SYSTEM_PROCESSES = new Set([
  "explorer", "searchhost", "searchapp", "shellexperiencehost", "startmenuexperiencehost", "applicationframehost",
  "textinputhost", "lockapp", "dwm", "taskmgr", "systemsettings", "tai", "rundll32", "consent", "sihost", "ctfmon",
]);
export const isSystemProcess = (name: string) => SYSTEM_PROCESSES.has(name.toLowerCase().replace(/\.exe$/, ""));

export const pad2 = (n: number) => String(n).padStart(2, "0");
