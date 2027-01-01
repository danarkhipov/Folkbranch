<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="Logo do Folkbranch" width="96" height="96">
  </picture>
</p>

# Folkbranch: árvore genealógica gratuita, para instalar no seu próprio servidor

As fontes oficiais são [github.com/danarkhipov/folkbranch](https://github.com/danarkhipov/folkbranch) e [folkbranch.com](https://folkbranch.com/). Repositórios com o mesmo nome em outras contas são cópias. Confira a tag em [Releases](https://github.com/danarkhipov/folkbranch/releases) e compare o SHA-256 do arquivo baixado com o valor no arquivo `.sha256` que o acompanha.

**Monte sua árvore genealógica, mantenha as fotos antigas juntas e guarde os relatos em voz dos parentes, em um arquivo privado que a sua família controla.**

Convide os parentes por um link. Eles veem a árvore no celular e enviam um relato com um único botão, sem instalar nada. O Folkbranch é gratuito, de código aberto e roda no seu computador ou no seu servidor.

<div align="center">

[Site](https://folkbranch.com) · [Comece aqui](#install) · [Veja a demonstração](docs/images/demo.webp) · [Versões](https://github.com/danarkhipov/folkbranch/releases/latest)

Idiomas do README: [English](README.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Català](README.ca.md) · [Polski](README.pl.md) · [Italiano](README.it.md) · **Português (Brasil)** · [Français](README.fr.md) · [Ajude a traduzir](docs/TRANSLATING.md)

</div>

![A árvore genealógica do Folkbranch: parentes identificados a partir de uma pessoa, com marcadores de genograma ao lado dos retratos e linhas de relacionamento entre as pessoas, e a ficha da pessoa aberta na aba Biografia](docs/images/hero-pt-BR.png)

[![CI](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml/badge.svg)](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/danarkhipov/folkbranch)](https://github.com/danarkhipov/folkbranch/releases) [![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

| Monte a árvore | Reúna os relatos | Guarde a sua história |
|:--|:--|:--|
| Gerações, parentescos e retratos, com marcadores de genograma e linhas de relacionamento, e os lugares onde os parentes viveram, em uma única tela ou em um mapa, ano a ano. | Envie a um parente um link com as suas perguntas. Ele toca em Gravar, e você revisa o relato antes de ele entrar no arquivo. | Biografias, documentos digitalizados, fontes e fotos em um único arquivo SQLite e em uma pasta que são seus, com o histórico de alterações. |

**Ir para:** [Instalação](#install) · [Recursos](#features) · [Comparação](#how-it-compares) · [O que ele não faz](#what-it-does-not-do) · [Agentes de AI](#ai-agents) · [Perguntas frequentes](#faq)

<a id="install"></a>
## Instalação

Uma pessoa da família cuida do arquivo e o instala. Os parentes só abrem um link no navegador. Durante a configuração, você pode optar por carregar uma família fictícia para conhecer o app.

### 1. Um comando em um computador Mac ou Linux

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh
```

Não precisa de Docker nem de Node: ele traz o que for preciso. Mostra um link; abra-o, dê um nome à sua família e, se quiser, carregue primeiro a família inventada para dar uma olhada.

Quer ler o script antes? O [`install.sh`](install.sh) é um único script de shell comum, e nas [versões](https://github.com/danarkhipov/folkbranch/releases/latest) estão os pacotes e as respectivas somas de verificação.

### 2. Um comando em um servidor Linux, para que os parentes consigam acessar

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sudo sh -s -- --server
```

O instalador nativo para servidor exige systemd e as portas 80 e 443 acessíveis. O HTTPS se configura sozinho e o app inicia junto com o servidor. Acrescente `--domain family.example.com` para usar o seu próprio domínio. Testado em contêineres com 512 MB de memória, reinicialização incluída, em Ubuntu, Debian, AlmaLinux, Rocky, Fedora e Amazon Linux.

### 3. Ou peça à sua AI para instalar (Claude Code, Codex, Cursor)

Cole esta linha no seu agente:

```text
Instale o Folkbranch https://github.com/danarkhipov/folkbranch/blob/main/skills/folkbranch/SKILL.md
```

Ele lê o guia de instalação aberto neste repositório, pergunta se deve instalar neste computador ou em um servidor, instala, abre o arquivo e se conecta sozinho. Para antes de qualquer passo que exija a sua senha ou dinheiro.

No **Claude Code** você também pode adicionar o plugin e depois pedir *"Instale o Folkbranch"*:

```text
/plugin marketplace add danarkhipov/folkbranch
/plugin install folkbranch@folkbranch
```

<details>
<summary>Outras formas: Docker, Windows, Railway e outras hospedagens</summary>

- Com Docker em um servidor: `curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh -s -- --domain family.example.com` executa a imagem com HTTPS automático.
- Windows: a cada versão são gerados um pacote e um instalador, o `install.ps1`, e ambos são executados em um servidor de build Windows, mas ninguém ainda os testou em um computador Windows de verdade. Com Docker, o caminho é seguro.
- Railway, Render, Fly.io e outras hospedagens, uma página para cada: [implantação](docs/DEPLOY.md).

</details>

Cópias de segurança, atualizações e servidores: o [guia de hospedagem própria](docs/SELF_HOSTING.md). Ele precisa de pouca memória: cerca de 70 MB no nosso teste pequeno e perto de 130 MB com 1.000 pessoas e 20 leitores ao mesmo tempo.

![Árvore genealógica, biografia, marcadores e linha de relacionamento no genograma, mapa com linha do tempo e prévia de impressão](docs/images/demo.webp)

## Uma olhada por dentro

| A família em um mapa | Um parente no celular, a quem foi pedido um relato |
|:--|:--|
| ![A família em um mapa em um determinado momento: as pessoas colocadas onde viviam, com uma linha do tempo embaixo](docs/images/map-en.png) | <img src="docs/images/story-phone-en.png" alt="Um celular mostrando um link aberto por um parente: uma pergunta e um botão grande Começar a gravar" width="260"> |
| Aperte Reproduzir e as pessoas se movem entre os lugares da sua vida. Todas as pessoas nestas imagens são inventadas. | Sem conta e sem app: uma pergunta, um botão, e o relato espera a sua revisão. |


## Por que as famílias escolhem

- **Os parentes entram por um link.** Sem senha para lembrar. Eles veem o gráfico identificado a partir de onde estão: "seu avô", "sua tia". Depois disso, entram com Google, código por e-mail, Telegram, Yandex ID ou VK ID, o que você ativar.
- **Uma avó consegue contar uma história com um único botão.** Mande um link: sem conta, um botão grande, e a voz dela espera a sua revisão antes de entrar no arquivo.
- **Os parentes recebem uma cópia que não precisa de nada.** Um único arquivo com o gráfico, as fichas e as fotos abre em qualquer navegador, sem servidor e sem internet, e as pessoas vivas ficam ocultas.
- **As pessoas vivas ficam em sigilo.** Leitores, convidados e agentes somente leitura não recebem os parentes vivos, nem qualquer pessoa ou relato que você escolher manter privado. Quem filtra é o servidor, não a página; o que alguém escreveu numa página ou numa legenda aparece como foi escrito.
- **Marque o que uma família carrega, como num genograma.** Marcadores nas pessoas e linhas para o jeito como duas pessoas se dão, com regras de privacidade próprias e uma única legenda que os explica.
- **Escreva uma página em conjunto.** Duas ou mais pessoas podem digitar na mesma página e ver o cursor umas das outras, e nada do que foi digitado se perde quando a rede cai.
- Abra **Histórico de alterações** na ficha para ver quem alterou uma data. Se aparecer a opção **Desfazer**, você pode restaurar o valor anterior. Cada versão mantém sua fonte.

<a id="features"></a>
## Recursos

- **Árvore genealógica.** Escolha uma pessoa para ver o parentesco dela com as demais. Mostre só os antepassados ou descendentes, abra o leque ou siga o caminho entre duas pessoas. Salve a visualização para voltar a ela.
- **Impressão.** Salve a árvore como imagem ou PDF. Depois que as ferramentas de impressão forem carregadas, você poderá fazer isso sem internet.
- **Datas e lugares.** Adicione aniversários e datas comemorativas ao calendário do celular. Acompanhe no mapa uma pessoa ou várias gerações ano a ano. Pesquise por Tsarítsin para encontrar Volgogrado.
- **Genograma.** Adicione símbolos ao lado dos retratos e use linhas para indicar laços estreitos ou conflitos. A legenda explica a árvore e o mapa. Os leitores não veem as marcações privadas.
- **Biografia.** Crie páginas para os estudos, o trabalho e a família. Insira fotos e use `@` para criar links para parentes e páginas. As alterações são sincronizadas quando a conexão volta.
- **Eventos e fontes.** Registre testemunhas de casamento ou padrinhos. Guarde datas divergentes com suas fontes. Imprima a ficha ou salve em PDF.
- **Seu arquivo.** Os dados e as fotos ficam com você. O servidor faz uma cópia diária do banco de dados. Nas configurações, baixe uma cópia completa com as fotos. Só com a autorização do proprietário o aplicativo envia um [resumo diário de uso](docs/PRIVACY.md), sem nomes, lugares nem conteúdo do arquivo.
- **Importação e exportação.** Confira os dados do [Gramps ou webtrees](docs/MOVING.md), GEDCOM, Excel, CSV, JSON ou texto simples antes de importar. Combine os registros com as fichas existentes ou substitua a árvore. Exporte em GEDCOM 5.5.1.
- **Neste dispositivo, se você quiser.** Rostos nas fotos são encontrados e reconhecidos a partir dos que você já marcou. Um nome só aparece quando você confirma. A fala vira texto para os relatos e para conversar com o assistente, com GigaAM para russo ou Whisper. O dono pode conectar um serviço de voz para que os editores possam optar por ditar com ele. O áudio é enviado ao provedor escolhido, e valem as políticas de retenção dele. O reconhecimento de rostos e a transcrição podem rodar localmente. Se um editor escolher um serviço em nuvem configurado, as fotos ou o áudio são enviados a esse provedor. Veja [AI e formatos](docs/AI_AND_FORMATS.md).

<details>
<summary>Todos os recursos</summary>

**A árvore**
- Todas as gerações em uma única tela, com cada parente identificado a partir da pessoa que você abre.
- Adicione um parente por qualquer lado de uma ficha, ou arraste uma linha entre duas pessoas. Arraste qualquer ponta de uma linha para movê-la, ou arraste a alça de um filho até um dos pais, ou até o ponto entre dois pais, para mudar de quem ele é filho.
- Uniões e filhos desenhados como em um genograma: parceiros não casados tracejados, um divórcio com duas barras, uma separação com uma, e filhos adotivos, de criação e enteados, cada um com seu próprio estilo, com uma legenda no gráfico.
- Marcadores de genograma nas pessoas, de um catálogo de 176 ou seus, com qualquer ícone, cor ou imagem, cada um com anos, uma nota e uma fonte, e linhas de relacionamento entre duas pessoas (40 tipos: próxima, rompida, em conflito, de cuidado e mais). Trace uma linha segurando Alt e arrastando entre duas pessoas. As sensíveis, entre elas a saúde da família, ficam ocultas para os leitores e fora dos arquivos GEDCOM, a menos que um editor as inclua, e uma única legenda explica o gráfico e o mapa.
- Camadas do gráfico: ligue e desligue marcadores, linhas, a legenda, fotos, anos e termos de parentesco. A impressão e a imagem levam os marcadores, as linhas e a legenda, e podem levar uma pequena legenda em caixa.
- Veja como duas pessoas são parentes e o caminho entre elas.
- Um leque de ancestrais para qualquer pessoa: a linhagem inteira em uma única imagem.
- Lugares com aquilo de que faziam parte, seus nomes antigos e um ponto no mapa, de modo que a busca por um nome histórico de lugar encontre as pessoas associadas ao nome atual.
- A família em um mapa, ano a ano: aperte Reproduzir e as pessoas se movem entre os lugares da sua vida; acompanhe todo o percurso de uma pessoa, ou a linha de um ancestral até você. O mapa vem com o app, então não pede nada a outro servidor.
- Uma crônica acrescenta entradas datadas ao lado do mapa da família. As entradas podem incluir lugares, rotas e regiões que mudam.
- Datas e números: aniversários de nascimento e de casamento dos próximos dois meses, a família em números e um arquivo para a agenda do celular.
- Salve visões de um ramo. Imprima o gráfico em PDF em uma folha ou em várias.
- Clique com o botão direito no gráfico: sobre uma pessoa, para abrir, adicionar um pai ou uma mãe, um cônjuge ou um filho, ou excluir; em um espaço vazio, para adicionar alguém ali ou carregar um arquivo. Passe o cursor sobre uma pessoa e toda a linha dela se ilumina.

**Uma página para cada parente**
- Um caderno: uma página principal por pessoa com as outras páginas dentro dela, uma trilha de navegação sobre uma página aninhada, `@` para pessoas e páginas, e marcas (não verificado, fonte) no menu de um parágrafo.
- Um editor de blocos com títulos, fotos no texto e links para outros parentes, páginas organizadas em uma árvore que você pode arrastar, um sumário e um índice de todas as páginas.
- Edite uma página em conjunto e continue trabalhando off-line: duas ou mais pessoas digitam na mesma página, nada do que foi digitado se perde quando a rede cai, e tudo é salvo sozinho quando a rede volta.
- Um salvamento em que você pode confiar: um indicador na barra principal, uma lista de Recuperação nos Ajustes, e uma página deixada aberta enquanto o servidor atualiza guarda tudo o que foi digitado.
- Uma vida em ordem, lida da ficha: nascimento, casamento, filhos, fatos e morte, e seus lugares em um mapa.
- Versões divergentes de uma data ou de um lugar, cada uma com a sua fonte, para que nada seja sobrescrito.
- Fatos com campos próprios (uma unidade e uma patente no serviço militar) e as pessoas presentes em um evento, com seus papéis: padrinhos, testemunhas, um padre.
- Fontes com o número do registro, a data do documento, uma transcrição e o arquivo que o guarda.
- Marque pessoas nas fotos, grave relatos em voz ou digite o que alguém lhe contou.
- Imprima uma pessoa, ou guarde-a em PDF: vida, família, fatos, biografia, relatos e fontes em uma ou duas páginas.
- Encontre e una fichas duplicadas, com opção de desfazer.

**Para toda a família**
- Peça um relato com até cinco perguntas, a partir da ficha da pessoa de quem se fala. O parente escolhe uma, responde e passa para a próxima, e a gravação espera na ficha até você aceitar.
- Papéis de dono, editor e leitor. Os leitores sugerem correções para você aceitar.
- O assistente desliza para dentro ao lado do gráfico e pode ser desligado por pessoa.
- Entre com Google, código por e-mail, Telegram, Yandex ID ou VK ID, cada um ativado nos ajustes com os passos na tela. Veja [formas de entrar](docs/SIGN_IN.md).
- Esconda dos leitores uma pessoa falecida, ou um único relato. Endereços e telefones de pessoas vivas só são visíveis para os editores.
- Um link somente para visualização, com senha opcional e data de validade.
- Funciona no navegador de um celular ou de um computador. A interface está disponível em inglês, espanhol, catalão e russo, com português do Brasil, francês, alemão, italiano, ucraniano e polonês em beta. Nos idiomas em beta, os nomes dos parentescos aparecem, por enquanto, em inglês. [Ajude a revisar uma tradução](docs/TRANSLATING.md). Um guia curto apresenta o app na primeira visita.

**Seus dados continuam seus**
- Um único arquivo SQLite e uma pasta de fotos no seu servidor. Sem telemetria, e fechado para mecanismos de busca. A única chamada que o servidor faz sozinho pergunta ao GitHub se existe uma versão mais nova, quando o proprietário abre o app (no máximo a cada 12 horas, ou a cada hora enquanto não há resposta) e sem nada sobre o seu arquivo; `FOLKBRANCH_UPDATE_CHECK=off` a desativa.
- Importe GEDCOM 5.5.1 e 7.0, arquivos do Gramps (.gramps e Gramps XML), Excel, CSV, JSON e texto simples: acrescente à família, una às pessoas que já estão lá ou substitua tudo, e traga as fotos junto com o arquivo. Exporte GEDCOM ou uma cópia completa do arquivo. [Migrar do Gramps ou do webtrees](docs/MOVING.md) é testado com arquivos desses programas.
- O servidor copia o banco de dados todo dia sozinho, e os ajustes mostram quando foi a última vez.
- Traga um caso de pesquisa da [skill de parentesco da ex-URSS](https://github.com/DenisSergeevitch/ex-ussr-kinship-research): o que foi comprovado vai para o gráfico, o resto fica como anotação.

**Neste dispositivo, se você quiser**
- Rostos nas fotos são encontrados e reconhecidos a partir dos que você já marcou. Um nome só aparece quando você confirma.
- A fala vira texto para os relatos e para conversar com o assistente, com GigaAM para russo ou Whisper.
- O dono pode conectar um serviço de voz para que os editores possam optar por ditar com ele. O áudio é enviado ao provedor escolhido, e valem as políticas de retenção dele.
- O reconhecimento de rostos e a transcrição podem rodar localmente. Se um editor escolher um serviço em nuvem configurado, as fotos ou o áudio são enviados a esse provedor. Veja [AI e formatos](docs/AI_AND_FORMATS.md).

![O gráfico da família inteira em uma única tela, com marcadores de genograma ao lado dos retratos, linhas de relacionamento entre as pessoas e a legenda aberta](docs/images/chart-en.png)

</details>

<a id="how-it-compares"></a>
## Comparação

O Folkbranch é para uma família que guarda a própria história em um servidor seu. [Gramps Web](https://www.grampsweb.org/) e [webtrees](https://webtrees.net/) são projetos de código aberto maduros, com mais ferramentas para pesquisa. MyHeritage, Ancestry e FamilySearch são serviços aos quais se recorre pelos seus acervos de registros, e são comparados [mais abaixo](#and-the-big-services).

| | Folkbranch | Gramps Web | webtrees |
|---|---|---|---|
| **Como rodar** | | | |
| O que é preciso | Um comando em Mac ou Linux, sem Docker. Um único processo com SQLite, cerca de 70 MB de memória¹ | Docker Compose: o app, o Celery e o Valkey, ou hospedagem paga do Grampshub (a partir de € 4 por mês) | PHP e um servidor web, com SQLite ou outro banco de dados |
| **A família** | | | |
| Os parentes entram | ✓ Por um link, sem senha nem e-mail. Depois Google, código por e-mail, Telegram, Yandex ID ou VK ID, o que você ativar | Uma senha, ou um serviço de login que você configura | Um nome de usuário e uma senha |
| Leitura sem conta | ✓ Um link, com senha e data de validade se você quiser | ✗ Todo leitor faz login | ✓ Páginas públicas, abertas a qualquer pessoa |
| Um parente conta uma história | ✓ Um link com as suas perguntas, um botão para falar, sem conta. Você revisa antes | Enviar uma gravação feita em outro lugar | Enviar uma gravação feita em outro lugar |
| Uma página para cada pessoa | ✓ Editor de blocos, fotos no texto, links para parentes | ✓ Notas formatadas com imagens, e um blog | Notas e um bloco HTML |
| Edições sugeridas esperam revisão | ✓ De leitores e agentes | ✗ Os colaboradores adicionam diretamente | ✓ Edições moderadas, definidas por usuário |
| Histórico e desfazer | ✓ Revertida pela ficha, se não foi editada depois | ✓ Alterações comparadas e desfeitas | Em parte: histórico, e as edições pendentes podem ser rejeitadas |
| Os vivos em sigilo | ✓ No servidor, junto com qualquer pessoa ou relato que você escolher | ✓ Marcas de privacidade nos registros | ✓ Regras de privacidade, por pessoa e por parentesco |
| Uma cópia que não precisa de nada | ✓ Um arquivo HTML com o gráfico, as fichas e as fotos, sem as pessoas vivas | Relatórios em PDF e HTML | Relatórios em PDF e HTML |
| **AI, nas suas condições** | | | |
| Agentes de AI via MCP | ✓ Integrado. As edições esperam revisão por padrão; os donos podem conceder acesso de escrita direta | Um servidor de terceiros, lê e escreve | Um módulo de terceiros, as gravações são moderadas |
| Um assistente no app | ✓ Lê e edita depois que você confirma. Sua chave ou um modelo local | ✓ Responde a perguntas e propõe edições que você aplica com um clique quando o administrador ativa isso. Sua chave ou um modelo local | ✗ |
| Rostos nas fotos | ✓ Encontrados e associados localmente ou com um serviço em nuvem configurado. Você confirma cada nome | ✓ Encontrados no servidor, nomeados à mão | Marcados à mão, com um módulo |
| Fala para texto | ✓ No seu dispositivo: GigaAM para russo, Whisper para os outros idiomas, ou um serviço de voz que você paga | ✗ | ✗ |
| **Onde eles vão além** | | | |
| Gráficos | A família inteira em uma tela, ou os ancestrais ou descendentes de uma pessoa. Leque de ancestrais, caminho de parentesco, PDF | ✓ Ancestrais, descendentes, ampulheta, leque, parentescos | ✓ Leque, ampulheta, parentescos e mais |
| Relatórios e livros | O gráfico e a página de uma pessoa em PDF. O assistente redige uma biografia a partir das fontes, para você revisar | ✓ Muitos relatórios | ✓ Muitos relatórios |
| Mapas e linhas do tempo | ✓ A família em um mapa ao longo dos anos, com as pessoas se movendo entre os lugares da sua vida, e os lugares de cada vida em ordem. Esse mapa vem com o app; o mapa de Lugares aparece quando este dispositivo permite o OpenStreetMap | ✓ Mapas e linhas do tempo | ✓ Mapas e linhas do tempo |
| Leitura de documentos | ✓ O assistente lê digitalizações, inclusive manuscritos, e propõe o que elas mostram, com o documento como fonte. Precisa de um modelo que enxergue imagens | ✓ Texto de digitalizações (OCR) no servidor. O assistente também pode ler uma captura de tela de uma fonte e propor registros, quando o administrador ativa um modelo que enxergue imagens | ✗ |
| DNA | ✗ | ✓ Correspondências, navegador de cromossomos, Y-DNA | Guarda apenas anotações sobre DNA |

Verificado em 6 de dezembro de 2026 no código e na documentação oficial: Gramps Web 26.11.3 com a sua API 3.26, e webtrees 2.2.6. Servidores e módulos de terceiros são identificados como tal. "—" significa que não verificamos, não que não exista. Vale a documentação de cada projeto.

¹ Nossa própria medição, com limite de 256 MB, 8 uploads, 40 visualizações de página e uma importação. Não medimos os outros no mesmo trabalho, por isso não damos números para eles.

**Escolha o Gramps Web** se você usa o Gramps Desktop, precisa de DNA ou de muitos tipos de relatório, ou quer que alguém hospede para você (Grampshub, um serviço pago à parte).
**Escolha o webtrees** se você publica sua pesquisa para outras pessoas, precisa de regras de acesso detalhadas, várias árvores, módulos ou muitos idiomas.
**Escolha o Folkbranch** se o arquivo é para a família: rodando em uma máquina pequena com um comando, parentes entrando pelo celular sem senha, e edições de agentes revisadas por padrão.

<a id="and-the-big-services"></a>
### E os grandes serviços

MyHeritage, Ancestry e FamilySearch guardam bilhões de registros, testes de DNA e árvores de outras pessoas. O Folkbranch não tem nada disso. Mas eles também fazem mais pelas famílias do que muita gente imagina:

- **Sem conta.** O *Ask someone for info* da Ancestry permite que qualquer pessoa envie dados ou fotos por um link, para o dono aceitar. Um site de família do MyHeritage pode ser público para convidados, com os vivos ocultos.
- **Voz.** O MyStories do MyHeritage grava no navegador e transcreve as palavras. O FamilySearch grava até cinco minutos no navegador, e a Ancestry no seu app.
- **AI.** O GAIA do MyHeritage, lançado em 4 de novembro de 2026, encontra registros e deixa você escolher o que entra na árvore. FamilySearch e Ancestry sugerem parentes e registros para você aceitar, e MyHeritage e Ancestry leem documentos manuscritos.

O que muda é onde o arquivo mora e quem decide. Aqui é o seu servidor, os seus parentes entram sem criar conta em um serviço, o processamento de rostos e de voz pode rodar no dispositivo e as edições de agentes são revisadas por padrão. Os dois combinam: pesquise lá, exporte em GEDCOM e mantenha aqui o arquivo da família.

<a id="what-it-does-not-do"></a>
## O que ele não faz

De propósito, porque exige o que um servidor de família não tem:

- **Sem acervos de registros nem sugestões.** Eles exigem bilhões de registros digitalizados e licenças. Pesquise no FamilySearch ou na Ancestry, ou deixe um agente fazer isso por meio de servidores MCP de terceiros.
- **Sem DNA.** Exige um exame de laboratório e guarda os dados mais sensíveis que existem. O Gramps Web faz isso bem.
- **Sem árvore mundial e sem cruzamento com desconhecidos.** Exige milhões de usuários, e este arquivo é fechado para mecanismos de busca e para estranhos por princípio.
- **Sem versão hospedada.** Você mesmo o executa, em casa ou em um servidor.
- **Sem animação de fotos.** Isso não ajuda uma família a guardar a sua história e coloca palavras na boca dos mortos.

Ainda não, e talvez mais adiante:

- Sem relatórios além do gráfico e da página de uma pessoa em PDF. Um livro da família está no [roteiro](docs/ROADMAP.md).
- Uma árvore por instalação. A interface está em inglês, russo, espanhol e catalão, e em mais seis idiomas como traduções automáticas em beta.
- Sem sincronização com programas de computador, e sem plugins.

<a id="ai-agents"></a>
## Agentes de AI

```bash
cd ~/folkbranch && ./folkbranch connect
```

Isso cria uma chave e conecta por MCP o Claude Code ou o Codex que ele encontrar no seu computador. Para Cursor, Windsurf e outros, o app mostra o texto exato para colar em **Ajustes → AI → Servidor MCP e tokens de acesso**.

Depois peça ao seu agente algo como *"Encontre o que está faltando no arquivo e sugira fontes"*. Cada edição proposta aparece em palavras, e você aceita ou rejeita. Um assistente opcional no app usa a sua própria chave para OpenRouter, Anthropic, OpenAI, Google, Yandex AI Studio, Cloud.ru (GigaChat), DeepSeek ou Moonshot (Kimi). Ele lista os modelos que o serviço realmente tem, recomenda os baratos que testamos ([resultados](docs/MODEL_BENCHMARK.md)), pode se manter sozinho no mais recente deles e, se o serviço retirar um modelo, outro assume o lugar. Papéis e ferramentas estão no [guia de agentes](docs/AGENTS.md).

<a id="faq"></a>
## Perguntas frequentes

**É gratuito?**
Sim, sob a AGPL-3.0. Você paga apenas pelo seu próprio servidor, se usar um. O assistente opcional e a voz em nuvem usam as suas chaves junto aos respectivos provedores, que você paga diretamente.

**Preciso de um servidor próprio ou de conhecimento técnico?**
Não. A sua AI pode instalar no computador que você já usa, ou um comando faz isso, e você abre no navegador. Só é preciso um servidor se os parentes devem acessar o arquivo de qualquer lugar, e o mesmo comando ou a sua AI também configura isso.

**Posso trazer a minha árvore da Ancestry, do MyHeritage ou do Gramps?**
Sim, se o serviço exporta em GEDCOM. O Folkbranch mostra o que o arquivo contém antes de mudar qualquer coisa. O GEDCOM leva pessoas, ligações, eventos e fontes, mas não as fotos em si: solte as imagens junto com o arquivo e elas serão ligadas às pessoas certas. Veja [migrar do Gramps ou do webtrees](docs/MOVING.md).

**Quem pode ver os dados da minha família?**
Podem entrar as pessoas que você convidar. Um link válido somente para visualização também dá acesso ao conteúdo que esse link permite, inclusive fotos. O site é fechado para mecanismos de busca, e os leitores não veem parentes vivos.

**Alguma coisa sai do meu servidor?**
O servidor consulta o GitHub para ver se há novas versões, a menos que `FOLKBRANCH_UPDATE_CHECK=off` esteja definido. Conectar um provedor de IA envia a ele o que o assistente lê, inclusive uma foto ou digitalização que ele olhe. Quando selecionada, a voz em nuvem envia o áudio ao seu provedor, e o reconhecimento de rostos em nuvem envia a foto e os rostos marcados. Um modelo local é baixado no navegador quando solicitado, do Hugging Face (ou do espelho hf-mirror.com) e do unpkg.com ou jsDelivr. Com o login pelo Telegram ativado, a página de login carrega o script do Telegram. O mapa da família vem com o app. A tela Lugares pode carregar um mapa do OpenStreetMap, que vê a área mostrada na tela e o endereço do seu app.

**O que é preciso para rodar?**
Um computador Mac ou Linux, ou um servidor Linux compatível com systemd e 512 MB de memória. O próprio app ficou perto de 130 MB em um teste com uma família de 1.000 pessoas e 20 visualizações simultâneas.

**Como faço a cópia de segurança?**
O servidor copia o banco de dados sozinho todo dia e guarda as últimas sete cópias, e também antes de cada atualização que o altere. Essas cópias ficam no mesmo disco, então configure também uma **Cópia completa diária** em um disco montado em **Ajustes → Dados e cópias de segurança** (sete datas verificadas com fotos, com senha opcional), ou baixe lá uma cópia completa, ou execute `./folkbranch backup`, e guarde-a em outro lugar.

## Documentação

- [Traduções](docs/TRANSLATING.md): revise ou melhore um idioma
- [Migrar de outro app](docs/MOVING.md): importações de GEDCOM e Gramps
- [Hospedagem própria](docs/SELF_HOSTING.md): instalação, servidores, domínios, Railway, cópias de segurança, atualizações
- [Formas de entrar](docs/SIGN_IN.md): Google, código por e-mail, Telegram, Yandex ID e VK ID
- [Agentes](docs/AGENTS.md): chaves, papéis, o assistente
- [AI e formatos](docs/AI_AND_FORMATS.md): ferramentas MCP, API REST, o formato de texto, GEDCOM
- [Testes de modelos](docs/MODEL_BENCHMARK.md): quais modelos de assistente foram testados e como se saíram
- [Arquitetura](docs/ARCHITECTURE.md): como ele é construído, e por quê
- [Lançamentos](docs/RELEASING.md): como uma versão é escolhida e um lançamento é feito
- [Roteiro](docs/ROADMAP.md) e [histórico de alterações](CHANGELOG.md)

## Contribuindo

```bash
pnpm install && pnpm dev
```

O app abre em http://localhost:3417 com os dados em `./data`. A `main` é o que é lançado, e o trabalho vai para a `develop`. Veja [CONTRIBUTING.md](CONTRIBUTING.md). Encontrou uma vulnerabilidade? Veja [SECURITY.md](SECURITY.md). [Lançamentos](docs/RELEASING.md) · [CHANGELOG.md](CHANGELOG.md).

## Como citar o Folkbranch

Arkhipov, Daniel (2027-01-01). *Folkbranch* 1.13.0. [Versão oficial](https://github.com/danarkhipov/folkbranch/releases/tag/v1.13.0).

Para gerenciadores de referências, use [CITATION.cff](CITATION.cff). Se usou outra versão, indique a tag e a data de lançamento.

## Licença

Veja em [NOTICE](NOTICE) as condições adicionais da seção 7 da AGPL e em [TRADEMARKS.md](TRADEMARKS.md) as orientações para nomear projetos derivados.

[AGPL-3.0](LICENSE). Os nomes de empresas e produtos e os logotipos no app pertencem aos seus donos e apenas indicam de qual serviço se trata.
