import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../server/app.js";
import { createClinic, SESSION_MS } from "../server/clinic.js";
import { createLimiter } from "../server/limiter.js";
import { checkAnswer, createAnalyzer } from "../server/ai.js";
import { toAnalysis } from "../server/rules.js";

const AI_ANSWER = toAnalysis("General question", "From AI");

async function start(t, options = {}, clinicOptions = {}) {
  const clinic = createClinic(clinicOptions);
  const server = createApp({ clinic, log: () => {}, ...options });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    clinic.close();
  });
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}`;

  // Cada visitante guarda o próprio cookie, como um navegador.
  async function visitor() {
    const first = await fetch(`${url}/api/demo`);
    const setCookie = first.headers.get("set-cookie");
    const cookie = setCookie?.split(";")[0] ?? "";
    const call = async (method, path, body, headers = {}) => {
      const response = await fetch(url + path, {
        method,
        headers: { Cookie: cookie, ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
        body: body === undefined || typeof body === "string" ? body : JSON.stringify(body)
      });
      return { status: response.status, body: await response.json(), setCookie: response.headers.get("set-cookie") };
    };
    return { status: first.status, setCookie, state: await first.json(), get: () => call("GET", "/api/demo"), post: (path, body, headers) => call("POST", `/api/demo/${path}`, body, headers) };
  }
  return { url, port, visitor };
}

const slotAt = (state, chair, startAt) => state.appointments.find((a) => a.chair === chair && a.start === startAt);
const byTopic = (state, topic) => state.messages.find((m) => m.topic === topic);
const names = (slot) => slot.matches.map((m) => m.name);

// fetch "arruma" endereços com ../, então usamos a requisição crua.
function rawGet(port, path) {
  return new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path }, (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject);
  });
}

test("entrega a página com proteção e a fonte", async (t) => {
  const { url } = await start(t);
  const page = await fetch(url);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-security-policy"), /default-src 'none'/);
  const font = await fetch(`${url}/fonts/archivo.woff2`);
  assert.equal(font.headers.get("content-type"), "font/woff2");
});

test("não entrega arquivos fora da pasta pública", async (t) => {
  const { port } = await start(t);
  for (const path of ["/../package.json", "/%2e%2e/package.json", "/..%5cpackage.json", "/../server/app.js", "/%2e%2e%2fserver%2fapp.js", "/.env", "/../data/demo.db"]) {
    assert.equal(await rawGet(port, path), 404, path);
  }
  assert.equal(await rawGet(port, "/%"), 400);
});

test("cookie protegido e sessão reaproveitada", async (t) => {
  const { visitor } = await start(t, { secureCookie: true });
  const a = await visitor();
  assert.match(a.setCookie, /HttpOnly; SameSite=Strict; .*; Secure/);
  const again = await a.get();
  assert.equal(again.setCookie, null);
  assert.deepEqual(again.body.appointments, a.state.appointments);
});

test("cada cadeira tem oito consultas de uma hora", async (t) => {
  const { visitor } = await start(t);
  const { state } = await visitor();
  for (const chair of [1, 2, 3]) {
    const rows = state.appointments.filter((a) => a.chair === chair);
    assert.deepEqual(rows.map((a) => a.start / 60), [8, 9, 10, 11, 13, 14, 15, 16]);
  }
  assert.deepEqual(state.appointments.filter((a) => a.open).map((a) => [a.chair, a.start]), [[2, 600]]);
});

test("preencher horário agenda a pessoa uma única vez", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const slot = slotAt(a.state, 2, 600);
  assert.deepEqual(names(slot), ["Sam", "Alex", "Noor"]);
  const sam = slot.matches[0];
  const { status, body } = await a.post(`slots/${slot.id}`, { action: "book", patientId: sam.id });
  assert.equal(status, 200);
  assert.deepEqual([slotAt(body, 2, 600).patient, slotAt(body, 2, 600).filled], ["Sam", true]);
  assert.equal(body.appointments.length, a.state.appointments.length);
  assert.equal(body.appointments.some((x) => x.open), false);
  // Repetir o clique não agenda duas vezes, e Sam saiu da lista de espera.
  assert.equal((await a.post(`slots/${slot.id}`, { action: "book", patientId: sam.id })).status, 409);
  const cancel = byTopic(body, "Cancellation");
  const next = await a.post(`messages/${cancel.id}`, { action: "approve", reply: "Ok" });
  assert.deepEqual(names(slotAt(next.body, 1, 840)), ["Jamie", "Noor"]);
});

test("recusa paciente inválido ou de outro período, sem mudar nada", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const slot = slotAt(a.state, 2, 600);
  assert.equal((await a.post(`slots/${slot.id}`, { action: "book", patientId: 999999 })).status, 409);
  assert.equal((await a.post(`slots/${slot.id}`, { action: "book", patientId: "1" })).status, 400);
  assert.equal((await a.post("slots/999999", { action: "book", patientId: slot.matches[0].id })).status, 404);
  assert.deepEqual((await a.get()).body.appointments, a.state.appointments);
});

test("aprovar cancelamento abre o horário; remarcação não", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const cancel = byTopic(a.state, "Cancellation");
  const done = await a.post(`messages/${cancel.id}`, { action: "approve", reply: "Ok" });
  assert.equal(done.body.openedSlot, slotAt(a.state, 1, 840).id);
  assert.deepEqual(names(slotAt(done.body, 1, 840)), ["Sam", "Jamie", "Noor"]);
  assert.equal((await a.post(`messages/${cancel.id}`, { action: "approve", reply: "Ok" })).status, 409);
  const move = await a.post(`messages/${byTopic(a.state, "Reschedule").id}`, { action: "approve", reply: "Ok" });
  assert.equal(slotAt(move.body, 3, 900).open, false);
});

test("descartar cancelamento mantém a consulta", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const { body } = await a.post(`messages/${byTopic(a.state, "Cancellation").id}`, { action: "discard" });
  assert.equal(slotAt(body, 1, 840).open, false);
});

test("urgência só pode ir para uma pessoa", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const urgent = byTopic(a.state, "Possible urgency");
  assert.equal(urgent.reply, null);
  assert.equal((await a.post(`messages/${urgent.id}`, { action: "approve", reply: "Oi" })).status, 400);
  assert.equal((await a.post(`messages/${urgent.id}`, { action: "handoff" })).status, 200);
});

test("recusa resposta vazia ou longa", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const { id } = byTopic(a.state, "Cancellation");
  for (const body of [{ action: "approve", reply: " " }, { action: "approve" }, { action: "approve", reply: "a".repeat(1001) }, { action: "apagar" }]) {
    assert.equal((await a.post(`messages/${id}`, body)).status, 400);
  }
});

test("um visitante não acessa os dados do outro", async (t) => {
  const { visitor } = await start(t);
  const [a, b] = [await visitor(), await visitor()];
  const slot = slotAt(b.state, 2, 600);
  assert.equal((await a.post(`slots/${slot.id}`, { action: "book", patientId: slot.matches[0].id })).status, 404);
  assert.equal((await a.post(`messages/${b.state.messages[0].id}`, { action: "discard" })).status, 404);
  // Nem usar um paciente do outro no próprio horário.
  assert.equal((await a.post(`slots/${slotAt(a.state, 2, 600).id}`, { action: "book", patientId: slot.matches[0].id })).status, 409);
  await a.post("messages", { message: "Secret text" });
  await a.post("reset", {});
  const { ai, ...before } = b.state;
  const { ai: _, ...after } = (await b.get()).body;
  assert.deepEqual(after, before);
});

test("sem sessão ou com sessão vencida, não altera nada", async (t) => {
  let time = 1_000_000;
  const { url, visitor } = await start(t, {}, { now: () => time });
  const post = (cookie) => fetch(`${url}/api/demo/reset`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: "{}" });
  assert.equal((await post("")).status, 401);
  assert.equal((await post("demo=' OR 1=1 --")).status, 401);
  const a = await visitor();
  time += SESSION_MS;
  assert.equal((await a.post("reset", {})).status, 401);
  assert.ok((await a.get()).setCookie, "abre uma demonstração nova");
});

test("reiniciar volta ao começo", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const slot = slotAt(a.state, 2, 600);
  await a.post(`slots/${slot.id}`, { action: "book", patientId: slot.matches[0].id });
  await a.post("messages", { message: "Hello" });
  const { body } = await a.post("reset", {});
  assert.equal(body.messages.length, a.state.messages.length);
  assert.deepEqual(body.appointments.map((x) => [x.chair, x.start, x.patient]), a.state.appointments.map((x) => [x.chair, x.start, x.patient]));
});

test("mensagem própria: guarda texto literal, inclusive código", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const text = "<script>alert(1)</script>'); DROP TABLE messages; -- I need to cancel";
  const { body } = await a.post("messages", { message: text });
  const added = body.messages.find((m) => m.id === body.messageId);
  assert.deepEqual([added.text, added.topic, added.source], [text, "Cancellation", "rules"]);
});

test("limita o número de mensagens", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  for (let i = a.state.messages.length; i < 25; i += 1) assert.equal((await a.post("messages", { message: "Hello" })).status, 200);
  assert.equal((await a.post("messages", { message: "Hello" })).status, 409);
});

test("IA: usa, protege urgência e sobrevive a falhas", async (t) => {
  let calls = 0;
  let fail = false;
  const { visitor } = await start(t, { analyzeWithAi: async () => { calls += 1; if (fail) throw new Error("fora do ar"); return AI_ANSWER; } });
  const a = await visitor();
  const send = async (message) => { const { body } = await a.post("messages", { message }); return body.messages.find((m) => m.id === body.messageId); };
  const ok = await send("Hello");
  assert.deepEqual([ok.source, ok.reply], ["ai", "From AI"]);
  assert.equal((await send("My face is swollen")).priority, "Urgent");
  assert.equal(calls, 1);
  fail = true;
  const fallback = await send("I need to cancel");
  assert.deepEqual([fallback.source, fallback.topic], ["error", "Cancellation"]);
});

test("IA: respeita limites, mesmo com endereço forjado", async (t) => {
  for (const options of [{ visitorAiLimit: 1 }, { dailyAiLimit: 1 }]) {
    let calls = 0;
    const { visitor } = await start(t, { ...options, analyzeWithAi: async () => { calls += 1; return AI_ANSWER; } });
    const a = await visitor();
    await a.post("messages", { message: "Hello" });
    const { body } = await a.post("messages", { message: "Hello" }, { "X-Forwarded-For": "9.9.9.9" });
    assert.equal(body.messages.at(-1).source, "limit");
    assert.equal(calls, 1);
  }
});

test("limita novas sessões", async (t) => {
  const { visitor } = await start(t, { visitorSessionLimit: 1 });
  assert.equal((await visitor()).status, 200);
  assert.equal((await visitor()).status, 429);
});

test("recusa pedidos malformados", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  assert.equal((await a.post("messages", { message: "" })).status, 400);
  assert.equal((await a.post("messages", { message: 5 })).status, 400);
  assert.equal((await a.post("messages", { message: "a".repeat(501) })).status, 400);
  for (const body of ["null", "[]", "{quebrado"]) assert.equal((await a.post("messages", body)).status, 400);
  assert.equal((await a.post("messages", "x", { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await a.post("messages", { message: "a".repeat(30_000) })).status, 413);
  assert.equal((await a.post("nada", {})).status, 404);
});

test("limitador libera depois da janela", () => {
  let time = 0;
  const limiter = createLimiter({ max: 1, windowMs: 100, now: () => time });
  assert.deepEqual([limiter.take("a"), limiter.take("a"), limiter.take("b")], [true, false, true]);
  time = 100;
  assert.equal(limiter.take("a"), true);
});

test("confere a resposta da IA", async () => {
  assert.equal(checkAnswer({ urgent: true, topic: "Cancellation", reply: "x" }).reply, null);
  for (const bad of [null, {}, { urgent: false, topic: "Outro", reply: "x" }, { urgent: false, topic: "Reschedule", reply: " " }]) {
    assert.throws(() => checkAnswer(bad));
  }
  let sent;
  const ask = (reply, status = 200) => createAnalyzer({
    apiKey: "chave-de-teste",
    fetch: async (url, options) => { sent = { url, ...options }; return new Response(JSON.stringify(reply), { status }); }
  })("Hello");
  const says = (text, finishReason = "STOP") => ({ candidates: [{ finishReason, content: { parts: [{ text: "rascunho", thought: true }, { text }] } }] });
  assert.equal((await ask(says('{"urgent":false,"topic":"General question","reply":"Hi"}'))).reply, "Hi");
  assert.equal(sent.headers["x-goog-api-key"], "chave-de-teste");
  assert.ok(!sent.url.includes("chave-de-teste") && !sent.body.includes("chave-de-teste"));
  assert.equal(JSON.parse(sent.body).contents[0].parts[0].text, "Hello");
  await assert.rejects(ask(says("{}", "SAFETY")));
  await assert.rejects(ask({ promptFeedback: { blockReason: "SAFETY" } }));
  await assert.rejects(ask(says("isto não é JSON")));
  await assert.rejects(ask({ error: {} }, 429), { status: 429 });
  // Sobrecarga: tenta mais uma vez, e só uma.
  let calls = 0;
  const busy = (failures) => createAnalyzer({ apiKey: "x", retryMs: 0, fetch: async () => (++calls <= failures ? new Response("{}", { status: 503 }) : new Response(JSON.stringify(says('{"urgent":true,"topic":"General question","reply":""}')))) })("Hello");
  assert.equal((await busy(1)).priority, "Urgent");
  calls = 0;
  await assert.rejects(busy(9), { status: 503 });
  assert.equal(calls, 2);
});

test("em dúvida, uma pessoa classifica antes de responder", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const { body } = await a.post("messages", { message: "Where can I park?" });
  const path = `messages/${body.messageId}`;
  const find = (state) => state.messages.find((m) => m.id === body.messageId);
  assert.deepEqual([find(body).topic, find(body).reply], ["Not sure", null]);
  assert.equal((await a.post(path, { action: "approve", reply: "Ok" })).status, 409);
  for (const topic of ["Not sure", "Inventado", undefined]) assert.equal((await a.post(path, { action: "sort", topic })).status, 400);
  const sorted = find((await a.post(path, { action: "sort", topic: "General question" })).body);
  assert.deepEqual([sorted.topic, sorted.source], ["General question", "staff"]);
  assert.ok(sorted.reply);
  assert.equal((await a.post(path, { action: "approve", reply: sorted.reply })).status, 200);
  assert.equal((await a.post(path, { action: "sort", topic: "Cancellation" })).status, 404);
  const b = await visitor();
  assert.equal((await b.post(`messages/${a.state.messages[0].id}`, { action: "sort", topic: "Cancellation" })).status, 404);
});

test("banco de uma versão antiga é recriado", () => {
  const file = join(mkdtempSync(join(tmpdir(), "open-chair-")), "demo.db");
  const old = new DatabaseSync(file);
  old.exec("CREATE TABLE waitlist (id INTEGER PRIMARY KEY, minutes INTEGER NOT NULL)");
  old.close();
  const clinic = createClinic({ file });
  const { token, sid } = clinic.createSession();
  assert.equal(clinic.getState(sid).messages.length, 5);
  clinic.close();
  // Abrir de novo, na mesma versão, mantém os dados.
  const again = createClinic({ file });
  assert.equal(again.findSession(token), sid);
  again.close();
  rmSync(dirname(file), { recursive: true });
});

const statuses = (slot) => Object.fromEntries(slot.matches.map((m) => [m.name, m.offer]));

test("oferta: o primeiro sim leva, os outros são avisados", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const slot = slotAt(a.state, 2, 600);
  const [sam, alex, noor] = slot.matches;
  const path = `slots/${slot.id}`;
  const sent = await a.post(path, { action: "offer", patientIds: [sam.id, alex.id, noor.id] });
  assert.deepEqual(statuses(slotAt(sent.body, 2, 600)), { Sam: "sent", Alex: "sent", Noor: "sent" });
  assert.equal(slotAt(sent.body, 2, 600).open, true, "oferecer não ocupa o horário");
  const no = await a.post(path, { action: "answer", patientId: sam.id, answer: "no" });
  assert.equal(statuses(slotAt(no.body, 2, 600)).Sam, "declined");
  // Dois "sim" ao mesmo tempo: só um pode ganhar.
  const both = await Promise.all([alex, noor].map((p) => a.post(path, { action: "answer", patientId: p.id, answer: "yes" })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  const winner = both[0].status === 200 ? "Alex" : "Noor";
  const final = slotAt((await a.get()).body, 2, 600);
  assert.equal(final.patient, winner);
  assert.deepEqual(final.told, [winner === "Alex" ? "Noor" : "Alex"]);
});

test("oferta: quem é agendado sai das outras ofertas", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const opened = await a.post(`messages/${byTopic(a.state, "Cancellation").id}`, { action: "approve", reply: "Ok" });
  const [first, second] = [slotAt(opened.body, 2, 600), slotAt(opened.body, 1, 840)];
  const sam = first.matches[0];
  for (const slot of [first, second]) assert.equal((await a.post(`slots/${slot.id}`, { action: "offer", patientIds: slot.matches.map((m) => m.id) })).status, 200);
  const { body } = await a.post(`slots/${first.id}`, { action: "answer", patientId: sam.id, answer: "yes" });
  assert.deepEqual(statuses(slotAt(body, 1, 840)), { Jamie: "sent", Noor: "sent" });
  assert.equal((await a.post(`slots/${second.id}`, { action: "answer", patientId: sam.id, answer: "yes" })).status, 409);
});

test("oferta: retirar, repetir e agendar direto", async (t) => {
  const { visitor } = await start(t);
  const a = await visitor();
  const slot = slotAt(a.state, 2, 600);
  const [sam, alex] = slot.matches;
  const path = `slots/${slot.id}`;
  assert.equal((await a.post(path, { action: "withdraw" })).status, 409);
  await a.post(path, { action: "offer", patientIds: [sam.id, sam.id] });
  // Tudo ou nada: Alex não recebe se Sam já recebeu.
  assert.equal((await a.post(path, { action: "offer", patientIds: [alex.id, sam.id] })).status, 409);
  assert.equal(statuses(slotAt((await a.get()).body, 2, 600)).Alex, null);
  const back = await a.post(path, { action: "withdraw" });
  assert.equal(statuses(slotAt(back.body, 2, 600)).Sam, null);
  assert.equal((await a.post(path, { action: "answer", patientId: sam.id, answer: "yes" })).status, 409);
  await a.post(path, { action: "offer", patientIds: [sam.id] });
  const booked = await a.post(path, { action: "book", patientId: alex.id });
  assert.deepEqual([slotAt(booked.body, 2, 600).patient, slotAt(booked.body, 2, 600).told], ["Alex", ["Sam"]]);
});

test("oferta: recusa pedidos inválidos e de outro visitante", async (t) => {
  const { visitor } = await start(t);
  const [a, b] = [await visitor(), await visitor()];
  const slot = slotAt(a.state, 2, 600);
  const path = `slots/${slot.id}`;
  const id = slot.matches[0].id;
  for (const body of [{}, { patientId: id }, { action: "offer" }, { action: "offer", patientIds: [] }, { action: "offer", patientIds: ["1"] }, { action: "answer", patientId: id, answer: "maybe" }]) {
    assert.equal((await a.post(path, body)).status, 400);
  }
  assert.equal((await a.post(path, { action: "offer", patientIds: [slotAt(b.state, 2, 600).matches[0].id] })).status, 409);
  await a.post(path, { action: "offer", patientIds: [id] });
  for (const body of [{ action: "withdraw" }, { action: "answer", patientId: id, answer: "yes" }, { action: "offer", patientIds: [id] }]) {
    assert.equal((await b.post(path, body)).status, 404);
  }
  assert.equal(statuses(slotAt((await a.get()).body, 2, 600)).Sam, "sent");
  const { body } = await a.post("reset", {});
  assert.equal(statuses(slotAt(body, 2, 600)).Sam, null);
});
