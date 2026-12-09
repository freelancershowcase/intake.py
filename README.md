# intake.py

A game by Jaz Designs.

A short game about a clinic that edits memories. You are its newest clerk, and every script you write is real Python that changes someone's past.

This is the first playable: a cold open, an induction with Rana, then week 1, shifts 1 to 4 (Monday to Thursday). You play inside desk 9: tap an object to open it, tap a sentence on a card to pin it to the notebook in your drawer.

| Shift | Name | Python | Way of writing |
|---|---|---|---|
| 0 | Induction | what a script is, `print` | fill the blank, no wrong answers |
| 1 | Orientation | `print`, text in quotes | fill the blank |
| 2 | Labels | variables | put the strips in order |
| 3 | Dampening | arithmetic, `/` and `//` | fill the blank |
| 4 | Wording | `replace` | type in the editor |

## Play it

On GitHub Pages: https://freelancershowcase.github.io/intake.py/

To install on Android, open that link in Chrome, wait for the title screen to finish loading Python, then use the menu and choose Add to Home screen (or Install app). After the first visit it works offline.

To run it on a computer, serve the folder over http (opening `index.html` directly will not work, because the Python worker needs a server):

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## How it is built

- Plain HTML, CSS and JavaScript. No build step.
- Python runs in the browser through Pyodide 0.29.5, kept in `vendor/pyodide/` so the game does not depend on a CDN and keeps working offline.
- Player code runs in a Web Worker (`js/py-worker.js`, `js/harness.py`). A script that runs longer than 4 seconds is stopped and the worker restarts, so a stuck loop never freezes the game.
- Levels are data in `js/levels.js`: memo, cards, script, guesses, checks, hints, handbook page, end note.
- Progress (the clerk competency record) is saved on the device in localStorage.
- `sw.js` caches every file for offline play. Change `VERSION` in it whenever a file changes.

## Tests

```
node tests/check-levels.mjs
```

Runs every right and wrong answer through real Python and checks that the audit, guesses, bug detection and handbook examples behave as written.

## Design rules

The full design system, with the brand book, tokens and live components, is at https://claude.ai/artifact/XkY7zegTLqTZb5ux1NJjTM (private to Yas). The short version:


- Scenes are 240 by 135 pixel art, shown only at whole-number scales with no smoothing.
- Palette: dusk sodium (see `css/style.css`). Sodium orange marks what you selected. Clinic teal marks what the clinic touched. Stamp red is for errors only.
- Pixelify Sans for labels and titles, Atkinson Hyperlegible Next for reading, Atkinson Hyperlegible Mono for code. Four sizes: 28, 20, 16 and 14px.
- Spacing on a 4px step: 4, 8, 12, 16, 24, 40.
- No gradients, glows or shadows.

## Sound

- Music: an original sparse piano track in two loops, rendered from code with the TimGM6mb bank (`audio/night-shift.ogg`, `audio/night-shift-later.ogg`), plus a soft live layer in the browser that leans when you run code.
- Effects and room tone: the Room Service audio library by Jaz Designs, with keyboard, lamp, monitor and pin sounds designed for this game.
- The menu turns sound effects, music, captions and reduced motion on or off.

## Licences

- Pyodide: MPL-2.0 (`vendor/pyodide/`).
- Fonts: SIL Open Font License 1.1, via Fontsource (licence files in `fonts/`).
- Game code, art and writing: Yas Dastanzadeh.
