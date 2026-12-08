import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { errorHandler } from './http.js';
import { authRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { scheduleRouter } from './routes/schedule.js';
import { adminRouter } from './routes/admin.js';
import { calendarRouter } from './calendar.js';
import { pushRouter } from './push.js';
import { query } from './db.js';
import { requestLog, scheduleCleanup } from './request-log.js';
import { scheduleReminders } from './reminders.js';

const app = express();

// Atrás do Cloudflare Tunnel / ngrok o IP real vem no X-Forwarded-For.
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: config.corsOrigins }));
app.use(requestLog);
app.use(express.json({ limit: '100kb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

// Freia tentativas de senha: conta só tentativas que falharam, e só nas rotas de entrada.
// (/auth/me e /auth/config são chamadas a cada abertura do app e não podem ser limitadas aqui.)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' },
});
app.use(['/auth/login', '/auth/register', '/auth/google', '/auth/apple'], loginLimiter);
// Checagem de e-mail (diz se a conta existe): limite próprio, contando todas, para não virar varredura.
// Esqueci a senha: poucos pedidos de código e poucas tentativas por aparelho.
app.use(
  ['/auth/forgot', '/auth/reset', '/auth/verify-email'],
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' },
  }),
);
app.use(
  '/auth/check-email',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' },
  }),
);
app.use('/auth', authRouter);
app.use(catalogRouter);
app.use(scheduleRouter);
app.use(adminRouter);
app.use(calendarRouter);
app.use(pushRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Rota não encontrada' });
});
app.use(errorHandler);

// O admin do sistema (SYSTEM_ADMIN_EMAIL) sempre tem o cargo de admin, mesmo se alguém tirar.
if (config.systemAdminEmail) {
  const rows = await query(
    `UPDATE users SET role = 'admin' WHERE email_key(email::text) = email_key($1) AND role <> 'admin' RETURNING id`,
    [config.systemAdminEmail],
  );
  if (rows.length) console.log('Admin do sistema promovido.');
} else {
  console.warn('SYSTEM_ADMIN_EMAIL vazio: ninguém vira admin automaticamente.');
}

scheduleCleanup();
scheduleReminders();

app.listen(config.port, () => {
  console.log(`API rodando em http://localhost:${config.port}`);
  console.log(`CORS liberado para: ${config.corsOrigins.join(', ')}`);
});
