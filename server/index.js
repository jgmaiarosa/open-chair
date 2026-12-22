import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { createAnalyzer } from "./ai.js";
import { createClinic } from "./clinic.js";

const env = process.env;

function number(name, fallback) {
  const value = Number(env[name] || fallback);
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} precisa ser um número inteiro, zero ou maior.`);
  return value;
}

const file = env.DATABASE_FILE || fileURLToPath(new URL("../data/demo.db", import.meta.url));
mkdirSync(path.dirname(file), { recursive: true });
const clinic = createClinic({ file });
clinic.removeExpired();
setInterval(clinic.removeExpired, 10 * 60_000).unref();

const app = createApp({
  clinic,
  analyzeWithAi: env.GEMINI_API_KEY
    ? createAnalyzer({ apiKey: env.GEMINI_API_KEY, model: env.AI_MODEL || undefined })
    : undefined,
  visitorAiLimit: number("AI_LIMIT_PER_VISITOR_HOUR", 10),
  dailyAiLimit: number("AI_LIMIT_PER_DAY", 100),
  trustProxy: env.TRUST_PROXY === "1",
  secureCookie: env.COOKIE_SECURE === "1"
});

const port = number("PORT", 3000);
const host = env.HOST || "127.0.0.1";
app.listen(port, host, () => console.log(`Open Chair no ar em http://${host}:${port}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    app.close(() => { clinic.close(); process.exit(0); });
    app.closeIdleConnections();
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
