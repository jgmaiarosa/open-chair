// Dados 100% inventados, copiados para cada visitante novo.
// Horários em minutos desde a meia-noite. Toda consulta dura uma hora.
const at = (hour) => hour * 60;

// [cadeira, início, paciente, consulta]. Sem paciente = horário vago.
export const APPOINTMENTS = [
  [1, at(8), "Maya", "Check-up"],
  [1, at(9), "Theo", "Filling"],
  [1, at(10), "Iris", "Crown"],
  [1, at(11), "Lucas", "Check-up"],
  [1, at(13), "Omar", "Cleaning"],
  [1, at(14), "Dana", "Filling"],
  [1, at(15), "Priya", "Root canal"],
  [1, at(16), "Otto", "Cleaning"],
  [2, at(8), "Ben", "Cleaning"],
  [2, at(9), "Zoe", "Cleaning"],
  [2, at(10), null, null],
  [2, at(11), "Hugo", "Cleaning"],
  [2, at(13), "Lena", "Check-up"],
  [2, at(14), "Marcus", "Whitening"],
  [2, at(15), "Ada", "Cleaning"],
  [2, at(16), "Felix", "Filling"],
  [3, at(8), "Nina", "Root canal"],
  [3, at(9), "Paulo", "Check-up"],
  [3, at(10), "Ruth", "Filling"],
  [3, at(11), "Kai", "Cleaning"],
  [3, at(13), "Vera", "Crown"],
  [3, at(14), "Ines", "Check-up"],
  [3, at(15), "Jonah", "Cleaning"],
  [3, at(16), "Elsa", "Filling"]
];

// [nome, consulta, pode de manhã, pode à tarde, dias esperando]
export const WAITLIST = [
  ["Sam", "Check-up", 1, 1, 21],
  ["Alex", "Cleaning", 1, 0, 12],
  ["Jamie", "Filling", 0, 1, 9],
  ["Noor", "Cleaning", 1, 1, 5]
];

// appointment: [cadeira, início] da consulta de quem escreveu, quando existe.
export const MESSAGES = [
  { from: "Dana", time: "7:42", appointment: [1, at(14)], text: "Hi, something came up at work and I need to cancel my filling today at 2. Sorry for the short notice!" },
  { from: "Unknown number", time: "7:50", text: "My jaw is swollen since last night and I'm in a lot of pain. What should I do?" },
  { from: "Jonah", time: "7:55", appointment: [3, at(15)], text: "Can I move my cleaning to a different day? 3 o'clock doesn't work anymore." },
  { from: "Website form", time: "8:03", text: "I just moved to the area and I'd like to book a check-up for me and my son." },
  { from: "Vera", time: "8:10", text: "Hello, do you accept my insurance for a crown?" }
];
