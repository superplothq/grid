---
title: Grid theme
---

## Overview

A theme is a flat object of CSS values. When a grid is created, every key of the theme named by `GridConfig.theme` becomes a CSS custom property on the grid's container, and the grid's stylesheet reads those properties for colours, borders, spacing and typography. Two themes are built in, `"light"`, the default, and `"dark"`. A custom theme is an object registered under a name.

The stylesheet has to be loaded once for the properties to have any effect:

```ts
import "@superplot/grid/grid.css";
```

## Using a theme

```ts
const grid = new Grid({ theme: "dark" }, mountPoint);
```

The theme is applied when the grid is constructed. To switch themes, create a new grid, or set the changed properties on the container yourself as described under [Overriding one grid](#overriding-one-grid).

## Defining a theme

`registerTheme(name, theme)` adds a theme under a name. Register it before creating a grid that uses it, then pass the name in `GridConfig.theme`. The keys a theme can set, and what each one styles, are documented on the `Theme` type.

**From scratch.** A theme defined from scratch has to supply every key. The stylesheet has no fallbacks: a missing key leaves its property unset, and every declaration that reads it falls back to the browser default.

```ts
import { registerTheme } from "@superplot/grid/renderer";

registerTheme("paper", {
  fontFamily: "Georgia, serif",
  fontSize: 13,
  valueBackgroundColor: "#fffdf8",
  /* all other properties are mandatory */
});

const grid = new Grid({ theme: "paper" }, mountPoint);
```

**Extending a theme.** To change a few values, spread a built-in theme, or any registered one, and override the keys that differ. `lightTheme` and `darkTheme` are exported for this.

```ts
import { registerTheme, lightTheme } from "@superplot/grid/renderer";

registerTheme("corporate", {
  ...lightTheme,
  fontSize: 13,
  columnFacetBackgroundColor: "#f5f5f5",
  dataLeftBorderWidth: 2,
});

const grid = new Grid({ theme: "corporate" }, mountPoint);
```

Any extra key becomes a property on the container too. That is a way to hand colours to custom renderers and matching rule styles through the theme instead of hard-coding them:

```ts
registerTheme("custom", { ...lightTheme, totalRowColor: "#fff7d6" });

grid.matchAll((dim, val) => val === "Total")
  .style((el) => { el.style.backgroundColor = "var(--total-row-color)"; });
```

Themes are registered page-wide. A theme registered in one module is available to every grid on the page, and registering a name again replaces it for grids created afterwards.

## Overriding one grid

The properties live on `grid.trackSurfaceContainer`. Setting one there changes that grid only, without a theme:

```ts
grid.trackSurfaceContainer.style.setProperty("--cell-padding-y", "4");
```

The same element is where custom code reads the current values. An element rendered outside the grid, such as a popup mounted on `document.body`, is outside the container and does not inherit the properties, so a rule like `var(--value-background-color)` resolves to nothing there. Read the value from the container and set it on the popup's root.
