import { describe, expect, it } from 'vitest';
import { MAX_BLOQUEIOS, podeBloquear } from './rules';
const base = { euId: 'eu', alvoId: 'outro', jaBloqueado: false, 
totalBloqueios: 0 };
describe('RN08 - bloquear usuário', () => {
it('permite bloquear outro jogador', () => {
expect(podeBloquear(base)).toBeNull();
});
it('não deixa bloquear a si mesmo', () => {
expect(podeBloquear({ ...base, alvoId: 'eu' })).toBe('proprio_usuario');
});
it('não deixa bloquear duas vezes', () => {
expect(podeBloquear({ ...base, jaBloqueado: true 
})).toBe('ja_bloqueado');
});
it('permite chegar ao limite', () => {
expect(podeBloquear({ ...base, totalBloqueios: MAX_BLOQUEIOS - 1 
})).toBeNull();
});
it('bloqueia depois do limite', () => { expect(podeBloquear({ ...base, totalBloqueios: MAX_BLOQUEIOS 
})).toBe('limite_bloqueios');
});
});
