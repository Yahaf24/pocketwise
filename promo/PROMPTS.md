# Prompts used

## 1. First request (Hebrew)
> תדמית לי 5 דקות לאופק שיהיה לריוונטי לפרוייקט שלי

## 2. Full rebuild prompt (pasted from a teammate's summary)
> I'm on the PocketWise team (student budgeting and savings-goal web app, HUJI course 55312, team Rahaf, Dania, Nahla). The real project and its rules are in our repo's `CLAUDE.md` and `docs/DECISIONS.md`. Do the following in order, in Hebrew (RTL), and never invent statistics, testimonials or features. V1 has one savings goal, LocalStorage only, no accounts, no bank connection, no push notifications and no investment advice. Tone is supportive and nonjudgmental.
>
> 1. Promo video: `pocketwise-promo.html`, about 5 minutes for the Ofek program, plays by itself, one HTML page. Scenes: the problem (illustrative student "Noa"), why existing tools fail, the three questions, options A/B/C with the DECISIONS.md numbers (₪800/month, ₪6,000 in 6 months, ₪1,000/month needed, A = 8 months at ₪750, B = ₪4,800, C = ₪200 of ₪350), the user stays in control, real status (research done, 4 of 10 screens, engine built and tested, web app next), why Ofek, team credits. Player: captions, chapter buttons, fullscreen, voiceover script table. Publish as an artifact.
> 2. Saving content: 8 practical habits and a success-stories section. Label illustrative stories clearly. A real story needs a public source link.
> 3. Project files: `CLAUDE.md` and `README.md`.
> 4. Subagents in `.claude/agents/`: `pocketwise-history` and `pocketwise-savings-content`. Run both as a demo.
> 5. Sound hook: beep on `Stop` and `SubagentStop` in `.claude/settings.json`.
> 6. Stitch site via the Google Stitch MCP server, Hebrew RTL desktop landing page, fix made-up details, save to `stitch/`.
> 7. Prompt log: `PROMPTS.md`.

## 3. Subagent demo prompts
- **pocketwise-history:** search Desktop, Documents and `~/.claude/projects` transcripts for real PocketWise facts (DECISIONS.md numbers, status), with sources, read-only.
- **pocketwise-savings-content:** verify the Tori Dunlap GMA 2019 page as a real story, and try to find a source for "Christy Epperson" on GMA 2019. The second search found none, so that story was excluded.
