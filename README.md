# AvaliaEduc no domínio (avaliaeduc.com.br)

Site do GitHub Pages que faz o AvaliaEduc abrir no domínio (Atualizações 284 e 285 do LEIA-ME do sistema).

- `avaliaeductest/index.html`: abre o sistema de **teste** ocupando a tela toda (avaliaeduc.com.br/avaliaeductest). O link do Web App fica em `SISTEMA_URL`.
- `juazeirodopiaui/index.html`: abre o sistema **oficial** de Juazeiro do Piauí (avaliaeduc.com.br/juazeirodopiaui, Atualização 296). Enquanto o `SISTEMA_URL` estiver vazio, a página mostra que o link ainda não foi configurado.
- `index.html`: página de apresentação do endereço principal (Atualização 366), com o acesso de cada município e, no rodapé, o link do ambiente de testes.
- `logo.png`: a logo usada na página de apresentação.
- `imagens/`: as telas do sistema que aparecem na seção "As telas do sistema" da página de apresentação (Atualizações 367 e 376), com dados fictícios. Para trocar uma imagem, substitua o arquivo `.webp` com o mesmo nome (1920 × 1200). `robo-ia.webp` (corpo inteiro, faixa da AvaliaEduc IA) e `robo.webp` (o pequeno, ao lado do aviso de acesso) são o robô da AvaliaEduc IA, com fundo transparente.
- `404.html`: endereço que não existe volta para o início.
- `CNAME`: o domínio (avaliaeduc.com.br).
- `favicon.png`: o ícone da aba do navegador.

Cada município ganha a sua pasta (sem acento e sem espaço, como `juazeirodopiaui`): copie a pasta `avaliaeductest` com esse nome e troque o título e o `SISTEMA_URL` pelo link do sistema oficial. Depois, acrescente o município na página de apresentação (`index.html`): copie o bloco `<a class="municipio">` e troque o nome e o endereço da pasta.

Todas as páginas têm `<meta name="robots" content="noindex, nofollow, noarchive">` (Atualização 286), para o site não aparecer nas buscas. Não crie um `robots.txt` bloqueando o site: com ele, o Google não lê esse aviso.
