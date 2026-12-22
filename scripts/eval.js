// Mede a triagem. --rules é grátis. --ai envia até 24 mensagens
// ao Gemini, em cerca de dois minutos (o limite grátis é por minuto), e consome o limite da sua chave.
// "Ajuste": mensagens consultadas ao melhorar as regras; a nota tende a ser otimista.
// "Teste": mensagens escritas depois e nunca usadas para ajustar as regras.
import { analyzeMessage, UNSURE } from "../server/rules.js";

const U = "Possible urgency", C = "Cancellation", R = "Reschedule", I = "Insurance and billing", N = "New appointment", G = "General question";
const TUNING = [
  ["My cheek has doubled in size overnight and feels hot", U],
  ["I fell off my bike and my front tooth is loose", U],
  ["The socket keeps bleeding after yesterday's extraction", U],
  ["It hurts so much I couldn't sleep", U],
  ["I have a fever and my gum is throbbing", U],
  ["There is pus around my tooth", U],
  ["My daughter chipped her tooth and she's crying in pain", U],
  ["I'm finding it hard to swallow since this morning", U],
  ["Please cancel my appointment on Friday", C],
  ["I won't be able to come in tomorrow, sorry", C],
  ["Something came up, take me off the schedule for Monday", C],
  ["I can't make it at 2 today", C],
  ["I no longer need the cleaning next week", C],
  ["Can we reschedule my crown for next month?", R],
  ["Is there any chance I could come at 4 instead of 2?", R],
  ["I need a different day for my check-up", R],
  ["Could you push my visit back a week?", R],
  ["Do you take Delta Dental?", I],
  ["Why was I charged twice?", I],
  ["How much is a root canal without insurance?", I],
  ["Can I pay in installments?", I],
  ["I'd like to book a cleaning", N],
  ["Are you accepting new patients?", N],
  ["When is your next available check-up?", N],
  ["My husband and I are looking for a dentist and want to come in", N],
  ["Where can I park?", G],
  ["What is your cancellation policy?", G],
  ["Are you open on Saturdays?", G],
  ["Can you send me my x-rays?", G],
  ["Do you use latex gloves?", G]
];

const TEST = [
  ["There is a big bump on my gum and it tastes awful", U],
  ["My crown popped off and the nerve is exposed", U],
  ["Got elbowed at basketball, my front teeth feel wobbly", U],
  ["The left side of my face is swelling up", U],
  ["I have been awake all night with a toothache", U],
  ["My wisdom tooth is killing me", U],
  ["We have to call off Tuesday's visit", C],
  ["Please remove my 3pm booking", C],
  ["I am sick and will not be there this afternoon", C],
  ["Cancelling my son's check-up, thanks", C],
  ["Can you fit me in later that day instead?", R],
  ["Tuesday no longer works, do you have Wednesday?", R],
  ["I would like to change my appointment to the morning", R],
  ["Could we do Friday rather than Thursday?", R],
  ["Will my plan pay for braces?", I],
  ["I got a bill I don't understand", I],
  ["Do you offer a discount for cash?", I],
  ["What would two fillings run me?", I],
  ["Can I set up a first visit for my daughter?", N],
  ["I need to see a dentist sometime this month", N],
  ["Any openings for a cleaning next week?", N],
  ["Is there an elevator in the building?", G],
  ["Who is the dentist on Mondays?", G],
  ["Do I need to fill out any forms before I come?", G]
];

const useAi = process.argv.includes("--ai");
const PAUSE_MS = 5000;
let analyze = async (text) => analyzeMessage(text);

if (useAi) {
  if (!process.env.GEMINI_API_KEY) {
    console.error("Falta GEMINI_API_KEY no arquivo .env.");
    process.exit(1);
  }
  const { createAnalyzer } = await import("../server/ai.js");
  const ai = createAnalyzer({ apiKey: process.env.GEMINI_API_KEY, model: process.env.AI_MODEL || undefined });
  // Mesmo caminho do servidor: a regra de urgência vem antes da IA.
  analyze = async (text) => { const r = analyzeMessage(text); return r.priority === "Urgent" ? r : ai(text); };
}

async function measure(name, cases) {
  // Na IA, os pedidos saem espaçados para não estourar o limite por minuto.
  const results = await Promise.all(cases.map(async ([text, expected], index) => {
    if (useAi) await new Promise((resolve) => setTimeout(resolve, index * PAUSE_MS));
    const got = await analyze(text).then((a) => a.topic, (error) => `ERRO ${error.status ?? error.name}`);
    return { text, expected, got };
  }));
  const right = results.filter((r) => r.got === r.expected);
  const unsure = results.filter((r) => r.got === UNSURE);
  const wrong = results.filter((r) => r.got !== r.expected && r.got !== UNSURE && !r.got.startsWith("ERRO"));
  const failed = results.filter((r) => r.got.startsWith("ERRO"));
  const urgent = results.filter((r) => r.expected === U);
  console.log(`\n${name}: ${right.length} certas, ${unsure.length} deixadas para uma pessoa, ${wrong.length} erradas (de ${cases.length})`);
  console.log(`  Urgências sinalizadas: ${urgent.filter((r) => r.got === U).length} de ${urgent.length}`);
  if (failed.length) console.log(`  Sem resposta da IA: ${failed.length} (${[...new Set(failed.map((r) => r.got))].join(", ")}; 429 = limite da chave)`);
  for (const r of wrong) console.log(`  ERRADA: "${r.text}" | esperado: ${r.expected} | recebido: ${r.got}`);
}

if (!useAi) await measure("Ajuste", TUNING);
await measure("Teste", TEST);
