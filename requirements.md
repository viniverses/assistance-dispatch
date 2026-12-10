## 1. Visão geral

Plataforma que conecta segurados a prestadores de serviço de assistência (guincho, reboque, táxi e similares) de forma parecida com o Uber. O segurado solicita um serviço, o sistema oferece a solicitação aos prestadores disponíveis próximos, apenas um aceita, e o valor é calculado com base na distância percorrida. O processamento do despacho é assíncrono e baseado em filas.

## 2. Objetivo e escopo

### 2.1 Objetivo

Construir um sistema de despacho que demonstre, com código real, modelagem DDD, Clean Architecture, controle de concorrência no aceite, rodadas de busca com raio crescente e mensageria resiliente.

### 2.2 Dentro do escopo

- Solicitação de serviço pelo segurado.
- Despacho por rodadas com raio crescente.
- Aceite único por prestador.
- Cálculo de valor por km.
- Acompanhamento de status.
- Painel simples para o operador da seguradora.
- Mensageria com retentativas e dead-letter queue.

### 2.3 Fora do escopo (versão inicial)

- Aplicativo mobile nativo do prestador (será simulado por script ou tela web simples).
- Integração real com seguradoras, pagamentos e repasse financeiro.
- Preço dinâmico por demanda.
- Avaliação de prestadores.
- Validação antifraude de conclusão do serviço.
- Push notifications mobile (ex.: Firebase Cloud Messaging) — na v1 as notificações serão em tempo real via SignalR e logs/simulador.

## 3. Atores

- **Segurado:** solicita e acompanha o serviço.
- **Prestador:** recebe ofertas, aceita e executa o serviço.
- **Operador da seguradora:** monitora solicitações, intervém quando ninguém aceita, cancela ou reatribui.
- **Sistema:** executa o despacho, os timeouts e as notificações.

## 4. Premissas e decisões tomadas

- **Premissa:** projeto de estudo e portfólio, com dados fictícios e prestadores simulados.
- **Premissa:** a seguradora paga o prestador por tabela, e o segurado paga apenas o que exceder a cobertura da apólice.
- **Decisão — Recusa de oferta:** a oferta tem um timeout de rodada, mas o prestador também pode recusá-la explicitamente (`Decline`), mantendo a oferta disponível para os demais prestadores elegíveis da rodada.
- **Decisão — Cancelamento após aceite:** sem custo na v1, mantendo o foco no fluxo de despacho.
- **Decisão — Timeout de chegada:** prazo configurável (padrão: 30 minutos); se o prestador não iniciar o atendimento no prazo, a solicitação retorna automaticamente para `Searching`.
- **Decisão — Cálculo de distância:** linha reta (Haversine) isolado atrás da interface `IDistanceCalculator`, permitindo trocar por rota real (OSRM / Google Directions) no futuro.
- **Decisão — Campos obrigatórios por serviço:** `Taxi` exige destino obrigatório (`Destination`); `TowTruck` e `Flatbed` exigem informações do veículo (`VehicleInfo`).

## 5. Requisitos funcionais

### 5.1 Segurado

- **RF-01:** O segurado pode solicitar um serviço escolhendo o tipo (`TowTruck`, `Flatbed`, `Taxi`), informando o local de origem (`Origin`), destino obrigatório para `Taxi` (`Destination`) e dados do veículo obrigatórios para `TowTruck` e `Flatbed` (`VehicleInfo`).
- **RF-02:** O sistema exibe a estimativa de valor antes da confirmação.
- **RF-03:** O segurado acompanha o status da solicitação em tempo real.
- **RF-04:** O segurado pode cancelar a solicitação conforme a regra RN-07.

### 5.2 Despacho

- **RF-05:** Ao confirmar a solicitação, o sistema inicia a busca por prestadores disponíveis, habilitados para o tipo de serviço, dentro do raio inicial de 5 km.
- **RF-06:** A oferta é enviada simultaneamente a todos os prestadores elegíveis da rodada.
- **RF-07:** Se ninguém aceitar dentro do tempo limite da rodada, o sistema amplia o raio e inicia nova rodada, notificando somente prestadores que ainda não receberam a oferta.
- **RF-08:** Apenas um prestador pode aceitar. Os demais recebem a informação de que a oferta foi encerrada.
- **RF-09:** Se nenhuma rodada até o raio máximo gerar aceite, a solicitação passa para o estado `NoProviderFound` e o operador é alertado.

### 5.3 Prestador

- **RF-10:** O prestador pode alternar entre disponível e indisponível.
- **RF-11:** O prestador envia sua localização periodicamente enquanto estiver disponível ou em atendimento.
- **RF-12:** O prestador recebe ofertas e pode aceitar ou recusar explicitamente; ao recusar, a oferta permanece disponível para os demais prestadores da rodada até o aceite ou timeout.
- **RF-13:** O prestador atualiza o andamento: a caminho, no local, em atendimento, concluído.

### 5.4 Precificação

- **RF-14:** O sistema calcula o valor com base na distância, usando tarifa específica por tipo de serviço, com bandeirada e valor mínimo.
- **RF-15:** O sistema gera uma estimativa na criação da solicitação e o valor final na conclusão.
- **RF-16:** O sistema separa o valor coberto pela apólice do excedente a cargo do segurado (depende da confirmação da premissa da seção 4).

### 5.5 Operador

- **RF-17:** O operador visualiza solicitações ativas com filtro por status.
- **RF-18:** O operador pode cancelar uma solicitação, reatribuir a outro prestador e forçar uma nova rodada de busca.

### 5.6 Notificações

- **RF-19:** O sistema notifica o prestador sobre novas ofertas e o segurado sobre mudanças de status.

## 6. Regras de negócio

- **RN-01:** Uma solicitação só pode ser aceita uma vez, e somente enquanto estiver no estado `Searching`.
- **RN-02:** Um prestador só recebe oferta se estiver disponível, habilitado para o tipo de serviço, sem atendimento em andamento e com localização atualizada recentemente (valor inicial: últimos 2 minutos).
- **RN-03:** O raio cresce por rodadas. Valores iniciais configuráveis: 5, 10, 15 e 20 km, com 60 segundos de espera por rodada.
- **RN-04:** Um prestador que já recebeu a oferta de uma solicitação não a recebe novamente em rodadas seguintes.
- **RN-05:** As transições de estado seguem a tabela da seção 8.2. Qualquer transição fora dela é rejeitada pelo domínio.
- **RN-06:** Preço = bandeirada + (km × tarifa do tipo de serviço), respeitando o valor mínimo. Arredondamento a duas casas decimais.
- **RN-07:** Cancelamento antes ou após o aceite não tem custo na v1.
- **RN-08:** Se o prestador aceitar e não iniciar o atendimento dentro do prazo configurável de chegada (padrão: 30 minutos), a solicitação volta automaticamente para `Searching` e entra novamente no despacho.

## 7. Requisitos não funcionais

- **Concorrência:** o aceite deve ser atômico e correto sob disputa simultânea, garantido no banco de dados.
- **Idempotência:** todo consumidor de fila deve tolerar mensagens duplicadas sem efeitos repetidos.
- **Consistência de mensagens:** publicação de eventos via outbox pattern, evitando perda entre gravação e publicação.
- **Resiliência:** retentativas com backoff exponencial e dead-letter queue para falhas persistentes.
- **Observabilidade:** logs estruturados, correlação por id da solicitação e health checks.
- **Segurança:** autenticação e autorização por papel (segurado, prestador, operador). Dados de localização tratados conforme a LGPD, com retenção limitada.
- **Desempenho (metas iniciais, a validar):** busca por raio em menos de 200 ms com milhares de prestadores cadastrados.
- **Testabilidade:** regras de domínio cobertas por testes de unidade e fluxo de despacho por testes de integração com Testcontainers.

## 8. Modelo de domínio

### 8.1 Contextos delimitados

- **Assistência:** solicitação do segurado e seu ciclo de vida.
- **Despacho:** rodadas, ofertas e aceite.
- **Prestadores:** cadastro, habilitações, disponibilidade e localização.
- **Precificação:** tarifas e cálculo de valores.
- **Notificações:** tempo real via SignalR (push mobile fora do escopo da v1).

### 8.2 Agregado `AssistanceRequest`: estados

- `Created` para `Searching`: ao confirmar (`Confirm`).
- `Searching` para `Accepted`: aceite de um prestador (`Accept`).
- `Searching` para `NoProviderFound`: raio máximo esgotado sem aceite (`MarkNoProviderFound`).
- `Searching` para `Cancelled`: cancelamento pelo segurado ou operador (`Cancel`).
- `Accepted` para `InProgress`: prestador no local e iniciando o serviço (`StartService`).
- `Accepted` para `Searching`: reatribuição (`ReopenSearch`, RN-08 ou ação do operador).
- `Accepted` para `Cancelled`: conforme RN-07 (`Cancel`).
- `InProgress` para `Completed`: prestador finaliza (`Complete`).
- `NoProviderFound` para `Searching`: operador força nova rodada (`ReopenSearch`).

### 8.3 Objetos de valor

`Money`, `Location` (latitude e longitude), `Radius`, `ServiceType`, `Distance`, `VehicleInfo`.

## 9. Eventos e filas

Eventos de domínio principais:

- `AssistanceRequestCreated`
- `DispatchRoundStarted`
- `OfferSent`
- `OfferDeclined`
- `OfferExpired`
- `AssistanceRequestAccepted`
- `NoProviderAvailable`
- `ProviderArriving`
- `ServiceCompleted`
- `AssistanceRequestCancelled`

O fluxo de despacho é orquestrado por uma saga (state machine) que reage a esses eventos e agenda o timeout de cada rodada. Consumidores são idempotentes. Mensagens com falha repetida vão para a dead-letter queue.

## 10. Arquitetura e stack

- **Idioma do código:** todo o código-fonte (classes, métodos, propriedades, enums, exceções, mensagens de erro, eventos, endpoints e testes) deve ser escrito em inglês.
- **Back-end:** .NET 10, ASP.NET Core, Clean Architecture (Domain, Application, Infrastructure, Api, Workers).
- **Persistência:** PostgreSQL com PostGIS para busca por raio, EF Core.
- **Mensageria:** RabbitMQ com MassTransit (saga, scheduler, outbox).
- **Tempo real:** SignalR para acompanhamento de status e entrega de ofertas na v1 (push via Firebase Cloud Messaging adiado para pós-MVP).
- **Front-end:** Next.js com TypeScript, cliente gerado a partir do OpenAPI da API.
- **Infra local:** Docker Compose com web, api, workers, banco e broker.
- **Testes:** xUnit e Testcontainers.

## 11. Critérios de aceite principais

- **Aceite único:** dado que dois prestadores aceitam a mesma solicitação ao mesmo tempo, apenas um recebe sucesso e o outro recebe a informação de oferta encerrada, e a solicitação registra um único prestador.
- **Raio crescente:** dado que ninguém aceita na rodada de 5 km, quando o tempo da rodada expira, então uma nova rodada de 10 km é iniciada somente com prestadores ainda não notificados.
- **Sem prestador:** dado que nenhuma rodada até o raio máximo gerou aceite, a solicitação fica em `NoProviderFound` e um alerta aparece no painel do operador.
- **Preço:** dado um tipo de serviço e uma distância, o valor calculado é igual a bandeirada mais km vezes tarifa, respeitando o mínimo.
- **Idempotência:** dado que o mesmo evento é entregue duas vezes, o efeito ocorre uma única vez.
- **Falha de consumidor:** dado que um consumidor falha repetidamente, a mensagem vai para a dead-letter queue após as retentativas configuradas.

## 12. Plano de entrega

1. **Domínio:** agregado `AssistanceRequest`, `Provider`, `Money`, com testes de unidade nas regras de estado.
2. **Criação e estimativa:** criar solicitação e calcular preço estimado.
3. **Despacho simples:** uma rodada, ofertas e aceite atômico.
4. **Rodadas crescentes:** saga com timeout e expansão de raio.
5. **Confiabilidade:** outbox, retentativas, dead-letter queue e testes de integração.
6. **Experiência:** acompanhamento em tempo real, painel do operador, valor final.
7. **Simulador:** script que movimenta prestadores fictícios e responde às ofertas com atrasos aleatórios.

## 13. Riscos

- **Localização desatualizada:** a qualidade da busca depende do GPS dos prestadores. Mitigação: regra de frescor da localização (RN-02).
- **Notificação não entregue:** a oferta pode expirar sem ser vista. Mitigação: retentativa na entrega de eventos e monitoramento no painel.
- **Disputa no aceite:** risco de aceite duplo. Mitigação: atualização condicional no banco e teste de concorrência.
- **Escopo crescente:** tendência a adicionar pagamento, avaliação e preço dinâmico. Mitigação: manter o MVP com um tipo de serviço (guincho) até o fluxo de despacho estar sólido.
- **Distância imprecisa:** linha reta diverge da rota real. Mitigação: definir cedo o método e isolá-lo atrás de uma interface.
