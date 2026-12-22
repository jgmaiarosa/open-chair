// Mostra o estado que vem do servidor e manda as ações de volta.
// O navegador não decide nada importante: quem confere é o servidor.
// Todo texto entra com textContent/append, nunca innerHTML. Assim, código
// digitado por alguém aparece como texto e não é executado.

const DAY_START = 8 * 60;
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16];
const TOPICS = ["Cancellation", "Reschedule", "Insurance and billing", "New appointment", "General question", "Possible urgency"];
const SOURCES = {
  ai: "Sorted by AI",
  rules: "Sorted by keyword rules",
  staff: "Sorted by you",
  limit: "Sorted by keyword rules, because the AI limit was reached",
  error: "Sorted by keyword rules, because the AI didn't respond"
};

const $ = (id) => document.getElementById(id);
const board = $("board");
const fit = $("fit");
const reader = $("reader");

let state = null;
let selectedSlot = null;
let selectedMessage = null;
let justFilled = null;
let busy = false;
let changingTopic = false;
let toastTimer;
const drafts = new Map();

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null));
  return node;
}

function button(text, onClick, className = "") {
  const node = el("button", { type: "button", className, textContent: text });
  node.addEventListener("click", onClick);
  return node;
}

function clock(minutes) {
  const hour = Math.floor(minutes / 60);
  return `${hour > 12 ? hour - 12 : hour}:${String(minutes % 60).padStart(2, "0")}`;
}

const findSlot = (id) => state.appointments.find((a) => a.id === id);

function toast(text) {
  clearTimeout(toastTimer);
  $("toast").textContent = text;
  toastTimer = setTimeout(() => { $("toast").textContent = ""; }, 7000);
}

// ---------- Conversa com o servidor ----------

async function request(path, body) {
  const options = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  let response;
  let data;
  try {
    response = await fetch(`/api/demo${path}`, options);
    data = await response.json();
  } catch {
    throw new Error("Can't reach the server. Check that it's running and try again.");
  }
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

// Uma ação por vez: evita que dois cliques rápidos virem dois pedidos.
async function act(path, body) {
  if (busy) return null;
  busy = true;
  document.body.setAttribute("aria-busy", "true");
  try {
    state = await request(path, body);
    return state;
  } catch (error) {
    toast(error.message);
    if (error.status === 401) await load();
    return null;
  } finally {
    busy = false;
    document.body.removeAttribute("aria-busy");
  }
}

async function load() {
  try {
    state = await request("");
  } catch (error) {
    board.replaceChildren(el("div", { className: "loading" }, el("p", { textContent: error.message }), button("Try again", load)));
    return;
  }
  selectedSlot = null;
  selectedMessage = state.messages[0]?.id ?? null;
  drafts.clear();
  render();
}

// ---------- Agenda ----------

function place(node, start) {
  node.style.setProperty("--from", (start - DAY_START) / 60 + 1);
  return node;
}

function appointmentBlock(item) {
  if (item.open) {
    const gap = button("", () => openFit(item.id), "gap");
    gap.append(el("strong", { textContent: clock(item.start) }), el("span", { textContent: item.matches.some((p) => p.offer === "sent") ? "Offer sent" : "Open, fill it" }));
    gap.setAttribute("aria-label", `Chair ${item.chair}, ${clock(item.start)}, open. ${item.matches.length} waitlist patients can come.`);
    gap.setAttribute("aria-expanded", String(item.id === selectedSlot));
    gap.setAttribute("aria-controls", "fit");
    return place(gap, item.start);
  }
  const block = el("div", { className: "tooth" },
    el("span", { className: "sr", textContent: `${clock(item.start)}: ` }),
    el("strong", { textContent: item.patient }), " ", el("span", { textContent: item.visit }));
  if (item.filled) block.classList.add("filled");
  if (item.id === justFilled) block.classList.add("drop");
  return place(block, item.start);
}

function renderBoard() {
  const axis = el("div", { className: "row axis" }, el("span", { className: "row-label" }),
    ...HOURS.map((hour) => place(el("span", { textContent: clock(hour * 60) }), hour * 60)));
  axis.setAttribute("aria-hidden", "true");
  const rows = [1, 2, 3].map((chair) => el("section", { className: "row" },
    el("h2", { className: "row-label", textContent: `Chair ${chair}` }),
    ...state.appointments.filter((a) => a.chair === chair && a.start < 720).map(appointmentBlock),
    place(el("div", { className: "lunch", textContent: chair === 2 ? "Lunch" : "" }), 720),
    ...state.appointments.filter((a) => a.chair === chair && a.start >= 720).map(appointmentBlock)));
  board.replaceChildren(axis, ...rows);
  justFilled = null;

  const gaps = state.appointments.filter((a) => a.open).sort((a, b) => a.start - b.start || a.chair - b.chair);
  $("headline").textContent = gaps.length ? `There's a gap at ${clock(gaps[0].start)}.` : "Every chair is full.";
}

// Sempre existe uma única sugestão do que fazer agora, da mais para a menos
// importante. Quem chega não precisa entender a tela inteira.
function nextStep() {
  const open = state.messages.filter((m) => m.status === "open");
  const show = (message) => () => { selectMessage(message.id); $("inbox").scrollIntoView(); };
  const gap = state.appointments.filter((a) => a.open && a.matches.some((p) => p.offer !== "declined")).sort((a, b) => a.start - b.start)[0];
  const urgent = open.find((m) => m.priority === "Urgent");
  const cancellation = open.find((m) => m.topic === "Cancellation");

  const waiting = gap?.matches.filter((p) => p.offer === "sent").length;
  const people = gap?.matches.filter((p) => !p.offer).length;
  const showGap = () => { if (selectedSlot !== gap.id) return openFit(gap.id); fit.focus({ preventScroll: true }); fit.scrollIntoView({ block: "nearest" }); };

  if (waiting) return [`${waiting === 1 ? "One person has" : `${waiting} people have`} your offer for ${clock(gap.start)}. The first yes gets the chair.`, "See who answers", showGap];
  if (gap) return [`You run the front desk. Chair ${gap.chair} is empty at ${clock(gap.start)}, and ${people === 1 ? "one person" : `${people} people`} on the waitlist could take it.`, `Fill the ${clock(gap.start)} gap`, showGap];
  if (urgent) return ["Someone wrote in with signs of an emergency. They come first.", "Read the urgent message", show(urgent)];
  if (cancellation) return [`${cancellation.from === "You" ? "Your test patient" : cancellation.from} wants to cancel. Check the reply before it goes out.`, "Answer the cancellation", show(cancellation)];
  if (open.length) return [`${open.length} ${open.length === 1 ? "message is" : "messages are"} still waiting for an answer.`, "Answer the next one", show(open[0])];
  return ["Every message has been handled. That's the whole morning done.", "Start over", () => $("reset").click()];
}

function renderNext() {
  const [text, label, action] = nextStep();
  $("next-text").textContent = text;
  $("next").textContent = label;
  $("next").onclick = action;
  $("next").hidden = false;
}

// Um pedaço da agenda ao lado da mensagem: mostra qual horário está em jogo.
function miniDay(message) {
  const slot = message.appointmentId && findSlot(message.appointmentId);
  if (!slot) return null;
  const row = state.appointments.filter((a) => a.chair === slot.chair && (a.start < 720) === (slot.start < 720));
  const strip = el("div", { className: "mini" }, ...row.map((a) =>
    el("i", { className: a.id !== slot.id ? "" : a.open ? "hole" : a.filled ? "new" : "asked" })));
  strip.setAttribute("aria-hidden", "true");
  const caption = slot.open ? "is open" : slot.filled ? `now belongs to ${slot.patient}` : message.topic === "Cancellation" ? "opens when you approve" : "stays booked";
  return el("div", { className: "stake" }, strip, el("p", { textContent: `Chair ${slot.chair} at ${clock(slot.start)} ${caption}.` }));
}

const listNames = (names) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

function personRow(person, first, ...actions) {
  return el("li", {}, first, el("span", { textContent: person.visit }),
    el("span", { textContent: person.offer === "declined" ? "Said no" : `Waiting ${person.waitingDays} days` }),
    el("div", { className: "row-actions" }, ...actions));
}

function textPreview(slot) {
  return el("div", { className: "text-preview" }, el("p", { textContent: "The text they get" }),
    el("p", { className: "bubble", textContent: `Hi! A ${clock(slot.start)} visit just opened up today. Want it? Reply YES or NO. The first yes gets it.` }));
}

// Três momentos: escolher quem recebe, esperar as respostas, ver quem ficou.
function fitContent(slot, headingTag) {
  const heading = (textContent) => el(headingTag, { textContent });
  const time = clock(slot.start);
  if (!slot.open) {
    return [heading(`${slot.patient} takes ${time}.`),
      el("p", { textContent: `${listNames(slot.told)} ${slot.told.length === 1 ? "was" : "were"} told the time is gone, and ${slot.told.length === 1 ? "stays" : "stay"} on the waitlist.` })];
  }
  if (!slot.matches.length) return [heading(`Chair ${slot.chair} is open at ${time}.`), el("p", { textContent: "Nobody left on the waitlist can come at this time." })];

  if (slot.matches.some((p) => p.offer === "sent")) {
    return [heading(`Who says yes to ${time} first?`),
      el("p", { textContent: "No real texts go out, so you answer for the patients." }),
      el("ul", {}, ...slot.matches.filter((p) => p.offer).map((person) => personRow(person, el("strong", { textContent: person.name }),
        ...(person.offer === "sent" ? [["yes", "Yes"], ["no", "No"]].map(([answer, label]) => {
          const node = button(label, () => reply(slot.id, person, answer), answer === "no" ? "quiet" : "");
          node.setAttribute("aria-label", `${label}, as ${person.name}`);
          return node;
        }) : [])))),
      button("Take back the offer", () => changeSlot(slot.id, { action: "withdraw" }, "Offer taken back. The time is still open."), "link")];
  }

  if (slot.matches.every((p) => p.offer === "declined")) {
    return [heading(`Nobody said yes to ${time}.`), el("p", { textContent: `${listNames(slot.matches.map((p) => p.name))} can't make it, so the chair stays empty for now.` })];
  }

  const chosen = new Set(slot.matches.filter((p) => !p.offer).map((p) => p.id));
  const send = button("", () => changeSlot(slot.id, { action: "offer", patientIds: [...chosen] }));
  const update = () => {
    send.textContent = chosen.size === 1 ? "Offer it to 1 person" : `Offer it to ${chosen.size} people`;
    send.disabled = !chosen.size;
  };
  update();
  const rows = slot.matches.map((person) => {
    const box = el("input", { type: "checkbox", checked: chosen.has(person.id), disabled: Boolean(person.offer) });
    box.addEventListener("change", () => { chosen[box.checked ? "add" : "delete"](person.id); update(); });
    const direct = button("Book now", () => book(slot.id, person), "link");
    direct.setAttribute("aria-label", `Book ${person.name} now, without an offer`);
    return personRow(person, el("label", {}, box, el("strong", { textContent: person.name })), ...(person.offer ? [] : [direct]));
  });
  return [heading(`Who can take ${time}?`), el("div", { className: "ask" }, el("ul", {}, ...rows), textPreview(slot)), send];
}

function renderFit() {
  const slot = selectedSlot && findSlot(selectedSlot);
  // Depois de um "sim", o painel fica aberto para mostrar o resultado.
  fit.hidden = !(slot?.open || slot?.told?.length);
  if (fit.hidden) {
    selectedSlot = null;
    fit.replaceChildren();
    return;
  }
  const close = button("Close", () => { closeFit(); }, "quiet");
  fit.replaceChildren(el("div", { className: "fit-inner" }, ...fitContent(slot, "h2")), close);
}

function openFit(id) {
  if (selectedSlot === id) return closeFit();
  selectedSlot = id;
  render();
  fit.focus({ preventScroll: true });
  fit.scrollIntoView({ block: "nearest" });
}

function closeFit() {
  selectedSlot = null;
  render();
  board.querySelector(".gap")?.focus();
}

async function changeSlot(slotId, body, message = "") {
  const place = reader.contains(document.activeElement) ? reader : fit;
  if (!await act(`/slots/${slotId}`, body)) return false;
  if (!findSlot(slotId).open) justFilled = slotId;
  render();
  toast(message);
  (place.hidden ? $("main") : place).focus({ preventScroll: true });
  return true;
}

function book(slotId, person) {
  const { chair, start } = findSlot(slotId);
  return changeSlot(slotId, { action: "book", patientId: person.id }, `${person.name} is booked in chair ${chair} at ${clock(start)}.`);
}

function reply(slotId, person, answer) {
  const { chair, start } = findSlot(slotId);
  return changeSlot(slotId, { action: "answer", patientId: person.id, answer },
    answer === "yes" ? `${person.name} said yes and has chair ${chair} at ${clock(start)}.` : "");
}

// ---------- Mensagens ----------

function badge(message) {
  const done = message.status !== "open";
  const text = done ? message.status[0].toUpperCase() + message.status.slice(1) : message.topic;
  return el("span", { className: `badge ${done ? "done" : message.priority.toLowerCase()}`, textContent: text });
}

function renderMessages() {
  // Urgentes, depois as que ninguém classificou, as abertas e as resolvidas.
  const weight = (m) => (m.status !== "open" ? 2 : m.priority === "Urgent" ? 0 : m.priority === "Check" ? 0.5 : 1);
  const own = (m) => (m.from === "You" ? 0 : 1);
  const ordered = [...state.messages].sort((a, b) => weight(a) - weight(b) || own(a) - own(b) || a.id - b.id);
  $("messages").replaceChildren(...ordered.map((message) => {
    const row = button("", () => selectMessage(message.id), "message");
    row.append(
      el("span", { className: "message-top" }, el("strong", { textContent: message.from }), el("span", { textContent: message.time })),
      el("span", { className: "preview", textContent: message.text }), badge(message));
    if (message.id === selectedMessage) row.setAttribute("aria-current", "true");
    return el("li", {}, row);
  }));
  $("ai-notice").hidden = !state.ai;
}

function topicPicker(message) {
  const unsure = message.topic === "Not sure";
  if (!unsure && !changingTopic) {
    return el("p", { className: "topic-line" }, el("strong", { textContent: message.topic }), " ",
      button("Wrong topic?", () => { changingTopic = true; renderReader(); $("topic").focus(); }, "link"));
  }
  const select = el("select", { id: "topic" });
  if (unsure) select.append(el("option", { value: "", textContent: "Choose a topic" }));
  select.append(...TOPICS.map((topic) => el("option", { value: topic, textContent: topic, selected: topic === message.topic })));
  select.addEventListener("change", async () => {
    if (!select.value) return;
    const done = await act(`/messages/${message.id}`, { action: "sort", topic: select.value });
    if (done) drafts.delete(message.id);
    changingTopic = false;
    render();
    reader.focus({ preventScroll: true });
  });
  return el("div", { className: "topic" }, el("label", { htmlFor: "topic", textContent: "Topic" }), select,
    el("p", { className: "hint", textContent: unsure ? "We couldn't tell what this is about. What would you call it?" : `${SOURCES[message.source]}.` }));
}

function renderReader() {
  const message = state.messages.find((m) => m.id === selectedMessage);
  if (!message) return reader.replaceChildren();
  const parts = [
    el("p", { className: "reader-from", textContent: `${message.from}, ${message.time}` }),
    el("blockquote", { textContent: message.text })
  ];

  const stake = miniDay(message);
  if (stake) parts.push(stake);

  if (message.status === "open") {
    parts.push(topicPicker(message));
    if (message.priority === "Urgent") {
      parts.push(el("div", { className: "alert" },
        el("strong", { textContent: "This may be urgent." }),
        el("p", { textContent: "Call this patient now. No reply is suggested, because this demo can't give medical advice." }),
        button("Hand to a person", () => resolve(message, "handoff", "Handed off. Someone on the team takes it from here."))));
    } else if (message.reply !== null) {
      parts.push(...replyEditor(message));
    }
  } else {
    parts.push(el("p", { className: "outcome", textContent: { approved: "Reply approved", discarded: "Suggestion discarded", "handed off": "Handed to a person" }[message.status] }));
    if (message.status === "approved") parts.push(el("p", { className: "final-reply", textContent: message.reply }));
    const slot = message.appointmentId && findSlot(message.appointmentId);
    if (message.status === "approved" && slot?.open) parts.push(el("div", { className: "fit inline" }, el("div", { className: "fit-inner" }, ...fitContent(slot, "h3"))));
  }
  reader.replaceChildren(...parts);
}

function replyEditor(message) {
  const input = el("textarea", { id: "reply", rows: 5, maxLength: 1000, value: drafts.get(message.id) ?? message.reply });
  input.addEventListener("input", () => drafts.set(message.id, input.value));
  return [
    el("label", { htmlFor: "reply", textContent: "Suggested reply" }), input,
    el("div", { className: "actions" },
      button("Approve reply", () => {
        if (!input.value.trim()) {
          toast("Write a reply before approving it.");
          input.focus();
          return;
        }
        resolve(message, "approve", "Reply approved. Nothing was sent, because this is a demo.", input.value);
      }),
      button("Discard", () => resolve(message, "discard", "Suggestion discarded."), "quiet"))
  ];
}

async function resolve(message, action, text, reply) {
  const result = await act(`/messages/${message.id}`, { action, reply });
  if (!result) return;
  render();
  const slot = result.openedSlot && findSlot(result.openedSlot);
  toast(slot ? `Reply approved. Chair ${slot.chair} is now open at ${clock(slot.start)}.` : text);
  reader.focus({ preventScroll: true });
}

function selectMessage(id) {
  selectedMessage = id;
  changingTopic = false;
  renderMessages();
  renderReader();
  reader.focus({ preventScroll: true });
  if (window.matchMedia("(max-width: 860px)").matches) reader.scrollIntoView({ block: "start" });
}

function render() {
  if (!state) return;
  renderBoard();
  renderNext();
  renderFit();
  renderMessages();
  renderReader();
}

$("own").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = $("own-text");
  const error = $("own-error");
  error.textContent = input.value.trim() ? "" : "Write a message first.";
  if (error.textContent) return input.focus();
  const submit = event.target.querySelector("button");
  submit.disabled = true;
  submit.textContent = "Sorting";
  const result = await act("/messages", { message: input.value });
  submit.disabled = false;
  submit.textContent = "Send to the inbox";
  if (!result) return;
  input.value = "";
  render();
  selectMessage(result.messageId);
});

$("reset").addEventListener("click", async () => {
  if (!await act("/reset", {})) return;
  selectedSlot = null;
  selectedMessage = state.messages[0].id;
  drafts.clear();
  render();
  toast("");
  $("main").scrollIntoView();
});

load();
