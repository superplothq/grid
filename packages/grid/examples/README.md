# Writing an example

Each example is one `.ts` file that exports `mount(el, options)`. An agent reads the example to learn why the
grid is used a certain way. Write the comments for that reader.

## 1. Header JSDoc

Start the file with a JSDoc block. Write it in this order:

1. The title, on one line.
2. One sentence that tells what the example shows.
3. The functional description: what the user sees and can do. Do not describe the code.

The site uses the title and the first sentence as the example card. The site shows the rest of the block on the
example page.

## 2. Code layout

Group related declarations, for example the source data, the functions that build the rows, and `mount`. Order
them logically.

- Put a comment above a declaration only when it adds a reason the name and code do not give.
- Do not start a comment with a label that repeats the declaration name, for example "Button styles." above
  `BUTTON_STYLES`.

## 3. Steps comment

Directly above `mount`, write one comment that lists the plan to build the example. Number the steps.

- Each step tells what the example needs from the grid and how it gets it, for example "Add a button above the grid.
  On click, update the viewmodel data and redraw the grid."
- Keep each step to 140 characters or fewer.
- In step 1, name the kind of grid: flat, grouped, tree or pivot, for example "Prepare a grouped grid with a button
  above it." A grid shows one viewmodel, so do not write "show one viewmodel".

The steps tell the plan. They do not have to map one to one to the code below them.

## 4. Comments on each part

Put a comment above each part of the grid code. The comment connects a functional requirement to the grid feature
that meets it.

- Tell the functional requirement first: what the user must see or do.
- Then tell the grid feature that meets it, and why that feature fits.
- Do not tell what the code does. The reader can read the code.
- Do not explain a grid feature on its own. The API reference does that.
- Do not comment the standard pattern: one viewmodel, updated with `updateData`, then a redraw. Comment only
  the choices that are specific to the example.

Bad, tells what the code does:

    // Store the open groups in metaState and read them in the renderer.

Bad, explains the grid feature without the requirement:

    // metaState holds view state for the lifetime of the viewmodel, across draws and data updates.

Good:

    // Each group row needs a chevron that the user clicks to open or close the group. The grid draws row facet
    // cells through the row facet's trackRenderer, so a custom trackRenderer draws the chevron and handles the
    // click. The renderer runs again on every draw, so it reads and writes the open state in metaState.

## 5. Writing rules

Use ASD-STE100 Simplified Technical English (https://www.asd-ste100.org/):

- Write one topic in each sentence.
- Keep instructions to 20 words or fewer, and descriptions to 25 words or fewer.
- Use the active voice.
- Use one word for one meaning. Use the grid's own terms, for example viewmodel, row facet, metaState.
