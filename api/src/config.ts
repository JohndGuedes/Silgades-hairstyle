function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`);
  return value;
}

/*
 * Trava entre ambientes: o local nunca abre o banco real, e a produção nunca abre o de teste.
 * APP_ENV vem de .env.local ou .env.prod.
 */
const appEnv = process.env.APP_ENV ?? '';
const dbName = new URL(required('DATABASE_URL')).pathname.slice(1);
if (appEnv === 'local' && dbName !== 'salao_teste') throw new Error(`Ambiente local apontando para o banco "${dbName}"`);
if (appEnv === 'prod' && dbName === 'salao_teste') throw new Error('Produção apontando para o banco de teste');

export const config = {
  port: Number(process.env.PORT ?? 3333),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:4200')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  /** Services ID do "Sign in with Apple" (ex.: com.silguedes.web). Vazio desativa o login com Apple. */
  appleClientId: process.env.APPLE_CLIENT_ID || '',
  /** SMTP para e-mails (código de "esqueci a senha"), ex.: smtps://usuario:senha@smtp.gmail.com:465 */
  smtpUrl: process.env.SMTP_URL || '',
  mailFrom: process.env.MAIL_FROM || 'Sil Guedes <no-reply@localhost>',
  /** Admin do sistema (tudo, inclusive cargos e logs). A conta com esse e-mail vira admin ao iniciar e ao entrar. */
  systemAdminEmail: (process.env.SYSTEM_ADMIN_EMAIL || '').trim(),
  /** Responsável pelos dados (LGPD), mostrado na política de privacidade. */
  privacyController: (process.env.PRIVACY_CONTROLLER_NAME || '').trim(),
  privacyEmail: (process.env.PRIVACY_CONTACT_EMAIL || '').trim(),
  /** Endereço público do app (links nos e-mails e na prévia de compartilhamento). */
  appUrl: (process.env.APP_URL || 'https://silguedes.com.br').replace(/\/$/, ''),
  /** Endereço público da API (link do .ics nos e-mails). */
  apiUrl: (process.env.API_URL || 'https://api.silguedes.com.br').replace(/\/$/, ''),
  timezone: process.env.SALON_TIMEZONE || 'America/Sao_Paulo',
};
