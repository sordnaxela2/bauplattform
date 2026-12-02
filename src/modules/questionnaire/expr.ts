/**
 * Sicherer arithmetischer Ausdrucksauswerter für Mengenregeln (kein eval).
 * Grammatik: expr := term (('+'|'-') term)* ; term := factor (('*'|'/') factor)* ;
 * factor := number | identifier | '(' expr ')' | ('min'|'max'|'round'|'ceil') '(' expr (',' expr)* ')'
 * Unbekannte oder nicht beantwortete Variablen → Ergebnis null ("noch nicht bekannt").
 */
import Decimal from "decimal.js";

type Tok = { t: "num"; v: string } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9]/.test(c)) {
      const m = /^\d+(\.\d+)?/.exec(src.slice(i))!;
      out.push({ t: "num", v: m[0] }); i += m[0].length; continue;
    }
    if (/[a-zA-Z_]/.test(c)) {
      let j = i; while (j < src.length && /[a-zA-Z0-9_]/.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j) }); i = j; continue;
    }
    if ("+-*/(),".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    throw new Error(`Ungültiges Zeichen im Ausdruck: ${c}`);
  }
  return out;
}

class Unknown extends Error {}
const FUNCS = new Set(["min", "max", "round", "ceil"]);

export function evaluateExpr(src: string, vars: Record<string, unknown>): Decimal | null {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string) => {
    const t = toks[p++];
    if (!t || (v && t.v !== v)) throw new Error(`Erwartet '${v}' in Ausdruck ${src}`);
    return t;
  };
  function expr(): Decimal {
    let l = term();
    while (peek()?.t === "op" && (peek()!.v === "+" || peek()!.v === "-")) {
      const op = eat().v; const r = term(); l = op === "+" ? l.add(r) : l.sub(r);
    }
    return l;
  }
  function term(): Decimal {
    let l = factor();
    while (peek()?.t === "op" && (peek()!.v === "*" || peek()!.v === "/")) {
      const op = eat().v; const r = factor();
      if (op === "/" && r.isZero()) throw new Unknown();
      l = op === "*" ? l.mul(r) : l.div(r);
    }
    return l;
  }
  function factor(): Decimal {
    const t = eat();
    if (t.t === "num") return new Decimal(t.v);
    if (t.t === "op" && t.v === "(") { const v = expr(); eat(")"); return v; }
    if (t.t === "op" && t.v === "-") return factor().neg();
    if (t.t === "id") {
      if (FUNCS.has(t.v) && peek()?.v === "(") {
        eat("("); const args = [expr()];
        while (peek()?.v === ",") { eat(","); args.push(expr()); }
        eat(")");
        switch (t.v) {
          case "min": return Decimal.min(...args);
          case "max": return Decimal.max(...args);
          case "round": return args[0].toDecimalPlaces(args[1]?.toNumber() ?? 0, Decimal.ROUND_HALF_UP);
          case "ceil": return args[0].ceil();
        }
      }
      const raw = vars[t.v];
      if (raw === undefined || raw === null || raw === "" || raw === "__unknown__") throw new Unknown();
      if (typeof raw === "boolean") return new Decimal(raw ? 1 : 0);
      const n = typeof raw === "number" ? raw : Number(String(raw).replace(",", "."));
      if (!Number.isFinite(n)) throw new Unknown();
      return new Decimal(n);
    }
    throw new Error(`Unerwartetes Token in Ausdruck ${src}`);
  }
  try {
    const v = expr();
    if (p !== toks.length) throw new Error(`Überzählige Zeichen in Ausdruck ${src}`);
    return v;
  } catch (e) {
    if (e instanceof Unknown) return null;
    throw e;
  }
}
