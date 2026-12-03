# Plano — Spec 003

## Peças

| Peça | Arquivo | O que faz |
|---|---|---|
| Notificador | `src/modules/notification/customerHandoffNotifier.ts` | Recebe `{ companyId, sessionId, reason, channel }`, lista os admins ativos (`DrizzleAgentRepository.listActive` filtrado por `AGENT_ROLE.ADMIN`) e chama `sendNotification` uma vez por admin, com `dedupeKey` por admin, sessão e janela de 10 min. Captura e loga só ids (fallback gracioso, `code-standart.md` §7). |
| Montagem do payload | `src/modules/notification/customerHandoffPayload.ts` | Lê o contexto da sessão (`LEAD_CONTEXT_KEY`, `LEAD_SIGNALS_CONTEXT_KEY`) e as mensagens inbound do cliente (repositório de transcrição do painel, últimas 20), e monta `customerDetailsHtml`, `customerMessagesHtml`, `channelLabel`, `reasonLabel`, `requestedAt` e `conversationUrl`. Função pura sobre os dados lidos: é ela que se testa. |
| Renderer | `src/modules/notification/adaTemplateRenderer.ts` | Implementa `TemplateRendererPort`: corpo com tag → interpola escapando os valores (exceto os de sufixo `Html`), valida e gera o `text/plain`; corpo sem tag → delega ao renderer padrão do pacote. |
| Modelo | `src/modules/notification/templates/customerHandoff.html` + `customerHandoffTemplate.constant.ts` | HTML de e-mail com tabelas e estilo inline, logo por `EMAIL_LOGO_URL` e cores da Ada. A constante lê o `.html` e o entrega ao seed. |
| Gatilho | `src/modules/conversation/requestHandoff.use-case.ts` | Recebe uma porta `notifyHandoff` por injeção e a chama depois de responder ao cliente. Sem `await` bloqueando a resposta ao cliente além do enfileiramento. |
| Ligação | `src/infra/container.ts` | Injeta o renderer no `createNotificationModule` e o notificador no `RequestHandoffUseCase`. |
| Config | `src/infra/config/environment.ts` | `PANEL_PUBLIC_URL` opcional (`z.string().url().or(z.literal(''))`). |

## Riscos a conferir antes de codar (T0.1)

1. A `api-ada` usa `@adatechnology/notification-module@0.1.0-rc.12`, e o repositório de pacotes já está em `0.4.0`.
   Conferir se a rc instalada aceita `providers.templateRenderer` e `idempotencyKey` no `sendNotification`. Se não aceitar,
   subir a dependência é uma task própria, antes de tudo, com o changelog lido.
2. O `whatsappNumber` do widget é o `sessionId`, não um telefone. O telefone do cliente vem só do contexto
   (`leadPhone`/`leadContact`).
3. A rota do painel para abrir uma conversa: conferir no `frontend-panel` o caminho exato (seção `conversas`).

## Por que não um endereço fixo

O módulo envia por usuário (preferência, supressão, histórico). Um endereço solto em variável tiraria o aviso da tela de
Roteamento e do histórico de entregas, e o segundo atendente exigiria deploy.

## Conferido na T0.1 (2026-12-02)

- Dedupe do módulo é `dedupeKey` no `sendNotification` (repetido devolve `deduplicated: true`). Nenhum pacote sobe.
- Layout e validação vêm do workspace `@ada/email-layout` (`buildEmailHtml`, `validateEmailHtml`): o renderer usa esse
  pacote, não reescreve layout.
- Link da conversa: `${PANEL_PUBLIC_URL}/conversas?conversa=<sessions.id>`. O handoff conhece o `whatsappNumber`, então
  o notificador resolve o `sessions.id` antes de montar o payload.
- Mensagens: `DrizzleTranscriptRepository.listByConversation({ companyId, sessionId, limit })`, filtrando
  `direction = inbound` e `sender = customer`.
- Máscara: `maskPhoneNumber` em `apps/api-ada/src/shared/redaction.ts`.

## Decisões da revisão (2026-12-02)

- **(i) O aviso é disparado sem await e não bloqueia o webhook.** `RequestHandoffUseCase` chama `notifyHandoff` sem esperar e
  só loga o nome do erro se ele rejeitar. Fila pendurada (Redis fora, `maxRetriesPerRequest: null`) não trava a resposta,
  e a Meta não reentrega o evento (o cliente não recebe o HANDOFF duplicado).
- **(ii) O payload com dados do cliente fica gravado na tabela `notifications` do módulo** (histórico de entrega).
  Decisão: aceito. É o mesmo banco que já guarda sessão e mensagens do cliente, com o mesmo acesso; o job no Redis leva só
  ids. **Pendência registrada:** a retenção da tabela `notifications` ainda não está definida (vale também para os outros
  e-mails).
- **(iii) Dedupe por janela fixa de 10 min pode gerar um e-mail extra na borda da janela.** Aceito: erra para o lado de
  avisar.
