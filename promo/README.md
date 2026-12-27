# PocketWise promo package (Ofek program)

PocketWise helps students plan a savings goal: it tells you whether you'll reach it by the deadline and, if not, gives three realistic options (extend the deadline, lower the goal, or cut flexible spending).

## What's here
| File | What it is |
|---|---|
| `pocketwise-promo.html` | A single HTML page with a self-playing 5-minute promo. It has 13 Hebrew scenes, captions, chapter buttons, fullscreen and a voiceover script table. Below the promo are 8 saving habits and 4 success stories (3 labeled as illustrative and 1 real, with a source). |
| `CLAUDE.md` | Project rules for Claude Code. |
| `.claude/agents/` | Two subagents: `pocketwise-history` and `pocketwise-savings-content`. |
| `.claude/settings.json` | A hook that beeps when Claude or a subagent finishes. |
| `PROMPTS.md` | The prompts used. |

## How to view it
Open `pocketwise-promo.html` in a browser. It starts playing on its own. Press Space to pause, and click a chapter to jump to it.

## Not done here
- A Google Stitch landing page. It needs each partner's own Stitch API key. Add the server, then ask Claude to generate the page:
  `claude mcp add stitch --transport http https://stitch.googleapis.com/mcp --header "X-Goog-Api-Key: <YOUR_KEY>" -s user`
- `docs/DECISIONS.md` is not in this folder. Copy it in from the team repo.

Team: Rahaf, Dania, Nahla · HUJI course 55312.
