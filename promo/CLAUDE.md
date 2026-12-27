# PocketWise: instructions for Claude

PocketWise is a student budgeting and savings-goal web app.
HUJI course 55312. Team: Rahaf, Dania, Nahla.

## Product rules (V1)
- One savings goal only. Data in LocalStorage only. No accounts.
- No bank connection, no push notifications, no investment advice.
- The app answers three questions: how much do I have each month, will I reach my goal by the deadline, and if not, what are the realistic options.
- Options: A = extend the deadline, B = lower the goal, C = cut flexible spending. The user always chooses.
- Tone: supportive and nonjudgmental. Hebrew, RTL.

## Example numbers (from the team's `docs/DECISIONS.md`)
₪800/month available, goal ₪6,000 in 6 months, ₪1,000/month needed.
A = 8 months at ₪750. B = ₪4,800. C = cut ₪200 of ₪350 flexible spending.
Note: `docs/DECISIONS.md` is not in this folder on this computer. Keep these numbers in sync with the team's copy.

## Status
Research done. 4 of 10 screens designed. Calculation engine built and tested. Web app is next.

## Content rules
- Never invent statistics, testimonials, people or features.
- Illustrative stories must be labeled "סיפור להמחשה".
- A real story needs a public source link that was actually checked.

## Files
- `pocketwise-promo.html`: 5-minute self-playing promo for the Ofek program, plus saving habits and stories.
- `.claude/agents/pocketwise-history.md`: finds real project facts in files and past Claude conversations.
- `.claude/agents/pocketwise-savings-content.md`: writes tips and stories with source rules.
- `.claude/settings.json`: beeps on Stop and SubagentStop.
- `PROMPTS.md`: the prompts used to build all of this.
