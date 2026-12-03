import { Router } from 'express';
import { z } from 'zod';
import { one, query, transaction } from '../db.js';
import { HttpError } from '../http.js';
import { requireStaff } from '../auth.js';
import { audit } from '../audit.js';

/** Imagem: endereço completo (https://…) ou arquivo do próprio app (/images/servicos/x.jpg). */
const imageUrlSchema = z
  .union([z.url(), z.string().regex(/^\/images\/[\w\-./]+\.(jpe?g|png|webp|avif)$/i)])
  .refine((v) => v.length <= 1000)
  .nullish();

export const catalogRouter = Router();

const SERVICE_FIELDS = `id, name, category, description, duration_min AS "durationMin", price_cents AS "priceCents", active, image_url AS "imageUrl"`;

const serviceSchema = z.object({
  name: z.string().trim().min(2).max(100),
  category: z.string().trim().max(40).nullish(),
  description: z.string().trim().max(800).nullish(),
  durationMin: z.number().int().min(5).max(600),
  priceCents: z.number().int().min(0),
  active: z.boolean().default(true),
  imageUrl: imageUrlSchema,
});

// ---------- Público ----------
catalogRouter.get('/services', async (_req, res) => {
  res.json(await query(`SELECT ${SERVICE_FIELDS} FROM services WHERE active ORDER BY name`));
});

catalogRouter.get('/professionals', async (req, res) => {
  const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : null;
  res.json(
    await query(
      `SELECT p.id, p.name, p.bio, p.image_url AS "imageUrl" FROM professionals p
       WHERE p.active AND ($1::uuid IS NULL OR EXISTS (
         SELECT 1 FROM professional_services ps WHERE ps.professional_id = p.id AND ps.service_id = $1))
       ORDER BY p.name`,
      [serviceId],
    ),
  );
});

// ---------- Admin: serviços ----------
catalogRouter.get('/admin/services', requireStaff, async (_req, res) => {
  res.json(await query(`SELECT ${SERVICE_FIELDS} FROM services ORDER BY active DESC, name`));
});

catalogRouter.post('/admin/services', requireStaff, async (req, res) => {
  const s = serviceSchema.parse(req.body);
  const row = await one(
    `INSERT INTO services (name, category, description, duration_min, price_cents, active, image_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${SERVICE_FIELDS}`,
    [s.name, s.category || null, s.description || null, s.durationMin, s.priceCents, s.active, s.imageUrl || null],
  );
  audit(req, 'service_create', { target: row.name, details: { priceCents: s.priceCents, durationMin: s.durationMin } });
  res.status(201).json(row);
});

catalogRouter.put('/admin/services/:id', requireStaff, async (req, res) => {
  const s = serviceSchema.parse(req.body);
  const row = await one(
    `UPDATE services SET name = $2, category = $3, description = $4, duration_min = $5, price_cents = $6, active = $7, image_url = $8
     WHERE id = $1 RETURNING ${SERVICE_FIELDS}`,
    [req.params.id, s.name, s.category || null, s.description || null, s.durationMin, s.priceCents, s.active, s.imageUrl || null],
  );
  if (!row) throw new HttpError(404, 'Serviço não encontrado');
  audit(req, 'service_update', { target: row.name, details: { priceCents: s.priceCents, durationMin: s.durationMin, active: s.active } });
  res.json(row);
});

catalogRouter.delete('/admin/services/:id', requireStaff, async (req, res) => {
  // Serviços com histórico de agendamentos são apenas desativados.
  const used = await one('SELECT 1 FROM appointments WHERE service_id = $1 LIMIT 1', [req.params.id]);
  const svc = await one('SELECT name FROM services WHERE id = $1', [req.params.id]);
  if (svc) audit(req, used ? 'service_deactivate' : 'service_delete', { target: svc.name });
  if (used) await query('UPDATE services SET active = false WHERE id = $1', [req.params.id]);
  else await query('DELETE FROM services WHERE id = $1', [req.params.id]);
  res.status(204).end();
});

// ---------- Admin: profissionais ----------
const professionalSchema = z.object({
  name: z.string().trim().min(2).max(100),
  bio: z.string().trim().max(500).nullish(),
  active: z.boolean().default(true),
  imageUrl: imageUrlSchema,
  serviceIds: z.array(z.uuid()).default([]),
});

const PRO_QUERY = `
  SELECT p.id, p.name, p.bio, p.active, p.image_url AS "imageUrl",
    COALESCE(array_agg(ps.service_id) FILTER (WHERE ps.service_id IS NOT NULL), '{}') AS "serviceIds"
  FROM professionals p LEFT JOIN professional_services ps ON ps.professional_id = p.id`;

catalogRouter.get('/admin/professionals', requireStaff, async (_req, res) => {
  res.json(await query(`${PRO_QUERY} GROUP BY p.id ORDER BY p.active DESC, p.name`));
});

catalogRouter.get('/admin/professionals/:id', requireStaff, async (req, res) => {
  const row = await one(`${PRO_QUERY} WHERE p.id = $1 GROUP BY p.id`, [req.params.id]);
  if (!row) throw new HttpError(404, 'Profissional não encontrado');
  res.json(row);
});

async function saveProfessional(id: string | null, body: unknown) {
  const p = professionalSchema.parse(body);
  return transaction(async (db) => {
    const { rows } = id
      ? await db.query(
          'UPDATE professionals SET name = $2, bio = $3, active = $4, image_url = $5 WHERE id = $1 RETURNING id',
          [id, p.name, p.bio || null, p.active, p.imageUrl || null],
        )
      : await db.query(
          'INSERT INTO professionals (name, bio, active, image_url) VALUES ($1, $2, $3, $4) RETURNING id',
          [p.name, p.bio || null, p.active, p.imageUrl || null],
        );
    if (!rows[0]) throw new HttpError(404, 'Profissional não encontrado');
    const proId = rows[0].id;
    await db.query('DELETE FROM professional_services WHERE professional_id = $1', [proId]);
    if (p.serviceIds.length) {
      await db.query('INSERT INTO professional_services SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING', [
        proId,
        p.serviceIds,
      ]);
    }
    return (await db.query(`${PRO_QUERY} WHERE p.id = $1 GROUP BY p.id`, [proId])).rows[0];
  });
}

catalogRouter.post('/admin/professionals', requireStaff, async (req, res) => {
  const pro = await saveProfessional(null, req.body);
  audit(req, 'professional_create', { target: pro.name });
  res.status(201).json(pro);
});

catalogRouter.put('/admin/professionals/:id', requireStaff, async (req, res) => {
  const pro = await saveProfessional(String(req.params.id), req.body);
  audit(req, 'professional_update', { target: pro.name });
  res.json(pro);
});

catalogRouter.delete('/admin/professionals/:id', requireStaff, async (req, res) => {
  const used = await one('SELECT 1 FROM appointments WHERE professional_id = $1 LIMIT 1', [req.params.id]);
  const pro = await one('SELECT name FROM professionals WHERE id = $1', [req.params.id]);
  if (pro) audit(req, used ? 'professional_deactivate' : 'professional_delete', { target: pro.name });
  if (used) await query('UPDATE professionals SET active = false WHERE id = $1', [req.params.id]);
  else await query('DELETE FROM professionals WHERE id = $1', [req.params.id]);
  res.status(204).end();
});
