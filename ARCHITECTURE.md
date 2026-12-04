# 🏛️ Arquitetura do TeamUp

Este documento descreve a arquitetura técnica do TeamUp: visão geral, fluxos principais, modelo de dados, API,
regras de negócio, segurança da aplicação e as decisões técnicas por trás de cada escolha.

O pipeline de CI/CD e as práticas de segurança do ciclo de desenvolvimento estão em [DEVSECOPS.md](./DEVSECOPS.md).

---

## 📐 Visão Geral

O TeamUp é uma **SPA (React) servida pelo mesmo Cloudflare Worker que expõe a API**. Não existe servidor próprio:
o código roda na rede de borda da Cloudflare, perto de quem acessa, e o banco é o D1 (SQLite gerenciado).

```mermaid
graph LR
    Browser["🌐 Navegador<br/>(React SPA)"]
    Edge["☁️ Cloudflare Edge<br/>(HTTPS)"]
    Assets["📦 Assets estáticos<br/>(index.html, JS, CSS, fontes)"]
    Worker["⚙️ Worker<br/>(Hono · /api/*)"]
    D1["🗄️ Cloudflare D1<br/>(SQLite)"]
    Discord["🔐 Discord OAuth2"]
    CDN["🖼️ cdn.discordapp.com<br/>(fotos de perfil)"]
    Resend["✉️ Resend<br/>(e-mail do suporte)"]

    Browser -->|"HTTPS"| Edge
    Edge -->|"qualquer rota que não é /api"| Assets
    Edge -->|"/api/*"| Worker
    Worker -->|"SQL com prepare e bind"| D1
    Worker -->|"troca o code por token e lê o usuário"| Discord
    Worker -->|"formulário de suporte"| Resend
    Browser -->|"redirect de login"| Discord
    Browser -->|"carrega a foto"| CDN

    style Browser fill:#e1f5ff
    style Worker fill:#f38020,color:#fff
    style D1 fill:#f38020,color:#fff
    style Edge fill:#1e1e1e,color:#fff
    style Discord fill:#5865f2,color:#fff
    style Resend fill:#000,color:#fff
```

### Camadas

1. **Apresentação (navegador)**: React 19 renderiza as telas; React Router faz a navegação sem recarregar a página.
2. **Borda (Cloudflare)**: termina o HTTPS e decide o destino da requisição. `run_worker_first: ["/api/*"]` manda a
   API para o Worker; o resto é servido como arquivo estático, com *fallback* para `index.html` (SPA).
3. **API (Worker + Hono)**: middlewares de segurança, sessão e autorização; uma rota por caso de uso.
4. **Regras de negócio (`worker/rules.ts`)**: funções puras, sem I/O, testadas isoladamente.
5. **Dados (D1)**: SQLite com migrations versionadas; um banco por ambiente.
6. **Identidade (Discord)**: provedor OAuth2 externo; o TeamUp não guarda senha. As fotos de perfil vêm do CDN do
   Discord (único domínio de imagem liberado na CSP).
7. **E-mail (Resend)**: envia as mensagens do formulário de suporte para a caixa da equipe.

### Um Worker, três ambientes

| Ambiente | Worker | Banco D1 | Quem usa |
|----------|--------|----------|----------|
| local | `workerd` via Vite | `.wrangler/state` (arquivo local) | Quem está desenvolvendo |
| staging | `teamup-staging` | `teamup-staging` | O time, para testar antes de liberar |
| production | `teamup` | `teamup-production` | Os jogadores |

O ambiente é escolhido no **build** (`vite build --mode staging|prod`, que lê `CLOUDFLARE_ENV` de `.env.staging` /
`.env.prod`). O `wrangler.jsonc` define os bindings de cada um.

---

## 🔐 Fluxo de Login (Discord OAuth2)

```mermaid
sequenceDiagram
    actor U as 👤 Jogador
    participant SPA as ⚛️ React
    participant W as ⚙️ Worker
    participant D as 🔐 Discord
    participant DB as 🗄️ D1

    U->>SPA: Marca "Tenho 18 anos ou mais"
    U->>SPA: Clica "Entrar com Discord"
    SPA->>W: GET /api/auth/discord?maior18=1
    W->>W: Gera state aleatório (32 bytes)
    W-->>U: 302 para o Discord + cookies oauth_state e oauth_18<br/>(HttpOnly, Secure, SameSite=Lax, 10 min)
    U->>D: Autoriza o app (escopo identify)
    D-->>U: 302 para /api/auth/callback?code&state
    U->>W: GET /api/auth/callback
    W->>W: Confere state == cookie (senão, erro)
    W->>D: POST /oauth2/token (code + client_secret)
    D-->>W: access_token
    W->>D: GET /users/@me
    D-->>W: id, username, global_name, avatar
    W->>DB: Busca usuário pelo discord_id
    alt Banido
        W-->>U: 302 /suspensa (sem sessão)
    else Conta nova sem declaração de 18+
        W-->>U: 302 /?erro=idade
    else OK
        W->>DB: Cria/atualiza usuário e grava SHA-256 do token de sessão
        W-->>U: 302 /jogador + cookie sessao (HttpOnly, Secure, SameSite=Lax, 30 dias)
    end
```

### Por que guardar o hash do token, e não o token?

O cookie `sessao` leva 32 bytes aleatórios. No D1 fica só o **SHA-256** desse valor. Se o banco vazar, quem tiver a
cópia não consegue montar um cookie válido. Como o token tem alta entropia, um hash rápido (SHA-256) é suficiente e
cabe no limite de 10 ms de CPU por requisição do plano gratuito, ao contrário de bcrypt/argon2.

### Papel do usuário em cada requisição

O middleware `exigirSessao` (`worker/sessao.ts`) busca a sessão, recusa banidos (apagando as sessões deles) e calcula
o **papel efetivo**:

- **admin** se o `discord_id` está em `ADMIN_DISCORD_IDS` (configuração, muda só por PR);
- **moderador** se `users.papel = 'moderador'`;
- **jogador** nos outros casos.

Como o papel é calculado a cada requisição, promover, remover ou banir vale na hora, sem novo login.

---

## 🤝 Fluxo de Convite, Match e Avaliação

```mermaid
sequenceDiagram
    actor M as 👤 Marina
    actor L as 👤 LunaVela
    participant W as ⚙️ Worker
    participant DB as 🗄️ D1

    M->>W: POST /api/convites { para: LunaVela }
    W->>W: podeConvidar (perfil mínimo, sem convite ativo,<br/>sem recusa recente, limite de pendentes)
    W->>DB: INSERT invites (status pendente)
    Note over DB: Índice único impede 2 convites ativos no mesmo par
    L->>W: GET /api/convites
    W-->>L: Convite recebido (sem Riot ID/Discord)
    L->>W: POST /api/convites/:id/aceitar
    W->>DB: UPDATE ... WHERE para_user = LunaVela AND status = 'pendente'
    W-->>L: { matchId }
    M->>W: GET /api/matches/:id
    W-->>M: Riot ID e Discord de LunaVela (só para os dois participantes)
    M->>W: POST /api/matches/:id/avaliacao { nota: 5 }
    W->>W: podeAvaliar (participante, match aceito, ainda não avaliou)
    W->>DB: INSERT ratings (UNIQUE invite_id + autor_id)
```

Um terceiro que tente abrir `/api/matches/:id` recebe **404**, e não 403: a resposta não revela que o match existe.

---

## 🗄️ Modelo de Dados

```mermaid
erDiagram
    users ||--o{ sessions : "tem"
    users ||--o| profiles : "tem"
    users ||--o{ invites : "envia / recebe"
    invites ||--o{ ratings : "permite (1 por participante)"
    users ||--o{ ratings : "dá / recebe"
    users ||--o{ reports : "denuncia / é denunciado"
    users ||--o{ moderacao_log : "age / é alvo"
    reports ||--o{ moderacao_log : "referencia"
    reports ||--o{ evidencias : "anexa (até 3)"
    users ||--o{ suporte_mensagens : "envia (opcional)"
    users ||--o{ salvos : "salva / é salvo"
    users ||--o{ bloqueios : "bloqueia / é bloqueado"
    users {
        TEXT id PK "UUID"
        TEXT discord_id UK
        TEXT discord_username
        TEXT nome
        TEXT avatar "hash do avatar"
        TEXT papel "jogador | moderador"
        INTEGER banido
        TEXT maior_idade_em "RN06"
        TEXT excluido_em "RNF09"
    }
    sessions {
        TEXT id PK "SHA-256 do token"
        TEXT user_id FK
        TEXT expira_em
    }
    profiles {
        TEXT user_id PK
        TEXT riot_id
        TEXT elo
        TEXT funcao_primaria
        TEXT funcao_secundaria
        TEXT turnos "JSON"
        INTEGER disponivel
        TEXT estilo
        TEXT genero
        INTEGER genero_visivel "RN05"
        TEXT bio
    }
    invites {
        TEXT id PK "também é o id do match"
        TEXT de_user FK
        TEXT para_user FK
        TEXT status "pendente | aceito | recusado"
        TEXT criado_em
        TEXT respondido_em
    }
    ratings {
        TEXT id PK
        TEXT invite_id FK
        TEXT autor_id FK
        TEXT avaliado_id FK
        INTEGER nota "1 a 5"
        TEXT comentario
    }
    reports {
        TEXT id PK
        TEXT autor_id FK
        TEXT denunciado_id FK
        TEXT motivo "categoria"
        TEXT descricao
        TEXT status "aberta | resolvida"
        TEXT resolucao "arquivada | banido"
    }
    moderacao_log {
        TEXT id PK
        TEXT autor_id FK
        TEXT acao
        TEXT alvo_id FK
        TEXT denuncia_id FK
        TEXT motivo
    }
    evidencias {
        TEXT id PK
        TEXT denuncia_id FK
        TEXT tipo "png, jpeg ou webp"
        INTEGER tamanho "até 1 MB"
        BLOB dados
    }
    suporte_mensagens {
        TEXT id PK
        TEXT user_id FK "se estava logado"
        TEXT email_resposta
        TEXT assunto
        TEXT mensagem
        TEXT ip_hash "SHA-256 do IP"
        INTEGER enviado
    }
```

**View `ratings_validas`**: as avaliações cujo autor não está banido. Toda leitura de reputação (nota, distribuição,
lista, busca, convites, matches) usa a view; a tabela `ratings` continua recebendo as gravações. Se uma conta for
desbanida, as avaliações dela voltam a contar.

### Migrations

| Migration | O que adiciona |
|-----------|----------------|
| `0001_init` | Tabelas `users`, `sessions`, `profiles`, `invites`, `ratings`, `reports` |
| `0002_login_discord` | `users.avatar`, `users.maior_idade_em`, índice de expiração de sessão |
| `0003_perfil_gamer` | `profiles.disponivel`, `profiles.genero_visivel` |
| `0004_convites_match` | `invites.respondido_em`, índices e **índice único parcial** de convite ativo por par |
| `0005_papeis_moderacao` | `users.papel` e tabela `moderacao_log` |
| `0006_denuncias` | `reports.descricao`, `resolucao`, `resolvido_em`, `resolvido_por` |
| `0007_exclusao_conta` | `users.excluido_em` |
| `0008_suporte` | Tabela `suporte_mensagens` (formulário de suporte e limite anti-spam) |
| `0009_ratings_validas` | View `ratings_validas` (avaliações de banidos não contam) |
| `0010_evidencias` | Tabela `evidencias` (imagens anexadas às denúncias) |
| `0011_jogadores_salvos` | Tabela `salvos` (jogadores salvos, RF15) |
| `0012_bloqueios` | Tabela bloqueios (RF13)

Regra do time: **migration só adiciona** (colunas, tabelas, índices). Nada é renomeado ou apagado, para que a versão
anterior do código continue funcionando enquanto o deploy acontece (as migrations rodam antes do deploy do Worker).

---

## 🔌 API

Todas as rotas ficam sob `/api`. Respostas de erro são sempre JSON genérico (`{ "error": "codigo" }`), sem stack trace.
Toda resposta que traz pessoas inclui `avatarUrl` (foto do Discord, montada e validada por `avatarUrl()` em `worker/util.ts`).

| Método e rota | Acesso | Função |
|---------------|--------|--------|
| `GET /health` | Público | Health check (smoke test e probes do Kubernetes) |
| `GET /auth/discord`, `GET /auth/callback` | Público | Login OAuth2 (RF01) |
| `POST /auth/logout` | Público | Encerra a sessão |
| `POST /suporte` | Público | Formulário de suporte: guarda a mensagem e envia por e-mail (limites anti-spam) |
| `GET /me` | Sessão | Dados do próprio usuário, papel e convites pendentes |
| `POST /me/excluir` | Sessão | Exclui (anonimiza) a própria conta (RNF09) |
| `GET /perfil` | Sessão | Perfil próprio, etapas concluídas, busca liberada e reputação própria (RF02, RF03, RN01) |
| `PUT /perfil/{jogos,nivel,horarios,estilo}` | Sessão | Salva uma etapa (RF02, RF04, RN05) |
| `GET /jogadores` | Sessão + perfil mínimo | Busca com filtros (RF05, RN03, RN05) |
| `GET /jogadores/:id` | Sessão | Perfil público, reputação, todas as avaliações (com ou sem comentário) e relação com quem vê (RF06) |
| `GET /convites`, `POST /convites` | Sessão | Lista e envia convites (RF07, RF08) |
| `POST /convites/:id/aceitar` · `/recusar` | Quem recebeu | Responde o convite (RF08) |
| POST /convites/:id/cancelar | Quem enviou | Cancela (apaga) o convite pendente (RF14) |
| `GET /matches`, `GET /matches/:id` | Participantes | Histórico e contatos do parceiro (RF09, RN02) |
| `POST /matches/:id/avaliacao` | Participantes | Avaliação de 1 a 5 (RF10, RN04) |
| `POST /denuncias` | Sessão | Denuncia um jogador, com até 3 imagens de evidência (multipart) (RF11) |
| `GET /salvos`, `POST /salvos`, `DELETE /salvos/:id` | Sessão | Lista, salva e remove jogadores salvos; só os próprios (RF15, RN10) |
| `GET /moderacao`, `POST /moderacao/...` | Moderador ou admin | Denúncias com evidências, arquivar, banir; desbanir só admin (RF12, RN07) |
| `GET /moderacao/banidos` | Moderador ou admin | Usuários banidos com motivo, quem baniu, denúncias e evidências |
| `GET /moderacao/evidencias/:id` | Moderador ou admin | A imagem de uma evidência (Content-Type validado, CSP sandbox) |
| `GET /equipe`, `POST /equipe/moderadores...` | Admin | Gestão de moderadores e histórico |

### Ordem dos middlewares (`worker/index.ts`)

1. `secureHeaders()`: CSP, `X-Frame-Options`, `nosniff`, HSTS e afins em toda resposta da API.
2. `csrf()`: recusa POST de formulário vindo de outra origem.
3. Sessão: toda rota exige sessão, exceto `/api/health`, `/api/suporte` e `/api/auth/*` (`rotaPublica`).
4. Rota: valida a entrada com Zod, aplica a regra de negócio e acessa o D1 com SQL parametrizado.
5. `onError`: erros esperados mantêm o status com corpo genérico; o resto vira 500 sem detalhes.

---

## 📏 Regras de Negócio → Código

| Requisito | Função (`worker/rules.ts`) | Usada em |
|-----------|----------------------------|----------|
| RN01 perfil mínimo | `perfilCompleto` | `perfil.ts`, `jogadores.ts`, `convites.ts` |
| RF03 checklist | `etapasConcluidas`, `proximaEtapa` | `perfil.ts` |
| RF02 Riot ID | `riotIdValido` | `perfil.ts` |
| RF04 funções | `funcoesValidas` | `perfil.ts` |
| RN03 complementar | `funcaoComplementar` | busca (`jogadores.ts`) |
| RN05 gênero | `generoParaSalvar` | `perfil.ts` |
| RF05 elo e ordenação | `faixaElo`, `compatibilidade` | `jogadores.ts` |
| Nota pública (3+) | `notaPublica` | `jogadores.ts`, `convites.ts` |
| RN06 / RN07 login | `decidirLogin` | `auth.ts` |
| RNF04 rotas públicas | `rotaPublica` | `index.ts` |
| RF07 convite | `podeConvidar` | `convites.ts` |
| RF10 / RN04 avaliação | `notaValida`, `podeAvaliar` | `convites.ts` |
| Papéis | `listaAdmins`, `papelEfetivo`, `podeModerar`, `podeMudarModerador` | `sessao.ts`, `equipe.ts` |
| RF11 denúncia | `podeDenunciar` | `moderacao.ts` |
| RF12 / RN07 banimento | `podeBanir`, `podeDesbanir` | `moderacao.ts` |
| RF12 quem trata a denúncia | `podeTratarDenuncia` (sem conflito de interesse; denúncia contra moderador só com admin) | `moderacao.ts` |
| RNF09 exclusão | `dadosAnonimizados` | `index.ts` |
| RF11 evidências | `tipoImagem`, `validarEvidencias` | `moderacao.ts` |
| Suporte anti-spam | `podeEnviarSuporte` | `suporte.ts` |
| GET /bloqueios, POST /bloqueios, DELETE /bloqueios/:id | Sessão | Lista,
bloqueia e desbloqueia; só os próprios (RF13, RN08) | na API; 
| RF13 / RN08
bloqueio | podeBloquear, haBloqueio | bloqueios.ts, jogadores.ts,
convites.ts |
| RF14 / RN09 — cancelar e expirar | podeCancelarConvite, diasParaExpirar | convites.ts, index.ts |
| RF15 / RN10 salvos | `podeSalvar` | `salvos.ts` |
| Foto de perfil | `avatarUrl` (`worker/util.ts`) | todas as rotas que trazem pessoas |

---

## 🎨 Frontend

### Rotas

| Rota | Tela | Acesso |
|------|------|--------|
| `/` | Entrar | Público |
| `/termos`, `/privacidade` | Termos de uso, Política de privacidade | Público |
| `/suspensa` | Conta suspensa | Público |
| `/jogador` | Área do Jogador | Sessão |
| `/perfil/:etapa` | Onboarding (jogos, nivel, horarios, estilo) | Sessão |
| `/buscar` | Buscar duo | Sessão + perfil mínimo |
| `/jogadores/:id` | Perfil público | Sessão |
| `/convites` | Caixa de convites | Sessão |
| `/matches`, `/matches/:id`, `/matches/:id/avaliar` | Matches, Deu match!, Avaliar | Participantes |
| `/moderacao` | Painel de moderação (aba Denúncias) | Moderador ou admin |
| `/moderacao?aba=banidos` | Usuários banidos com motivo e evidências | Moderador ou admin |
| `/moderacao/equipe` | Equipe | Admin |

As telas que exigem sessão usam o hook `useProtegido`: sem sessão (401) voltam para a entrada; banido (403) vai para
`/suspensa`; 404 e falha de rede têm telas próprias. A autorização real é sempre do servidor; o front só esconde o
que a pessoa não pode usar.

### Design system

- **Tokens** em `src/index.css` (`@theme` do Tailwind): cores (`fundo`, `superficie`, `destaque`, `perigo`...),
  escala tipográfica e raios, extraídos do protótipo do Figma. Componentes não usam valores soltos.
- **Componentes base** em `src/components/`: `Botao` (primário, secundário, perigo), `Cartao`, `Aviso`, `Modal` e
  `Folha` (`<dialog>` nativo), `Opcoes` (radios/checkboxes com visual de chip), `Interruptor` (`role="switch"`),
  `Campo`, `EscolhaEstrelas`...
- **`Avatar`**: foto do Discord com volta para as iniciais se não houver foto ou a imagem falhar; com `para`, vira
  link para o perfil público (clicar na foto abre o perfil da pessoa).
- **Janelas**: `ModalDenuncia` (com anexos), `ModalSuporte` (formulário de suporte), `ModalExcluirConta`.
- **Rodapé** em todas as telas com Suporte, Termos de uso e Política de privacidade.
- **Mobile-first**: navegação no topo no desktop e barra fixa embaixo no celular.
- **Acessibilidade**: inputs nativos, `label` em todo campo, foco visível, `aria-live` nas mensagens, contraste AA.

---

## 🔒 Segurança na Aplicação

| Ameaça | Mitigação |
|--------|-----------|
| SQL injection | Só `prepare().bind()`; listas via `json_each(?)`; nenhum SQL montado com strings |
| Entrada maliciosa | Zod em toda rota (enums, tamanhos máximos, UUID nos ids) |
| Sequestro de sessão | Token de 32 bytes, cookie `HttpOnly; Secure; SameSite=Lax`, hash no banco, expiração |
| Login forjado (OAuth) | `state` aleatório em cookie, conferido no callback |
| CSRF | `SameSite=Lax` + middleware `csrf()` do Hono |
| XSS | React escapa por padrão; CSP sem scripts de terceiros (`public/_headers`) |
| Clickjacking | `frame-ancestors 'none'` e `X-Frame-Options: DENY` |
| Vazamento de contatos | Riot ID/Discord só em `/api/matches/:id` para os dois participantes (RN02) |
| Enumeração de recursos | 404 para o que a pessoa não pode ver (matches, convites alheios) |
| Abuso | Limites de convites pendentes, de denúncias por dia e espera após recusa |
| Escalada de privilégio | Admin só por configuração; papel calculado no servidor; hierarquia em `podeBanir` |
| Conta banida ativa | Sessões apagadas no banimento e conferência a cada requisição |
| Avaliações de contas banidas | View `ratings_validas` tira essas avaliações de toda a reputação |
| Upload malicioso (evidências) | Tipo conferido pelos bytes (PNG/JPEG/WebP), até 3 arquivos de 1 MB, imagem servida só para a equipe com `Content-Type` fixo, `no-store` e CSP `sandbox` |
| Spam no suporte (rota pública) | 3 mensagens por hora por IP (só o hash é guardado), 100 por dia, campo-armadilha; e-mail só em texto |
| URL de foto manipulada | `avatarUrl()` valida o id e o hash do Discord antes de montar a URL |

---

## 🧭 Decisões Técnicas

### Por que Cloudflare Workers + D1?
O plano gratuito cobre o MVP (100 mil requisições/dia), o deploy é um comando e frontend e API ficam no mesmo
domínio. Isso dispensa CORS e permite cookie `SameSite` sem configuração extra. O D1 é SQLite: simples de testar
localmente e com migrations nativas no Wrangler.

### Por que Hono e não Express?
O Express depende de APIs do Node que o runtime do Workers não tem. O Hono foi feito para Workers, é pequeno e tem
middlewares prontos de segurança (`secureHeaders`, `csrf`, cookies).

### Por que SQL sem ORM?
O banco é pequeno e as consultas são poucas e conhecidas. Com SQL literal e `bind`, fica claro o que roda, é fácil de
revisar no PR e o Semgrep consegue analisar sem falso negativo. Por isso o projeto evita montar SQL com template
strings, mesmo com constantes.

### Por que admins por configuração?
Uma mudança de admin passa por PR, revisão e pipeline, e fica registrada no Git. Se uma conta de moderador for
comprometida, ela não consegue se promover nem remover os admins.

### Por que anonimizar em vez de apagar ao excluir a conta?
`ratings` tem `ON DELETE CASCADE`: apagar o usuário apagaria as avaliações que ele deu e mudaria a reputação de outras
pessoas. A exclusão remove os dados pessoais e deixa os registros como "Conta excluída".

### Por que filtrar (e não apagar) as avaliações de banidos?
Apagar seria irreversível: se o banimento for revisto, a reputação de outras pessoas ficaria errada para sempre. Com a
view `ratings_validas`, banir tira as avaliações da conta e desbanir devolve, sem perder dados.

### Por que as evidências ficam no D1?
São no máximo 3 imagens de 1 MB por denúncia, bem abaixo do limite de linha do D1, e assim não é preciso configurar
outro serviço. Se o volume crescer, as imagens podem ir para o R2 (armazenamento de objetos da Cloudflare).

### Por que Resend para o suporte?
O Workers não envia e-mail sozinho sem domínio próprio. O Resend tem plano gratuito, uma API HTTP simples e permite
enviar para o e-mail dono da conta (o do suporte) sem domínio. A mensagem também fica no D1, então nada se perde se o
envio falhar.

### Por que Docker e Kubernetes se produção é serverless?
Só para o **DAST**: o ZAP precisa atacar uma instância rodando. A imagem executa o Worker no `workerd` (o mesmo runtime
de produção) com D1 local, num cluster `kind` que existe apenas durante o job do CI. Veja [DEVSECOPS.md](./DEVSECOPS.md).

### Limites do plano gratuito
- 10 ms de CPU por requisição: nada de hash de senha ou processamento pesado por request.
- O WAF da Cloudflare exige domínio próprio; com `*.workers.dev`, as proteções ficam na aplicação. Quando houver
  domínio, produção passa a usar `custom_domain` com `workers_dev: false` (instruções no `wrangler.jsonc`).
