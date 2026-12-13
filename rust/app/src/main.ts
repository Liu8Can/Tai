import { createApp } from "vue";
import { createRouter, createWebHashHistory } from "vue-router";
import "./style.css";
import App from "./App.vue";
import { boot, state } from "./lib/store";

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/", component: () => import("./pages/Overview.vue") },
    { path: "/apps", component: () => import("./pages/Apps.vue") },
    { path: "/web", component: () => import("./pages/Web.vue") },
    { path: "/categories", component: () => import("./pages/Categories.vue") },
    { path: "/categories/:kind/:id", component: () => import("./pages/CategoryMembers.vue") },
    { path: "/app/:id", component: () => import("./pages/AppDetail.vue") },
    { path: "/site/:id", component: () => import("./pages/SiteDetail.vue") },
    { path: "/settings", component: () => import("./pages/Settings.vue") },
    // chart gallery: not in the nav; registered in every build (lazy chunk) so QA can capture it from debug builds too
    { path: "/_gallery", component: () => import("./components/charts/Gallery.vue") },
    // legacy routes from the first-pass UI
    { path: "/stats", redirect: "/apps" },
    { path: "/data", redirect: "/apps" },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});

// No browser context menu / reload shortcuts in the desktop shell.
window.addEventListener("contextmenu", (e) => {
  const t = e.target as HTMLElement;
  if (!t.closest("input, textarea")) e.preventDefault();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "F5" || (e.ctrlKey && e.key.toLowerCase() === "r")) e.preventDefault();
});

boot()
  .catch((e) => console.error("boot failed", e))
  .finally(() => {
    // Start page from settings (0 overview, 1 统计 → apps, 2 详细 → apps, 3 categories).
    const start = ["/", "/apps", "/apps", "/categories"][state.config?.General.StartPage ?? 0] ?? "/";
    if (location.hash === "" || location.hash === "#/") router.replace(start);
    createApp(App).use(router).mount("#app");
  });
