import path from 'node:path';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import { extractText, getDocumentProxy } from 'unpdf';
import { HttpError } from './http.js';

/*
 * Leitura automática do comprovante do Pix, toda neste servidor (nada vai para outras empresas).
 * Confere se o que está escrito faz sentido: valor, quem recebeu, data e se já foi usado.
 * NÃO prova que o dinheiro caiu (comprovante pode ser falso): quem confirma é a dona, no banco.
 */

export type CheckState = 'ok' | 'fail' | 'unknown';
export interface Check {
  key: 'amount' | 'recipient' | 'date' | 'done' | 'unique';
  state: CheckState;
  text: string;
}
export type Verdict = 'ok' | 'alert' | 'review';

// ---------- Arquivo → texto ----------
const langPath = path.dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/por/package.json')) + '/4.0.0_best_int';

/** Uma leitura por vez: é pesada e este computador também atende o site. */
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

async function ocr(image: Buffer): Promise<string> {
  const worker = await createWorker('por', 1, { langPath, gzip: true, cacheMethod: 'none' });
  let timer: NodeJS.Timeout | undefined;
  try {
    const limit = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error('OCR demorou demais')), 30_000)));
    return (await Promise.race([worker.recognize(image), limit])).data.text;
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

/** Confere o tipo pelo conteúdo (não pela extensão), prepara para guardar e lê o texto. */
export async function readReceipt(raw: Buffer): Promise<{ file: Buffer; mime: 'image/jpeg' | 'application/pdf'; text: string }> {
  if (raw.subarray(0, 5).toString('latin1') === '%PDF-') {
    let text = '';
    try {
      const pdf = await getDocumentProxy(new Uint8Array(raw));
      if (pdf.numPages > 5) throw new HttpError(400, 'O PDF tem páginas demais. Envie só o comprovante.');
      text = (await extractText(pdf, { mergePages: true })).text;
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(400, 'Não deu para abrir esse PDF. Tente um print do comprovante.');
    }
    return { file: raw, mime: 'application/pdf', text };
  }
  let file: Buffer;
  let forOcr: Buffer;
  try {
    // Regrava a imagem: garante que é mesmo uma foto e tira os dados escondidos (ex.: localização).
    const opts = { limitInputPixels: 50_000_000 };
    file = await sharp(raw, opts).rotate().flatten({ background: '#fff' }).resize({ width: 2000, height: 4000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    // Sem realce de contraste: em fundo branco ele só aumenta o ruído e atrapalha a leitura.
    // Comprovante de tema escuro: inverte, porque a leitura é feita para letra escura em fundo claro.
    const dark = (await sharp(file).grayscale().stats()).channels[0].mean < 110;
    forOcr = await sharp(raw, opts).rotate().flatten({ background: '#fff' }).resize({ width: 1100, height: 5000, fit: 'inside' }).grayscale().negate(dark).png().toBuffer();
  } catch {
    throw new HttpError(400, 'Envie uma imagem (JPG ou PNG) ou um PDF do comprovante.');
  }
  // Não conseguiu ler: segue sem texto e a dona confere no olho.
  const text = await oneAtATime(() => ocr(forOcr)).catch((e) => (console.error('OCR:', e.message), ''));
  return { file, mime: 'image/jpeg', text };
}

// ---------- Texto → conferência ----------
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const alnum = (s: string) => fold(s).replace(/[^a-z0-9]/g, '');
const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, ' ');
const br = (iso: string) => iso.split('-').reverse().join('/');

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Datas escritas no texto (07/12/2026, 7 dez 2026, 7 de dezembro de 2026), em AAAA-MM-DD. */
export function findDates(text: string): string[] {
  const t = fold(text);
  const out: string[] = [];
  const add = (y: number, m: number, d: number) => {
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) out.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  };
  for (const m of t.matchAll(/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})(?!\d)/g)) add(+m[3], +m[2], +m[1]);
  for (const m of t.matchAll(/(?<!\d)(\d{1,2})[\s/.-]*(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?[\s/.,-]*(?:de\s+)?(20\d{2})(?!\d)/g))
    add(+m[3], MONTHS.indexOf(m[2]) + 1, +m[1]);
  return [...new Set(out)];
}

/** Valores em reais, em centavos. */
export function findAmounts(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/(?:R\s?[$S5]\s*)(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.:]\s?(\d{2}))?(?!\d)/gi)) {
    out.push(Number(m[1].replace(/\./g, '')) * 100 + Number(m[2] ?? 0));
  }
  return [...new Set(out)];
}

/** ID da transação Pix (E + banco + data + código). Letras que a leitura confunde viram números. */
export function findE2e(text: string): string | null {
  const m = text.replace(/\s+/g, '').match(/E\d{8}20\d{10}[A-Za-z0-9]{11}/);
  return m ? m[0].toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1') : null;
}

export interface Expected {
  amountCents: number;
  pixKey: string;
  pixName: string;
  txid: string;
  /** Dia em que o agendamento foi feito e hoje (AAAA-MM-DD, fuso do salão). */
  bookedOn: string;
  today: string;
  /** O mesmo arquivo ou a mesma transação já apareceu em outro agendamento. */
  reused: boolean;
}

export function analyze(text: string, x: Expected): { verdict: Verdict; checks: Check[] } {
  const checks: Check[] = [];
  const add = (key: Check['key'], state: CheckState, t: string) => checks.push({ key, state, text: t });
  const flat = alnum(text);
  const words = fold(text).split(/[^a-z0-9]+/);

  const amounts = findAmounts(text).filter((v) => v > 0);
  if (amounts.includes(x.amountCents)) add('amount', 'ok', `Valor correto: ${brl(x.amountCents)}`);
  else if (amounts.length) add('amount', 'fail', `Valor diferente: aparece ${amounts.slice(0, 2).map(brl).join(' e ')}, o esperado é ${brl(x.amountCents)}`);
  else add('amount', 'unknown', 'Não deu para ler o valor');

  // Vale a chave, o código deste agendamento ou o nome ("Sil" confere com "Silvana").
  const name = fold(x.pixName).split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const byKey = flat.includes(alnum(x.pixKey)) || flat.includes(alnum(x.txid));
  const byName = name.length > 0 && name.every((n) => words.some((w) => w.startsWith(n)));
  if (byKey || byName) add('recipient', 'ok', byKey ? 'A chave Pix é a do salão' : 'O nome de quem recebeu confere');
  else add('recipient', 'unknown', 'Não achei o nome nem a chave do salão');

  const dates = findDates(text);
  if (dates.some((d) => d >= x.bookedOn && d <= x.today)) add('date', 'ok', 'A data confere com o agendamento');
  else if (dates.length) add('date', 'fail', `Data estranha: ${br(dates[0])}, e o agendamento foi feito em ${br(x.bookedOn)}`);
  else add('date', 'unknown', 'Não deu para ler a data');

  // Pix agendado ainda não saiu da conta de quem paga.
  const t = fold(text);
  if (/(pix|pagamento|transferencia|transacao)\s+agendad|agendamento\s+(de|do)?\s*(pix|pagamento|transferencia)|agendado\s+para/.test(t))
    add('done', 'fail', 'Parece um Pix agendado, que ainda não foi pago');
  else if (/nao\s+(foi\s+)?(realizad|conclu|efetuad)|cancelad|estornad|devolvid|em\s+(analise|processamento)/.test(t))
    add('done', 'fail', 'O comprovante diz que o Pix não foi concluído');
  else if (/pix|comprovante|transferencia/.test(t)) add('done', 'ok', 'É um comprovante de Pix ou transferência');
  else add('done', 'unknown', 'Não parece um comprovante de Pix');

  if (x.reused) add('unique', 'fail', 'Este comprovante já foi usado em outro agendamento');

  const verdict = checks.some((c) => c.state === 'fail') ? 'alert' : checks.every((c) => c.state === 'ok') ? 'ok' : 'review';
  return { verdict, checks };
}
