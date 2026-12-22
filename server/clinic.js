// A clínica de demonstração: banco de dados e regras da agenda.
// Cada visitante tem a própria cópia. TODA consulta filtra por session_id,
// então um visitante nunca lê nem altera os dados de outro.
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { APPOINTMENTS, MESSAGES, WAITLIST } from "./seed.js";
import { analyzeMessage, toAnalysis, TOPICS, UNSURE, URGENT } from "./rules.js";

export const SESSION_MS = 2 * 3_600_000;
const MAX_SESSIONS = 2000;
const MAX_MESSAGES = 25;
const NOON = 12 * 60;
// Aumente quando mudar as tabelas. Os dados são de demonstração e vencem em
// duas horas, então recriar as tabelas é seguro e dispensa migração.
const SCHEMA_VERSION = 3;

export class ClinicError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ClinicError";
    this.status = status;
  }
}

const SCHEMA = `
  PRAGMA foreign_keys = ON;
  PRAGMA secure_delete = ON;
  CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    chair INTEGER NOT NULL, start INTEGER NOT NULL,
    patient TEXT, visit TEXT, filled INTEGER NOT NULL DEFAULT 0, UNIQUE (session_id, chair, start));
  CREATE TABLE IF NOT EXISTS waitlist (
    id INTEGER PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    name TEXT NOT NULL, visit TEXT NOT NULL,
    morning INTEGER NOT NULL, afternoon INTEGER NOT NULL, waiting_days INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    sender TEXT NOT NULL, time TEXT NOT NULL, text TEXT NOT NULL, topic TEXT NOT NULL, priority TEXT NOT NULL,
    reply TEXT, source TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
    appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL);
  -- status: sent (esperando), declined (disse não), taken (outra pessoa ficou com o horário).
  -- Quem é agendado sai da lista de espera, e as ofertas dele somem junto.
  CREATE TABLE IF NOT EXISTS offers (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
    patient_id INTEGER NOT NULL REFERENCES waitlist(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'declined', 'taken')),
    PRIMARY KEY (appointment_id, patient_id));
  CREATE INDEX IF NOT EXISTS offers_by_patient ON offers(patient_id);
  CREATE INDEX IF NOT EXISTS messages_by_session ON messages(session_id);
  CREATE INDEX IF NOT EXISTS waitlist_by_session ON waitlist(session_id);
`;

// O banco guarda só o resumo (hash) do código do visitante. Quem lesse o banco
// não conseguiria usar esse valor para entrar na sessão de alguém.
const hash = (token) => createHash("sha256").update(token).digest("hex");

export function createClinic({ file = ":memory:", now = Date.now } = {}) {
  const db = new DatabaseSync(file);
  if (db.prepare("PRAGMA user_version").get().user_version !== SCHEMA_VERSION) {
    for (const table of ["offers", "messages", "waitlist", "appointments", "sessions"]) db.exec(`DROP TABLE IF EXISTS ${table}`);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }
  db.exec(SCHEMA);

  // Ou tudo dentro dela é gravado, ou nada é.
  function transaction(work) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  function removeExpired() {
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now());
  }

  function seed(sid) {
    const addAppointment = db.prepare("INSERT INTO appointments (session_id, chair, start, patient, visit) VALUES (?, ?, ?, ?, ?)");
    const ids = new Map();
    for (const row of APPOINTMENTS) ids.set(`${row[0]}-${row[1]}`, addAppointment.run(sid, ...row).lastInsertRowid);
    const addWaiting = db.prepare("INSERT INTO waitlist (session_id, name, visit, morning, afternoon, waiting_days) VALUES (?, ?, ?, ?, ?, ?)");
    for (const row of WAITLIST) addWaiting.run(sid, ...row);
    for (const message of MESSAGES) {
      insertMessage(sid, { ...message, analysis: analyzeMessage(message.text), source: "rules", appointmentId: message.appointment ? ids.get(message.appointment.join("-")) : null });
    }
  }

  function insertMessage(sid, { from, time, text, analysis, source, appointmentId = null }) {
    return Number(db.prepare(`INSERT INTO messages (session_id, sender, time, text, topic, priority, reply, source, appointment_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(sid, from, time, text, analysis.topic, analysis.priority, analysis.reply, source, appointmentId).lastInsertRowid);
  }

  function matchesFor(sid, slot) {
    const period = slot.start < NOON ? "morning" : "afternoon";
    return db.prepare(`SELECT w.id, w.name, w.visit, w.waiting_days AS waitingDays, o.status AS offer
      FROM waitlist w LEFT JOIN offers o ON o.patient_id = w.id AND o.appointment_id = ?
      WHERE w.session_id = ? AND w.${period} = 1 ORDER BY w.waiting_days DESC, w.id`).all(slot.id, sid);
  }

  // Quem recebeu a oferta e ficou sem o horário.
  function toldFor(sid, slotId) {
    return db.prepare(`SELECT w.name FROM offers o JOIN waitlist w ON w.id = o.patient_id
      WHERE o.session_id = ? AND o.appointment_id = ? AND o.status = 'taken' ORDER BY w.waiting_days DESC, w.id`).all(sid, slotId).map((row) => row.name);
  }

  function openSlot(sid, slotId) {
    const slot = db.prepare("SELECT * FROM appointments WHERE session_id = ? AND id = ?").get(sid, slotId);
    if (!slot) throw new ClinicError(404, "Time not found.");
    if (slot.patient !== null) throw new ClinicError(409, "This time is already taken.");
    return slot;
  }

  // Único caminho para ocupar um horário. Roda sempre dentro de uma transação,
  // então dois "sim" quase juntos nunca ficam com a mesma cadeira.
  function assign(sid, slot, person) {
    db.prepare("UPDATE appointments SET patient = ?, visit = ?, filled = 1 WHERE session_id = ? AND id = ?").run(person.name, person.visit, sid, slot.id);
    db.prepare("DELETE FROM waitlist WHERE session_id = ? AND id = ?").run(sid, person.id);
    db.prepare("UPDATE offers SET status = 'taken' WHERE session_id = ? AND appointment_id = ? AND status = 'sent'").run(sid, slot.id);
  }

  function countMessages(sid) {
    return db.prepare("SELECT COUNT(*) AS total FROM messages WHERE session_id = ?").get(sid).total;
  }

  return {
    // Devolve a sessão se o código for válido e não tiver vencido.
    findSession(token) {
      if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) return null;
      const sid = hash(token);
      return db.prepare("SELECT 1 FROM sessions WHERE id = ? AND expires_at > ?").get(sid, now()) ? sid : null;
    },

    createSession() {
      removeExpired();
      if (db.prepare("SELECT COUNT(*) AS total FROM sessions").get().total >= MAX_SESSIONS) {
        throw new ClinicError(503, "The demo is full right now. Try again later.");
      }
      const token = randomBytes(32).toString("base64url");
      const sid = hash(token);
      transaction(() => {
        db.prepare("INSERT INTO sessions (id, expires_at) VALUES (?, ?)").run(sid, now() + SESSION_MS);
        seed(sid);
      });
      return { token, sid };
    },

    reset(sid) {
      transaction(() => {
        for (const table of ["messages", "waitlist", "appointments"]) db.prepare(`DELETE FROM ${table} WHERE session_id = ?`).run(sid);
        seed(sid);
      });
    },

    getState(sid) {
      const appointments = db.prepare("SELECT id, chair, start, patient, visit, filled FROM appointments WHERE session_id = ? ORDER BY chair, start").all(sid)
        .map((a) => ({ ...a, filled: Boolean(a.filled), open: a.patient === null, matches: a.patient === null ? matchesFor(sid, a) : undefined, told: a.filled ? toldFor(sid, a.id) : undefined }));
      const messages = db.prepare(`SELECT id, sender AS "from", time, text, topic, priority, reply, source, status, appointment_id AS appointmentId
        FROM messages WHERE session_id = ? ORDER BY id`).all(sid);
      return { appointments, messages };
    },

    assertCanAddMessage(sid) {
      if (countMessages(sid) >= MAX_MESSAGES) throw new ClinicError(409, "The demo inbox is full. Reset the demo to try more messages.");
    },

    addMessage(sid, { text, analysis, source }) {
      this.assertCanAddMessage(sid);
      return insertMessage(sid, { from: "You", time: "Now", text, analysis, source });
    },

    // A equipe corrige a classificação; a sugestão de resposta acompanha.
    sortMessage(sid, id, topic) {
      if (![...TOPICS, URGENT].includes(topic)) throw new ClinicError(400, "Choose a topic from the list.");
      const { priority, reply } = toAnalysis(topic);
      const { changes } = db.prepare(`UPDATE messages SET topic = ?, priority = ?, reply = ?, source = 'staff'
        WHERE session_id = ? AND id = ? AND status = 'open'`).run(topic, priority, reply, sid, id);
      if (!changes) throw new ClinicError(404, "Message not found or already handled.");
    },

    resolveMessage(sid, id, action, reply) {
      return transaction(() => {
        const message = db.prepare("SELECT * FROM messages WHERE session_id = ? AND id = ?").get(sid, id);
        if (!message) throw new ClinicError(404, "Message not found.");
        if (message.status !== "open") throw new ClinicError(409, "This message was already handled.");
        if (message.topic === UNSURE) throw new ClinicError(409, "Choose a topic first.");
        const urgent = message.priority === "Urgent";
        if (!(urgent ? ["handoff"] : ["approve", "discard"]).includes(action)) throw new ClinicError(400, "That action isn't available for this message.");

        if (action === "approve") {
          if (typeof reply !== "string" || !reply.trim()) throw new ClinicError(400, "Write a reply before approving it.");
          if (reply.length > 1000) throw new ClinicError(400, "Keep the reply under 1,000 characters.");
        }
        const status = { approve: "approved", discard: "discarded", handoff: "handed off" }[action];
        db.prepare("UPDATE messages SET status = ?, reply = ? WHERE session_id = ? AND id = ?")
          .run(status, action === "approve" ? reply.trim() : message.reply, sid, id);

        // Só o cancelamento aprovado abre o horário. Remarcação mantém a vaga
        // até existir uma nova data.
        if (action === "approve" && message.topic === "Cancellation" && message.appointment_id) {
          db.prepare("UPDATE appointments SET patient = NULL, visit = NULL, filled = 0 WHERE session_id = ? AND id = ?").run(sid, message.appointment_id);
          return { openedSlot: message.appointment_id };
        }
        return { openedSlot: null };
      });
    },

    // A recepção já falou com a pessoa e agenda direto.
    fillSlot(sid, slotId, patientId) {
      transaction(() => {
        const slot = openSlot(sid, slotId);
        const person = matchesFor(sid, slot).find((match) => match.id === patientId);
        if (!person) throw new ClinicError(409, "This patient can't come at that time.");
        assign(sid, slot, person);
      });
    },

    // Oferece o mesmo horário a várias pessoas. O primeiro "sim" fica com ele.
    sendOffer(sid, slotId, patientIds) {
      transaction(() => {
        const slot = openSlot(sid, slotId);
        const matches = matchesFor(sid, slot);
        const add = db.prepare("INSERT INTO offers (session_id, appointment_id, patient_id) VALUES (?, ?, ?)");
        for (const id of new Set(patientIds)) {
          const person = matches.find((match) => match.id === id);
          if (!person) throw new ClinicError(409, "This patient can't come at that time.");
          if (person.offer) throw new ClinicError(409, `${person.name} already got this offer.`);
          add.run(sid, slotId, id);
        }
      });
    },

    answerOffer(sid, slotId, patientId, answer) {
      transaction(() => {
        const slot = openSlot(sid, slotId);
        const person = matchesFor(sid, slot).find((match) => match.id === patientId);
        if (person?.offer !== "sent") throw new ClinicError(409, "This offer is no longer open.");
        if (answer === "yes") return assign(sid, slot, person);
        db.prepare("UPDATE offers SET status = 'declined' WHERE session_id = ? AND appointment_id = ? AND patient_id = ?").run(sid, slotId, patientId);
      });
    },

    // Quem já disse não continua marcado, para não receber a mesma oferta de novo.
    withdrawOffer(sid, slotId) {
      transaction(() => {
        openSlot(sid, slotId);
        const { changes } = db.prepare("DELETE FROM offers WHERE session_id = ? AND appointment_id = ? AND status = 'sent'").run(sid, slotId);
        if (!changes) throw new ClinicError(409, "There's no open offer for this time.");
      });
    },

    removeExpired,
    close: () => db.close()
  };
}
