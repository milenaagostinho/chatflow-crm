# ChatFlow CRM

[![Testes](https://github.com/milenaagostinho/chatflow-crm/actions/workflows/testes.yml/badge.svg)](https://github.com/milenaagostinho/chatflow-crm/actions/workflows/testes.yml)

Um CRM de atendimento para uma empresa de móveis planejados e esquadrias, com um simulador do WhatsApp para testar tudo sem precisar da API oficial. O cliente escreve no simulador, a mensagem chega ao CRM em tempo real, e o atendente responde de lá.

![Cliente e atendente conversando em tempo real](docs/gifs/tempo-real.gif)

## Como rodar

Você só precisa do [Docker](https://www.docker.com/products/docker-desktop/).

```bash
git clone https://github.com/milenaagostinho/chatflow-crm.git
cd chatflow-crm
cp .env.example .env
docker compose up -d --build
```

Abra as duas telas lado a lado:

- **Simulador (cliente):** http://localhost:8080/simulador
- **CRM (atendente):** http://localhost:8080/crm

**Primeiro acesso:** no CRM, a primeira pessoa a entrar cria o usuário e a senha e vira administradora. É ela quem cadastra os outros atendentes. No simulador, basta um nome e um telefone com DDD.

As portas 8080, 5432 e 6379 precisam estar livres. Para parar, use `docker compose down`. Para apagar também os dados, `docker compose down -v`.

Algo não funcionou? Veja [Possíveis erros e soluções](#possíveis-erros-e-soluções).

### Ligar a IA (opcional)

Sem chave, o projeto funciona normalmente e as funções de IA aparecem como indisponíveis. Para ligar, crie uma chave gratuita no [Google AI Studio](https://aistudio.google.com/api-keys), preencha o `.env` e rode `docker compose up -d` de novo:

```bash
AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
AI_API_KEY=sua_chave
AI_MODEL=gemini-3.8-flash
```

Com essa mesma chave, o projeto usa dois recursos do Gemini:

- **Geração de texto:** resumo da conversa, sugestão de resposta e transcrição de áudio.
- **Tomada de decisão ([Decisions API](https://aistudio.google.com/docs/decisions-api)):** classifica o lead como quente, morno ou frio. O modelo pode ser trocado em `AI_DECISION_MODEL`.

Dá para configurar uma segunda IA, de outra empresa, que entra sozinha quando a primeira falha. As opções estão comentadas no [.env.example](.env.example).

## Funcionalidades

### Sugestão de resposta com IA

Ao abrir a conversa, a IA resume o que o cliente quer e sugere uma resposta. O atendente edita, envia, descarta ou pede outra. A mensagem só é enviada com a aprovação dele.

![Painel da IA com a sugestão sendo editada e enviada](docs/gifs/sugestao-da-ia.gif)

### Áudio com transcrição e anexos

O cliente manda áudios, fotos e documentos, e o áudio aparece transcrito no CRM. O atendente também envia anexos e áudios.

![Áudio transcrito no CRM e envio de um PDF](docs/gifs/audio-e-anexos.gif)

### Funil de vendas e temperatura do lead

A cada mensagem do cliente, a **Decisions API do Gemini** decide se o lead está quente, morno ou frio. Em vez de escrever um texto, ela escolhe uma das opções e informa o grau de certeza. Se a certeza for baixa, a classificação não muda, e a escolha manual da equipe sempre prevalece.

Um clique no cartão mostra o resumo da conversa, e arrastar muda a etapa.

![Lead classificado como quente, resumo no cartão e mudança de etapa](docs/gifs/funil.gif)

### Painel

Números do período comparados com o anterior, volume de mensagens, horários em que os clientes mais escrevem, funil, temperatura e origem dos leads.

![Painel com gráficos animados e troca de período](docs/gifs/painel.gif)

### Edição e reações

O cliente pode editar a mensagem enviada em até 5 minutos, e o CRM mostra também o texto original. As reações aparecem dos dois lados.

![Mensagem editada com o texto original no CRM e reação do cliente](docs/gifs/editar-e-reagir.gif)

### Login, equipe e permissões

O administrador cadastra os atendentes e define as permissões. Só ele gerencia a equipe e apaga conversas e contatos.

![Criação da administradora e cadastro de um atendente](docs/gifs/login-e-equipe.gif)

### Repassar conversas

Qualquer atendente repassa uma conversa. Quem recebe é notificado.

![Conversa repassada e aviso no sininho](docs/gifs/repassar-conversa.gif)

**Outras features:** respostas rápidas com `/`, ficha do lead com notas e tarefas, etiquetas, exportação em CSV, figurinhas, mensagens favoritas, conversas fixadas e arquivadas, modo escuro e telas adaptadas para celular.

## Como funciona

```mermaid
flowchart LR
    S[Simulador] -->|webhook| N[Nginx]
    C[CRM] -->|API com login| N
    N --> A1[API 1]
    N --> A2[API 2]
    A1 & A2 -->|coloca na fila| R[(Redis)]
    R --> W[Worker]
    W -->|grava| P[(Postgres)]
    A1 & A2 --> P
    W -->|avisa em tempo real| R
    R -.->|Socket.IO| A1 & A2
    W -->|resumo, transcrição e temperatura| IA[Serviço de IA]
```

1. O simulador chama o webhook, como o WhatsApp faria.
2. A API valida, coloca a mensagem na fila e já responde. Quem envia não espera o banco.
3. O worker grava a mensagem e atualiza o contato na mesma transação.
4. O aviso passa pelo Redis e chega a todas as telas abertas, em qualquer uma das duas APIs.

### Confiabilidade, desempenho e segurança

- **Mensagem repetida não duplica.** Integrações de mensagem costumam reenviar quando ficam em dúvida. Cada mensagem tem um identificador único no banco, e a repetida é ignorada.
- **A IA fica em filas separadas.** Ela é lenta e pode falhar, então não segura a chegada das mensagens.
- **A IA falha sem derrubar o atendimento.** Tenta de novo, troca de modelo, passa para a segunda IA e, por último, usa uma versão por palavras-chave.
- **Classificação com critério.** A temperatura do lead vem da Decisions API, que responde com uma opção e um grau de certeza. Mensagens em sequência viram uma decisão só.
- **Economia de tokens.** O resumo só é feito para conversa aberta, e as próximas análises enviam o resumo anterior mais as mensagens novas.
- **Paginação por cursor.** Continua rápida com muitas conversas e não pula itens quando chega mensagem nova.
- **Senhas e sessões.** A senha é guardada com scrypt, e a sessão fica em um cookie que o JavaScript da página não lê.

## Por que essa stack

| Camada | Tecnologias | O que resolve aqui |
| --- | --- | --- |
| **Telas** | ![React](docs/stack/react.svg) ![Vite](docs/stack/vite.svg) ![Tailwind CSS](docs/stack/tailwind.svg) ![HeroUI](docs/stack/heroui.svg) | Interface que muda o tempo todo sem recarregar |
| **Servidor** | ![Node.js](docs/stack/node.svg) ![Express](docs/stack/express.svg) ![Socket.IO](docs/stack/socketio.svg) | Muitas conexões abertas ao mesmo tempo |
| **Dados** | ![Postgres](docs/stack/postgres.svg) | Contatos, mensagens e tarefas sempre ligados |
| **Fila** | ![Redis](docs/stack/redis.svg) ![BullMQ](docs/stack/bullmq.svg) | A mensagem espera se o banco cair |
| **IA** | ![Gemini](docs/stack/gemini.svg) | Resumo, sugestão, transcrição e decisão |
| **Infraestrutura** | ![Docker](docs/stack/docker.svg) ![Nginx](docs/stack/nginx.svg) | Tudo sobe com um comando, com duas APIs |

### ⚛️ React e Node: uma linguagem só

- **A tela acompanha os dados.** Chega mensagem, alguém digita, o status muda. No React, eu descrevo como a tela deve ficar em cada estado, e ele cuida da atualização.
- **Componentes reaproveitados.** O mesmo player de áudio serve ao simulador e ao CRM.
- **O servidor passa o tempo esperando** a rede, o banco, a fila e a IA. O Node lida bem com isso, e é o que o tempo real exige.
- **Visual sob medida.** O CRM usa HeroUI e Tailwind, com componentes acessíveis e modo escuro. O simulador tem CSS próprio, para parecer um aplicativo de mensagens.

### 🐘 Postgres: as regras ficam no banco

- **Relações garantidas.** Um contato tem mensagens, tarefas, notas e um responsável. Não existe mensagem sem contato.
- **Tudo ou nada.** Ou a mensagem é gravada e a conversa atualizada, ou nada muda.
- **Sem duplicadas.** O próprio banco recusa a mensagem repetida.

### 📬 Redis e fila: a mensagem espera, não some

| Situação | Gravando direto no banco | Com a fila |
| --- | --- | --- |
| O banco cai | A mensagem se perde | Espera no Redis e é tentada de novo, até 5 vezes |
| Pico de mensagens | O webhook fica lento | A fila cresce, e o webhook responde rápido |
| Duas APIs no ar | Uma não sabe o que chegou na outra | O Redis leva os avisos entre elas |
| Manutenção | Mais simples | Uma peça a mais para cuidar |

## Estrutura

```
server/
  db/schema.sql     tabelas e índices, aplicados a cada subida
  src/api.js        webhook e rotas
  src/worker.js     consome as filas
  src/realtime.js   Socket.IO, presença e "digitando"
  src/servicosIa.js tentativas e troca entre serviços de IA
  test/             testes do servidor
web/
  src/pages/        Simulador e CRM
  src/crm/          telas e componentes do CRM
testes-de-tela/     testes no navegador
load-test/          teste de carga com o k6
docs/gifs/          GIFs das funcionalidades
docs/stack/         etiquetas das tecnologias
docker-compose.yml       Postgres, Redis, migração, 2 APIs, worker e Nginx
docker-compose.test.yml  sistema separado, só para os testes
.github/workflows/       testes a cada push
```

## Testes automatizados

São 58 testes, que rodam sozinhos no GitHub a cada push e pull request. O selo no topo mostra o resultado do último.

- **Servidor (38):** sobem a API e o worker de verdade e conversam com eles como as telas fazem.
- **Telas (20):** abrem o simulador e o CRM no navegador, com o sistema inteiro no ar, e usam os dois ao mesmo tempo.

Para rodar no seu computador:

```bash
docker compose -f docker-compose.test.yml build
docker compose -f docker-compose.test.yml run --rm testes   # servidor
docker compose -f docker-compose.test.yml run --rm telas    # telas
docker compose -f docker-compose.test.yml down
```

Eles usam bancos e filas próprios, então não mexem nos dados do CRM e podem rodar com ele no ar. A IA é um serviço falso: não precisa de chave, não gasta cota e responde sempre igual.

| Parte | No servidor | Nas telas |
| --- | --- | --- |
| **Mensagens** | Recebimento, repetidas, atrasadas, edição, reações e anexos | Conversa em tempo real, "digitando", edição, reação, respostas rápidas, documento e áudio |
| **Acesso** | Login, bloqueio por senha errada, permissões e repasse | Primeiro acesso, login, o que o atendente não vê e aviso no sininho |
| **IA** | Sugestão, temperatura, segunda IA e versão por palavras-chave | Sugestão só enviada com aprovação e lead que fica quente sozinho |
| **Tempo real** | Avisos nas telas certas, sem vazar para outro cliente | Tudo acima, sem recarregar a página |
| **CRM** | Formatos de telefone | Funil, painel, celular e modo escuro |

Quando um teste de tela falha, a foto e a gravação ficam em `testes-de-tela/resultado`. No GitHub, ficam nos arquivos da execução, na aba Actions.

### Teste de carga

Com o [k6](https://k6.io), centenas de clientes escrevem ao mesmo tempo por um minuto, com um pico de 300 mensagens por segundo no meio. Uma em cada 20 chega repetida, como fazem as integrações reais. No fim, o teste confere no banco se cada cliente tem todas as suas mensagens, uma vez só.

```bash
docker compose -f docker-compose.test.yml build
docker compose -f docker-compose.test.yml run --rm carga
docker compose -f docker-compose.test.yml down
```

O teste falha se qualquer um destes limites for passado:

| O que mede | Limite |
| --- | --- |
| Mensagens perdidas ou duplicadas | Nenhuma |
| Tempo de resposta do webhook | 95% em menos de 500 ms |
| Envios com erro | Menos de 1% |

O resultado também mostra quanto tempo a fila levou para esvaziar. Para procurar o limite do sistema, aumente o pico: `PICO=1500 docker compose -f docker-compose.test.yml run --rm carga`. Ele não roda no GitHub, porque lá a velocidade da máquina muda a cada execução.

## Possíveis erros e soluções

Para descobrir o que houve, comece por estes dois comandos:

```bash
docker compose ps                  # mostra o que está no ar
docker compose logs -f api worker  # mostra os erros da API e do worker
```

### Ao subir o projeto

| O que aparece | Por que acontece | Como resolver |
| --- | --- | --- |
| `Cannot connect to the Docker daemon` | O Docker está fechado | Abra o Docker Desktop, espere iniciar e tente de novo |
| `port is already allocated` ou `address already in use` | Outro programa usa a porta 8080, 5432 ou 6379 | Feche o programa ou troque o primeiro número da porta no `docker-compose.yml`, por exemplo `"8081:80"` |
| `The "POSTGRES_USER" variable is not set` | Falta o arquivo `.env` | Rode `cp .env.example .env` e suba de novo |
| `password authentication failed` | A senha do `.env` mudou depois que o banco foi criado | Volte à senha anterior. Se puder perder os dados, rode `docker compose down -v` e suba de novo |
| A tela continua na versão antiga | As imagens não foram refeitas | Rode `docker compose up -d --build` e recarregue a página |

### No login

| O que aparece | Por que acontece | Como resolver |
| --- | --- | --- |
| "Muitas tentativas, espere 5 minutos" | Foram mais de 10 tentativas com a senha errada | Espere 5 minutos |
| "Já existe um administrador" | O primeiro acesso já foi feito | Peça para o administrador cadastrar você |

**Esqueceu a senha?** O administrador define uma nova para qualquer atendente, na tela de atendentes.

Se foi o próprio administrador que esqueceu, use o comando abaixo. Ele apaga as senhas de toda a equipe, mas mantém contatos e conversas. Depois, saia do CRM e entre de novo: a primeira pessoa a criar uma senha vira administradora. Use o mesmo nome de usuário de antes.

```bash
docker compose exec postgres psql -U crm -d crm -c "UPDATE users SET password_hash = NULL"
```

### Na IA

| O que aparece | Por que acontece | Como resolver |
| --- | --- | --- |
| "IA indisponível" | Falta a chave, o endereço ou o modelo | Preencha `AI_BASE_URL`, `AI_API_KEY` e `AI_MODEL` no `.env` e rode `docker compose up -d` |
| Erro 401 ou 403 | A chave está errada ou sem permissão | Confira se ela foi copiada inteira ou crie outra |
| "Limite de uso da IA atingido" | A cota da chave acabou | Espere a cota renovar ou configure a segunda IA |
| O lead não recebe temperatura | A Decisions API só existe no Gemini, e a IA não classifica quando tem pouca certeza | Use uma chave do Gemini ou escolha a temperatura na mão |

### Em áudios e anexos

| O que aparece | Por que acontece | Como resolver |
| --- | --- | --- |
| O microfone não grava | O navegador só libera o microfone em `localhost` ou em https | Acesse por `localhost` e permita o microfone no navegador |
| "Arquivo grande demais" | O limite é de 16 MB | Envie um arquivo menor |

## Melhorias futuras

- Trocar o simulador pela API oficial do WhatsApp, conferindo a assinatura do webhook. Hoje ele aceita qualquer chamada, o que serve só para demonstração.
- Guardar os arquivos em um serviço próprio, como o S3. Hoje ficam no Postgres, o que é prático para rodar localmente, mas pesa com o tempo.

## Licença

[MIT](LICENSE)
