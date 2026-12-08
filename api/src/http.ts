import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (typeof err?.message === 'string') res.locals.error = err.message;
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof ZodError) {
    // Nossas regras (validation.ts) já trazem a mensagem pronta em português.
    const custom = err.issues.find((i) => i.code === 'custom')?.message;
    res.status(400).json({ error: custom ?? 'Dados inválidos', issues: err.issues });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Arquivo grande demais (máximo 10 MB).' });
    return;
  }
  // Violações de restrições do Postgres
  if (err?.code === '23P01') {
    res.status(409).json({ error: 'Este horário acabou de ser reservado. Escolha outro.' });
    return;
  }
  if (err?.code === '23505') {
    res.status(409).json({ error: 'Registro já existe' });
    return;
  }
  if (err?.code === '23503') {
    res.status(409).json({ error: 'Registro em uso por outros dados' });
    return;
  }
  if (err?.code === '22P02') {
    res.status(400).json({ error: 'Identificador inválido' });
    return;
  }
  console.error(err);
  // Vai para o log de requisições (painel do admin), com a primeira linha da pilha.
  res.locals.error = [err?.message ?? String(err), err?.stack?.split('\n')[1]?.trim()].filter(Boolean).join(' | ');
  res.status(500).json({ error: 'Erro interno' });
};
