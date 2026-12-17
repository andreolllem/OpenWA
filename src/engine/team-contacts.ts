/**
 * Contatos da Equipe fora do grupo (17/12/2026, pedido do André): ele manda o
 * cartão de contato à Sophie, o app pergunta e, com o "sim", a pessoa é guardada
 * aqui. O número nunca sai do container: a página recebe só o nome e um código
 * do cartão, e as respostas da API, só nomes e estados.
 */
import { randomBytes } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import type { MentionCandidate } from './group-mentions';

export interface ParsedCard {
  name: string;
  /** Só dígitos, com DDI. */
  number?: string;
}

const NAME_MAX = 60;

function unescapeVcard(v: string): string {
  return v.replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ').trim();
}

/** Nome (FN, senão N) e o número do WhatsApp (waid, senão o TEL com 10+ dígitos). */
export function parseVcard(text: string): ParsedCard | null {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  let name = '';
  let nField = '';
  let waid = '';
  let tel = '';
  for (const line of lines) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).toUpperCase();
    const value = line.slice(i + 1);
    if (key === 'FN' || key.startsWith('FN;')) name = unescapeVcard(value);
    else if (key === 'N' || key.startsWith('N;')) nField = unescapeVcard(value.split(';').filter(Boolean).reverse().join(' '));
    else if (key.startsWith('TEL') || key.includes('.TEL')) {
      const w = /waid=(\d{8,15})/i.exec(line)?.[1];
      if (w && !waid) waid = w;
      const digits = value.replace(/\D/g, '');
      if (!tel && digits.length >= 10 && digits.length <= 15) tel = digits;
    }
  }
  const finalName = (name || nField).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  if (!finalName) return null;
  const number = waid || tel || undefined;
  return number ? { name: finalName, number } : { name: finalName };
}

export interface SavedContact {
  name: string;
  /** numero@c.us */
  id: string;
  aliases?: string[];
  savedAt: number;
}

const CARD_TTL_MS = 30 * 60_000;
const TOKEN_LETTERS = 'abcdefghijkmnpqrstuvwxyz';

export class TeamContacts {
  private readonly pending = new Map<string, { card: ParsedCard; at: number }>();

  constructor(private readonly file: string) {}

  /** Guarda o cartão por 30 min e devolve o código que vai ao app no lugar do número. */
  holdCard(card: ParsedCard, now = Date.now()): string {
    for (const [k, v] of this.pending) if (now - v.at > CARD_TTL_MS) this.pending.delete(k);
    // Só letras: sequência de dígitos parece número de telefone e o app recusa a mensagem.
    const token = Array.from(randomBytes(12), (b) => TOKEN_LETTERS[b % TOKEN_LETTERS.length]).join('');
    this.pending.set(token, { card, at: now });
    return token;
  }

  takeCard(token: string, now = Date.now()): ParsedCard | null {
    const held = this.pending.get(token);
    if (!held || now - held.at > CARD_TTL_MS || !held.card.number) return null;
    this.pending.delete(token);
    return held.card;
  }

  list(): SavedContact[] {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf-8')) as { contacts?: SavedContact[] };
      return Array.isArray(parsed.contacts) ? parsed.contacts : [];
    } catch {
      return [];
    }
  }

  private write(contacts: SavedContact[]): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ contacts }, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  /** Mesmo nome = troca o número (cartão novo da mesma pessoa). */
  save(name: string, id: string, aliases: string[], now = Date.now()): void {
    const key = name.toLowerCase();
    const rest = this.list().filter((c) => c.name.toLowerCase() !== key && c.id !== id);
    this.write([...rest, { name, id, ...(aliases.length ? { aliases } : {}), savedAt: now }].slice(-200));
  }

  /** O LID que o WhatsApp não deu ao guardar, aprendido quando a pessoa escreve. */
  addAlias(id: string, alias: string): void {
    const all = this.list();
    const c = all.find((x) => x.id === id);
    if (!c || c.id === alias || c.aliases?.includes(alias)) return;
    c.aliases = [...(c.aliases ?? []), alias];
    this.write(all);
  }

  remove(name: string): boolean {
    const key = name.toLowerCase();
    const all = this.list();
    const rest = all.filter((c) => c.name.toLowerCase() !== key);
    if (rest.length === all.length) return false;
    this.write(rest);
    return true;
  }

  candidates(): MentionCandidate[] {
    return this.list().map((c) => ({ id: c.id, labels: [c.name], ...(c.aliases?.length ? { aliases: c.aliases } : {}) }));
  }
}

/** Grupo + guardados; quem está nos dois fica só com o do grupo. */
export function mergeCandidates(group: MentionCandidate[], saved: MentionCandidate[]): MentionCandidate[] {
  const ids = new Set(group.flatMap((c) => [c.id, ...(c.aliases ?? [])]));
  return [...group, ...saved.filter((s) => ![s.id, ...(s.aliases ?? [])].some((i) => ids.has(i)))];
}
