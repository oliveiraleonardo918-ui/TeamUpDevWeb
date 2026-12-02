import { Link } from 'react-router';
import { Layout } from '../components/Layout';
const PASSOS = [
  {
    titulo: 'Entre com o Discord',
    texto: 'Confirme que tem 18 anos ou mais e entre com sua conta do Discord. O TeamUp nunca pede senha de jogo.',
  },
  {
    titulo: 'Monte seu perfil',
    texto: 'Informe Riot ID, elo, funções, horários e estilo de jogo. Com Riot ID e 1 horário, a busca é liberada.',
  },
  {
    titulo: 'Busque um duo',
    texto: 'Filtre por elo, função complementar, turno, estilo e gênero, e confira a reputação de cada pessoa.',
  },
  { titulo: 'Convide', texto: 'Envie um convite pelo perfil. A outra pessoa aceita ou recusa, sem pressão.' },
  {
    titulo: 'Deu match: troquem os contatos',
    texto: 'Quando o convite é aceito, o Riot ID e o Discord aparecem só para vocês dois.',
  },
  {
    titulo: 'Avalie',
    texto: 'Depois de jogar, dê de 1 a 5 estrelas, com comentário opcional. Assim a comunidade fica mais segura.',
  },
];
const PERGUNTAS = [
  {
    pergunta: 'Quando meu Riot ID aparece para outra pessoa?',
    resposta: 'Só depois do match, quando os dois aceitam jogar juntos. Antes disso, ninguém vê seu Riot ID nem seu Discord.',
  },
  {
    pergunta: 'Por que aparece "Novo jogador" em vez da nota?',
    resposta: 'A nota pública aparece a partir de 3 avaliações, para não depender de uma ou duas opiniões.',
 },
  {
    pergunta: 'Preciso ter 18 anos?',
    resposta: 'Sim. O TeamUp é só para maiores de 18 anos, e você confirma isso no primeiro acesso.',
  },
  {
    pergunta: 'O que é "função complementar"?',
    resposta: 'É um filtro da busca que esconde quem tem a mesma função principal que a sua, para o duo não disputar o mesmo papel.',
  },
  {
    pergunta: 'Recusar um convite prejudica minha reputação?',
    resposta: 'Não. Recusar não afeta sua nota. Quem convidou só precisa esperar alguns dias para convidar você de novo.',
  },
  {
    pergunta: 'Como denuncio alguém?',
    resposta: 'No perfil da pessoa ou na tela de avaliação, toque em "Denunciar" e escolha o motivo. A equipe de moderação analisa cada denúncia.',
  },
  {
    pergunta: 'Como excluo minha conta?',
    resposta: 'Na Área do Jogador, toque em "Excluir minha conta". Seus dados são apagados, e as avaliações que você deu continuam, mas sem identificar você.',
  },
];
const foco = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque';
/** Como funciona (RF16): a jornada e as perguntas frequentes. Página 
pública, sem login. */
export function ComoFunciona() {
  return (
    <Layout acoes={<Link to="/" className="text-xs text-destaque hover:underline">Voltar ao início</Link>}>
      <article className="flex w-full max-w-180 flex-col gap-8">
        <header className="flex flex-col gap-4">
          <p className="text-xs font-bold text-destaque">COMO FUNCIONA</p>
          <h1 className="text-titulo font-bold lg:text-titulo-grande">Do 
convite ao duo, com respeito.</h1>
          <p className="text-md text-texto-suave">
            O TeamUp ajuda você a encontrar um duo de Valorant com afinidade. 
           Veja a jornada e as dúvidas mais comuns.
          </p>
        </header>
        <section aria-labelledby="titulo-jornada" className="flex flex-col gap-4">
          <h2 id="titulo-jornada" className="text-xl font-bold">
            A jornada em 6 passos
          </h2>
          <ol className="flex flex-col gap-4">
            {PASSOS.map((p, i) => (
              <li key={p.titulo} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-destaque-fundo text-sm font-bold text-destaque"
                >
                  {i + 1}
                </span>
                <div>
                  <p className="font-bold">{p.titulo}</p>
                  <p className="text-sm text-texto-suave">{p.texto}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="titulo-faq" className="flex flex-col gap-4">
          <h2 id="titulo-faq" className="text-xl font-bold">
            Perguntas frequentes
          </h2>
          <ul className="flex flex-col gap-3">
            {PERGUNTAS.map((f) => (
              <li key={f.pergunta}>
                <details className="group rounded-lg border border-borda bg-superficie">
                  <summary
                    className={`flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg p-4 font-bold [&::-webkit-details-marker]:hidden ${foco}`}
                  >
                    {f.pergunta}
                    <span aria-hidden="true" className="text-xl text-destaque transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="px-4 pb-4 text-texto-suave">{f.resposta}</p>
                </details>
              </li>
            ))}
          </ul>
        </section>
        <p className="text-sm text-texto-suave">
          Ainda com dúvida? Leia os{' '}
          <Link to="/termos" className={`rounded-caixa text-destaque underline ${foco}`}>
            Termos de uso
          </Link>{' '}
          ou fale com o suporte no rodapé.
        </p>
      </article>
    </Layout>
  );
}