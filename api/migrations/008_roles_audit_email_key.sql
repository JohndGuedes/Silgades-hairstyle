-- Três perfis: admin (tudo, inclusive usuários, cargos e logs), owner (a dona: agenda e o salão) e client.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'owner', 'client'));

ALTER TABLE users ADD COLUMN last_login_at timestamptz;

-- Chave do e-mail para achar a mesma pessoa: no Gmail, pontos e "+algo" não mudam a caixa
-- (maria.silva@gmail.com = mariasilva@gmail.com = mariasilva+x@googlemail.com).
CREATE FUNCTION email_key(e text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE RETURNS NULL ON NULL INPUT AS $$
  SELECT CASE
    WHEN split_part(lower(e), '@', 2) IN ('gmail.com', 'googlemail.com')
      THEN replace(split_part(split_part(lower(e), '@', 1), '+', 1), '.', '') || '@gmail.com'
    ELSE lower(e)
  END
$$;

-- Junta as contas duplicadas: fica a que tem senha (ou a mais antiga) e recebe agendamentos,
-- vínculos de Google/Apple, telefone e o cargo mais alto das outras.
CREATE TEMP TABLE dup_merge ON COMMIT DROP AS
WITH ranked AS (
  SELECT id,
         first_value(id) OVER (PARTITION BY email_key(email::text)
                               ORDER BY password_hash IS NULL, created_at) AS keep_id
    FROM users WHERE email IS NOT NULL
)
SELECT r.id AS drop_id, r.keep_id, u.google_id, u.apple_id, u.phone, u.role
  FROM ranked r JOIN users u ON u.id = r.id
 WHERE r.id <> r.keep_id;

UPDATE appointments a SET client_id = m.keep_id FROM dup_merge m WHERE a.client_id = m.drop_id;
-- Apaga as duplicadas antes de copiar os vínculos (google_id/apple_id são únicos).
DELETE FROM users u USING dup_merge m WHERE u.id = m.drop_id;

UPDATE users k SET
  google_id = COALESCE(k.google_id, m.google_id),
  apple_id  = COALESCE(k.apple_id, m.apple_id),
  phone     = COALESCE(k.phone, m.phone),
  role      = CASE WHEN 'admin' IN (k.role, m.role) THEN 'admin'
                   WHEN 'owner' IN (k.role, m.role) THEN 'owner' ELSE 'client' END
FROM dup_merge m
WHERE k.id = m.keep_id;

CREATE UNIQUE INDEX users_email_canonical ON users (email_key(email::text));

-- Quem era "admin" antes vira a dona. O admin do sistema vem do .env (SYSTEM_ADMIN_EMAIL)
-- e é promovido quando a API inicia.
UPDATE users SET role = 'owner' WHERE role = 'admin';

-- Registro de acessos e ações (quem fez o quê e quando).
CREATE TABLE audit_log (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  user_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  user_name  text,
  action     text NOT NULL,
  target     text,
  details    jsonb,
  ip         text,
  user_agent text
);
CREATE INDEX ON audit_log (at DESC);
CREATE INDEX ON audit_log (user_id, at DESC);
CREATE INDEX ON audit_log (action, at DESC);
