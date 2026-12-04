import { describe, expect, it } from 'vitest';
import { DIAS_EXPIRACAO_CONVITE, diasParaExpirar, podeCancelarConvite } from './rules';

describe('RF14 — cancelar convite', () => {
  it('quem enviou cancela um convite pendente', () => {
    expect(podeCancelarConvite({ souRemetente: true, status: 'pendente' })).toBeNull();
  });

  it('quem não enviou não cancela', () => {
    expect(podeCancelarConvite({ souRemetente: false, status: 'pendente' })).toBe('nao_encontrado');
  });

  it.each(['aceito', 'recusado'] as const)('não cancela convite %s', (status) => {
    expect(podeCancelarConvite({ souRemetente: true, status })).toBe('nao_pendente');
  });
});

describe('RN09 — expiração do convite', () => {
  const criado = new Date('2026-12-01T12:00:00Z');
  const depois = (horas: number) => new Date(criado.getTime() + horas * 60 * 60 * 1000);

  it('recém-criado tem os 14 dias', () => {
    expect(diasParaExpirar(criado, criado)).toBe(DIAS_EXPIRACAO_CONVITE);
  });

  it('com 13 dias e 23 horas ainda falta 1 dia', () => {
    expect(diasParaExpirar(criado, depois(13 * 24 + 23))).toBe(1);
  });

  it('com exatamente 14 dias expira (a borda)', () => {
    expect(diasParaExpirar(criado, depois(14 * 24))).toBe(0);
  });

  it('depois de 15 dias continua expirado', () => {
    expect(diasParaExpirar(criado, depois(15 * 24))).toBe(0);
  });
});