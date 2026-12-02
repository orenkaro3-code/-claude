// On-page SEO audit with no dependencies. Fetches the page and checks the basics.

const strip = s => String(s || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const attr = (tag, name) => {
  const m = tag.match(new RegExp(name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
  return m ? (m[2] ?? m[3] ?? m[4] ?? "") : null;
};
const metaContent = (html, key, val) => {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const t of tags) if ((attr(t, key) || "").toLowerCase() === val) return attr(t, "content");
  return null;
};

function isPublicHttpUrl(u) {
  let url;
  try { url = new URL(u); } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  const h = url.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h === "[::1]") return null;
  return url;
}

async function seoAudit(input) {
  let raw = input.trim();
  if (raw && !/^https?:\/\//i.test(raw)) raw = "https://" + raw;
  const url = isPublicHttpUrl(raw);
  if (!url) return { error: "כתובת לא תקינה. צריך כתובת אתר ציבורית, למשל https://example.com", url: input };

  const started = Date.now();
  let res, html;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    res = await fetch(url.href, { redirect: "follow", signal: ctrl.signal, headers: { "User-Agent": "NOVA-SEO-Audit/1.0 (+https://github.com/orenkaro3-code/-claude)", Accept: "text/html" } });
    html = (await res.text()).slice(0, 3_000_000);
    clearTimeout(timer);
  } catch (e) {
    return { error: "לא הצלחתי לטעון את האתר (" + (e.name === "AbortError" ? "עבר הזמן" : e.message) + ")", url: url.href };
  }
  const ms = Date.now() - started;
  const finalUrl = res.url || url.href;

  const head = (html.match(/<head[\s\S]*?<\/head>/i) || [html])[0];
  const title = strip((head.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
  const desc = metaContent(head, "name", "description");
  const robots = metaContent(head, "name", "robots");
  const viewport = metaContent(head, "name", "viewport");
  const ogTitle = metaContent(head, "property", "og:title");
  const ogImage = metaContent(head, "property", "og:image");
  const canonTag = (head.match(/<link\b[^>]*rel\s*=\s*["']?canonical[^>]*>/i) || [])[0];
  const canonical = canonTag ? attr(canonTag, "href") : null;
  const htmlTag = (html.match(/<html\b[^>]*>/i) || [""])[0];
  const lang = attr(htmlTag, "lang");
  const h1s = (html.match(/<h1\b[\s\S]*?<\/h1>/gi) || []).map(strip).filter(Boolean);
  const h2count = (html.match(/<h2\b/gi) || []).length;
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const noAlt = imgs.filter(t => { const a = attr(t, "alt"); return a === null; }).length;
  const jsonLd = (html.match(/<script[^>]*application\/ld\+json/gi) || []).length;
  const body = (html.match(/<body[\s\S]*<\/body>/i) || [html])[0].replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ");
  const words = strip(body).split(" ").filter(w => w.length > 1).length;
  const links = (html.match(/<a\b[^>]*href\s*=\s*["']([^"'#]+)/gi) || []).map(t => attr(t, "href"));
  const host = new URL(finalUrl).host;
  let internal = 0, external = 0;
  for (const l of links) { try { new URL(l, finalUrl).host === host ? internal++ : external++; } catch {} }

  const checks = [];
  const add = (key, label, status, detail, weight) => checks.push({ key, label, status, detail, weight });

  add("status", "קוד תגובה", res.ok ? "ok" : "bad", `השרת החזיר ${res.status}`, 10);
  add("https", "HTTPS", finalUrl.startsWith("https://") ? "ok" : "bad", finalUrl.startsWith("https://") ? "האתר מאובטח" : "האתר לא עובד ב-HTTPS", 8);
  add("title", "כותרת (title)", !title ? "bad" : title.length < 30 || title.length > 65 ? "warn" : "ok",
    title ? `"${title.slice(0, 80)}" (${title.length} תווים, מומלץ 30–65)` : "אין תגית title", 12);
  add("description", "תיאור (meta description)", !desc ? "bad" : desc.length < 70 || desc.length > 160 ? "warn" : "ok",
    desc ? `${desc.length} תווים (מומלץ 70–160)` : "אין meta description", 10);
  add("h1", "כותרת H1", h1s.length === 1 ? "ok" : h1s.length === 0 ? "bad" : "warn",
    h1s.length === 0 ? "אין H1 בעמוד" : h1s.length === 1 ? `"${h1s[0].slice(0, 70)}"` : `יש ${h1s.length} כותרות H1, עדיף אחת`, 10);
  add("h2", "כותרות משנה (H2)", h2count > 0 ? "ok" : "warn", `${h2count} כותרות H2`, 4);
  add("alt", "טקסט חלופי לתמונות", imgs.length === 0 || noAlt === 0 ? "ok" : noAlt / imgs.length > 0.3 ? "bad" : "warn",
    imgs.length ? `${noAlt} מתוך ${imgs.length} תמונות בלי alt` : "אין תמונות", 8);
  add("canonical", "Canonical", canonical ? "ok" : "warn", canonical ? canonical : "אין תגית canonical", 5);
  add("robots", "אינדוקס", robots && /noindex/i.test(robots) ? "bad" : "ok", robots ? `robots: ${robots}` : "אין חסימה לגוגל", 10);
  add("viewport", "מותאם לנייד", viewport ? "ok" : "bad", viewport ? "יש viewport" : "אין meta viewport, האתר לא מותאם לנייד", 8);
  add("lang", "שפת העמוד", lang ? "ok" : "warn", lang ? `lang="${lang}"` : "חסר lang בתגית html", 3);
  add("og", "שיתוף ברשתות (Open Graph)", ogTitle && ogImage ? "ok" : "warn", ogTitle && ogImage ? "יש og:title ו-og:image" : "חסרים og:title או og:image", 4);
  add("schema", "נתונים מובנים (Schema)", jsonLd ? "ok" : "warn", jsonLd ? `${jsonLd} בלוקים של JSON-LD` : "אין JSON-LD (כדאי LocalBusiness / Product / Article)", 4);
  add("content", "כמות תוכן", words >= 300 ? "ok" : words >= 120 ? "warn" : "bad", `בערך ${words} מילים`, 6);
  add("speed", "זמן טעינה", ms < 1200 ? "ok" : ms < 3000 ? "warn" : "bad", `${(ms / 1000).toFixed(1)} שניות להורדת ה-HTML`, 6);
  add("links", "קישורים", internal > 0 ? "ok" : "warn", `${internal} פנימיים, ${external} חיצוניים`, 2);

  const total = checks.reduce((s, c) => s + c.weight, 0);
  const got = checks.reduce((s, c) => s + (c.status === "ok" ? c.weight : c.status === "warn" ? c.weight / 2 : 0), 0);
  return {
    url: finalUrl,
    score: Math.round((got / total) * 100),
    fetchedMs: ms,
    title, description: desc || "", h1: h1s[0] || "",
    checks
  };
}

module.exports = { seoAudit };
