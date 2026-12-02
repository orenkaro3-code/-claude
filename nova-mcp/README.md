# NOVA · המשרד שלך בתוך קלוד

NOVA הוא **MCP לקלוד** שפותח אפליקציה שלמה בתוך הצ'אט:

- **📊 לוח בקרה**: כמה משימות נשלחו, כמה הושלמו ומה כל עובד עשה.
- **🏢 משרד AI**: 12 עובדים, וכל אחד מהם הוא עכבר על המסך עם שם ותפקיד (מיילים, יומן, מסמכים, וואטסאפ, רשתות, וידאו, כתוביות, מוזיקה, תמונות AI, SEO ועוד). נותנים משימה ורואים מי עושה מה.
- **🎬 סטודיו וידאו בסגנון CapCut**: ציר זמן, וידאו ותמונות, טקסט וכתוביות, תמונות רקע, מוזיקת רקע וייצוא לקובץ. בכפתור "תן לצוות לערוך" העכברים עורכים את הסרטון בשבילך.
- **🔌 חיבורים**: Gmail, Google Calendar, Drive, Docs ו-Sheets דרך החיבורים שכבר יש לך בקלוד. WhatsApp ו-Meta יתווספו בהמשך.
- **📈 SEO**: בדיקה אמיתית של אתר עם ציון מ-0 עד 100, ו-Skill של SEO שכותב תיקונים מוכנים.

## התקנה

אחרי ההעלאה ל-Vercel, כתובת השרת היא `https://<הדומיין-שלך>/mcp`.

**ב-claude.ai:** הגדרות ← Connectors ← Add custom connector ← מדביקים את הכתובת ← Add. אחר כך כותבים בצ'אט: "פתח את NOVA".

**ב-Claude Code:**
```bash
claude mcp add --transport http nova https://<הדומיין-שלך>/mcp
```

**ה-Skill של SEO:** את התיקייה `skills/nova-seo` מעלים בקלוד דרך הגדרות ← Skills, או מעתיקים ל-`~/.claude/skills/nova-seo` בשביל Claude Code.

## איך זה עובד

| קובץ | מה הוא עושה |
|---|---|
| `api/mcp.js` | שרת MCP בלי תלויות (JSON-RPC ב-HTTP). יש בו את הכלים `open_nova`, `open_studio` ו-`seo_audit`, ואת המשאב `ui://nova/app.html` |
| `api/_seo.js` | בדיקת ה-SEO: טוען את העמוד ובודק 15 דברים |
| `app/nova.html` | האפליקציה עצמה: לוח בקרה, משרד, סטודיו, חיבורים ו-SEO |
| `site/landing.html` | דף הנחיתה |
| `scripts/build.js` | בונה את `api/_app.js`, `app.html` ו-`index.html` |

כשנותנים לצוות משימה, האפליקציה שולחת אותה לקלוד (`ui/message`). קלוד מבצע אותה עם החיבורים של המשתמש, ובסוף קורא ל-`open_nova` עם `tasks` כדי שהעכברים יראו מה כל עובד עשה.

אחרי שינוי ב-`app/nova.html` או ב-`site/landing.html` מריצים:
```bash
node scripts/build.js
```

## העלאה ל-Vercel

1. New Project ← בוחרים את הריפו הזה.
2. **Root Directory:** `nova-mcp`. **Framework:** Other. אין צורך בפקודת Build.
3. Deploy. דף הנחיתה יהיה בכתובת הראשית, ההדגמה ב-`/app.html` והשרת ב-`/mcp`.

## בדיקה מקומית

```bash
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP · URL: https://<הדומיין-שלך>/mcp
```
