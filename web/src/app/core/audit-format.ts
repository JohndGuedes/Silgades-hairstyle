import { AuditEntry, ROLE_LABEL, Role } from './models';
import { formatMoney, STATUS_LABEL } from './format';

const METHOD: Record<string, string> = {
  email: 'com e-mail e senha',
  google: 'com Google',
  apple: 'com Apple',
  reset: 'depois de trocar a senha',
};

/** Frase curta do que aconteceu ("Entrou com Google", "Remarcou agendamento"). */
export function actionText(e: AuditEntry): string {
  const d = (e.details ?? {}) as Record<string, any>;
  switch (e.action) {
    case 'login':
      return `Entrou ${METHOD[d['method']] ?? ''}`.trim();
    case 'login_failed':
      return 'Errou a senha';
    case 'register':
      return `Criou a conta ${METHOD[d['method']] ?? ''}`.trim();
    case 'password_reset':
      return 'Trocou a senha pelo código';
    case 'profile_update':
      return 'Atualizou o perfil';
    case 'appointment_create':
      return d['byStaff'] ? 'Agendou para uma cliente' : 'Agendou';
    case 'appointment_cancel':
      return 'Cancelou um agendamento';
    case 'appointment_reschedule':
      return 'Remarcou um agendamento';
    case 'appointment_status':
      return `Marcou como "${STATUS_LABEL[d['status'] as keyof typeof STATUS_LABEL] ?? d['status']}"`;
    case 'appointment_delete':
      return 'Removeu um agendamento cancelado';
    case 'client_create':
      return 'Cadastrou uma cliente';
    case 'service_create':
      return `Criou o serviço (${formatMoney(d['priceCents'] ?? 0)})`;
    case 'service_update':
      return `Editou o serviço (${formatMoney(d['priceCents'] ?? 0)}${d['active'] === false ? ', inativo' : ''})`;
    case 'service_deactivate':
      return 'Desativou o serviço';
    case 'service_delete':
      return 'Excluiu o serviço';
    case 'professional_create':
      return 'Adicionou à equipe';
    case 'professional_update':
      return 'Editou a profissional';
    case 'professional_deactivate':
      return 'Desativou a profissional';
    case 'professional_delete':
      return 'Removeu da equipe';
    case 'hours_update':
      return 'Mudou a jornada';
    case 'time_off_create':
      return 'Bloqueou um período';
    case 'time_off_delete':
      return 'Removeu um bloqueio';
    case 'settings_update':
      return 'Mudou os ajustes do salão';
    case 'role_change':
      return `Mudou o cargo: ${d['from']} → ${d['to']}`;
    case 'user_merge':
      return `Juntou a conta "${d['merged']}" (${d['appointments'] ?? 0} agend.)`;
    case 'push_on':
      return 'Ativou as notificações no aparelho';
    case 'push_off':
      return 'Desativou as notificações no aparelho';
    case 'payment_claim':
      return 'Avisou que pagou por Pix';
    case 'payment_receipt':
      return `Enviou o comprovante do Pix (${d['verdict'] === 'ok' ? 'dados conferem' : d['verdict'] === 'alert' ? 'algo não bate' : 'leitura incompleta'})`;
    case 'payment_confirm':
      return 'Confirmou o pagamento';
    case 'payment_undo':
      return 'Desfez a confirmação do pagamento';
    case 'whatsapp_confirm':
      return 'Enviou a confirmação pelo WhatsApp';
    case 'whatsapp_reminder':
      return 'Enviou o lembrete do dia pelo WhatsApp';
    case 'closure_create': {
      const f = (v: unknown) => `${String(v).slice(8, 10)}/${String(v).slice(5, 7)}`;
      return `Fechou o salão (${f(d['from'])}${d['to'] !== d['from'] ? ' a ' + f(d['to']) : ''})`;
    }
    case 'closure_delete':
      return 'Reabriu dias fechados';
    case 'email_verified':
      return 'Confirmou o e-mail';
    case 'user_self_delete':
      return `Excluiu a própria conta (${d['appointments'] ?? 0} agend.${d['reason'] ? ': "' + d['reason'] + '"' : ''})`;
    case 'data_export':
      return 'Baixou os próprios dados';
    case 'logout':
      return 'Saiu do app';
    case 'session_revoke':
      return 'Encerrou uma sessão';
    case 'session_revoke_all':
      return `Desconectou de todos os aparelhos (${d['sessions'] ?? 0})`;
    case 'user_delete':
      return `Excluiu a conta (${d['appointments'] ?? 0} agend.)`;
    default:
      return e.action;
  }
}

/** Ações que merecem destaque (erro de senha, exclusão, troca de cargo). */
export const isAlert = (e: AuditEntry) =>
  ['login_failed', 'user_delete', 'user_self_delete', 'role_change', 'session_revoke_all'].includes(e.action);

/** "iPhone · Safari", "Windows · Chrome"... */
export function deviceText(ua: string | null): string {
  if (!ua) return '';
  const os = /iPhone|iPad/.test(ua)
    ? /iPad/.test(ua) ? 'iPad' : 'iPhone'
    : /Android/.test(ua)
      ? 'Android'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'Mac'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /SamsungBrowser/.test(ua)
      ? 'Samsung'
      : /CriOS|Chrome\//.test(ua)
        ? 'Chrome'
        : /FxiOS|Firefox\//.test(ua)
          ? 'Firefox'
          : /Safari\//.test(ua)
            ? 'Safari'
            : '';
  return [os, browser].filter(Boolean).join(' · ') || 'Outro aparelho';
}

const dt = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

/** "03/12/26 14:22" */
export const dateTime = (iso: string | null) => (iso ? dt.format(new Date(iso)) : '');

/** "agora", "há 5 min", "há 3 h", "há 2 dias", ou a data. */
export function ago(iso: string | null): string {
  if (!iso) return 'nunca';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const days = Math.round(h / 24);
  if (days < 30) return `há ${days} ${days === 1 ? 'dia' : 'dias'}`;
  return dateTime(iso).slice(0, 8);
}

export const roleLabel = (r: Role | null | undefined) => (r ? ROLE_LABEL[r] : '');
