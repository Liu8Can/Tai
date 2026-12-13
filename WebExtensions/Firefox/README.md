# Tai Sentry（Firefox）

Tai 网页浏览统计的 Firefox 扩展，逻辑与 `WebExtensions/Chrome` 相同：通过 `ws://127.0.0.1:8908/TaiWebSentry` 把当前焦点网页的浏览时长发送给 Tai。

使用前需要在 Tai 的 设置 > 常规 > 功能 中启用“网站浏览统计”。

## 要求

- Firefox 142 或更高版本（`data_collection_permissions` 需要 142+）

## 临时加载（开发 / 自用）

1. 在 Firefox 地址栏打开 `about:debugging#/runtime/this-firefox`
2. 点击“临时载入附加组件…”，选择本目录下的 `manifest.json`
3. 工具栏图标变为激活状态即表示已连接 Tai

临时加载的扩展在 Firefox 重启后会被移除。长期使用需要经 Mozilla 签名后安装。

## 打包与检查

需要 Node.js，使用 Mozilla 官方工具 [web-ext](https://github.com/mozilla/web-ext)：

```powershell
npx web-ext lint
```

```powershell
npx web-ext build
```

`build` 生成的 zip 位于 `web-ext-artifacts/`，该目录已被 `.gitignore` 忽略，不要提交到仓库。
