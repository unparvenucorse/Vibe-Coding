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
- With Playwright and Microsoft Edge installed, `python tests/render-tests.py`
  checks instance culling, camera movement, and plant matrix updates.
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
- Genus and epithet data tables and naming rules live in
  `Cambrian-shallows-species-names.js`. Rows store grammatical gender/number,
  plural clade names, inflected epithet forms, and selection weights; trait
  weights compare against the genus founding holotype. New genera retain their
  parent genus as a clade ancestor, regardless of later trait changes. Pending
  eggs follow a parent reclassified into a new genus.
- Settings has a Performance mode toggle. While on, `render()` in
  `Cambrian-shallows-app.js` skips all Three.js work and instead runs whole
  simulation years for a 40 ms budget per frame (the speed slider is ignored),
  refreshing the status overlay, stats and open panels every 250 ms. Turning it
  off resyncs the meshes from simulation state on the next frame.
- The Cladogram panel plots each clade at its founding simulation year. Its
  horizontal ordering keeps ancestral branches together and roughly orders
  siblings by their founding genetic profiles; horizontal distance is not a
  genetic-distance scale. Clade averages include all living descendant genera,
  while extinct clades still show their founding species and holotype.
  Node labels show a † for extinct clades and, in parentheses, the number of
  species (all ever evolved, including descendants). "Hide extinct clades"
  filters the tree; every 100,000 years extinct clades with fewer species than
  the editable "Clade significance" (default 3, 0 keeps all) are deleted along
  with their species records. The prune button applies the same rule immediately
  without changing the next automatic pruning time. Wheel zoom compresses both
  axes while keeping text at its normal size and
  pans around the pointer; drag to pan. Labels that would overlap are offset
  with a line back to their founding-year node. Zooming out displays fewer clades,
  ranked by historical species count, with at least five when available.
  Equal counts are ordered by creation; this display filter never deletes
  records or changes the pruning significance setting.
- Body parts are the genes; stats are derived. Each slot in `BODY_PART_SLOTS`
  (`Cambrian-shallows-body-parts.js`) is a graph of ideal
  part nodes with stats and placeholder model definitions. Eyes connect No eyes
  (270°/0 m) to Photoreceptors (270°/10 m), which branch into Complex eyes
  (180°/60 m) or Compound eyes (270°/30 m, 0.06 upkeep). Compound eyes also
  connect to Eye stalks (330°/30 m, 0.07 upkeep), with body-colored stalks
  that extend as the gene progresses.
  Tail evolves No tail → Simple tail → Simple finned tail → Caudal tail fin;
  Limbs evolves No limbs → Simple fin fold → Ray fin, with Small lobopods
  branching from No limbs. Back evolves Nothing → Simple dorsal fin → Dorsal
  fin, and defaults to Nothing. Tail, limb and back swimming speed, ground
  speed, agility and fin upkeep contributions are summed and interpolated. The
  defaults are No tail, No limbs and Nothing, giving zero swimming speed and 0.95
  agility. Fin upkeep scales
  with mass efficiency and adds to the existing movement and agility costs.
  Tail contributions (swimming speed / agility / upkeep) are `0 / 0.05 / 0`,
  `0.1 / 0.1 / 0.01`,
  `0.45 / 0.15 / 0.04`, and `1.1 / 0.2 / 0.1` respectively; limb contributions
  are `0 / 0.9 / 0`, `0.025 / 2.5 / 0.02`, and `0.05 / 5 / 0.06`.
  Small lobopods contribute `0 / 0.9 / 0.02` and have four pairs of short,
  body-colored legs.
  Back contributions (swimming speed / agility / upkeep) are `0 / 0 / 0`,
  `0.025 / 1.6 / 0.02`, and `0.05 / 4.1 / 0.06`. Back fins add no ground speed.
  Eye upkeep, model opacity, and reaction delay interpolate between nodes.
  Reaction delays are 1000 years for No eyes, 500 for Photoreceptors, 100 for
  Complex eyes, and 50 for Compound eyes and Eye stalks. Fleeing uses this
  delay after a visible threat is detected. No eyes has zero vision upkeep.
  An animal's gene for a slot is a position on one edge, `{from,to,t}`, never a
  node, so parts are normally partial blends. Stats (`swimmingSpeed`, `agility`, `vision`,
  `visionHalfAngle`, upkeep, cached cone cosines) come from `applyBodyPartStats(c)`, which must be called
  whenever `bodyParts` changes (`mk` and group merging do). Mutation
  (`mutateBodyPartGene`) walks the edge by +/- the mutation magnitude, then
  continues onto a random connected edge (or reflects) when passing a node.
  Genetic-profile distance uses each node's weight. The slot renderer morphs
  the model with `t`. Group merging averages genes along a shortest graph path,
  weighted by member count; edges have unit length and equal paths are chosen
  randomly. Body-part graphs must be connected, as checked by the core tests.
  The Design panel selects an edge and its progress for each slot.
- All animals have a base 0.025 m/year ground speed. A Simple tail adds 0.025
  m/year, interpolated from No tail; later tail types retain that bonus.
  Small lobopods add 0.05 m/year and Ray fins add 0.025 m/year, interpolated
  along their respective edges. Animals use the faster of ground
  speed and swimming speed; ties swim. Crawlers sink at 0.1 m/year until
  reaching the seabed, then move along it, accounting for changes in elevation.
  Crawling visuals pitch along the seabed in their facing direction.
  Crawling movement costs half as much as swimming at the same actual speed;
  descent itself has no movement cost. Crawlers seek only food they can reach
  from the seabed. Hunger, resting and sprinting adjust either movement mode.
- The default fish body is 20% longer than the original shape; its height and
  width are each scaled by `1 / sqrt(1.2)` to preserve body volume. Trait-based
  shape adjustments remain volume-preserving and compose with this baseline.
  Bodies are slightly fuller toward the head; their underside becomes flatter as
  swimming speed decreases relative to ground speed, without changing simulation
  mass or collision dimensions.
- Body-part nodes can associate animation styles through their `animations`
  weights. Contributions interpolate with the body-part gene. The No limbs
  inchworm animation scales both frequency and amplitude by its weight, and
  stretches and contracts moving animals while preserving body volume.
  It applies to singleton and flock instance transforms, not simulation motion.
- Species and genus ranking tables use fixed holotype traits; living averages
  are calculated for the selected taxon's details rather than every ranked row.
- The Design panel uses the genetic bounds in `Cambrian-shallows-core.js` and
  introduces up to 1,000 adults with full energy and a new forced species
  classification. Members introduced together cannot hunt each other for
  5,000 simulation years. Active cohorts can merge only with
  their own members so grouping and splitting preserve this protection.
- Add complexity only when it solves a real need. A build system, framework, or
  package manager is not automatically an improvement for a small project.

### Simulation benchmark

With Python, Playwright and Microsoft Edge installed, run
`python tests/benchmark.py 300 3`. The optional `--population-scale 5`,
`--population-scale 10`, and `--population-scale 20` options scale the initial
animal and food populations. `--world-scale 5` and `--world-scale 20` multiply
both world dimensions, so the area grows by 25 or 400 times. The options can
be combined; very large worlds require substantial memory. The seeded benchmark
reports initial and final counts, median simulation-step timing and phase
timings; it excludes rendering. Compare runs with identical settings.

For live browser frame timings, run `python tests/benchmark.py --render-frames 90
--warmup 30` (optionally with `--population-scale 10`). This uses a fixed
nearby camera and includes simulation and CPU-side rendering work; it does not
measure GPU completion time. Instance counts reflect only visible objects.

`python tests/fish-instancing-benchmark.py --fish 600` compares separate fish
meshes with shared instances of one identical fish shape. This is an isolated
CPU submission benchmark, not a game-frame or GPU benchmark; real fish can
have different shapes, traits, selection states, and flock behavior.

`python tests/fish-batching-benchmark.py --fish 300 --variants 30` compares
separate meshes with the production singleton-fish batching path using 30
distinct appearances. Identical appearances share geometry and two draw calls;
unique appearances stay as separate meshes. This isolated benchmark excludes
simulation, flocking and GPU completion.

`python tests/resource-layout-benchmark.py --scale 20` compares resource
growth and drift using objects versus resident Float64Array fields. It checks
the resulting values match, but excludes feeding, spatial grids, births, deaths
and data-conversion costs; it does not change the production representation.

Spatial grids allocate cells as needed and clear only cells touched since the
previous build. Movement between animal cells must register the destination so
the next rebuild clears it too. Candidate queries visit grid cells directly;
callbacks must not mutate the grid being traversed. Return `false` to stop a
query early.

The simulation bakes the smooth seabed undulation at 10-meter intervals when
world settings are applied. Bilinear interpolation introduces at most 0.018 m
of height error across supported flatness settings; rock surfaces remain
analytic, with their original shapes. Out-of-world or stale-map lookups use
the exact undulation. Very large benchmark worlds need additional heightmap
memory and take longer to reset.

Above 100 animal groups, target searches are distributed over population-
dependent round-robin slots. Contact grouping runs every tenth step regardless
of population. Only animals below half the configured group mass threshold
can merge, and animals in the starvation-split cooldown cannot merge. Movement,
threat response, splitting, and collision checks still run every step. Contacts
occurring between grouping passes can therefore be separated by collision
handling without merging.

Each full step advances one simulation year. The speed control sets years per
rendered frame: it runs one full step per whole year plus a fractional step
for any remainder. Consequently ten steps normally span ten years at the
default speed, but grouping is scheduled by step count, not elapsed years.
The scene status shows the current year and actual simulated years per real
second, sampled over at least one second; it shows zero when paused.

Visible flock animation uses apparent-size tiers of roughly 30, 20 or 10
updates per real second. This changes visual flock motion, not simulation
thinking or animal movement; off-screen flocks remain paused.
Flock instance buffers grow geometrically and retain existing member state
when group membership changes; singleton-to-flock transitions still rebuild.
Animals can descend until their simulation body touches the local seabed.
Near the bottom, rendered fish are lifted as needed to clear sampled terrain,
including their animated tails; this does not change their simulation position.

## When asking for help

Include what you expected, what happened instead, and the exact error text from
the Console. Mention the steps that reproduce it. This makes debugging much
faster than describing only that something is broken.
