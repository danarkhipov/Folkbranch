# Folkbranch 1.12.0 · 2026-12-24

Sua árvore à mão. Mesmo sem internet.

### No celular, no tablet e no computador

Toque em um retrato para abrir a ficha. Para movê-la, mantenha o dedo sobre o retrato até a ficha se levantar e arraste. Deslize as abas para os lados. As listas longas aparecem em um painel que você pode puxar para baixo para fechar.

Ao girar o tablet, os painéis não ficam mais uns sobre os outros. A linha que você está escrevendo fica visível acima do teclado. No computador, selecione o texto para formatá-lo. No menu Mais, você pode mover um parágrafo, transformá-lo em título ou acrescentar uma fonte.

### Sem internet ou com conexão lenta

Antes de viajar, abra a árvore e espere o aplicativo preparar os arquivos. Deixe a aba aberta. Você pode percorrer a árvore, usar as janelas já abertas e salvar o diagrama em PDF para imprimir ou em PNG para compartilhar.

Se corrigir um nome sem conexão, deixe a aba aberta até a internet voltar e a alteração ser salva. Se uma foto não carregar, o aplicativo tenta de novo. Se faltarem dados em uma janela, você pode repetir o carregamento ali mesmo.

É preciso ter internet para abrir o arquivo da família de novo ou recarregar a página. Depois de preparada, a demonstração pode ser reaberta sem internet no mesmo dispositivo. Ao recarregá-la, a família de exemplo volta ao estado inicial.

### Outras novidades da árvore e do arquivo

- Os parentes ficam mais próximos entre si. Linhas mais curtas facilitam acompanhar um ramo e evitam cruzamentos em árvores simples.
- Os nomes ficam alinhados acima de datas compactas. Toque em um marcador do genograma para ver os detalhes.
- Árvores grandes carregam primeiro os retratos visíveis e respondem mais rápido ao dar zoom.
- A busca mostra a primeira tela de resultados e carrega mais conforme você rola. As listas de pessoas mostram retratos e anos, e você pode buscar por nome, nome de solteira ou ano.
- O Histórico mostra o que mudou. Notificações menores permitem desfazer a alteração que descrevem.
- Escolha entre 48 novos marcadores do genograma, incluindo vínculos familiares, pontos fortes e fé.
- Exporte sua árvore genealógica como GEDCOM 7.0 ou 5.5.1.
- Com permissão de edição, o chat de IA e o MCP agora podem ler e editar os campos adicionais dos fatos e as fontes. Eles não recebem os marcadores sensíveis das fichas pessoais.
- Você já pode vincular o Yandex ID novamente em Minha conta. Obrigado a `dpolyakov`.

### Atualização

- Execute o instalador de novo ou rode `docker compose pull && docker compose up -d` na sua pasta do Compose. Mantenha o mesmo volume de dados.
- Em um serviço do Railway com a imagem pronta, use o botão de atualização da imagem nos ajustes do serviço. Se o Railway ou o Render compila a partir do seu repositório, atualize sua cópia primeiro.
- Esta versão não adiciona migrações de banco de dados. A atualização a partir das versões 0.1.0 até 1.11.0 preserva todos os registros.
- Camadas ocultas da árvore continuam ocultas. Se você ocultou Papéis na família, Vínculo com a família também começa oculta. Se você ocultou Identidade, fé, nome, as novas camadas Fé e religião e Sexualidade e gênero começam ocultas. Você pode reativá-las em Camadas da árvore.
- Confira a visibilidade dos marcadores antes de voltar para uma versão anterior. A versão 1.11.0 pode mostrar aos leitores um marcador LGBTQ+ ou Transgênero que você havia compartilhado com eles antes.

### Segurança

- **Só para editores.** Leitores não veem mais os marcadores LGBTQ+ ou Transgênero, mesmo que um editor tenha escolhido «Leitores também» anteriormente. A mesma restrição vale para todos os marcadores em Sexualidade e gênero, incluindo os personalizados, e para o marcador Testemunhas de Jeová.
- O servidor filtra esses marcadores das visualizações somente leitura e recusa pedidos para compartilhá-los com leitores. O dono precisa ativar os marcadores integrados de sexualidade e gênero em Ajustes antes que os editores possam usá-los.
- **Segurança das dependências.** O Vite foi atualizado de 8.3.5 para 8.3.7 em resposta a um aviso de segurança. Foi removida a exceção para `GHSA-fc5q-39xc-vjpf`. Uma verificação diária de dependências agora aponta vulnerabilidades altas e críticas.

### Adicionado

- **48 novos marcadores elevam o total para 128.** Eles cobrem fé, sexualidade e gênero, laços familiares, pontos fortes pessoais, saúde e herança — por exemplo, manter tradições familiares, acolher parentes em casa, conviver com diabetes e manter a língua materna.
- Três novos grupos ajudam a encontrar marcadores por tema: Pontos fortes, Fé e religião e Sexualidade e gênero.
- **A exportação em GEDCOM 7.0** agora acompanha a 5.5.1. Citações de fontes ligam-se aos registros de fontes, e nomes e notas preservam símbolos `@` literais.
- O envio de fotos mostra o progresso e o botão «Cancelar». Feche a ficha para acompanhar o envio em uma notificação.
- O Histórico permite comparar os parágrafos alterados em uma biografia.

### Alterado

- **Disposição da árvore.** Os filhos ficam mais perto do meio da linha dos pais. O layout mantém os ramos unidos e reduz dobras nas linhas de conexão. Famílias complexas ainda podem ter cruzamentos.
- Nomes e datas ficam em linhas separadas. Datas curtas mantêm as legendas compactas, e a ficha da pessoa traz os detalhes completos.
- A árvore carrega juntos os retratos visíveis. Ela calcula a ordem de famílias grandes em segundo plano e desenha a árvore em etapas menores.
- Os retratos têm cinco tamanhos, de 32 a 512 pixels. Ao dar zoom, a imagem atual continua no lugar até a versão mais nítida ficar pronta.
- A tela de carregamento mostra a etapa atual e uma barra de progresso. Assim que a árvore abre, o aplicativo carrega os outros painéis em segundo plano.
- A busca mostra a primeira tela de resultados e carrega mais conforme você rola. As listas de pessoas mostram retratos e anos, e você pode buscar por nome, nome de solteira ou ano.
- **Navegação no celular.** A barra inferior reúne Buscar, Quem mostrar, o assistente, Revisão e Mais. O menu Mais mostra o status de salvamento e leva a Sobre o Folkbranch.
- Menus e fichas pequenas permanecem dentro da tela. Abrir outro menu fecha o anterior. Em telas sensíveis ao toque, deslize pelas abas para alcançar as que ficam além da borda.
- **Edição.** O menu do bloco reúne as ações de parágrafo. No celular, você pode abrir a lista de páginas, trabalhar com páginas aninhadas e voltar ao texto sem perder onde estava.
- Detalhes reúne datas, lugares, fontes e diferentes versões do mesmo fato. No celular ou tablet, escolha Editar para mudar os dados básicos.
- O Histórico indica o campo alterado e coloca as ações em um menu em cada linha. As notificações ocupam menos espaço em telas estreitas.
- **Grupos de marcadores.** Quem une a família e Pacificador foram movidos para Vínculo com a família. Clero e Mudança de fé foram para Fé e religião. LGBTQ+ e Transgênero foram para Sexualidade e gênero.
- Identidade, fé, nome agora se chama Origem, língua, nome. Os marcadores existentes continuam nas fichas.

### Corrigido

- **Celulares e tablets.** Você já consegue rolar até o último botão nas telas de entrada, convite, configuração e gravação de relato.
- Girar um tablet não deixa mais painéis laterais sobrepostos. Em telas mais estreitas, abrir Histórico, Revisão ou o assistente fecha os outros painéis.
- Um único toque abre a ficha da pessoa. Deslizar o dedo sobre um retrato não exibe mais os botões de edição.
- Nomes longos não encostam mais nas abas. Na horizontal, a ficha rola inteira para você alcançar o nome e a aba selecionada depois de uma busca.
- O visualizador de fotos e a janela de importação de arquivos cabem no celular deitado. Você consegue ler uma legenda longa e ainda alcançar «Fechar».
- O assistente não deixa mais um segundo espaço acima do título. Abrir uma janela a partir de Mais não deixa o menu visível por baixo.
- Em telas menores, a linha do tempo do mapa deixa espaço para a ficha da pessoa. As notificações não cobrem mais os controles do mapa.
- **Editor.** O teclado do tablet não esconde mais a linha em que você está digitando. A barra de ferramentas do texto selecionado quebra para uma segunda linha, mantendo links, fontes e Desfazer ao alcance.
- Títulos longos de páginas quebram de forma mais natural. Menus de página altos rolam, e uma página renomeada mantém o novo nome na lista.
- **Árvore e fotos.** Retratos e linhas de conexão aparecem juntos. Mover ou dar zoom logo depois de abrir uma árvore grande não deixa mais espaços vazios onde deveriam estar os rostos.
- As linhas continuam visíveis ao afastar o zoom. A grade pontilhada acompanha a árvore durante o zoom, inclusive no Safari.
- Dicas de relacionamento permanecem na tela perto das bordas da árvore. As datas dos marcadores ficam juntas e o botão de fechar permanece acessível.
- Um retrato ausente mostra uma silhueta. Uma falha temporária de conexão dispara uma nova tentativa de carregar a foto.
- Fotos em biografias reservam espaço enquanto carregam para que o texto não se mova. O visualizador de fotos mantém os controles estáveis e oferece tentar de novo se a imagem falhar ao carregar.
- **Carregamento.** Um download que falha deixa um botão para tentar de novo na janela afetada. Isso não gera mais aviso falso de atualização nem uma demo em branco.
- Fotos, relatos e histórico diferenciam carregamento, lista vazia e falha na solicitação. Um envio lento de foto não mostra mais erro de salvamento cedo demais.
- Os resultados de busca indicam o campo correspondente no seu idioma. O histórico de importação usa «1 pessoa» para um único registro.
- **Desfazer e Refazer.** Ctrl+Z ou ⌘Z agora desfaz uma alteração por vez. Pressionar logo após editar não pula mais para uma mudança anterior.
- Desfazer em uma notificação reverte exatamente a alteração citada ali, mesmo que você tenha feito outra edição depois.
- Edições em campos diferentes de uma ficha têm etapas separadas para desfazer. Refazer pode restaurar várias alterações desfeitas na ordem certa.
- Mover uma ficha e redefinir posições aparecem no Histórico. Desfazer restaura as posições imediatamente.
- **Entrada.** Vincular o Yandex ID funciona novamente quando você escolhe a opção explicitamente em Minha conta.
- **Atualizações.** Os Ajustes mostram como voltar à versão anterior. Se uma atualização não iniciar, o instalador imprime o comando para voltar.
- As instruções de atualização diferenciam imagens prontas do Railway de builds via repositório, trazem um comando PowerShell para Windows e mostram um único comando para Docker Compose.
- O tempo de download não conta mais no tempo limite de reinicialização. Instalar uma versão mais nova do que a anunciada não parece mais uma atualização que falhou.
- Um aviso de atualização só leva às notas de versão por HTTPS.

### Compatibilidade

- **API GEDCOM.** `GET /api/v1/gedcom/export` continua usando 5.5.1 por padrão. Use `?version=7.0` para solicitar GEDCOM 7.0. O nome do arquivo agora é `family-5.5.1.ged` ou `family-7.0.ged` em vez de `family.ged`. O cabeçalho `X-Export-Size` informa o tamanho do arquivo em bytes.
- **Backups do arquivo.** Backups feitos nas versões 0.6.0 até 1.11.0 são restaurados na 1.12.0. As versões 1.10.0 e 1.11.0 também abrem um backup criado na 1.12.0.
- **Versões anteriores.** A versão 1.11.0 não reconhece os 48 novos marcadores. Eles continuam salvos, mas na 1.11.0 não é possível editar a lista de marcadores de uma ficha que contenha algum deles.
