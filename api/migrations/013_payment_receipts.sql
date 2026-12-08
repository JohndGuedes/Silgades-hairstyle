-- Comprovante do Pix anexado pela cliente, com o resultado da leitura automática.
-- Um por agendamento (anexar outro substitui). Some junto com o agendamento ou a conta.
CREATE TABLE payment_receipts (
  appointment_id uuid PRIMARY KEY REFERENCES appointments(id) ON DELETE CASCADE,
  file        bytea NOT NULL,
  mime        text  NOT NULL CHECK (mime IN ('image/jpeg', 'application/pdf')),
  sha256      text  NOT NULL,
  -- Identificador do Pix lido no comprovante (E...), para achar comprovante repetido.
  e2e_id      text,
  -- ok: tudo bate; alert: algo não bate; review: não deu para ler o suficiente.
  verdict     text  NOT NULL CHECK (verdict IN ('ok', 'alert', 'review')),
  checks      jsonb NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON payment_receipts (sha256);
CREATE INDEX ON payment_receipts (e2e_id);
