// Context-menu actions shared by lists and detail pages.
import type { Router } from "vue-router";
import { api, type App, type WebSite } from "./api";
import { state, toast, fail, saveConfig } from "./store";
import { confirm, copyText, openMenu, prompt, type MenuEntry } from "./ui";

export const displayName = (a: App) => a.alias || a.description || a.name;
export const siteName = (s: WebSite) => s.alias || s.title || s.domain;

export async function editAppAlias(a: App): Promise<boolean> {
  const v = await prompt("设置别名", a.alias, { placeholder: displayName(a), maxLength: 15, message: "留空则恢复默认名称" });
  if (v === null) return false;
  await api.setAppAlias(a.id, v).catch(fail);
  toast("已更新别名");
  return true;
}

export async function editSiteAlias(s: WebSite): Promise<boolean> {
  const v = await prompt("设置别名", s.alias, { placeholder: s.title || s.domain, maxLength: 15, message: "留空则恢复默认名称" });
  if (v === null) return false;
  await api.setSiteAlias(s.id, v).catch(fail);
  toast("已更新别名");
  return true;
}

export async function toggleIgnoreApp(a: App, on: boolean) {
  await api.setListEntry("ignoreProcess", a.name, on).catch(fail);
  state.config = await api.config();
  toast(on ? `已忽略 ${a.name}` : `已取消忽略 ${a.name}`);
}

export async function toggleWhiteApp(a: App, on: boolean) {
  await api.setListEntry("whiteList", a.name, on).catch(fail);
  state.config = await api.config();
  toast(on ? "已加入白名单" : "已移出白名单");
}

export async function toggleIgnoreSite(s: WebSite, on: boolean) {
  await api.setListEntry("ignoreUrl", s.domain, on).catch(fail);
  state.config = await api.config();
  toast(on ? `已忽略 ${s.domain}` : `已取消忽略 ${s.domain}`);
}

export async function clearAppData(a: App, month?: string): Promise<boolean> {
  const scope = month ? `${month.replace("-", "年")}月的` : "全部";
  const ok = await confirm("清空统计", `确定清空「${displayName(a)}」${scope}统计数据吗？此操作无法撤销。`, { ok: "清空", danger: true });
  if (!ok) return false;
  await api.clearApp(a.id, month).catch(fail);
  toast("已清空");
  return true;
}

export async function clearSiteData(s: WebSite): Promise<boolean> {
  const ok = await confirm("清空统计", `确定清空「${siteName(s)}」的全部统计数据吗？此操作无法撤销。`, { ok: "清空", danger: true });
  if (!ok) return false;
  await api.clearSite(s.id).catch(fail);
  toast("已清空");
  return true;
}

function linkEntries(a: App): MenuEntry[] {
  const links = state.config?.Links ?? [];
  if (!links.length) return [];
  return [
    "-",
    ...links.map((l) => ({
      label: `关联到「${l.Name}」`,
      icon: "link",
      checked: l.ProcessList.includes(a.name),
      run: async () => {
        await api.addToLink(l.Name, a.name).catch(fail);
        state.config = await api.config();
        toast("已更新关联");
      },
    })),
  ];
}

export async function appMenu(ev: MouseEvent, a: App, router: Router, after?: () => void) {
  const ig = await api.appIgnoreState(a.name, a.file);
  const cfg = state.config;
  openMenu(ev, [
    { label: "查看详情", icon: "chart", run: () => router.push(`/app/${a.id}`) },
    { label: "启动应用", icon: "play", disabled: !a.file, run: () => api.openPath(a.file).catch(fail) },
    "-",
    { label: "设置别名", icon: "edit", run: async () => (await editAppAlias(a)) && after?.() },
    { label: "复制应用名称", icon: "copy", run: () => copyText(a.name).then(() => toast("已复制")) },
    { label: "复制应用路径", icon: "copy", disabled: !a.file, run: () => copyText(a.file).then(() => toast("已复制")) },
    { label: "打开应用所在目录", icon: "folder", disabled: !a.file, run: () => api.revealInFolder(a.file).catch(fail) },
    ...linkEntries(a),
    "-",
    ig.ignored && ig.byRegex
      ? { label: "已被正则规则忽略", icon: "eyeoff", disabled: true, run: () => {} }
      : { label: ig.ignored ? "取消忽略" : "忽略此应用", icon: ig.ignored ? "eye" : "eyeoff", run: () => toggleIgnoreApp(a, !ig.ignored) },
    ...(cfg?.Behavior.IsWhiteList
      ? [{ label: ig.whiteListed ? "移出白名单" : "加入白名单", icon: "shield", run: () => toggleWhiteApp(a, !ig.whiteListed) }]
      : []),
    { label: "清空统计", icon: "trash", danger: true, run: async () => (await clearAppData(a)) && after?.() },
  ]);
}

export async function siteMenu(ev: MouseEvent, s: WebSite, router: Router, after?: () => void) {
  const ig = await api.urlIgnoreState(s.domain);
  openMenu(ev, [
    { label: "查看详情", icon: "chart", run: () => router.push(`/site/${s.id}`) },
    { label: "打开网站", icon: "external", run: () => api.openUrl(s.domain).catch(fail) },
    "-",
    { label: "设置别名", icon: "edit", run: async () => (await editSiteAlias(s)) && after?.() },
    { label: "复制域名", icon: "copy", run: () => copyText(s.domain).then(() => toast("已复制")) },
    "-",
    ig.byRegex
      ? { label: "已被正则规则忽略", icon: "eyeoff", disabled: true, run: () => {} }
      : { label: ig.ignored ? "取消忽略" : "忽略此网站", icon: ig.ignored ? "eye" : "eyeoff", run: () => toggleIgnoreSite(s, !ig.ignored) },
    { label: "清空统计", icon: "trash", danger: true, run: async () => (await clearSiteData(s)) && after?.() },
  ]);
}

export { saveConfig };
