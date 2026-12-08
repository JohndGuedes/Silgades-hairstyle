/*
 * Pix "copia e cola" estático (BR Code do Banco Central) com a chave do salão e o valor do serviço.
 * O dinheiro cai direto na conta da chave; não há aviso automático de pagamento, a dona confere no banco.
 */

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`;

/** Só letras sem acento, números e espaço, no tamanho máximo do padrão. */
const plain = (s: string, max: number) =>
  s.normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, max).trim().toUpperCase();

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), exigido no fim do código. */
export function crc16(s: string) {
  let crc = 0xffff;
  for (const ch of Buffer.from(s, 'utf8')) {
    crc ^= ch << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function pixCode(p: { key: string; name: string; city: string; amountCents: number; txid: string }) {
  const body =
    field('00', '01') +
    field('26', field('00', 'br.gov.bcb.pix') + field('01', p.key)) +
    field('52', '0000') +
    field('53', '986') +
    field('54', (p.amountCents / 100).toFixed(2)) +
    field('58', 'BR') +
    field('59', plain(p.name, 25) || 'SALAO') +
    field('60', plain(p.city, 15) || 'BRASIL') +
    field('62', field('05', p.txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***')) +
    '6304';
  return body + crc16(body);
}

/**
 * Normaliza a chave Pix (e-mail, CPF/CNPJ, celular +55 ou aleatória). Devolve null se não for válida.
 * Onze dígitos soltos contam como CPF; celular precisa vir com +55.
 */
export function normalizePixKey(raw: string): string | null {
  const k = raw.trim();
  if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(k)) return k.toLowerCase();
  if (k.includes('@')) return k.length <= 77 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k) ? k.toLowerCase() : null;
  if (!/^\+?[\d\s().\/-]+$/.test(k)) return null;
  const digits = k.replace(/\D/g, '');
  if (k.startsWith('+')) return /^55\d{10,11}$/.test(digits) ? `+${digits}` : null;
  return digits.length === 11 || digits.length === 14 ? digits : null;
}
