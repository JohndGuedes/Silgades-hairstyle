import { longDate, whatsappLink } from './format';
import { Appointment, Settings } from './models';

/*
 * Mensagens de WhatsApp para a cliente (fase de testes). A dona toca no botão, o WhatsApp abre
 * com o texto pronto e ela só envia. Nada sai sozinho.
 */

export type WaKind = 'confirm' | 'reminder';

/** Campos que a dona pode usar nos modelos (Ajustes). */
export const WA_FIELDS: { key: string; label: string }[] = [
  { key: '{nome}', label: 'primeiro nome da cliente' },
  { key: '{servico}', label: 'serviço' },
  { key: '{profissional}', label: 'profissional' },
  { key: '{data}', label: 'dia ("segunda-feira, 7 de dezembro")' },
  { key: '{hora}', label: 'hora de início' },
  { key: '{salao}', label: 'nome do salão' },
  { key: '{endereco}', label: 'endereço' },
  { key: '{link}', label: 'link para ver/remarcar' },
];

export const WA_DEFAULTS: Record<WaKind, string> = {
  confirm: [
    'Olá, {nome}! 😊',
    'Seu horário na *{salao}* está confirmado:',
    '',
    '✂️ {servico} com {profissional}',
    '📅 {data}',
    '🕘 {hora}',
    '📍 {endereco}',
    '',
    'Precisa remarcar ou cancelar? Me avise aqui ou entre no app:',
    '{link}',
    'Até lá! 💕',
  ].join('\n'),
  reminder: [
    'Bom dia, {nome}! ☀️',
    'Passando para lembrar do seu horário *hoje às {hora}*:',
    '',
    '✂️ {servico} com {profissional}',
    '📍 {endereco}',
    '',
    'Te esperamos! Se não puder vir, é só avisar por aqui. 💕',
  ].join('\n'),
};

export function waTemplate(kind: WaKind, s: Settings | null) {
  const custom = kind === 'confirm' ? s?.waConfirmTemplate : s?.waReminderTemplate;
  return custom?.trim() || WA_DEFAULTS[kind];
}

/** Preenche o modelo com os dados do agendamento. Linhas que ficaram vazias (ex.: sem endereço) somem. */
export function waMessage(kind: WaKind, a: Appointment, s: Settings | null) {
  const date = longDate(a.date);
  const values: Record<string, string> = {
    '{nome}': a.client.name.split(' ')[0],
    '{servico}': a.service.name,
    '{profissional}': a.professional.name,
    '{data}': date.charAt(0).toUpperCase() + date.slice(1),
    '{hora}': a.time,
    '{salao}': s?.salonName ?? 'salão',
    '{endereco}': s?.address ?? '',
    '{link}': `${location.origin}/meus-horarios`,
  };
  return waTemplate(kind, s)
    .split('\n')
    .filter((line) => !/\{endereco\}/.test(line) || values['{endereco}'])
    .map((line) => line.replace(/\{\w+\}/g, (k) => values[k] ?? k))
    .join('\n');
}

/**
 * Link que abre o WhatsApp na conversa da cliente com a mensagem já escrita.
 * Usa o endereço final (api.whatsapp.com/send) e não o wa.me: o redirecionamento do wa.me
 * troca alguns emojis por "?" (principalmente no WhatsApp Web e no do computador).
 */
export function waSendLink(phone: string | null, text: string) {
  const base = whatsappLink(phone);
  if (!base) return null;
  const digits = base.slice(base.lastIndexOf('/') + 1);
  return `https://api.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(text)}`;
}
