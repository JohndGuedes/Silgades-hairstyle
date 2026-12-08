-- Notificações no celular. Só existe linha aqui para quem ativou, e uma por aparelho.
-- Sem linha (ou com a sessão encerrada), nada é enviado.
CREATE TABLE push_subscriptions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  endpoint   text NOT NULL UNIQUE,
  p256dh     text NOT NULL,
  auth       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON push_subscriptions (user_id);
CREATE INDEX ON push_subscriptions (session_id);

-- Chaves que identificam o salão para a Apple, o Google e a Microsoft. Criadas sozinhas na primeira vez.
-- Se forem trocadas, todo mundo precisa ativar de novo.
CREATE TABLE push_keys (
  id          boolean PRIMARY KEY DEFAULT true CHECK (id),
  public_key  text NOT NULL,
  private_key text NOT NULL
);
