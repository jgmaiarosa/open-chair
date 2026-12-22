// Recebe os pedidos do navegador, confere tudo e chama a clínica.
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ClinicError, SESSION_MS } from "./clinic.js";
import { analyzeMessage, validateMessage } from "./rules.js";
import { createLimiter } from "./limiter.js";

const PUBLIC_DIR = fileURLToPath(new URL("../public/", import.meta.url));
const MAX_BODY = 20_000;
const HOUR = 3_600_000;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2"
};

const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin"
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readJson(req) {
  if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) throw new HttpError(415, "Send JSON.");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, "Request too large.");
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Invalid JSON.");
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Send a JSON object.");
  return body;
}

function readToken(req) {
  return /(?:^|;\s*)demo=([^;]*)/.exec(req.headers.cookie ?? "")?.[1];
}

// analyzeWithAi é opcional: sem ela, a triagem usa as regras fixas.
export function createApp({
  clinic, analyzeWithAi, visitorAiLimit = 10, dailyAiLimit = 100, visitorSessionLimit = 30,
  trustProxy = false, secureCookie = false, log = console.error
}) {
  const visitorAi = createLimiter({ max: visitorAiLimit, windowMs: HOUR });
  const dailyAi = createLimiter({ max: dailyAiLimit, windowMs: 24 * HOUR });
  const newSessions = createLimiter({ max: visitorSessionLimit, windowMs: HOUR });

  function visitorOf(req) {
    const forwarded = trustProxy && req.headers["x-forwarded-for"];
    // O último endereço é o que o proxy confiável acrescentou.
    return forwarded ? String(forwarded).split(",").at(-1).trim() : req.socket.remoteAddress;
  }

  const view = (sid) => ({ ai: Boolean(analyzeWithAi), ...clinic.getState(sid) });

  function openDemo(req, res) {
    let sid = clinic.findSession(readToken(req));
    if (!sid) {
      if (!newSessions.take(visitorOf(req))) throw new HttpError(429, "Too many new demos from this address. Try again later.");
      const session = clinic.createSession();
      sid = session.sid;
      // HttpOnly: scripts não leem o código. SameSite: outros sites não o usam.
      res.setHeader("Set-Cookie", `demo=${session.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}${secureCookie ? "; Secure" : ""}`);
    }
    return view(sid);
  }

  async function triage(req, text) {
    const byRules = analyzeMessage(text);
    // Urgência detectada pela regra não depende da IA nem espera por ela.
    if (!analyzeWithAi || byRules.priority === "Urgent") return { source: "rules", analysis: byRules };
    if (!visitorAi.take(visitorOf(req)) || !dailyAi.take("all")) return { source: "limit", analysis: byRules };
    try {
      return { source: "ai", analysis: await analyzeWithAi(text) };
    } catch (error) {
      log("Falha na IA:", error.name, error.status ?? "");
      return { source: "error", analysis: byRules };
    }
  }

  function changeSlot(sid, slotId, { action, patientId, patientIds, answer }) {
    if (action === "withdraw") return clinic.withdrawOffer(sid, slotId);
    if (action === "offer") {
      if (!Array.isArray(patientIds) || !patientIds.length || patientIds.length > 50 || !patientIds.every(Number.isSafeInteger)) throw new HttpError(400, "Choose at least one patient.");
      return clinic.sendOffer(sid, slotId, patientIds);
    }
    if (action !== "book" && action !== "answer") throw new HttpError(400, "Unknown action.");
    if (!Number.isSafeInteger(patientId)) throw new HttpError(400, "Choose a patient.");
    if (action === "book") return clinic.fillSlot(sid, slotId, patientId);
    if (answer !== "yes" && answer !== "no") throw new HttpError(400, "Answer yes or no.");
    return clinic.answerOffer(sid, slotId, patientId, answer);
  }

  async function changeDemo(req, pathname) {
    const body = await readJson(req);
    const session = () => {
      const sid = clinic.findSession(readToken(req));
      if (!sid) throw new HttpError(401, "This demo has expired. Reload the page to start a new one.");
      return sid;
    };
    const sid = session();

    if (pathname === "/api/demo/reset") {
      clinic.reset(sid);
      return view(sid);
    }
    if (pathname === "/api/demo/messages") {
      const checked = validateMessage(body.message);
      if (!checked.ok) throw new HttpError(400, checked.error);
      clinic.assertCanAddMessage(sid);
      const result = await triage(req, checked.value);
      // A IA pode demorar; a sessão pode ter vencido nesse meio-tempo.
      const messageId = clinic.addMessage(session(), { text: checked.value, ...result });
      return { ...view(sid), messageId };
    }
    const [, resource, id] = /^\/api\/demo\/(messages|slots)\/(\d{1,12})$/.exec(pathname) ?? [];
    if (resource === "messages") {
      if (body.action === "sort") {
        clinic.sortMessage(sid, Number(id), body.topic);
        return view(sid);
      }
      const { openedSlot } = clinic.resolveMessage(sid, Number(id), body.action, body.reply);
      return { ...view(sid), openedSlot };
    }
    if (resource === "slots") {
      changeSlot(sid, Number(id), body);
      return view(sid);
    }
    throw new HttpError(404, "Not found.");
  }

  async function serveFile(pathname, req, res) {
    let relative;
    try {
      relative = decodeURIComponent(pathname === "/" ? "/index.html" : pathname);
    } catch {
      throw new HttpError(400, "Invalid address.");
    }
    const file = path.resolve(PUBLIC_DIR, `.${relative}`);
    const type = TYPES[path.extname(file)];
    // Impede endereços como /../.env de sair da pasta pública.
    if (!file.startsWith(PUBLIC_DIR) || !type || relative.includes("\0")) throw new HttpError(404, "Page not found.");
    let content;
    try {
      content = await readFile(file);
    } catch {
      throw new HttpError(404, "Page not found.");
    }
    res.writeHead(200, { "Content-Type": type, "Content-Length": content.length, "Cache-Control": type === "font/woff2" ? "public, max-age=604800" : "no-cache" });
    res.end(req.method === "HEAD" ? undefined : content);
  }

  return http.createServer(async (req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    const json = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(body));
    };
    try {
      const pathname = req.url.split("?")[0];
      if (pathname.startsWith("/api/")) {
        if (req.method === "GET" && pathname === "/api/demo") return json(200, openDemo(req, res));
        if (req.method === "POST") return json(200, await changeDemo(req, pathname));
        throw new HttpError(404, "Not found.");
      }
      if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(405, "Method not allowed.");
      await serveFile(pathname, req, res);
    } catch (error) {
      const expected = error instanceof HttpError || error instanceof ClinicError;
      if (!expected) log("Erro inesperado:", error);
      if (res.headersSent) return res.destroy();
      if (error.status === 413) res.setHeader("Connection", "close");
      json(expected ? error.status : 500, { error: expected ? error.message : "Something went wrong. Try again." });
    }
  });
}
