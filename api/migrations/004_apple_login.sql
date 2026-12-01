-- Login com Apple: identificador estável do usuário na Apple ("sub" do id_token).
ALTER TABLE users ADD COLUMN apple_id text UNIQUE;
