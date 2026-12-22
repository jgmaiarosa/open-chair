// Triagem por regras fixas: recebe um texto e devolve assunto, prioridade e
// resposta sugerida. Não acessa banco nem rede.

export const MAX_LENGTH = 500;
export const TOPICS = ["Cancellation", "Reschedule", "Insurance and billing", "New appointment", "General question"];
export const URGENT = "Possible urgency";
export const UNSURE = "Not sure";

const STRONG = "(severe|terrible|unbearable|extreme|intense|throbbing|awful|horrible|killing|crying|sharp|constant)";
const PAIN = "(pain|ache|aching|toothache|hurts?|hurting)";

// Na dúvida, alerta: um alarme falso custa uma olhada; uma urgência perdida
// custa muito mais. Por isso "no swelling" também é sinalizado.
const URGENT_PATTERNS = [
  new RegExp(`\\b${STRONG}\\b.{0,40}\\b${PAIN}\\b`),
  new RegExp(`\\b${PAIN}\\b.{0,40}\\b${STRONG}\\b`),
  /\b(in|lot of|so much|bad|worst) pain\b/,
  /\bhurts? (so|a lot|really|bad|badly|too much)\b/,
  /\bthrobbing\b/,
  /\b(can't|cannot|couldn't|unable to) (sleep|eat|open my mouth|close my mouth)\b/,
  /\bsw(ell|elling|ollen)\b|\bpuffy\b|\blump\b|\b(doubled|twice) (in|its|the) .{0,10}size\b/,
  /\b(bleed|bleeding|bleeds|blood)\b/,
  /\b(can't|cannot|can not|hard to|trouble|difficulty|difficult to) (breathe|breathing|swallow|swallowing)\b/,
  /\b(knocked|fell|came) out\b/,
  /\b(fell|accident|punched|hit)\b.{0,60}\b(tooth|teeth|mouth|jaw|face|lip)\b/,
  /\b(tooth|teeth)\b.{0,30}\b(loose|broke|broken|cracked|snapped|split)\b/,
  /\b(broke|cracked|chipped|snapped)\b.{0,20}\b(tooth|teeth)\b/,
  /\b(abscess|pus|fever|infected|infection|numb|numbness)\b/
];

// A ordem importa: vale a primeira regra que combinar.
const TOPIC_RULES = [
  ["General question", /\bcancell?ation (policy|fee)\b/],
  ["Reschedule", /\b(reschedul\w*|(another|different|new|later|earlier) (day|time|date|slot)|(move|push|change|switch|swap|bring) (my|our|the|it|his|her)\b.{0,40}\b(appointment|visit|cleaning|check-?up|crown|filling|back|forward|to)\b|\d+ instead)\b/],
  ["Cancellation", /\b(cancel\w*|(can't|cannot|won't|not going to|unable to|won't be able to) (make|come|attend|be there)|take me off|no longer (need|want)|don't need (the|my))\b/],
  ["Insurance and billing", /\b(insurance|insured|bill|billing|billed|invoice|receipt|price|prices|pricing|cost|costs|fee|pay|paying|payment|payments|installments?|charged?|refund|coverage|covered|cover|medicaid|medicare|delta dental|how much)\b/],
  ["New appointment", /\b(book|schedule a|make an appointment|get an appointment|(new|accepting|taking) .{0,15}patients?|next available|availability|available|looking for a (new )?dentist|want to come in|come in for|need a (cleaning|check-?up|filling))\b/]
];

const REPLIES = {
  "Reschedule": "Hi, thanks for letting us know. We can help you find another time. Your current time stays booked until our team confirms a new one. Which days and times work best for you?",
  "Cancellation": "Hi, thanks for letting us know. Our team will take care of your cancellation. Would you like help finding another time?",
  "Insurance and billing": "Hi, thanks for your question. Our team will check the details and get back to you.",
  "New appointment": "Hi, thanks for reaching out. We'd be happy to help you book a visit. Which days and times work best for you?",
  "General question": "Hi, thanks for your message. Our team will look into this and get back to you."
};

function normalize(text) {
  return text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
}

export function validateMessage(text) {
  if (typeof text !== "string" || text.trim() === "") return { ok: false, error: "Write a message first." };
  if (text.length > MAX_LENGTH) return { ok: false, error: `Keep the message under ${MAX_LENGTH} characters.` };
  return { ok: true, value: text.trim() };
}

// Monta o resultado final. Regras, IA e correções da equipe passam por aqui,
// então urgência e dúvida nunca saem com resposta pronta.
export function toAnalysis(topic, reply = REPLIES[topic]) {
  if (topic === URGENT) return { topic, priority: "Urgent", reply: null };
  if (topic === UNSURE) return { topic, priority: "Check", reply: null };
  return { topic, priority: topic === "Cancellation" || topic === "Reschedule" ? "High" : "Normal", reply };
}

export function analyzeMessage(text) {
  const clean = normalize(text);
  if (URGENT_PATTERNS.some((pattern) => pattern.test(clean))) return toAnalysis(URGENT);
  // Sem regra que combine, não chutamos: uma pessoa decide.
  return toAnalysis(TOPIC_RULES.find(([, pattern]) => pattern.test(clean))?.[0] ?? UNSURE);
}
