function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`);
  return value;
}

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
  timezone: process.env.SALON_TIMEZONE || 'America/Sao_Paulo',
};
