-- Mensagens de WhatsApp (fase de testes): a dona envia pelo próprio WhatsApp com a mensagem pronta.
-- Modelos editáveis em Ajustes (NULL = texto padrão do app).
ALTER TABLE settings
  ADD COLUMN wa_confirm_template  text,
  ADD COLUMN wa_reminder_template text;

-- Quando cada mensagem foi enviada para este agendamento (evita mandar duas vezes).
ALTER TABLE appointments
  ADD COLUMN wa_confirm_at  timestamptz,
  ADD COLUMN wa_reminder_at timestamptz;
