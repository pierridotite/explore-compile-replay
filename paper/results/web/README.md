# Web results of the second study

Protocol: amendment 7, parts B, C and D. One file per target, written by `paper/scripts/web_results.py`; `--summary` prints the counts of reveal.js. 10 traces of reveal.js at `e240e17`, 3 replays each, Chromium, 2026-12-21, no model; Excalidraw is at the end. `raw` is the trace as the agent left it, `checked` the same steps with the heading checks added.

## Can the test fail

6 of the 10 traces cannot fail: no step needs an element and no check is expected to hold. So 120 of the 200 green replays published for reveal.js say only that the page opens and the keys can be pressed. The 6 traces of Excalidraw all have steps that need an element and checks expected to hold.

## Mutants

Pairs of a trace and a mutant that changes something the trace touches. Red means that at least one replay of the 3 failed.

| Class | raw, red of touched | checked, red of touched |
|---|---|---|
| D1 Text | none touched | 24 of 24 |
| D3 Structure | 0 of 14 | 4 of 24 |
| D4 Added step | 2 of 23 | 16 of 23 |
| D5 Delay | none touched | 13 of 24 |
| D6 Behaviour | 4 of 21 | 16 of 21 |

A green on D6 is a false green: 17 of 21 for the raw traces, 5 of 21 with checks.

- 10 of the 20 green D3 pairs are `d3-title-heading-last`, where every name stays, so green is right.
- All 5 false greens with checks are on phones. Below 435 px reveal.js shows the deck as one long page, where every slide is rendered. Playwright calls a heading visible when it is rendered, even off the screen, so the check holds before the key is pressed. On the desktop, 7 of 7 are red. A check that a slide is the current one, or in the viewport, would be needed. The checks were not changed after seeing this.
- Two D5 and D6 pairs were not the same in their 3 replays: `arjun-first-slides-zoom` on `d5-hello-5s` and `amelie-read-deck-to-code` on `d6-hello-keys-dead`, red 2 times of 3. The cause was not looked for.
- 6 red pairs (3 for each version) are on a mutant that the rule calls not touched: `nadia-search-code-slide` checks an address that holds the number of the slide, and `arjun-theme-white-and-back` clicks under the dialog at a later step. They are left out of the table.

## Releases

| Release | raw, red of 10 | checked, red of 10 |
|---|---|---|
| 6.0.2, 6.0.1, 5.2.1 | 0 | 0 |
| 5.2.0, 5.1.0 | 0 | 2 |

The 2 red traces are the same on both releases and stop at step 18: the slide "Lightbox" was added in 5.2.1. Class: `intended_change`. The replay goes back in time, so what fails is a slide that did not exist yet. On 5.1.0 a recorded contrast bug of `arjun-theme-white-and-back` is reported as fixed: it was not there yet.

6.0.0 is not measured. Its demo page loads SCSS files and bare modules, so it needs the development server of the project, and this study serves files with no build.

Images of the deck that come from other hosts were blocked by the network of the machine.

## Excalidraw, older commits

The 6 traces, as the agents left them, 3 replays each. Run 50924036790 of the workflow `web-releases`; one file per commit in `excalidraw/`. A first run, 50923828234, did not build the older commits, because the script used pnpm where they need yarn; it gives no result.

| Commit | Before `9743fa5` | Replays that pass | Traces that pass |
|---|---|---|---|
| `9743fa5` | 0 days | 18 of 18 | 6 of 6 |
| `d732d4f` | 30 days | 18 of 18 | 6 of 6 |
| `97c68dd` | 90 days | 18 of 18 | 6 of 6 |
| `28a9b17` | 180 days | 9 of 18 | 3 of 6 |

The 3 traces that stop at 180 days stop in all 3 replays, all on phones, on a control that exists in both versions with another HTML element under it:

- `amelie-shape-tools-fr` and `arjun-tools-and-export` stop at step 2. The rectangle tool was a hidden radio button under its icon, so the click on `toolbar-rectangle` is caught by the icon. The toolbar was rewritten in `339d3c37`.
- `amelie-library-fr` stops at step 5. "Bibliothèque" was a label around a hidden checkbox, and is a button in the later version, so no button has that name.

Class: `false_alarm` for the 3. This comes from the source and the log of the replay; nobody used the old version by hand. The versions with added checks were not made for Excalidraw yet.
