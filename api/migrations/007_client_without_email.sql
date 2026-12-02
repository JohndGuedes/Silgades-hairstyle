-- Clientes cadastradas pelo admin na agenda (sem conta no app) podem não ter e-mail.
-- O UNIQUE continua valendo para quem tem (vários NULL são permitidos).
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
