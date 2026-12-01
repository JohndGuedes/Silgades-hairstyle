import nodemailer from 'nodemailer';
import { config } from './config.js';

/**
 * Envio de e-mail por SMTP (Gmail com senha de app, Resend, Brevo...).
 * Sem SMTP_URL configurado (desenvolvimento), o e-mail é só impresso no terminal da API.
 */
const transport = config.smtpUrl ? nodemailer.createTransport(config.smtpUrl) : null;

export async function sendMail(to: string, subject: string, text: string, html: string) {
  if (!transport) {
    console.log(`\n[e-mail não enviado: SMTP_URL vazio]\nPara: ${to}\nAssunto: ${subject}\n${text}\n`);
    return;
  }
  await transport.sendMail({ from: config.mailFrom, to, subject, text, html });
}
