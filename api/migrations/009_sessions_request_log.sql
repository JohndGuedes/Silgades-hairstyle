-- Sessões: cada login vira uma linha. O token leva o id (sid); encerrar a sessão derruba o token na hora.
CREATE TABLE sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method       text,
  remember     boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  ip           text,
  user_agent   text
);
CREATE INDEX ON sessions (user_id, last_seen_at DESC);
CREATE INDEX ON sessions (last_seen_at DESC) WHERE revoked_at IS NULL;

-- Requisições à API (para o painel de desenvolvedor). Guardadas por 30 dias.
CREATE TABLE request_log (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  method     text NOT NULL,
  path       text NOT NULL,
  route      text,
  status     smallint NOT NULL,
  ms         integer NOT NULL,
  user_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  ip         text,
  user_agent text,
  error      text
);
CREATE INDEX ON request_log (at DESC);
CREATE INDEX ON request_log (status, at DESC) WHERE status >= 400;
