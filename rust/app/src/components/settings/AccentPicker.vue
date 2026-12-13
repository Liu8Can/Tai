<script setup lang="ts">
// Accent swatches. "默认" writes the legacy value that the theme code treats as unset (teal primary).
import { computed } from "vue";
import { DEFAULT_ACCENT_VALUE, isCustomAccent } from "../../lib/store";
import Icon from "../Icon.vue";

const model = defineModel<string>({ required: true });

const SWATCHES: { c: string; name: string }[] = [
  { c: "#0ea5e9", name: "天蓝" },
  { c: "#3b82f6", name: "蓝" },
  { c: "#6366f1", name: "靛蓝" },
  { c: "#8b5cf6", name: "紫" },
  { c: "#ec4899", name: "粉" },
  { c: "#f43f5e", name: "玫红" },
  { c: "#f97316", name: "橙" },
  { c: "#f59e0b", name: "琥珀" },
  { c: "#65a30d", name: "草绿" },
  { c: "#64748b", name: "石板灰" },
];
const cur = computed(() => (model.value ?? "").toLowerCase());
const isDefault = computed(() => !isCustomAccent(model.value));
const isPreset = computed(() => SWATCHES.some((s) => s.c === cur.value));
const customOn = computed(() => !isDefault.value && !isPreset.value);

function onPick(e: Event) {
  model.value = (e.target as HTMLInputElement).value;
}
</script>

<template>
  <div class="ap" role="radiogroup" aria-label="主题色">
    <button
      type="button"
      class="sw def"
      :class="{ on: isDefault }"
      title="默认（青绿）"
      role="radio"
      :aria-checked="isDefault"
      @click="model = DEFAULT_ACCENT_VALUE"
    >
      <Icon v-if="isDefault" name="check" :size="10" :stroke="3" />
    </button>
    <button
      v-for="s in SWATCHES"
      :key="s.c"
      type="button"
      class="sw"
      :class="{ on: cur === s.c }"
      :style="{ background: s.c }"
      :title="`${s.name} ${s.c}`"
      role="radio"
      :aria-checked="cur === s.c"
      @click="model = s.c"
    >
      <Icon v-if="cur === s.c" name="check" :size="10" :stroke="3" />
    </button>
    <label class="sw custom" :class="{ on: customOn }" :style="customOn ? { background: model } : undefined" :title="customOn ? `自定义 ${model}` : '自定义颜色'">
      <Icon v-if="customOn" name="check" :size="10" :stroke="3" />
      <input type="color" :value="customOn ? model : '#0d9488'" @input="onPick" />
    </label>
  </div>
</template>

<style scoped>
.ap {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.sw {
  position: relative;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: #fff;
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
  transition: transform var(--dur-1), box-shadow var(--dur-1);
}
.sw:hover {
  transform: scale(1.12);
}
.sw.on {
  box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--foreground);
}
.def {
  background: var(--primary-base); /* stays teal even when a custom accent overrides --primary */
  color: var(--card);
}
.custom {
  overflow: hidden;
  background: conic-gradient(#f43f5e, #f59e0b, #65a30d, #0ea5e9, #8b5cf6, #f43f5e);
}
.custom input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
  border: 0;
  padding: 0;
}
</style>
