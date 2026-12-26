// "Outro jeito": escolhe a próxima técnica possível para a mesma troca, sem
// repetir as que você já ouviu. Acabaram? Começa de novo.
export class MixChoice {
  constructor() { this.heard = new Set(); }

  // make(id) → plano com essa técnica (ou com outra, se ela não couber aqui).
  next(plan, make) {
    this.heard.add(plan.style);
    for (const list of [plan.others.filter((id) => !this.heard.has(id)), plan.others]) {
      for (const id of list) {
        const other = make(id);
        if (other?.style !== id) continue;
        if (list === plan.others) this.heard = new Set([plan.style]);
        return other;
      }
    }
    return null;
  }
}
