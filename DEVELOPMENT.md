# Developing Cambrian shallows

This project is currently a small browser game made from plain HTML, CSS, and
JavaScript. You can run it without installing a compiler or package manager:
open `Cambrian shallows.html` in a browser while online (Three.js is loaded from
a CDN).

## A simple work loop

1. **Save a known-good point.** In VS Code, open **Source Control** and review
   the changes. Keep unrelated changes out of a commit. A commit is a saved
   checkpoint you can return to; give it a message such as `Add core helper tests`.
2. **Change one small thing.** Smaller changes are easier to understand and
   undo than a large rewrite.
3. **Run checks.** Open `tests/core-tests.html` in a browser and confirm all
   checks pass. Then open the game, try the changed feature, and look for errors.
4. **Review and save the result.** Check Source Control again, inspect the diff,
   and commit only when the game behaves as expected.

The Source Control panel can create commits. If you prefer a terminal, the
equivalent basic commands are:

```text
git status
git diff
git add "Cambrian-shallows-core.js" tests/core-tests.html DEVELOPMENT.md
git commit -m "Add core helper tests"
```

Only stage the files you mean to save. `git status` tells you what is changed;
`git diff` shows the actual edits. Avoid `git add .` until you understand every
change it would include.

## Tests and debugging

- The core test page uses browser JavaScript only; it needs no dependencies.
  Add focused checks there when changing a shared formula or helper.
- A passing test does not prove the entire game works. Also play the changed
  part of the game; bugs can happen in how pieces connect.
- In the browser, press **F12** (or **Ctrl+Shift+I**) to open Developer Tools.
  The **Console** shows JavaScript errors. Click an error to jump to its source.
- In **Sources**, click a line number to set a breakpoint. Reload or repeat the
  action to pause there, then inspect the values in **Scope**. Remove the
  breakpoint when finished.
- Pause the simulation with its Pause button when investigating a specific
  state. The Statistics and History panels are useful for noticing changes over
  time.

## Keeping it fast as it grows

- Measure before optimizing. In Developer Tools, use the **Performance** tab to
  record a short session while the problem is happening. Look for long-running
  JavaScript or rendering work instead of guessing.
- Change one likely bottleneck at a time, then repeat the same recording and
  check that behavior and tests still match.
- Avoid doing expensive work every animation frame if it can be reused or
  updated less often. This game already separates simulation updates from
  drawing and uses spatial grids for nearby-object searches; preserve those
  ideas when extending it.
- Keep simulation rules separate from drawing code. It makes the rules easier
  to test and prevents visual changes from accidentally changing game behavior.
- Add complexity only when it solves a real need. A build system, framework, or
  package manager is not automatically an improvement for a small project.

## When asking for help

Include what you expected, what happened instead, and the exact error text from
the Console. Mention the steps that reproduce it. This makes debugging much
faster than describing only that something is broken.
