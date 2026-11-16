import { GridWin, Theme } from "./types";

const win = window  as unknown as GridWin;

if (!win.__dataflow_grid__) {
  win.__dataflow_grid__ = {
    themes: new Map()
  };
}
if (!win.__dataflow_grid__.themes) {
  win.__dataflow_grid__.themes = new Map();
}
const THEMES = win.__dataflow_grid__.themes;

export function registerTheme(name: string, theme: Theme): void {
  THEMES.set(name, theme);
}

export function getTheme(name: string): Theme | null {
  return THEMES.get(name) ?? null;
}
