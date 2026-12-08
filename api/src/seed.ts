import bcrypt from 'bcryptjs';
import { pool, one, query } from './db.js';

const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
const name = process.env.ADMIN_NAME || 'Administrador';
if (!email || !password) throw new Error('Defina ADMIN_EMAIL e ADMIN_PASSWORD no arquivo .env');

const hash = await bcrypt.hash(password, 10);
await query(
  `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'owner')
   ON CONFLICT (email_key(email::text)) DO UPDATE SET role = CASE WHEN users.role = 'admin' THEN 'admin' ELSE 'owner' END`,
  [name, email, hash],
);
console.log(`✔ Conta da dona pronta: ${email}`);

// Dados de exemplo apenas se o catálogo estiver vazio.
const hasServices = await one('SELECT 1 FROM services LIMIT 1');
if (!hasServices) {
  const services = await query<{ id: string }>(
    `INSERT INTO services (name, category, description, duration_min, price_cents) VALUES
      ('Corte feminino', 'Cortes', 'Lavagem, corte e finalização.', 60, 9000),
      ('Corte masculino', 'Cortes', 'Corte na máquina e tesoura.', 30, 5000),
      ('Escova', 'Finalização', 'Escova modeladora.', 45, 6000),
      ('Manicure', 'Unhas', 'Cutilagem e esmaltação.', 45, 4000)
     RETURNING id`,
  );
  const pro = await one<{ id: string }>(
    `INSERT INTO professionals (name, bio) VALUES ('Ana', 'Cabeleireira e manicure') RETURNING id`,
  );
  for (const s of services) {
    await query('INSERT INTO professional_services VALUES ($1, $2)', [pro!.id, s.id]);
  }
  // Terça a sábado, 09–12 e 13–18.
  for (const wd of [2, 3, 4, 5, 6]) {
    await query(
      `INSERT INTO working_hours (professional_id, weekday, start_time, end_time)
       VALUES ($1, $2, '09:00', '12:00'), ($1, $2, '13:00', '18:00')`,
      [pro!.id, wd],
    );
  }
  console.log('✔ Serviços e profissional de exemplo criados');
}
await pool.end();
