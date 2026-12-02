import { useState } from 'react';
import { Link } from 'react-router';
import { Avatar } from '../components/Avatar';
import { Aviso } from '../components/Aviso';
import { Botao } from '../components/Botao';
import { Cartao } from '../components/Cartao';
import { ErroConexao } from '../components/ErroConexao';
import { Layout } from '../components/Layout';
import { buscarBloqueados, desbloquearJogador } from '../lib/bloqueios';
import { formatarData } from '../lib/datas';
import { useProtegido } from '../lib/useProtegido';
/** Jogadores bloqueados (RF13): só quem bloqueou vê esta lista, e pode 
desbloquear (RN08). */
export function Bloqueados() {
  const { dados, erro, recarregar } = useProtegido(buscarBloqueados);
  // Desbloqueados nesta visita somem na hora, sem recarregar a lista
  const [liberados, setLiberados] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);
  async function desbloquear(id: string) {
    setOcupado(id);
    setFalhou(false);
    try {
      await desbloquearJogador(id);
      setLiberados((l) => [...l, id]);
    } catch {
      setFalhou(true);
    } finally {
      setOcupado(null);
    }
  }
  const lista = dados ? dados.bloqueados.filter((b) => 
!liberados.includes(b.id)) : null;
  return (
    <Layout navegacao menuAtivo="/jogador">
      <header className="flex w-full flex-col gap-4.5">
        <p className="text-xs font-bold text-destaque">JOGADORES 
BLOQUEADOS</p>
        <h1 className="text-titulo font-bold lg:text-titulo-grande">Quem você 
não quer cruzar.</h1>
        <p className="text-md text-texto-suave">
          Quem está aqui não aparece na sua busca, e você não aparece na 
dela. Ninguém é avisado.
        </p>
      </header>
      {erro ? (
        <div className="flex w-full flex-col gap-4">
          <ErroConexao oQue="seus bloqueios" onTentar={recarregar} />
        </div>
      ) : !lista ? (
        <p role="status" className="w-full text-texto-suave">
          Carregando...
        </p>
      ) : lista.length === 0 ? (
        <Cartao className="flex w-full flex-col items-center gap-4 px-6 py-12 
text-center">
          <h2 className="text-nome font-bold">Você não bloqueou ninguém</h2>
          <Link to="/buscar" className="font-bold text-destaque 
hover:underline">
            Ir para Buscar
          </Link>
        </Cartao>
      ) : (
        <section className="flex w-full flex-col gap-4">
          {falhou && <Aviso titulo="Não foi possível desbloquear. Tente de 
novo." />}
          <ul className="flex flex-col gap-3">
            {lista.map((b) => (
              <li key={b.id}>
                <Cartao className="flex items-center gap-3">
                  <Avatar nome={b.nome} semente={b.id} foto={b.avatarUrl} 
tamanho="comentario" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{b.nome}</p>
 <p className="text-xs text-texto-suave">Bloqueado em 
{formatarData(b.data)}</p>
                  </div>
                  <Botao
                    variante="secundario"
                    cheio={false}
                    compacto
                    disabled={ocupado === b.id}
                    onClick={() => desbloquear(b.id)}
                  >
                    {ocupado === b.id ? 'Desbloqueando...' : 'Desbloquear'}
                    <span className="sr-only"> {b.nome}</span>
                  </Botao>
                </Cartao>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Layout>
  );
}
