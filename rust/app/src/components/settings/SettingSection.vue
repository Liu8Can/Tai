<script setup lang="ts">
// One settings section: a card with an anchor id, title and optional description. Rows go in the default slot.
import Icon from "../Icon.vue";

defineProps<{ id: string; title: string; description?: string; icon?: string }>();
</script>

<template>
  <section :id="`s-${id}`" class="ss" :data-section="id">
    <header class="hd">
      <Icon v-if="icon" :name="icon" :size="13" class="ic" />
      <h3 class="t">{{ title }}</h3>
      <span v-if="description" class="d">{{ description }}</span>
      <div v-if="$slots.action" class="act"><slot name="action" /></div>
    </header>
    <div class="bd"><slot /></div>
  </section>
</template>

<style scoped>
.ss {
  min-width: 0;
  background: var(--card);
  color: var(--card-foreground);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: 10px 14px 4px;
  scroll-margin-top: calc(var(--subheader-h) + 12px);
}
.hd {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 22px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--border-soft);
  min-width: 0;
}
.ic {
  color: var(--muted-foreground);
  flex: none;
}
.t {
  font-size: var(--fs-base);
  font-weight: 600;
  white-space: nowrap;
}
.d {
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.act {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
}
.bd {
  display: flex;
  flex-direction: column;
}
.bd > :deep(.sr:last-child) {
  border-bottom: 0;
}
</style>
