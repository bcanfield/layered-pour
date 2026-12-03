# Layered Pour

A Claude Code mod. Every session pours a glass. Each stretch of work between your prompts settles as one layer, coloured by what it mostly was: reading, editing, running commands, failures, or plain talk. When the session ends, the glass gets a name and a style, and it goes on a shelf.

![A row of finished glasses on the shelf](docs/shelf.svg)

## What it draws

- **The live glass.** In the fullscreen terminal it stands to the right of the prompt. On the main-screen terminal it is a thin band above the prompt that fills from left to right. Rare moments leave marks: bubbles where a stretch spawned many subagents, a swirl where the conversation was compacted, and a lime wedge on the rim once a run of failures is fixed.
- **The finish.** At `/exit`, `/clear` or the end of a session, the glass settles and gets a name ("The Brisk Heron") and a style worked out from its layers: neat, splash, shooter, murky, long pour, sunrise, pousse-café, highball or black & tan.
- **The shelf.** `/shelf` opens every finished glass, newest first, standing on wooden boards with a tag where each month begins.

<img src="docs/glass.svg" alt="The full live glass, as /pour shows it" width="96">

## Install

Needs Claude Code 2.1.334 or later. The install command needs 2.1.275 or later.

```
/plugin install layered-pour --marketplace bcanfield/layered-pour
```

Install also enables it. The next session starts pouring.

## Commands

| Command | Does |
|---|---|
| `/pour` | Opens a pane with the full live glass. Esc closes it. |
| `/pour hide` | Hides the live glass and its finish toast everywhere until `/pour show`. Remembered across sessions. |
| `/pour show` | Shows it again. |
| `/pour colors auto\|truecolor\|256\|16\|none` | Overrides the colour depth if the glass looks wrong in your terminal. `auto` goes back to detecting it. Remembered across sessions. |
| `/shelf` | Opens the shelf. Running it again while it is open re-reads it. |
| `/shelf all` | The shelf including the tiny glasses (splash) and the mostly-talk ones (neat), which it otherwise sets aside. |

## Where the shelf lives

Finished glasses are small JSON files in `<config>/layered-pour/`, where `<config>` is `$CLAUDE_CONFIG_DIR` if you set it, otherwise `~/.claude`. A card holds the glass's layers, shape, colours, name and the minute it was poured. It holds no session id, project, path, prompt or code.

The shelf survives uninstall: uninstalling finishes the glass in progress and leaves the folder alone. To delete it:

```
rm -r <config>/layered-pour
```

## Good to know

- **Headless sessions are not recorded.** A glass begins only when a terminal, desktop app or editor is attached. `claude -p` and SDK runs with no surface write nothing.
- **No compaction swirls on managed machines.** Organisations that block the `session.compact` hook get no swirl marks. Everything else pours as usual.
- **What it touches.** `claude plugin validate` lists it: the session, turn, tool-call, subagent, compaction, command and drawing events; the shelf folder, through Claude Code's file API; and ten environment variables, read only (`COLORTERM`, `TERM`, `TERM_PROGRAM`, `NO_COLOR`, `FORCE_COLOR`, `TMUX`, `CLAUDE_CODE_TMUX_TRUECOLOR` to pick colours, and `CLAUDE_CONFIG_DIR`, `HOME` and, on Windows, `USERPROFILE` to find the shelf). It reads no prompt text beyond telling your prompts apart from its own commands, and it never calls the model.
- **Where it has been tried.** Built and checked live in the terminal (tmux) on Claude Code 2.1.335. The desktop app, VS Code and mobile drawings are covered by tests but have not been run live.

## Develop

```
claude --plugin-dir /path/to/layered-pour
pnpm test           # node --test for the pure core, claude plugin test for the mod
pnpm run check      # tsc
pnpm run validate   # claude plugin validate, both profiles
```

No dependencies. `hooks/register.tsx` wires the events; the logic sits in plain ES modules under `hooks/core`, `hooks/draw` and `hooks/shelf`, which `node --test` runs directly.

## Licence

MIT. See [LICENSE](LICENSE).
