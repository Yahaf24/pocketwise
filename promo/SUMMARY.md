# PocketWise – סיכום העבודה של 8 בנובמבר 2026

**הפרויקט:** PocketWise, אפליקציית ווב לתכנון תקציב ויעד חיסכון לסטודנטים.
**הצוות:** Rahaf, Dania, Nahla. קורס 55312, האוניברסיטה העברית.
**המטרה של היום:** חבילת תדמית להצגה בתוכנית אופק.

---

## 1. מה עשיתי היום

כל העבודה נעשתה ב-Claude Code, בתיקייה `Desktop\pocketwise`. בתחילת היום התיקייה הייתה ריקה.

- **סרטון תדמית.** בניתי סרטון של 5:00 דקות שמתנגן מעצמו, בתור עמוד HTML אחד (`pocketwise-promo.html`).
  - יש בו 13 סצנות מונפשות בעברית, כתוביות, כפתורי פרקים, סרגל התקדמות, מסך מלא וטבלת תסריט לקריינות עם זמנים.
  - הוא מפורסם כ-Artifact פרטי ב-Claude.
- **תוכן הסרטון:**
  - **הבעיה:** נועה, דמות להמחשה, שהכסף שלה נגמר לפני סוף החודש.
  - **למה הכלים הקיימים לא עוזרים:** אקסל, אפליקציית הבנק ואפליקציות תקציב מורכבות.
  - **שלוש השאלות:** כמה יש לי בחודש? אגיע ליעד בזמן? ואם לא, מה אפשר לעשות?
  - **המספרים:** ₪800 פנויים בחודש, יעד של ₪6,000 בעוד 6 חודשים, וצריך ₪1,000 בחודש.
  - **החלופות:** A מאריכים את הזמן (8 חודשים, ₪750 בחודש). B מקטינים את היעד (₪4,800). C מצמצמים הוצאות גמישות (₪200 מתוך ₪350).
  - **המשתמש בשליטה:** בלי שיפוטיות, הנתונים נשמרים רק במכשיר (LocalStorage), בלי הרשמה ובלי חיבור לבנק.
  - **גרסה 1:** מה נכלל בה ומה לא (חיבור לבנק, התראות פוש, כמה יעדים, ייעוץ השקעות).
  - **מצב הפרויקט:** המחקר הושלם, 4 מתוך 10 מסכים עוצבו, מנוע החישוב נבנה ונבדק, והשלב הבא הוא אפליקציית הווב.
  - **למה אופק:** ליווי, משתמשים אמיתיים לבדיקות, ועזרה להפוך את זה למוצר.
  - **הצוות.**
- **תוכן חיסכון.** מתחת לסרטון הוספתי שני אזורים:
  - **8 הרגלי חיסכון** מעשיים לסטודנטים.
  - **סיפורי הצלחה:** שלושה מסומנים "סיפור להמחשה" (יעל, עומר, מאיה), וסיפור אמיתי אחד עם קישור למקור: טורי דנלפ ב-Good Morning America, אוקטובר 2019.
  - **למה לא קריסטי אפרסון:** הסיפור שלה הופיע בסיכום שהדבקתי, אבל לא נמצא לו שום מקור, אז הוא לא נכנס.
  - החלטנו לא להציג אנשים או מספרים מומצאים כאילו הם אמיתיים.
- **קבצי תיעוד.** יצרתי את `CLAUDE.md` עם הנחיות הפרויקט, ואת `README.md`.
- **שני תת-סוכנים** בתיקייה `.claude/agents/`:
  - `pocketwise-history`: מחפש פרטים אמיתיים על הפרויקט בשיחות קודמות ובקבצים, ומציין לכל פרט את המקור שלו.
  - `pocketwise-savings-content`: כותב טיפים וסיפורי הצלחה, ומשתמש רק בסיפורים אמיתיים שיש להם מקור שנבדק.
- **הרצת הסוכנים.** הרצתי את שניהם לדוגמה, ברקע ובמקביל לבניית הסרטון.
  - **סוכן ההיסטוריה:** לא מצא את `docs/DECISIONS.md` במחשב הזה. אין גם תיקייה `Documents\pocketwise`. המספרים ומצב הפרויקט נלקחו מהסיכום שהדבקתי, וצריך לוודא אותם מול העותק של הצוות.
  - **סוכן התוכן:** אימת את העמוד של Good Morning America על טורי דנלפ. הוא לא מצא מקור לסיפור של קריסטי אפרסון.
- **Hook של צליל.** הוספתי ל-`.claude/settings.json` צפצוף כש-Claude מסיים (`Stop`) וכשתת-סוכן מסיים (`SubagentStop`).
- **תיעוד הפרומפטים.** תיעדתי את הפרומפטים ב-`PROMPTS.md` ובקובץ הזה.

**מה לא נעשה היום:**
- **אתר ב-Google Stitch:** צריך מפתח API אישי, ואין חיבור ל-Stitch בסשן הזה. לכן אין תיקייה `stitch/`.
- **`docs/DECISIONS.md`:** הקובץ לא נמצא במחשב, וצריך להעתיק אותו מהעותק של הצוות.

### הקבצים שנוצרו

| קובץ | מה זה |
|---|---|
| `pocketwise-promo.html` | הסרטון, הטיפים וסיפורי ההצלחה |
| `CLAUDE.md` | הנחיות לפרויקט |
| `README.md` | תיאור הפרויקט |
| `PROMPTS.md` | הפרומפטים |
| `SUMMARY.md` | הקובץ הזה |
| `.claude/agents/pocketwise-history.md` | תת-סוכן היסטוריה |
| `.claude/agents/pocketwise-savings-content.md` | תת-סוכן תוכן חיסכון |
| `.claude/settings.json` | Hook של צליל |

### קישורים
- **הסרטון:** https://claude.ai/artifact/7VcPpfqweHETGHzCY3RFsV (פרטי. צריך לשתף מתפריט Share כדי ששותפות יוכלו לפתוח אותו)
- **המקור לסיפור האמיתי:** https://www.goodmorningamerica.com/living/video/25-year-saved-100k-years-66256710

---

## 2. כל הפרומפטים שלי, לפי הסדר

השעות לפי השעון של המחשב.

| # | שעה | הפרומפט | מה יצא |
|---|---|---|---|
| 1 | 11:54 | תדמית לי 5 דקות לאופק שיהיה לריוונטי לפרוייקט שלי | התיקייה הייתה ריקה, אז Claude שאל מה הפרויקט, מי זה אופק ובאיזה פורמט |
| 2 | 12:03 | הדבקה של סיכום בשתי גרסאות (סיכום כתוב ופרומפט להדבקה ב-Claude Code) | כל החבילה: הסרטון, הטיפים והסיפורים, CLAUDE.md, README.md, שני תת-סוכנים והרצתם, Hook של צליל, PROMPTS.md, ופרסום כ-Artifact |
| 3 | 12:10 | give me samury to all the prompits i used today | סיכום קצר של הפרומפטים בצ'אט |
| 4 | 12:18 | אני רוצה סיכום כזה: (הדבקה של סיכום לדוגמה) | הקובץ הזה, SUMMARY.md |

---

## 3. לשותפות: איך לעשות את זה שוב

### גרסה א – סיכום כתוב (בשביל Dania)

Today I used Claude Code to build a promo package for PocketWise, our student budgeting and savings-goal web app (HUJI course 55312: Rahaf, Dania, Nahla), to present to the Ofek program. Claude built a 5-minute promo as a single HTML page that plays by itself (`pocketwise-promo.html`). It has 13 animated Hebrew scenes, captions, chapter buttons, fullscreen, and a voiceover script table with timings, and it's published as a private Claude artifact. The promo covers:
- **The problem:** an illustrative student, Noa, runs out of money before the end of the month.
- **Existing tools:** why spreadsheets, bank apps and complex budget apps don't answer the real question.
- **The three questions:** how much do I have each month, will I reach my goal by the deadline, and if not, what are the realistic options.
- **The three options:** A extends the deadline (8 months at ₪750), B lowers the goal (₪4,800), C cuts flexible spending (₪200 of ₪350). The example uses ₪800 available a month and a ₪6,000 goal in 6 months, so ₪1,000 a month is needed.
- **The user is in control:** no judgment, data stays on the device (LocalStorage), no accounts and no bank connection.
- **V1 scope:** what's in it, and what's left out (bank connection, push notifications, multiple goals, investment advice).
- **Our real status:** research done, 4 of 10 screens designed, calculation engine built and tested, web app next.
- **The close:** why Ofek, and team credits.

Below the video there are 8 practical saving habits and four success stories. Three are clearly labeled as illustrative. One is real and sourced: Tori Dunlap on Good Morning America, October 2019. I dropped the Christy Epperson story because no source could be found. I also created `CLAUDE.md`, `README.md`, and two subagents in `.claude/agents/`. `pocketwise-history` finds real project facts in files and past Claude conversations. `pocketwise-savings-content` writes tips and stories and only uses real stories that have a checked source. I ran both as a demo. The history agent could not find `docs/DECISIONS.md` on this computer, so the example numbers came from the team's summary and still need to be checked against the team's copy. I added a hook in `.claude/settings.json` that beeps when Claude or a subagent finishes, and I logged the prompts in `PROMPTS.md`. The Google Stitch landing page was not built this time, because it needs a personal API key.

### גרסה ב – פרומפט להדבקה ב-Claude Code (בשביל Nahla)

```
I'm on the PocketWise team (student budgeting and savings-goal web app, HUJI course 55312, team Rahaf, Dania, Nahla). The project rules are in our repo's CLAUDE.md and docs/DECISIONS.md. Do the following in order, in Hebrew (RTL), and never invent statistics, testimonials or features. V1 has one savings goal, LocalStorage only, no accounts, no bank connection, no push notifications and no investment advice. Tone is supportive and nonjudgmental.

1. Promo video. Build pocketwise-promo.html: a promo of about 5 minutes for the Ofek program that plays by itself, as one HTML page.
   - Animated scenes: the problem (an illustrative student, "Noa", who runs out of money before the end of the month); why existing tools fail; the three questions PocketWise answers (how much do I have each month, will I reach my goal by the deadline, and if not, what are the realistic options); options A, B and C (extend the deadline, lower the goal, cut flexible spending), using the example numbers from DECISIONS.md (₪800 a month available, ₪6,000 in 6 months, ₪1,000 a month needed, A = 8 months at ₪750, B = ₪4,800, C = ₪200 out of ₪350); the user stays in control; what is and isn't in V1; our real status (research done, 4 of 10 screens designed, engine built and tested, web app next); why Ofek; team credits.
   - Player: captions, chapter buttons, fullscreen, and a voiceover script table.
   - Publishing: publish it as an artifact.
2. Saving content. Below the video, add 8 practical saving habits for students and a success-stories section. Illustrative stories must be clearly labeled. A real story needs a public source link that you actually checked (for example Tori Dunlap, Good Morning America, Oct 2019).
3. Project files. Create CLAUDE.md and README.md that document all of this.
4. Subagents. Create two in .claude/agents/:
   - pocketwise-history: searches past Claude conversations and project files for real project details, with a source for each fact.
   - pocketwise-savings-content: writes the tips and stories, and uses only sourced real stories.
   Then run both as a demo.
5. Sound hook. Add a hook in .claude/settings.json that beeps on Stop and on SubagentStop.
6. Stitch site (optional, needs your own key). Using the Google Stitch MCP server (added with: claude mcp add stitch --transport http https://stitch.googleapis.com/mcp --header "X-Goog-Api-Key: <YOUR_KEY>" -s user), generate a Hebrew RTL desktop landing page with the same content. Then fix any details Stitch made up, and save the HTML and screenshot to stitch/.
7. Prompt log. Save every prompt used to PROMPTS.md and a summary to SUMMARY.md.
```

כל שותפה צריכה מפתח API משלה ל-Stitch.

---

## 4. פרומפטים ש-Claude שלח לתת-סוכנים (הרצה לדוגמה, פרומפט 2)

ההגדרות הקבועות של שני הסוכנים נמצאות בקבצים `.claude/agents/pocketwise-history.md` ו-`.claude/agents/pocketwise-savings-content.md`.

### 4.1 pocketwise-history (רץ דרך general-purpose, מודל Haiku)
```
Follow the instructions in C:\Users\User\Desktop\pocketwise\.claude\agents\pocketwise-history.md exactly (read it first). Search the user's Desktop, Documents, and C:\Users\User\.claude\projects\ (*.jsonl transcripts) for real PocketWise project details. In particular, look for any copy of docs/DECISIONS.md or text quoting it (numbers like 800, 6,000, 1,000, 750, 4,800, 350), and the project status (screens designed, engine). Keep it fast: use Grep, don't read huge files whole. Report a short fact list, each with its source path, and list what you could not find. Read-only: do not edit any file.
```
**התוצאה:** `DECISIONS.md` לא נמצא, ולא נמצאה תיקייה `Documents\pocketwise`. המספרים ומצב הפרויקט מגיעים רק מהסיכום שהודבק.

### 4.2 pocketwise-savings-content (רץ דרך general-purpose, מודל Sonnet)
```
Follow the instructions in C:\Users\User\Desktop\pocketwise\.claude\agents\pocketwise-savings-content.md exactly (read it first). Task: check one candidate REAL story for a PocketWise page: the Good Morning America page https://www.goodmorningamerica.com/living/video/25-year-saved-100k-years-66256710 (Tori Dunlap, Oct 2019, "How a 25-year-old saved over $100K in just 2 years"). Fetch it and report exactly what it says (name, age, amount, timeframe, date, any tips) and whether it is safe to cite. Also try once to find a public source for "Christy Epperson" on Good Morning America 2019; if you can't find one, say so. Report briefly. Do not edit any files.
```
**התוצאה:** אפשר לצטט את העמוד של טורי דנלפ, אבל רק את מה שכתוב בכותרת: בת 25, יותר מ-$100K, שנתיים, 14 באוקטובר 2019. לקריסטי אפרסון לא נמצא מקור.
