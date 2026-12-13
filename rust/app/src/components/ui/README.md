# components/ui — catalogue

Spec: `app/design/01-system.md` §3 (exact props). Import from the barrel:

```ts
import { Button, Card, DataTable, type Column } from "../components/ui";
```

All sizes: `"sm" | "md" | "lg"` → 22 / 26 / 30 px. Icons are names from `components/Icon.vue` (default 14px).
No component sets an outer margin; use the layout utilities in `style.css` (`.row`, `.stack`, `.grid-12`, `.span-N`).

| Component | Purpose | Key API |
|---|---|---|
| Button | text button | `variant` default/primary/secondary/ghost/outline/soft/destructive/link, `size`, `icon`, `iconRight`, `loading`, `disabled`, `block`, `type`, `title`; `@click` |
| IconButton | square icon-only button | `icon`*, `title`* (also aria-label), `size`, `variant` ghost/outline/default, `active`, `danger`, `disabled`; `@click` |
| Card | surface | `title`, `description`, `padding` none/sm/md, `interactive`, `fill`, `bodyClass`, `loading`; slots `header-left`, `header-right`, default, `footer` |
| Badge | small label | `variant`, `size` sm/md, `color` (hex, e.g. category), `dot`, `icon` |
| Segmented | pill switcher w/ sliding indicator | `v-model`, `options: SegOption[]`, `size` sm/md, `block`; `@change`; ←/→ keys |
| Tabs | underline tabs | `v-model`, `options: TabOption[]` (`count`), `size`, `bordered`; slot `right` |
| Select | custom listbox | `v-model`, `options: SelectOption[]` (`color`/`icon`/`description`), `placeholder`, `size`, `width`, `searchable`, `placement`; slots `option`, `trigger-label` |
| Input | text/number/password | `v-model`, `type`, `placeholder`, `size`, `icon`, `maxlength`, `invalid`, `autofocus`, `selectOnFocus`; `@enter @escape @blur @focus`; slots `prefix`/`suffix`; exposes `focus()`/`select()` |
| SearchInput | debounced search | `v-model`, `placeholder`, `width` (180), `size`, `debounce` (120), `hotkey` (Ctrl+F); `@enter`; exposes `focus()` |
| Switch | toggle | `v-model`, `size`, `disabled`; default slot = label |
| Checkbox | checkbox | `v-model`, `indeterminate`, `disabled`, `label`; default slot = label |
| Tooltip | hover tip (teleported) | `content`, `placement`, `delay` (350), `disabled`, `maxWidth`; slots default (trigger), `content` |
| Kbd | key caps | default slot text, spaces split keys: `<Kbd>Ctrl F</Kbd>` |
| Stat | KPI tile | `label`*, `value`*, `unit`, `delta` (undefined hides / null "上期无数据" / 0 "持平"), `deltaInverse`, `deltaLabel`, `hint`, `icon`, `variant` card/plain, `size` md/sm, `loading`, `interactive`; slots `spark` (88×30), `footer` |
| DataTable | dense sortable table (generic `T`) | `rows`, `columns: Column<T>[]`, `rowKey`, `dense`, `maxHeight`, `emptyText`, `loading`, `defaultSort`, `clickable`, `activeKey`, `hideHeader`, `striped`; `@row-click @row-contextmenu @sort-change`; slots `#cell-<key>="{row,index}"`, `#header-<key>`, `#empty`, `#footer` |
| Meter | thin bar | `value`, `max`, `color`, `height` (4), `segments: MeterSegment[]`, `track`, `title` |
| Avatar | app / site / category icon | `file`, `name`*, `size` (20), `kind` app/site/category, `color` (category tint, optional extra) |
| EmptyState | no data | `icon` (inbox), `title`, `description`, `size` sm/md; slots default, `action` |
| Skeleton | shimmer placeholder | `width`, `height`, `radius`, `circle`, `count` |
| Divider | separator | `vertical`, `label`, `spacing` (8), `height` (16, vertical) |
| ColorDot | color swatch | `color`*, `size` (8), `shape` circle/square/bar, `ring`, `title` |
| Dialog | modal | `v-model:open`, `title`*, `description`, `width` (360), `closeOnMask`, `closeOnEsc`, `showClose`, `busy`; `@close`; slots default, `footer`, `title` |
| Popover | anchored panel | `v-model:open`, `placement`, `align`, `offset`, `width` number/"trigger"/"auto", `padding`, `closeOnClickOutside`, `disabled`; slots `trigger="{open,toggle,close}"`, default `="{close}"`; exposes `reposition()` |

Internal: `useIndicator(container, active)` — sliding indicator used by TopBar / Segmented / Tabs.

Types (`./types`): `Size`, `ButtonVariant`, `BadgeVariant`, `SegOption`, `TabOption`, `SelectOption`, `Column`, `SortState`, `MeterSegment`.

Imperative helpers stay in `lib/ui.ts`: `openMenu(ev, items)` (items may carry `shortcut`), `confirm()`, `prompt()`,
and `toast()` / `fail()` in `lib/store.ts` — rendered by `components/Overlay.vue`.

Related foundation components: `PeriodNav` (`v-model:period`, `v-model:anchor`, `periods`, `hotkeys`, `size`),
`AppIcon` (`file`, `name`, `size`, `radius`), `Icon` (`name`, `size`=14, `stroke`=1.75), `TopBar`.
