// Popula o banco LOCAL (salao_teste) com contas e agendamentos fictícios. Rodar: npm run popular
// Pode rodar de novo: apaga os agendamentos locais e as clientes fictícias e cria tudo outra vez,
// sempre em volta do dia de hoje. Serviços, equipe e ajustes não mudam.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import sharp from 'sharp';

const env = parseEnv(readFileSync('.env.local', 'utf8'));
const tz = env.SALON_TIMEZONE || 'America/Sao_Paulo';
const db = new pg.Client({ connectionString: env.DATABASE_URL });
await db.connect();
const q = async (sql, p) => (await db.query(sql, p)).rows;
const [{ name: dbName }] = await q('SELECT current_database() AS name');
if (env.APP_ENV !== 'local' || dbName !== 'salao_teste') {
  console.error(`Recusado: só popula o banco salao_teste (conectado em "${dbName}").`);
  await db.end();
  process.exit(1);
}

// Sorteio com semente fixa: os dados saem parecidos toda vez.
let seed = 42;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(rnd() * list.length)];

const NAMES = [
  'Amanda Rocha', 'Beatriz Lima', 'Camila Ferreira', 'Daniela Souza', 'Elaine Martins', 'Fernanda Alves',
  'Gabriela Nunes', 'Helena Costa', 'Isabela Ramos', 'Juliana Prado', 'Karina Melo', 'Larissa Teixeira',
  'Mariana Barros', 'Natália Freitas', 'Patrícia Gomes',
];
const NOTES = ['Cabelo bem comprido', 'Alergia a amônia', 'Pode atrasar uns 10 minutos', 'Quer clarear só as pontas'];

try {
  await db.query('BEGIN');
  await q('DELETE FROM appointments');
  await q(`DELETE FROM users WHERE email::text LIKE 'ficticia%@example.com'`);

  for (const [name, email, role, password] of [
    ['Admin Teste', 'admin@local.com', 'admin', 'admin'],
    ['Dona Teste', 'dona@example.com', 'owner', env.ADMIN_PASSWORD],
    ['Cliente Teste', 'cliente@example.com', 'client', env.ADMIN_PASSWORD],
  ]) {
    await q(
      `INSERT INTO users (name, email, password_hash, role, phone, email_verified_at) VALUES ($1, $2, $3, $4, '92900000000', now())
       ON CONFLICT (email_key(email::text)) DO UPDATE SET role = $4, password_hash = $3, email_verified_at = now()`,
      [name, email, await bcrypt.hash(password, 10), role],
    );
  }

  const clients = [];
  for (const [i, name] of NAMES.entries()) {
    // Telefones 9 0000-00XX: formato válido para as telas, mas não são de ninguém.
    const [u] = await q(
      `INSERT INTO users (name, email, phone, role, email_verified_at, created_at)
       VALUES ($1, $2, $3, 'client', now(), now() - make_interval(days => $4)) RETURNING id`,
      [name, `ficticia${i + 1}@example.com`, `929000000${String(i + 1).padStart(2, '0')}`, 70 + i],
    );
    clients.push(u.id);
  }

  const pros = await q(
    `SELECT p.id, json_agg(json_build_object('id', s.id, 'min', s.duration_min, 'price', s.price_cents)) AS services
     FROM professionals p JOIN professional_services ps ON ps.professional_id = p.id
     JOIN services s ON s.id = ps.service_id AND s.active WHERE p.active GROUP BY p.id`,
  );
  if (!pros.length) throw new Error('Cadastre ao menos uma profissional com serviços antes de popular.');
  const hours = await q(
    `SELECT professional_id AS pro, weekday, extract(epoch FROM start_time)::int / 60 AS s, extract(epoch FROM end_time)::int / 60 AS e
     FROM working_hours ORDER BY weekday, start_time`,
  );
  const [{ today }] = await q(`SELECT to_char(now() AT TIME ZONE $1, 'YYYY-MM-DD') AS today`, [tz]);

  const add = async (client, pro, svc, date, min, kind) => {
    const time = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
    const r = rnd();
    await q(
      `WITH t AS (SELECT ($5::date + $6::time) AT TIME ZONE $7 AS at),
            m AS (SELECT at, at + make_interval(mins => $4) < now() AS past,
                         least(at - interval '3 days', now() - interval '2 hours') AS made FROM t)
       INSERT INTO appointments (client_id, professional_id, service_id, starts_at, ends_at, price_cents, notes, status,
                                 created_at, pay_method, pix_claimed_at, paid_at)
       SELECT $1, $2, $3, at, at + make_interval(mins => $4), $8, $9,
              CASE WHEN $10 = 'cancelled' THEN 'cancelled' WHEN NOT past THEN 'booked' WHEN $11::float < 0.1 THEN 'no_show' ELSE 'completed' END,
              made,
              CASE WHEN $10 IN ('pix', 'claimed', 'paid') THEN 'pix' ELSE 'salon' END,
              CASE WHEN $10 IN ('claimed', 'paid') THEN made + interval '5 minutes' END,
              CASE WHEN $10 = 'paid' THEN made + interval '1 hour' WHEN $10 = 'salon' AND past AND $11::float >= 0.1 THEN at + make_interval(mins => $4) END
       FROM m`,
      [client, pro, svc.id, svc.min, date, time, tz, svc.price, rnd() < 0.2 ? pick(NOTES) : null, kind, r],
    );
  };

  // 45 dias para trás e 21 para a frente, sem sobrepor horários e dentro da jornada.
  const [{ id: tester }] = await q(`SELECT id FROM users WHERE email = 'cliente@example.com'`);
  const [{ id: adminId }] = await q(`SELECT id FROM users WHERE email = 'admin@local.com'`);
  const kinds = ['salon', 'salon', 'salon', 'pix', 'claimed', 'paid', 'cancelled'];
  for (let d = -45; d <= 21; d++) {
    const date = new Date(Date.parse(`${today}T12:00:00Z`) + d * 864e5);
    const iso = date.toISOString().slice(0, 10);
    for (const pro of pros) {
      let left = d === 0 ? 5 : d > 14 ? 1 : 2 + Math.floor(rnd() * 3);
      let n = 0;
      for (const h of hours.filter((x) => x.pro === pro.id && x.weekday === date.getUTCDay())) {
        let at = h.s;
        while (left > 0) {
          const svc = pick(pro.services);
          if (at + svc.min > h.e) break;
          // As contas de teste também têm histórico e horários marcados.
          const mine = n === 0 && [-30, -12, 2, 9].includes(d) ? tester : n === 1 && [-20, 4].includes(d) ? adminId : null;
          // Hoje sempre mostra todas as situações; nas contas de teste, um Pix pendente e um no salão.
          const kind = mine ? (d < 0 ? 'paid' : d === 2 ? 'pix' : 'salon') : d === 0 ? ['salon', 'claimed', 'paid', 'cancelled', 'pix'][n] : pick(kinds);
          await add(mine ?? pick(clients), pro.id, svc, iso, at, kind);
          at += svc.min + pick([0, 30, 60]);
          left--;
          n++;
        }
      }
    }
  }

  // Comprovantes de mentira para quem "enviou": conferem, com valor errado e ilegível, em rodízio.
  const sent = await q(
    `SELECT a.id, a.price_cents AS price, a.paid_at IS NOT NULL AS paid, a.pix_claimed_at AS at, coalesce(s.pix_name, s.salon_name) AS name,
            to_char(a.pix_claimed_at AT TIME ZONE $1, 'DD/MM/YYYY') AS day
     FROM appointments a CROSS JOIN settings s WHERE a.pix_claimed_at IS NOT NULL
     ORDER BY a.paid_at IS NOT NULL, (a.starts_at AT TIME ZONE $1)::date <> $2::date, a.starts_at`,
    [tz, today],
  );
  const brl = (c) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`;
  for (const [i, a] of sent.entries()) {
    const verdict = a.paid ? 'ok' : ['alert', 'ok', 'review'][i % 3];
    const shown = verdict === 'alert' ? 1000 : a.price;
    const lines = ['Comprovante de Pix (TESTE)', `Valor: ${brl(shown)}`, `Data: ${a.day}`, `Para: ${a.name}`];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420"><rect width="640" height="420" fill="#fff"/>${lines
      .map((t, n) => `<text x="40" y="${90 + n * 75}" font-family="Arial" font-size="32">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`)
      .join('')}</svg>`;
    const img = sharp(Buffer.from(svg));
    const file = await (verdict === 'review' ? img.blur(12) : img).jpeg().toBuffer();
    const read = verdict !== 'review';
    const checks = [
      verdict === 'alert'
        ? { key: 'amount', state: 'fail', text: `Valor diferente: aparece ${brl(shown)}, o esperado é ${brl(a.price)}` }
        : read ? { key: 'amount', state: 'ok', text: `Valor correto: ${brl(a.price)}` } : { key: 'amount', state: 'unknown', text: 'Não deu para ler o valor' },
      read ? { key: 'recipient', state: 'ok', text: 'O nome de quem recebeu confere' } : { key: 'recipient', state: 'unknown', text: 'Não achei o nome nem a chave do salão' },
      read ? { key: 'date', state: 'ok', text: 'A data confere com o agendamento' } : { key: 'date', state: 'unknown', text: 'Não deu para ler a data' },
    ];
    await q(
      `INSERT INTO payment_receipts (appointment_id, file, mime, sha256, verdict, checks, uploaded_at)
       VALUES ($1, $2, 'image/jpeg', encode(sha256($3::bytea), 'hex'), $4, $5, $6)`,
      [a.id, file, Buffer.from(a.id), verdict, JSON.stringify(checks), a.at],
    );
  }
  await db.query('COMMIT');
} catch (e) {
  await db.query('ROLLBACK');
  await db.end();
  throw e;
}
console.table(await q(`SELECT status, count(*)::int AS total FROM appointments GROUP BY 1 ORDER BY 1`));
console.table(await q(`SELECT role, count(*)::int AS total FROM users GROUP BY 1 ORDER BY 1`));
await db.end();
