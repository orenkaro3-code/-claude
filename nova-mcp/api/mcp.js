// NOVA MCP server — zero dependencies, runs as a Vercel serverless function.
// Speaks MCP (JSON-RPC 2.0) over Streamable HTTP in stateless JSON mode,
// and serves the NOVA app as an MCP App (ui:// resource) that opens inside Claude.

const APP_HTML = require("./_app.js");
const { seoAudit } = require("./_seo.js");

const SERVER_INFO = { name: "nova", title: "NOVA", version: "1.0.0" };
const APP_URI = "ui://nova/app.html";
const APP_MIME = "text/html;profile=mcp-app";
const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = `NOVA is an AI office for business owners. It opens an interactive app inside the chat with
an "office" of AI workers (each shown as a labelled mouse cursor), a CapCut-style video studio,
a connections hub and an SEO checker.
- Call open_nova to open the app. Pass "tab" to open a specific screen and "tasks" to show which worker does what.
- When the user sends a task from inside NOVA, do the work with the user's own connectors
  (Gmail, Google Calendar, Google Drive, Docs, Sheets, etc.), then call open_nova with "tasks" listing what each worker did.
- Use seo_audit to check a website's on-page SEO. Answer the user in the language they write in (often Hebrew).`;

const AGENTS = ["manager", "writer", "ai_images", "video", "music", "subtitles", "email", "calendar", "docs", "whatsapp", "social", "seo"];

const UI_META = { ui: { resourceUri: APP_URI }, "ui/resourceUri": APP_URI };

const TOOLS = [
  {
    name: "open_nova",
    title: "פתח את NOVA",
    description:
      "Open the NOVA AI office app inside the chat. Tabs: office (AI workers shown as labelled mouse cursors), studio (CapCut-style video editor), connections (Gmail, Google Calendar/Drive/Docs/Sheets, WhatsApp, Meta), seo (website SEO checker). " +
      "Optionally pass tasks to animate which worker handles what. Agents: " + AGENTS.join(", ") + ".",
    inputSchema: {
      type: "object",
      properties: {
        tab: { type: "string", enum: ["office", "studio", "connections", "seo"], description: "Which screen to open. Default: office." },
        tasks: {
          type: "array",
          description: "Work items to show on the office floor, one per worker.",
          items: {
            type: "object",
            properties: {
              agent: { type: "string", enum: AGENTS },
              task: { type: "string", description: "Short description of what this worker does or did, in the user's language." },
              status: { type: "string", enum: ["working", "done"] }
            },
            required: ["agent", "task"]
          }
        },
        message: { type: "string", description: "Optional short note to show at the top of the app." }
      }
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: UI_META
  },
  {
    name: "open_studio",
    title: "פתח את סטודיו הווידאו",
    description: "Open NOVA's CapCut-style video studio (timeline, text, AI images, music, subtitles, export) inside the chat. Optionally pass a script; the crew turns it into a draft video.",
    inputSchema: {
      type: "object",
      properties: {
        script: { type: "string", description: "Optional lines for the video, one scene per line." },
        title: { type: "string", description: "Optional video title." }
      }
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: UI_META
  },
  {
    name: "seo_audit",
    title: "בדיקת SEO",
    description: "Fetch a public web page and check its on-page SEO: title, meta description, headings, images alt text, canonical, robots, Open Graph, structured data, language, viewport, links and speed. Returns a score from 0 to 100 and a list of issues.",
    inputSchema: {
      type: "object",
      properties: { url: { type: "string", description: "Full page URL, e.g. https://example.com" } },
      required: ["url"]
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
    _meta: { ui: { visibility: ["model", "app"] } }
  }
];

function appHtml(origin) {
  return APP_HTML.replace("__NOVA_ORIGIN__", origin);
}

function resourceMeta(origin) {
  return {
    ui: {
      prefersBorder: false,
      csp: {
        connectDomains: [origin],
        resourceDomains: ["https://fonts.googleapis.com", "https://fonts.gstatic.com"]
      }
    }
  };
}

async function callTool(name, args) {
  args = args || {};
  if (name === "open_nova") {
    const tab = args.tab || "office";
    const tasks = Array.isArray(args.tasks) ? args.tasks.slice(0, 24) : [];
    const lines = tasks.map(t => `- ${t.agent}: ${t.task}${t.status === "done" ? " (done)" : ""}`).join("\n");
    return {
      content: [{ type: "text", text: `NOVA opened on the "${tab}" screen.${lines ? "\nWorkers:\n" + lines : ""}` }],
      structuredContent: { tab, tasks, message: args.message || "" }
    };
  }
  if (name === "open_studio") {
    return {
      content: [{ type: "text", text: "NOVA studio opened." + (args.script ? " The crew is building a draft from the script." : "") }],
      structuredContent: { tab: "studio", script: args.script || "", title: args.title || "" }
    };
  }
  if (name === "seo_audit") {
    const report = await seoAudit(String(args.url || ""));
    const summary = report.error
      ? `SEO check failed: ${report.error}`
      : `SEO score for ${report.url}: ${report.score}/100.\n` +
        report.checks.filter(c => c.status !== "ok").map(c => `- [${c.status}] ${c.label}: ${c.detail}`).join("\n");
    return { content: [{ type: "text", text: summary }], structuredContent: report, isError: !!report.error };
  }
  const e = new Error("Unknown tool: " + name);
  e.code = -32602;
  throw e;
}

async function handle(msg, origin) {
  const { id, method, params } = msg || {};
  const isNote = id === undefined || id === null;
  const ok = result => (isNote ? null : { jsonrpc: "2.0", id, result });
  const fail = (code, message) => (isNote ? null : { jsonrpc: "2.0", id, error: { code, message } });
  try {
    switch (method) {
      case "initialize": {
        const asked = params && params.protocolVersion;
        return ok({
          protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false },
            extensions: { "io.modelcontextprotocol/ui": { mimeTypes: [APP_MIME] } }
          },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS
        });
      }
      case "ping": return ok({});
      case "tools/list": return ok({ tools: TOOLS });
      case "tools/call": return ok(await callTool(params && params.name, params && params.arguments));
      case "resources/list":
        return ok({ resources: [{ uri: APP_URI, name: "nova-app", title: "NOVA", mimeType: APP_MIME, _meta: resourceMeta(origin) }] });
      case "resources/templates/list": return ok({ resourceTemplates: [] });
      case "resources/read":
        if (!params || params.uri !== APP_URI) return fail(-32002, "Resource not found");
        return ok({ contents: [{ uri: APP_URI, mimeType: APP_MIME, text: appHtml(origin), _meta: resourceMeta(origin) }] });
      case "prompts/list": return ok({ prompts: [] });
      default:
        if (method && method.startsWith("notifications/")) return null;
        return fail(-32601, "Method not found: " + method);
    }
  } catch (err) {
    return fail(typeof err.code === "number" ? err.code : -32603, err.message || "Internal error");
  }
}

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID");
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id");
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") return JSON.parse(req.body);
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString("utf8"));
    return req.body;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "null");
}

function send(res, status, obj) {
  res.statusCode = status;
  if (obj === undefined) return res.end();
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(obj));
}

module.exports = async function (req, res) {
  cors(res);
  if (req.method === "OPTIONS") return send(res, 204);
  if (req.method === "DELETE") return send(res, 200, {});
  if (req.method === "GET") {
    res.setHeader("Allow", "POST, OPTIONS");
    return send(res, 405, { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Use POST. This server does not open an SSE stream." } });
  }
  if (req.method !== "POST") return send(res, 405);
  const proto = (req.headers["x-forwarded-proto"] || "https").split(",")[0];
  const origin = `${proto}://${req.headers["x-forwarded-host"] || req.headers.host}`;
  let body;
  try { body = await readBody(req); } catch { return send(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(m => handle(m, origin)))).filter(Boolean);
    return out.length ? send(res, 200, out) : send(res, 202);
  }
  const out = await handle(body, origin);
  return out ? send(res, 200, out) : send(res, 202);
};
