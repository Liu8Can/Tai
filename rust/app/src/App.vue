<script setup lang="ts">
import TopBar from "./components/TopBar.vue";
import Overlay from "./components/Overlay.vue";
import { ref } from "vue";

// The page scroller is .content (not the window), so vue-router's scrollBehavior cannot reset it.
// Reset it once the old page has left, before the new one mounts (Settings then jumps to its #section).
const content = ref<HTMLElement | null>(null);
function resetScroll() {
  if (content.value) content.value.scrollTop = 0;
}
</script>

<template>
  <div class="shell">
    <TopBar />
    <main ref="content" class="content">
      <router-view v-slot="{ Component, route }">
        <Transition name="fade" mode="out-in" @after-leave="resetScroll">
          <!-- keyed by path: query-only changes (?p=&d=, ?k=) update the page in place instead of remounting it -->
          <component :is="Component" :key="route.path" />
        </Transition>
      </router-view>
    </main>
    <Overlay />
  </div>
</template>

<style scoped>
.shell {
  display: flex;
  flex-direction: column;
  height: 100%;
}
.content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
}
</style>
