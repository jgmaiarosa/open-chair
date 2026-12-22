// Conta usos por chave (por exemplo, um visitante) dentro de uma janela de tempo.
// Fica na memória: zera ao reiniciar e só vale para UM processo do servidor.
export function createLimiter({ max, windowMs, now = Date.now }) {
  const entries = new Map();

  return {
    take(key) {
      const time = now();
      // Evita que a lista cresça para sempre.
      if (entries.size > 5000) {
        for (const [k, entry] of entries) if (entry.resetAt <= time) entries.delete(k);
      }
      let entry = entries.get(key);
      if (!entry || entry.resetAt <= time) {
        entry = { count: 0, resetAt: time + windowMs };
        entries.set(key, entry);
      }
      if (entry.count >= max) return false;
      entry.count += 1;
      return true;
    }
  };
}
