# AvaliaEduc no domínio (avaliaeduc.com.br)

Site do GitHub Pages que faz o AvaliaEduc abrir no domínio (Atualizações 284 e 285 do LEIA-ME do sistema).

- `avaliaeductest/index.html`: abre o sistema de **teste** ocupando a tela toda (avaliaeduc.com.br/avaliaeductest). O link do Web App fica em `SISTEMA_URL`.
- `juazeirodopiaui/index.html`: abre o sistema **oficial** de Juazeiro do Piauí (avaliaeduc.com.br/juazeirodopiaui, Atualização 296). Enquanto o `SISTEMA_URL` estiver vazio, a página mostra que o link ainda não foi configurado.
- `index.html`: o endereço principal leva direto para `/avaliaeductest/`.
- `404.html`: endereço que não existe volta para o início.
- `CNAME`: o domínio (avaliaeduc.com.br).
- `favicon.png`: o ícone da aba do navegador.

Cada município ganha a sua pasta (sem acento e sem espaço, como `juazeirodopiaui`): copie a pasta `avaliaeductest` com esse nome e troque o título e o `SISTEMA_URL` pelo link do sistema oficial. Depois, ajuste o `index.html` principal se ele deve levar para outra pasta.

Todas as páginas têm `<meta name="robots" content="noindex, nofollow, noarchive">` (Atualização 286), para o site não aparecer nas buscas. Não crie um `robots.txt` bloqueando o site: com ele, o Google não lê esse aviso.
