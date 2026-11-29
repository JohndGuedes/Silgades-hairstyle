CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  email         citext NOT NULL UNIQUE,
  phone         text,
  password_hash text,
  google_id     text UNIQUE,
  role          text NOT NULL DEFAULT 'client' CHECK (role IN ('admin', 'client')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE services (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL,
  description  text,
  duration_min int  NOT NULL CHECK (duration_min BETWEEN 5 AND 600),
  price_cents  int  NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  active       boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE professionals (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  bio        text,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE professional_services (
  professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  service_id      uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  PRIMARY KEY (professional_id, service_id)
);

-- Jornada semanal: vários intervalos por dia permitem pausa de almoço.
CREATE TABLE working_hours (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  weekday         smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6), -- 0 = domingo
  start_time      time NOT NULL,
  end_time        time NOT NULL,
  CHECK (end_time > start_time)
);
CREATE INDEX ON working_hours (professional_id, weekday);

-- Bloqueios: folgas, férias, compromissos.
CREATE TABLE time_off (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  reason          text,
  CHECK (ends_at > starts_at)
);
CREATE INDEX ON time_off (professional_id, starts_at);

CREATE TABLE appointments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE RESTRICT,
  service_id      uuid NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  status          text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled', 'completed', 'no_show')),
  price_cents     int NOT NULL DEFAULT 0,
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  -- Impede dois agendamentos ativos sobrepostos para o mesmo profissional,
  -- mesmo com requisições simultâneas.
  CONSTRAINT no_overlap EXCLUDE USING gist (
    professional_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status IN ('booked', 'completed'))
);
CREATE INDEX ON appointments (client_id, starts_at);
CREATE INDEX ON appointments (starts_at);

CREATE TABLE settings (
  id                 boolean PRIMARY KEY DEFAULT true CHECK (id),
  salon_name         text NOT NULL DEFAULT 'Meu Salão',
  slot_interval_min  int  NOT NULL DEFAULT 15 CHECK (slot_interval_min BETWEEN 5 AND 120),
  min_advance_min    int  NOT NULL DEFAULT 60 CHECK (min_advance_min >= 0),
  max_days_ahead     int  NOT NULL DEFAULT 30 CHECK (max_days_ahead BETWEEN 1 AND 365),
  cancel_limit_min   int  NOT NULL DEFAULT 120 CHECK (cancel_limit_min >= 0)
);
INSERT INTO settings DEFAULT VALUES;
