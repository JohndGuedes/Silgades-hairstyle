/*
 * Regras de cadastro, iguais às do servidor (api/src/validation.ts).
 * Aqui servem para avisar na hora; o servidor confere de novo.
 */

const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47,
  48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87,
  88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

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

/** Máscara enquanto digita: "92999756394" → "(92) 99975-6394". */
export function maskPhone(raw: string): string {
  const d = phoneDigits(raw).slice(0, 11);
  if (!d) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Requisitos da senha, para mostrar marcados conforme a pessoa digita. */
export function passwordChecks(password: string) {
  return {
    length: password.length >= 8 && password.length <= 64,
    letter: /\p{L}/u.test(password),
    number: /\p{N}/u.test(password),
    symbol: SYMBOL.test(password),
  };
}

export type PasswordStrength = 'fraca' | 'media' | 'forte';

/**
 * Fraca: falta alguma regra ou é fácil de adivinhar. Média: cumpre todas.
 * Forte: cumpre todas e tem 12+ caracteres ou mistura maiúsculas e minúsculas.
 */
export function passwordStrength(password: string, email = ''): PasswordStrength | null {
  if (!password) return null;
  if (passwordError(password, email)) return 'fraca';
  const mixedCase = /\p{Lu}/u.test(password) && /\p{Ll}/u.test(password);
  return password.length >= 12 || mixedCase ? 'forte' : 'media';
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
