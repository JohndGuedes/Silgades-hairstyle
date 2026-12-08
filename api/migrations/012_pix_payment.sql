-- Pagamento por Pix (chave do salão) ou no salão. A chave é configurada em Ajustes; sem ela, só "no salão".
ALTER TABLE settings
  ADD COLUMN pix_key  text,
  ADD COLUMN pix_name text,
  ADD COLUMN pix_city text;

-- pay_method: o que a cliente escolheu (NULL = não escolheu, vale "no salão").
-- pix_claimed_at: a cliente avisou que pagou. paid_at: o salão conferiu e confirmou o recebimento.
ALTER TABLE appointments
  ADD COLUMN pay_method     text CHECK (pay_method IN ('pix', 'salon')),
  ADD COLUMN pix_claimed_at timestamptz,
  ADD COLUMN paid_at        timestamptz;
