// RF13 (bloquear e desbloquear) e RN08 (efeitos do bloqueio nos dois 
// sentidos). 
// RN02: a lista de bloqueados não traz Riot ID nem Discord.
import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './env';
import { podeBloquear } from './rules';
import { avatarUrl, entradaInvalida, naoEncontrado } from './util';
/** RN08: existe bloqueio entre os dois, em qualquer sentido? Usado na busca, 
no perfil e nos convites. */
export async function haBloqueio(c: Context<AppEnv>, eu: string, outro: 
string): Promise<boolean> {
const linha = await c.env.DB.prepare(
`SELECT 1 AS sim FROM bloqueios
WHERE (user_id = ?1 AND bloqueado_id = ?2) OR (user_id = ?2 AND 
bloqueado_id = ?1)
LIMIT 1`,
)
.bind(eu, outro)
.first<{ sim: number }>();
return linha !== null;
}
export const bloqueios = new Hono<AppEnv>();
// Quem EU bloqueei (só eu vejo)
bloqueios.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.nome, u.discord_id, u.avatar, b.criado_em
       FROM bloqueios b JOIN users u ON u.id = b.bloqueado_id
      WHERE b.user_id = ?
      ORDER BY b.criado_em DESC`,
  )
    .bind(c.var.usuario.id)
    .all<{ id: string; nome: string; discord_id: string; avatar: string | 
null; criado_em: string }>();
  return c.json({
    bloqueados: results.map((l) => ({
      id: l.id,
      nome: l.nome,
      avatarUrl: avatarUrl(l.discord_id, l.avatar),
      data: l.criado_em,
    })),
  });
});
// Bloquear: grava o bloqueio e apaga os convites pendentes entre os dois, de uma vez só (batch)
bloqueios.post('/', zValidator('json', z.object({ jogadorId: 
z.string().uuid() }), entradaInvalida), async (c) => {
  const eu = c.var.usuario.id;
  const { jogadorId } = c.req.valid('json');
  const db = c.env.DB;
  const [alvo, ja, total] = await Promise.all([
    db
      .prepare('SELECT id FROM users WHERE id = ? AND banido = 0 AND excluido_em IS NULL')
      .bind(jogadorId)
      .first<{ id: string }>(),
    db
      .prepare('SELECT 1 AS sim FROM bloqueios WHERE user_id = ? AND bloqueado_id = ?')
      .bind(eu, jogadorId)
      .first<{ sim: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM bloqueios WHERE user_id = ?').bind(eu).first<{ n: number }>(),
  ]);
if (!alvo) return c.json({ error: 'not_found' }, 404);
  const motivo = podeBloquear({ euId: eu, alvoId: jogadorId, jaBloqueado: ja 
!== null, totalBloqueios: total?.n ?? 0 });
  if (motivo) return c.json({ error: motivo }, motivo === 'proprio_usuario' ? 
400 : 409);
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO bloqueios (user_id, bloqueado_id)
  VALUES (?, ?)` ).bind(eu, jogadorId),
    db
      .prepare(
        `DELETE FROM invites
          WHERE status = 'pendente'
            AND ((de_user = ?1 AND para_user = ?2) OR (de_user = ?2 AND 
para_user = ?1))`,
      )
      .bind(eu, jogadorId),
  ]);
  return c.body(null, 201);
});
// Desbloquear (só bloqueios que EU fiz)
bloqueios.delete('/:id', zValidator('param', z.object({ id: z.string().uuid() 
}), naoEncontrado), async (c) => {
  const { id } = c.req.valid('param');
  const r = await c.env.DB.prepare(
    'DELETE FROM bloqueios WHERE user_id = ? AND bloqueado_id = ?',
  )
    .bind(c.var.usuario.id, id)
    .run();
  if (r.meta.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.body(null, 204);
});