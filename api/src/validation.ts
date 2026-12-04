import { z } from 'zod';

/*
 * Regras de cadastro (nome, WhatsApp, senha, e-mail). As mesmas regras existem no app
 * (web/src/app/core/validation.ts) para avisar na hora; aqui é a palavra final.
 * Toda mensagem de erro vai em português direto para a tela (ver http.ts).
 */

/** DDDs brasileiros em uso. */
const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47,
  48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87,
  88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

/** Partículas que ficam minúsculas no meio do nome. */
const PARTICLES = new Set(['da', 'das', 'de', 'do', 'dos', 'e', 'di', 'du', 'del', 'van', 'von']);

/** Senhas fáceis demais (comparadas em minúsculas). */
const COMMON_PASSWORDS = new Set([
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '12341234', '11223344',
  'password', 'password1', 'passw0rd', 'senha123', 'senha1234', 'senha12345', 'mudar123', 'abc12345',
  'abcd1234', 'qwerty12', 'qwerty123', 'asdf1234', 'iloveyou', 'admin123', 'teste123', 'brasil123',
  '1q2w3e4r', '1q2w3e4r5t', 'q1w2e3r4', 'a1b2c3d4', 'salao123',
]);

/** `surname`: exige nome e sobrenome (cadastro da cliente). A dona pode cadastrar só o primeiro nome. */
export function nameError(raw: string, surname = true): string | null {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length < (surname ? 3 : 2)) return surname ? 'Informe seu nome completo.' : 'Informe o nome da cliente.';
  if (name.length > 60) return 'Nome muito longo (máximo 60 caracteres).';
  if (!/^[\p{L}][\p{L}'’.\- ]*$/u.test(name)) return 'Use só letras no nome (sem números ou símbolos).';
  const words = name.split(' ').filter((w) => /\p{L}/u.test(w));
  if (surname && words.length < 2) return 'Informe nome e sobrenome.';
  if (/(\p{L})\1\1/iu.test(name)) return 'Confira o nome: tem letras repetidas demais.';
  return null;
}

/**
 * "  joão DA   silva " → "João da Silva". Corrige palavra por palavra quando ela veio toda
 * minúscula ou toda maiúscula; grafias mistas de propósito ("McDonald") ficam como estão.
 */
export function normalizeName(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w, i) => {
      const lower = w.toLowerCase();
      if (w !== lower && w !== w.toUpperCase()) return w;
      if (i > 0 && PARTICLES.has(lower)) return lower;
      return lower.replace(/(^|[-'’])(\p{L})/gu, (_m, sep, l) => sep + l.toUpperCase());
    })
    .join(' ');
}

/** Só dígitos, sem o 55 do país nem o 0 de longa distância. */
export function phoneDigits(raw: string): string {
  let d = raw.replace(/\D/g, '');
  if (d.length === 13 && d.startsWith('55')) d = d.slice(2);
  if (d.length === 12 && d.startsWith('0')) d = d.slice(1);
  return d;
}

export function phoneError(raw: string): string | null {
  const d = phoneDigits(raw);
  if (d.length !== 11) return 'Informe o celular com DDD: (11) 98765-4321.';
  if (!DDDS.has(Number(d.slice(0, 2)))) return 'DDD inválido.';
  if (d[2] !== '9') return 'Informe um número de celular (começa com 9 depois do DDD).';
  const sub = d.slice(3);
  if (/^(\d)\1+$/.test(sub) || '0123456789012'.includes(sub) || '9876543210987'.includes(sub)) {
    return 'Esse número não parece real. Confira o celular.';
  }
  return null;
}

/** Qualquer caractere que não é letra, número nem espaço: ! @ # $ % & * ( ) - _ . , ; ? etc. */
const SYMBOL = /[^\p{L}\p{N}\s]/u;

export function passwordError(password: string, email = ''): string | null {
  if (password.length < 8) return 'A senha precisa de pelo menos 8 caracteres.';
  if (password.length > 64) return 'A senha pode ter no máximo 64 caracteres.';
  if (!/\p{L}/u.test(password)) return 'Use pelo menos uma letra na senha.';
  if (!/\p{N}/u.test(password)) return 'Use pelo menos um número na senha.';
  if (!SYMBOL.test(password)) return 'Use pelo menos um símbolo na senha (por exemplo ! @ # $ % &).';
  if (/^(.)\1+$/.test(password) || COMMON_PASSWORDS.has(password.toLowerCase())) {
    return 'Essa senha é fácil de adivinhar. Escolha outra.';
  }
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  if (local.length >= 4 && password.toLowerCase().includes(local)) return 'A senha não pode conter seu e-mail.';
  return null;
}

/** Valida com uma função "xError" e devolve a mensagem dela (em português) se falhar. */
function checked(fn: (v: string) => string | null) {
  return (v: string, ctx: z.RefinementCtx) => {
    const msg = fn(v);
    if (msg) ctx.addIssue({ code: 'custom', message: msg });
  };
}

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .superRefine((v, ctx) => {
    if (v.length > 200 || !z.email().safeParse(v).success) ctx.addIssue({ code: 'custom', message: 'E-mail inválido.' });
  });

export const nameSchema = z.string().superRefine(checked(nameError)).transform(normalizeName);
/** Cliente cadastrada pela dona: basta o primeiro nome. */
export const clientNameSchema = z
  .string()
  .superRefine(checked((v) => nameError(v, false)))
  .transform(normalizeName);

/** WhatsApp opcional: vazio vira null; preenchido precisa ser um celular válido (salvo só com dígitos). */
export const optionalPhoneSchema = z
  .string()
  .nullish()
  .transform((v) => (v ?? '').trim())
  .superRefine((v, ctx) => {
    if (v) checked(phoneError)(v, ctx);
  })
  .transform((v) => (v ? phoneDigits(v) : null));
