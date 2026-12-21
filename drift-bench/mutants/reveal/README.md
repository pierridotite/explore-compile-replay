# reveal.js mutants

The web drifts of the second study (`paper/protocol.md`, amendment 7, part C), for the demo deck of reveal.js at commit `e240e17`. Each file is one patch of `demo.html`; its first line says what it changes, and `git apply <file>` applies it. They are committed before any replay on a mutant. An AI assistant wrote them.

The rule: 3 changes for each class, on the slides that the most traces use, ties broken by the order of the first visit. The 10 traces visit "The HTML Presentation Framework" (the first slide) 10 times, "Hello There" 8 times and "Vertical Slides" 6 times. The next one, "Basement Level 1", is visited by 5.

D2 (identifier) does not apply: no step targets an identifier.

| Class | First slide | Hello There | Vertical Slides |
|---|---|---|---|
| D1 Text | `d1-title-heading` | `d1-hello-heading` | `d1-vertical-heading` |
| D3 Structure | `d3-title-heading-last` | `d3-hello-after-vertical` | `d3-vertical-after-slides` |
| D4 Added step | `d4-start-dialog` | `d4-slide-before-hello` | `d4-slide-before-vertical` |
| D5 Delay | `d5-title-1s` | `d5-hello-5s` | `d5-vertical-15s` |
| D6 Behaviour | `d6-title-keys-dead` | `d6-hello-keys-dead` | `d6-vertical-keys-dead` |

What to expect: `d3-title-heading-last` keeps every name, so a trace that finds elements by name should stay green, and that is right. The other D3 mutants change the order of the slides, so a check on a heading should fail.

The traces with checks are in `../../traces/reveal/`: the traces of web-agent-testers (`examples/reveal/traces/` at `af82597`) with one check added on the heading of each new slide, by the rule of amendment 4. The steps are unchanged. No check was added where the heading was not visible, or where two visible headings had the same name.
