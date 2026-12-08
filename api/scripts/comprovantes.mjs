// Cria em mocks/ dois comprovantes de mentira para testar o envio no LOCAL: um que confere e um que não.
// Rodar: npm run comprovantes            (valor de R$ 80,00)
//        npm run comprovantes -- 120     (outro valor: use o preço do serviço agendado)
// Rode de novo a cada dia ou teste: a data é a de hoje e cada comprovante só vale para um agendamento.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import pg from 'pg';
import sharp from 'sharp';

const env = parseEnv(readFileSync('.env.local', 'utf8'));
const value = Number((process.argv[2] ?? '80').replace(',', '.'));
if (!(value > 0)) throw new Error('Valor inválido. Ex.: npm run comprovantes -- 120');

const db = new pg.Client({ connectionString: env.DATABASE_URL });
await db.connect();
const { rows } = await db.query(
  `SELECT coalesce(pix_name, salon_name) AS name, current_database() AS db, to_char(now() AT TIME ZONE $1, 'DD/MM/YYYY') AS day,
          to_char(now() AT TIME ZONE $1, 'HH24:MI') AS time FROM settings`,
  [env.SALON_TIMEZONE || 'America/Sao_Paulo'],
);
await db.end();
const s = rows[0];
if (env.APP_ENV !== 'local' || s.db !== 'salao_teste') throw new Error('Só roda com o banco local (salao_teste).');

const brl = (v) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const [d, m, y] = s.day.split('/');

async function make(file, amount) {
  const id = `E00000000${y}${m}${d}${s.time.replace(':', '')}${randomBytes(6).toString('hex').slice(0, 11)}`;
  const lines = [
    ['Valor', brl(amount)], ['Data', `${s.day} ${s.time}`], ['Tipo', 'Pix'],
    ['Para', s.name], ['De', 'Cliente Teste'], ['Banco', 'Banco Teste (fictício)'],
  ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1000" font-family="Arial" fill="#222">
    <rect width="900" height="1000" fill="#fff"/>
    <text x="60" y="110" font-size="46" font-weight="bold">Comprovante de Pix</text>
    ${lines.map(([k, v], i) => `<text x="60" y="${220 + i * 90}" font-size="34">${k}: ${esc(v)}</text>`).join('')}
    <text x="60" y="800" font-size="28">ID da transação:</text><text x="60" y="845" font-size="28">${id}</text>
    <text x="60" y="940" font-size="26">DOCUMENTO DE TESTE, SEM VALOR</text></svg>`;
  await sharp(Buffer.from(svg)).png().toFile(`mocks/${file}`);
  console.log(`mocks/${file}: ${brl(amount)}`);
}

mkdirSync('mocks', { recursive: true });
await make('comprovante-valido.png', value);
await make('comprovante-invalido.png', value === 1 ? 2 : 1);
