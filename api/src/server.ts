import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { errorHandler } from './http.js';
import { authRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { scheduleRouter } from './routes/schedule.js';

const app = express();

// Atrás do Cloudflare Tunnel / ngrok o IP real vem no X-Forwarded-For.
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: config.corsOrigins }));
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
  ['/auth/forgot', '/auth/reset'],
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

app.use((_req, res) => {
  res.status(404).json({ error: 'Rota não encontrada' });
});
app.use(errorHandler);

app.listen(config.port, () => {
  console.log(`API rodando em http://localhost:${config.port}`);
  console.log(`CORS liberado para: ${config.corsOrigins.join(', ')}`);
});
