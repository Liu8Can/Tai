<script setup lang="ts">
// Dense setting row: label + description on the left, control on the right (min-height 36).
// `stack` puts the default slot under the label at full width (lists, editors).
withDefaults(defineProps<{ label?: string; description?: string; stack?: boolean; disabled?: boolean }>(), {
  stack: false,
  disabled: false,
});
</script>

<template>
  <div class="sr" :class="{ 'is-stack': stack, disabled }">
    <div class="lbl">
      <div class="l">
        <slot name="label">{{ label }}</slot>
      </div>
      <div v-if="description || $slots.description" class="d">
        <slot name="description">{{ description }}</slot>
      </div>
    </div>
    <div v-if="$slots.control" class="ctl"><slot name="control" /></div>
    <div v-if="$slots.default" class="body"><slot /></div>
  </div>
</template>

<style scoped>
.sr {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  column-gap: 16px;
  row-gap: 6px;
  min-height: 36px;
  padding: 6px 0;
  border-bottom: 1px solid var(--border-soft);
  min-width: 0;
}
.lbl {
  flex: 1;
  min-width: 0;
  max-width: 460px;
}
.l {
  font-size: var(--fs-base);
  line-height: 18px;
  color: var(--foreground);
  display: flex;
  align-items: center;
  gap: 6px;
}
.d {
  margin-top: 1px;
  font-size: var(--fs-xs);
  line-height: 15px;
  color: var(--muted-foreground);
}
.ctl {
  margin-left: auto;
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
}
.body {
  flex-basis: 100%;
  min-width: 0;
}
.is-stack .body {
  padding-bottom: 2px;
}
.disabled .lbl,
.disabled .body {
  opacity: 0.5;
}
</style>
