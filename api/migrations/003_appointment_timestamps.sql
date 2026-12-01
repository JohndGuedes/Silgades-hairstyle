-- Datas de alteração dos agendamentos (usadas nas notificações do cliente).

-- Última alteração (status, horário...). Mantida pelo gatilho abaixo.
ALTER TABLE appointments ADD COLUMN updated_at timestamptz;
UPDATE appointments SET updated_at = created_at;
ALTER TABLE appointments ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE appointments ALTER COLUMN updated_at SET DEFAULT now();

-- Quando o horário foi remarcado pela última vez (null = nunca).
ALTER TABLE appointments ADD COLUMN rescheduled_at timestamptz;

CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER appointments_touch_updated_at
  BEFORE UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
