<script setup lang="ts">
// Grid of insight cards with skeleton / empty states. Spec: design/03-insights.md §7.
import { Skeleton } from "../ui";
import Icon from "../Icon.vue";
import InsightCardView from "./InsightCard.vue";
import type { InsightCard } from "./insightRules";

withDefaults(defineProps<{ cards: InsightCard[]; loading?: boolean; columns?: number; skeletonCount?: number }>(), {
  loading: false,
  columns: 3,
  skeletonCount: 6,
});
</script>

<template>
  <div class="ins-wrap">
    <div class="ins-list" :style="{ '--cols': columns }">
      <template v-if="cards.length">
        <InsightCardView v-for="c in cards" :key="c.id" :card="c" />
      </template>
      <template v-else-if="loading">
        <Skeleton v-for="k in skeletonCount" :key="k" :height="76" :radius="8" />
      </template>
      <!-- EmptyState size="sm" drops the description, so the small empty line is drawn here -->
      <div v-else class="ins-empty">
        <Icon name="sparkles" :size="14" />
        <span class="t">暂无洞察</span>
        <span class="d">数据积累一段时间后，这里会自动出现有意思的发现。</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ins-wrap {
  container-type: inline-size;
  min-width: 0;
}
.ins-list {
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  gap: 10px;
  min-width: 0;
}
@container (max-width: 900px) {
  .ins-list {
    grid-template-columns: repeat(min(2, var(--cols)), minmax(0, 1fr));
  }
}
@container (max-width: 420px) {
  .ins-list {
    grid-template-columns: minmax(0, 1fr);
  }
}
.ins-empty {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 56px;
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.ins-empty .t {
  color: var(--foreground);
  font-weight: 500;
}
.ins-empty .d {
  color: var(--subtle-foreground);
}
</style>
