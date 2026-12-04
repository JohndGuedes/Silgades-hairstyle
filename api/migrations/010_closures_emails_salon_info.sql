-- Salão fechado (feriado, recesso): vale para toda a equipe. date_from/date_to são as datas do salão;
-- starts_at/ends_at já vêm convertidos no fuso do salão (gravados pela API).
CREATE TABLE salon_closures (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date_from  date NOT NULL,
  date_to    date NOT NULL,
  starts_at  timestamptz NOT NULL,
  ends_at    timestamptz NOT NULL,
  reason     text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (date_to >= date_from),
  CHECK (ends_at > starts_at)
);
CREATE INDEX ON salon_closures (ends_at);

-- Bloqueios efetivos de cada profissional: folgas próprias + dias em que o salão fecha.
CREATE VIEW time_off_all AS
  SELECT professional_id, starts_at, ends_at FROM time_off
  UNION ALL
  SELECT p.id, c.starts_at, c.ends_at FROM salon_closures c CROSS JOIN professionals p;

-- Lembrete de 24 h: marca quando foi enviado (não manda de novo). Remarcar zera.
ALTER TABLE appointments ADD COLUMN reminder_sent_at timestamptz;

-- Confirmação de e-mail. Quem já existe (e quem entra com Google/Apple) conta como confirmado.
ALTER TABLE users ADD COLUMN email_verified_at timestamptz;
UPDATE users SET email_verified_at = now() WHERE email IS NOT NULL;

CREATE TABLE email_verifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  text NOT NULL,
  attempts   int  NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON email_verifications (user_id, created_at DESC);

-- Página do salão e avisos.
ALTER TABLE settings
  ADD COLUMN address        text,
  ADD COLUMN whatsapp       text,
  ADD COLUMN instagram      text,
  ADD COLUMN about          text,
  ADD COLUMN notify_staff   boolean NOT NULL DEFAULT true,
  ADD COLUMN email_clients  boolean NOT NULL DEFAULT true;
