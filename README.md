# AvaliaEduc no domínio (avaliaeduc.com.br)

Site do GitHub Pages que faz o AvaliaEduc abrir no domínio (Atualizações 284 e 285 do LEIA-ME do sistema).

- `avaliaeductest/index.html`: abre o sistema de **teste** ocupando a tela toda (avaliaeduc.com.br/avaliaeductest). O link do Web App fica em `SISTEMA_URL`.
- `index.html`: o endereço principal leva direto para `/avaliaeductest/`.
- `404.html`: endereço que não existe volta para o início.
- `CNAME`: o domínio (avaliaeduc.com.br).
- `favicon.png`: o ícone da aba do navegador.

Quando o sistema oficial entrar (2027), cada município ganha a sua pasta (por exemplo, `juazeirodopiaui`, sem acento e sem espaço): copie a pasta `avaliaeductest` com esse nome e troque o título e o `SISTEMA_URL` pelo link do sistema oficial. Depois, ajuste o `index.html` principal se ele deve levar para outra pasta.

Todas as páginas têm `<meta name="robots" content="noindex, nofollow, noarchive">` (Atualização 286), para o site não aparecer nas buscas. Não crie um `robots.txt` bloqueando o site: com ele, o Google não lê esse aviso.
