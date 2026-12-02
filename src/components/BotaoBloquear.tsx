import { useState } from 'react';
import { useNavigate } from 'react-router';
import { bloquearJogador } from '../lib/bloqueios';
import { Aviso } from './Aviso';
import { Botao } from './Botao';
import { Modal } from './Modal';
/** RF13: bloquear o jogador, com confirmação. Depois volta para a Busca (o 
perfil some para os dois). */
export function BotaoBloquear({ jogador }: { jogador: { id: string; nome: 
string } }) {
const navigate = useNavigate();
const [aberto, setAberto] = useState(false);
const [enviando, setEnviando] = useState(false);
const [erro, setErro] = useState(false);
async function confirmar() {
setEnviando(true);
setErro(false);
try {
await bloquearJogador(jogador.id);
navigate('/buscar', { replace: true });
 } catch {
      setErro(true);
      setEnviando(false);
    }
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="self-center rounded-caixa text-xs text-texto-suave 
hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus
visible:outline-destaque"
      >
        Bloquear<span className="sr-only"> {jogador.nome}</span>
      </button>
      <Modal aberto={aberto} titulo={`Bloquear ${jogador.nome}?`} onFechar=
{() => setAberto(false)}>
        <div className="flex flex-col gap-4">
          <p className="text-texto-suave">
            Vocês deixam de aparecer na busca um do outro e não poderão se 
convidar. Convites pendentes entre vocês serão
            cancelados. Essa pessoa não será avisada. Você pode desbloquear 
depois na Área do Jogador.
          </p>
          {erro && <Aviso titulo="Não foi possível bloquear. Tente de novo." 
/>}
          <div className="flex gap-3">
            <Botao variante="secundario" className="flex-1" onClick={() => 
setAberto(false)}>
              Cancelar
            </Botao>
            <Botao variante="perigo" className="flex-1" disabled={enviando} 
onClick={confirmar}>
              {enviando ? 'Bloqueando...' : 'Bloquear'}
            </Botao>
          </div>
        </div>
      </Modal>
    </>
  );
}