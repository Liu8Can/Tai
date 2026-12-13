<script setup lang="ts">
// One auto-insight card. Spec: design/03-insights.md §7. Shared: Apps / Web / AppDetail import this.
import { computed } from "vue";
import { useRouter } from "vue-router";
import Icon from "../Icon.vue";
import AppIcon from "../AppIcon.vue";
import type { InsightCard } from "./insightRules";

const props = defineProps<{ card: InsightCard; compact?: boolean }>();
const router = useRouter();

/** The arrow already carries the direction: "↓-50%" / "↑+5h" would say it twice. */
const shown = computed(() => (props.card.trend && props.card.value ? props.card.value.replace(/^[+\-−]\s*/, "") : props.card.value));

function open() {
  if (props.card.route) router.push(props.card.route);
}
</script>

<template>
  <component
    :is="card.route ? 'button' : 'div'"
    :type="card.route ? 'button' : undefined"
    class="ins"
    :class="[`t-${card.tone}`, { link: !!card.route, compact }]"
    :title="card.detail"
    @click="open"
  >
    <div class="r1">
      <span class="tile" :class="{ media: !!card.media?.iconFile }">
        <!-- no icon file → the rule glyph (a letter avatar of the card title would read as noise) -->
        <AppIcon v-if="card.media?.iconFile" :file="card.media.iconFile" :name="card.title" :size="16" :radius="card.media.kind === 'site' ? 3 : 4" />
        <Icon v-else :name="card.icon" :size="14" />
      </span>
      <span class="title truncate">{{ card.title }}</span>
      <span v-if="card.value" class="val tnum" :class="card.trend ? `tr-${card.trend}` : ''">
        <i v-if="card.trend === 'up'" class="arr up">↑</i><i v-else-if="card.trend === 'down'" class="arr down">↓</i>{{ shown }}
      </span>
    </div>
    <p class="detail">{{ card.detail }}</p>
    <div v-if="card.actionLabel" class="ft">
      <span class="act">{{ card.actionLabel }}<Icon name="right" :size="12" /></span>
    </div>
  </component>
</template>

<style scoped>
.ins {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  min-height: 76px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-card);
  text-align: left;
  font: inherit;
  color: var(--foreground);
  transition:
    border-color var(--dur-1, 0.12s),
    background var(--dur-1, 0.12s);
}
.ins.link {
  cursor: pointer;
}
.ins.link:hover {
  border-color: color-mix(in oklab, var(--primary) 40%, var(--border));
  background: color-mix(in oklab, var(--primary) 3%, var(--card));
}
.ins.link:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 1px;
}
.r1 {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 22px;
}
.tile {
  flex: none;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: var(--muted);
  color: var(--muted-foreground);
}
.t-positive .tile {
  background: var(--primary-soft);
  color: var(--primary-text);
}
.t-warning .tile {
  background: var(--coral-soft);
  color: var(--coral-text);
}
.tile.media {
  background: var(--muted);
}
.title {
  flex: 1;
  font-size: var(--fs-sm);
  color: var(--muted-foreground);
}
.val {
  flex: none;
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.01em;
  white-space: nowrap;
}
.t-warning .val {
  color: var(--coral-text);
}
.arr {
  font-style: normal;
  font-size: 0.8em;
  margin-right: 2px;
  font-weight: 500;
}
.arr.up {
  color: var(--primary-text);
}
.arr.down {
  color: var(--muted-foreground);
}
.t-warning .arr.down {
  color: var(--coral-text);
}
.detail {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
  text-wrap: pretty; /* no orphaned "1。" / "时 18分" on the last line */
  color: var(--foreground);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.ft {
  margin-top: auto;
  display: flex;
  justify-content: flex-end;
}
.act {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 11px;
  color: var(--primary-text);
}
.compact .detail {
  -webkit-line-clamp: 1;
  line-clamp: 1;
}
.compact .val {
  font-size: 15px;
}
</style>
