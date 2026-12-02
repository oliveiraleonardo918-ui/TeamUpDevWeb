-- Migration 0012: bloqueios entre jogadores (RF13, RN08). Só adiciona.
-- user_id bloqueou bloqueado_id. O efeito vale nos dois sentidos (busca, perfil e convites).
CREATE TABLE bloqueios (
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bloqueado_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  criado_em    TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, bloqueado_id)
);

-- Para achar rápido "quem me bloqueou" (o sentido contrário)
CREATE INDEX idx_bloqueios_bloqueado ON bloqueios(bloqueado_id);
