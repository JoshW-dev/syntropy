# Wade's Game of Society

![Groups of voxel organisms hanging from their leaders, coloured by lineage](docs/hero.png)

### [**Watch it run →**](https://syntropy-sim.vercel.app) &nbsp; [**Read the paper →**](https://syntropy-sim.vercel.app/paper/) &nbsp; [PDF](https://syntropy-sim.vercel.app/paper/syntropy.pdf)

Wade's Game of Society is a 3D take on Conway's Game of Life that keeps climbing, and its name is a nod to that game. Coloured cells on a lattice settle into forms. Each form that holds its shape for twenty generations comes loose as an organism made of exactly those cells, in exactly that place, while the rest of the lattice keeps running until it settles and its last cells dissolve. Organisms eat, grow a cell when they have surplus, burn one when they starve, split in two, fight and age. Then they start following each other, and the world climbs through tribes and hierarchies to groups that regroup under a new leader when the old one dies.

None of that is scripted. There's no rule for tribes, ranks, takeovers, splits, heirs or government. Every organism makes one choice, over and over: follow whoever keeps it safest, net of the tax it would pay, or follow no one. Takeovers, splits and successions all come out of that one choice, and the ladder on the left of the screen only reports what a measurement noticed.

The aim is to watch social behaviour come out of first principles, a handful of physical rules and one choice, and to see what follows from them.

Syntropy is the paper's name for the order it measures, the opposite of entropy, and this repository and the web address keep that name.

It runs in your browser with no server behind it, and each world has a seed in the URL, so a link replays the same history.

## The ladder

| Level | What happens | Reached when |
| --- | --- | --- |
| 1. Cells | 3D Life on a 48³ lattice: a dead cell with 7 or 8 live neighbours is born, a live cell with 1 to 5 survives. Newborns take the most common lineage around them. | The lattice starts alive |
| 2. Organisms | A form that keeps its place and size for 20 generations comes loose as one body made of its cells. Intake and upkeep scale with mass^0.75 (Kleiber's law). Surplus builds a cell, deficit burns one, and a body of 12 cells splits in two. | The first form comes loose |
| 3. Tribes | Organisms choose whom to follow by local safety, net of tax. Kin threaten each other less and tax each other less. | 3 groups of 10+, mostly kin, each follow one leader |
| 4. Hierarchy | Fights are Tullock contests between the local mass of two groups, and the loser loses cells to the winner. Tax flows up every chain. | A group of 30+ has 4 ranks and members from other lineages |
| 5. Government | When a leader dies nobody inherits, and every follower it had chooses again. | 60% of a group of 30+ regroup under one new leader within 240 ticks |

Levels can only be reached in order.

## Reading the picture

- Every organism is drawn as its own cells, in the colour of the lineage it came from (Blue, Red, Gold, Green, Violet or Rose).
- A line runs from every follower up to its leader, in the colour of the top leader's lineage, so a Blue line on a Red body means a Blue leader heads its group.
- Each rank is drawn one step below its leader, so a group hangs from its top leader like an upside-down tree. The step exists only in the drawing, and the simulation never sees it.
- A ring marks a leader, and it darkens as the group grows.
- The faint stipple is food. It thins where a group grazes and grows back after.
- Hovering an organism traces its chain of command and shows its rank, size and age.
- The Look menu switches between Paper (the default), Night, Blueprint, Ink and Nebula. The Environment panel changes food, fighting, tax, kinship, control loss, lifespan and choice noise live, and the URL carries your settings.

## Looking inside

The viewing tools here only read the simulation. The Environment panel, the paper's buttons and the button that removes a leader change it.

- **Fold buttons.** The levels, the groups, the chronicle and the numbers each have a small button under them that folds the piece away. A button shows while the pointer is over its piece, and a folded piece leaves its name as the way back.
- **Captions and a guided camera.** A narrator says what just happened and why no rule asked for it, and the camera moves in on it. The Look menu switches off the captions, the guided camera and the slow rotation (`R`).
- **Groups.** The list under the ladder shows each group with its members, its ranks and the lineages inside it. Pointing at a row lights that group and pales the rest, and a click follows its leader.
- **One organism's choice.** Clicking an organism opens a card with every option it can see and the score of each: its odds of winning nearby, times the share it keeps after tax, times the control left through the ranks above it. A lens on the world draws how far it sees and a line to each leader it could follow. The card also lists the chain of command above it and its direct followers, and each of those can be picked.
- **Remove a leader.** A leader's card has a button that removes it. Time slows, its former members light up, and a meter shows how much of the group has regrouped under one new leader against the 60% line. The strike goes into the link as `?k=`, so a shared link replays the same history.
- **History.** The History button draws the world as it happens. Each group that grew to 15 or more is a band as tall as its members, with a mark for every leader's death. A click pins a year and replays the world from its seed up to that year, and the chart saves as an image.
- **Food maps and a fingerprint.** The Environment panel has four food maps: the six fertile zones (the default, and the world the paper measured), an even plain, six tight islands, and a rich half beside a poor half. A dial sets how much food the world holds, the map applies when the world restarts, and the link carries both. The panel also measures the running society from outside: the share of organisms in groups of 15 or more, the share outside any group of 5, how many others each organism can see, the ranks below a leader, fights per 1,000 organisms, and how often a group of 20 or more outlives its leader. No rule reads the map's name or any of those numbers.
- **Clear and murky water.** The Environment panel also picks the water: the usual water, clear, murky, a murky half beside a clear half, or pockets of murk. An organism's perception radius is the base radius times the clarity of the water it sits in, and nothing else about the water enters a rule. Murky water is drawn as a faint haze, the lens on a picked organism shows how far it sees there, and a world with two waters is measured once per water, side by side.
- **A climate cycle.** The Environment panel also picks the climate: steady (the default), a mild cycle or a strong one, over 30, 60 or 120 years. The food every cell can hold is multiplied by one number that rises and falls with the tick, between 40% and 160% of the usual when mild and between 10% and 190% when strong, and nothing else about the climate enters a rule. The food stipple swells and fades with it, a dial beside the year shows where the cycle is, the narrator reports the first fall and the first recovery, and the History chart draws the food as a thin line over the groups.
- **World size.** The Environment panel offers the usual room, double and four times the room, for organisms of the same size. At four times, a typical world holds about 2,200 organisms in 46 groups of 15 or more, and its largest group is about 1.5 times the usual.
- **Inherited fear.** A slider lets each offspring fear a little more or less than its parent. It's off by default. When it's on, fear evolves, and the panel shows the average.
- **The paper beside the world.** In the side pane the paper has buttons that run its claims in the world on the left: set fear to 0, start again with no fights, remove the largest group's leader. Two of its figures draw the running world over the 48-world result.

## The paper

[Wade's Game of Society: From Cells to Government](https://syntropy-sim.vercel.app/paper/) is the full write-up: the model, the derivation of the allegiance rule (the Kelly criterion applied to Hobbes' bargain), the measurements, and the experiments. Those are a 48-world baseline, ablations of every ingredient, a phase diagram over fear and tax, an analysis of what makes a group survive its leader, and the search behind the lattice rule. Every result in it is filled in from the experiment output when the paper is built.

## Tuning and experiments without graphics

The simulation core in `src/sim` is plain TypeScript with no browser dependencies, so Node runs it directly (Node 22.18+ strips the types).

```bash
npm run world -- --seed cedar --ticks 9000
```

That prints one world's history as a chronicle, at 100 ticks to a year:

```
y  3 *** Organisms: a Gold form holds together and comes loose from the lattice.
y  9 *** Tribes: 3 kin groups now follow leaders.
y 17 *** Hierarchy: Blue 1 has 6 ranks and members from 4 lineages.
y 42 *** Government: Blue 1 outlives its leader: 61% of 36 regroup under a new leader.
```

```bash
npm run sweep -- --sets 200 --refine 90 --seeds 6 --ticks 9000
```

The sweep searches 26 parameters on worker threads, refines around the best sets and confirms the winner on 16 seeds it never trained on. It scores worlds on whether every level appears in order at a pace you can watch, whether several groups coexist, and whether chains of command stay readable. The current defaults came out of an earlier run of it, except the follow distance, which was set by hand.

```bash
npm run fingerprint -- --maps zones,plain,islands,halves --seeds 16 --ticks 12000
```

That runs 16 worlds under each food map and prints the fingerprint of each one, averaged over the second half of the run. It adds median group size, the share of members from another lineage than their leader's, and median group life to the numbers the panel shows. A condition can also be `map:capacity`, such as `islands:0.75`.

```bash
npm run fingerprint -- --waters even,clear,murky,halves,pockets --seeds 16 --ticks 12000
```

That does the same for each water. A world with two waters gets one more row per water, and a table of where the winners and losers of its fights sat 300 and 1,000 ticks later.

```bash
npm run fingerprint -- --climates steady,mild,strong --periods 3000,6000,12000 --seeds 16
```

That runs each climate at each cycle length for two and a half cycles. It adds the society at the low and the high of the cycle, one table by phase, and the share of groups standing at one food high that still stand at the next. With a strong 60-year cycle 5% of groups last a cycle, against 27% in a steady world over the same 60 years.

```bash
npm run experiments
npm run figures
npm run paper
```

These regenerate the paper's data (about five minutes on 16 threads), draw its figures and rebuild it. `npm run paper:pdf` prints the PDF, and `npm run capture` retakes the screenshots. Both start a dev server when none is running and find the Chromium that Playwright has cached, or use `CHROME_PATH`.

```bash
npm run signal
npm run fear
npm run scale
npm run sobol
npm run inherit
npm run environment
```

These are the paper's newer experiments, and each writes its data to `paper/data/` for `npm run figures`. `signal` asks how early a group's failure to survive its leader can be seen, scoring 13 measurements on worlds the fit never saw, and times how long groups last. `fear` counts every fight at seven values of fear. `scale` runs the same seeds in rooms 4 and 10 times bigger. `sobol` measures how much each of the 26 tuned parameters moves the society across the search box, and takes most of an hour on 16 threads. `inherit` lets fear pass to offspring, beside an idle trait that nothing reads. `environment` measures every food map, water and climate in the panel the same way, with a 60-year climate cycle.

```bash
npm run bench -- --size 10 --phases
npm run digest
```

`bench` times the simulation per tick and per phase. `digest` hashes whole runs, so a change meant only to speed up the code can show it left every history as it was. `npm run frames` and `npm run first-visit` time the page in headless Chromium: the work in each frame at a given room size and speed, and what a first visit downloads and when its first moments arrive.

## How consistent it is

All 48 seeded worlds in the paper's baseline climbed the whole ladder within 150 simulated years. The median world formed tribes in year 9.4, a hierarchy in year 22.8 and a government in year 37.8, which at the default speed comes about a minute after the first organism. The ablations switch off one ingredient at a time on 32 worlds each. Without fear of unallied neighbours nothing forms at all, while worlds with no fights, no tax or no kin preference still reached government every time. The phase diagram in the paper maps where in fear and tax government stops appearing.

On 6 December 2026 a fresh clone of this repository re-ran the four experiments of the paper's first version and matched every number the paper quotes.

## What doesn't last

Fear is the one ingredient the choice needs, and it's set by hand. When organisms inherit it with small random changes, it fades in every world. In 80 worlds of 400 to 600 years it fell from 0.3, 1 or 2 to below 0.15, while an idle trait inherited the same way stayed near where it began on average. From the usual fear, government still forms first in every world, and the groups are gone by about year 320. Food is the likely cause. Members of a group graze the same ground, and in the same world and decade an organism alone stands on 2.3 times as much food and divides 4.2 times as often. Removing tax or making fights harsher doesn't change it.

## Running it

```bash
npm install
npm run dev
```

`npm run build` writes a static site to `dist/`, with the simulation and the paper. The panel offers rooms up to four times the usual, and a link can open one up to 16 times (`?p=eyJzaXplIjoxMH0` is ten). A world that can't keep up with the chosen speed runs slower instead of dropping frames. It's Vite and Three.js with no server code, so a visit costs a few hundred kilobytes of static transfer and nothing else. On screens 1180px and wider the paper opens beside the world, and the divider drags to resize it or folds either side away. Space pauses, `N` makes a new world, `H` hides the interface, `P` folds the paper, `R` stops or starts the rotation, and `1` to `4` set the speed.

## Layout

- `src/sim/cells.ts` is the lattice and form tracking.
- `src/sim/society.ts` holds the organisms, the allegiance rule, groups, events and ladder checks.
- `src/sim/world.ts` joins the two levels into one continuous world.
- `src/sim/score.ts` turns a run into numbers and a score.
- `src/render/` draws cubes, rings, lines and food, and holds the themes.
- `src/ui/` is the ladder, chronicle, readouts and panels, plus the guide: `story.ts` (captions and the succession watch), `director.ts` (camera), `card.ts` (one organism's choice), `realms.ts`, `timeline.ts` (history) and `bridge.ts` (the paper's experiments).
- `scripts/` holds the headless runner, sweep, experiments, figures and the paper build.
- `paper/` is the paper source, data and figures.

The default look follows `docs/taste/ciechanow.ski.md`: one paper ground, gray controls, a single ink outline, and colour spent only on the organisms and the words that name them.

MIT licensed.
