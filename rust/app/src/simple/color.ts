import { isCustomAccent } from "../lib/store";

/** 主题颜色 (General.ThemeColor, for 极简 only). Its default is the blue of 1.x; without one the dark theme has a lighter blue. */
export const accent = (color: string | undefined, dark: boolean) => (isCustomAccent(color) ? color! : !color && dark ? "#8780f7" : "#2b20d9");
