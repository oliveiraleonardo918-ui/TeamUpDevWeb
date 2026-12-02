// Bloquear usuário (RF13, RN08).
import { api } from './api';
export interface Bloqueado {
id: string;
nome: string;
avatarUrl: string | null;
/** Quando bloqueei (data do SQLite, em UTC) */
data: string;
}
export const buscarBloqueados = () => api.get<{ bloqueados: Bloqueado[] }>
('/bloqueios');
export const bloquearJogador = (id: string) => api.post<null>('/bloqueios', { 
jogadorId: id });
export const desbloquearJogador = (id: string) => api.del<null>
(`/bloqueios/${encodeURIComponent(id)}`);