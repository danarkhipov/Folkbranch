# Folkbranch 1.13.0 · 2027-01-01

Um arquivo de família mais bonito e mais seguro.

### Cópias diárias em um disco à sua escolha

- **Sete datas verificadas.** O servidor copia o arquivo inteiro, fotos incluídas, para um disco ou compartilhamento montado uma vez por dia. Ele confere cada cópia antes de guardá-la e mantém as últimas sete. Você pode restaurar qualquer data pela tela de configuração inicial ou pelos Ajustes.
- **As fotos ocupam espaço uma só vez.** Uma foto que não mudou é guardada uma vez para as sete datas, em qualquer disco, inclusive FAT32 e exFAT, onde os arquivos grandes são divididos em partes.
- **Uma senha, se você quiser.** Ative «Criptografar com senha» e um disco roubado fica ilegível. Uma senha esquecida não pode ser recuperada.

### Uma árvore que você pode moldar e imprimir

- Em árvores grandes, as pessoas continuam visíveis ao aproximar e afastar a imagem. Ao abrir o mapa, a memória usada pelas fichas ocultas é liberada.
- **Escolha a aparência da árvore** e use os novos ajustes para imprimir e salvar imagens.
- **Saúde da família no genograma.** Os marcadores de saúde ficam em um grupo próprio: 15 comuns e mais 49 que você encontra pela busca em qualquer idioma. Os leitores nunca os veem. Um arquivo GEDCOM os deixa de fora, a menos que um editor ative «Incluir dados de saúde».

### Telas mais organizadas

Os retratos na lista «Relações» voltaram a ser redondos. O lembrete sobre uma cópia completa não fica mais sobre menus e janelas nem ao lado de outro aviso, e os avisos longos mostram cinco linhas antes de serem cortados. Opções como juntos, separados, divorciados e viúvo(a), e as abas da «Legenda», ficam em uma só linha e rolam quando não cabem. As legendas das fotos quebram em vez de serem cortadas, e nenhuma palavra é hifenizada. Os menus de ajustes e de fichas, os blocos de uso, os rótulos em «Detalhes» e a lista de pessoas em uma foto mostram nomes e rótulos por inteiro em todos os idiomas. Botões que parecem links só ficam sublinhados quando você aponta para eles.

As dicas do genograma aparecem ao lado da pessoa correspondente. É possível salvar árvores grandes em PDF no formato A3 com fundo pontilhado.

### Atualização

- Execute o instalador de novo ou rode `docker compose pull && docker compose up -d` na sua pasta do Compose. Mantenha o mesmo volume de dados.
- Em um serviço do Railway com a imagem pronta, use o botão de atualização da imagem nos ajustes do serviço. Se o Railway ou o Render compila a partir do seu repositório, atualize sua cópia primeiro.
- Você pode atualizar diretamente a partir das versões 0.1.0 até 1.12.0.
- As cópias diárias ficam desligadas até o dono configurá-las. Defina `FOLKBRANCH_BACKUP_ROOT` com uma pasta em um disco montado e escolha Ajustes → Dados e cópias de segurança → Cópia completa diária. Com Docker, monte uma pasta separada em `/backups`. No Railway isso exige um segundo volume persistente. Veja [Self-hosting](docs/SELF_HOSTING.md#backups).
- Os arquivos GEDCOM agora deixam de fora os marcadores de saúde. Ative «Incluir dados de saúde» na janela de exportação para incluí-los de novo.
- Copie a pasta de dados inteira (banco de dados e fotos) antes de atualizar.
- Para voltar à 1.12.0, instale-a sobre os mesmos dados. Tudo continua. A versão 1.12.0 não conhece os 48 novos marcadores de saúde: ela os mantém, mas não consegue editar a lista de marcadores de uma ficha que tenha algum, então remova-os antes se pretende voltar. Ela ignora a aparência da árvore e o agendamento das cópias diárias e não consegue restaurar as cópias diárias. Veja Compatibilidade.

### Segurança

- **Pessoas vivas continuam ocultas.** Um agente de AI não pode mais marcar uma pessoa como não viva quando a ficha não tem falecimento e o nascimento foi há menos de 110 anos, o que mostraria aos leitores o nome e o ano de nascimento.
- **Os marcadores de saúde também continuam privados no acesso de agentes.** Os dados da árvore que um token recebe deixam de fora os marcadores de saúde, sensíveis e só para editores, como as ferramentas do agente já faziam.
- Pedidos de login, de compartilhamento e de links de relatos com corpo de tamanho desconhecido ou muito grande são recusados antes de serem lidos.

### Adicionado

- **Cópia completa diária** em um disco ou compartilhamento que você monta, com sete datas verificadas, armazenamento compartilhado para arquivos que não mudaram, arquivos divididos em partes de 1 GiB para FAT32, uma senha opcional e um lembrete no app até existir uma cópia. Veja [Self-hosting](docs/SELF_HOSTING.md#backups).
- **Restaurar a partir de uma cópia diária.** Escolha a pasta com data no seu computador e uma data. Só os arquivos de que aquela data precisa são enviados. Não é preciso nenhum segredo do servidor antigo, só a senha, se você definiu uma.
- **Marcadores de saúde no genograma.** Um grupo Saúde com 15 marcadores comuns e mais 49 pela busca, cobrindo coração e vasos sanguíneos, pulmões, ossos e articulações, imunidade e alergias, mente e desenvolvimento, e hábitos. A busca entende nomes nos dez idiomas do app.
- **Incluir dados de saúde** na janela de exportação do GEDCOM. Vem desligado por padrão.

### Alterado

- A aparência da árvore e os novos ajustes de impressão e imagem estão ligados para todos.
- A aba Genograma lista os marcadores por grupo.

### Corrigido

- **As fotos não são mais apagadas na inicialização** quando o banco de dados está vazio ou é mais antigo que os arquivos de fotos ao lado dele, por exemplo depois de recolocar um `family.db` mais antigo. Os arquivos para os quais nenhum registro aponta são movidos para `media-orphans` na pasta de dados, nunca são apagados pelo app e voltam sozinhos quando um banco de dados que os conhece está em uso.
- Os retratos na lista «Relações» voltaram a ser redondos.
- Os avisos não cobrem mais menus e janelas. Um aviso longo mostra cinco linhas.
- As palavras não são mais cortadas nem hifenizadas nas legendas das fotos, nos menus, nos blocos de uso, nos rótulos em «Detalhes» e na lista de pessoas em uma foto. Um nome longo termina em reticências onde a coluna é estreita, e o nome completo aparece no título.
- As linhas de opções e as abas da «Legenda» ficam em uma só linha.
- No celular, o indicador «editando agora» fica no fim da linha de páginas, em vez de sobre o último botão dela.
- O anel de foco do teclado na barra de ferramentas da árvore fica dentro da barra.
- Links que parecem botões só ficam sublinhados sob o ponteiro.
- Os painéis laterais não são mais transparentes. As etapas da configuração respondem a um clique, e a página «não encontrado» se parece com as outras páginas de link.
- «Ocultar dos leitores» agora diz quem é afetado: só os editores veem a pessoa, e quem tem um link de visualização não vê.

### Compatibilidade

- Antes de adicionar a tabela `assistant_chats` para as conversas com o assistente, o Folkbranch copia o banco de dados para `backups/before-migration`. Antes de atualizar, salve também uma cópia da pasta de dados inteira, incluindo as fotos.
- **Versões anteriores.** A 1.12.0 abre uma pasta de dados que a 1.13.0 usou e continua funcionando. Ela não reconhece os 48 novos marcadores de saúde: eles continuam salvos (o histórico dela os lista como «?»), mas na 1.12.0 não é possível editar a lista de marcadores de uma ficha que contenha algum deles. Remova-os antes na 1.13.0 se quiser voltar. A aparência da árvore escolhida na 1.13.0 continua salva e é ignorada pela 1.12.0. As cópias completas agendadas param, e o arquivo de ajustes delas, `full-backup.json`, fica intacto na pasta de dados.
- **Cópias do arquivo.** Uma cópia baixada dos Ajustes na 1.13.0 é restaurada na 1.12.0, e as cópias feitas da 0.6.0 até a 1.12.0 são restauradas na 1.13.0. As pastas da cópia completa diária só podem ser restauradas pela 1.13.0 e posteriores.
- **GEDCOM.** A mesma família agora é exportada sem marcadores de saúde por padrão; antes, a 1.12.0 os incluía.
- **Fotos.** A 1.12.0 e as versões anteriores apagam, ao iniciar, os arquivos de fotos de que o banco de dados não tem registro (por exemplo, depois de recolocar um `family.db` mais antigo). A 1.13.0 os separa.
