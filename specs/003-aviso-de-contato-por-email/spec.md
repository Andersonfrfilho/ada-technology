# Spec 003 — E-mail para a equipe quando um cliente pede atendimento

> Status: **aberta em 2026-12-02** · App: `apps/api-ada` (painel só para editar o modelo, que já existe)

## 1. Problema

Quando um cliente pede para falar com uma pessoa, no WhatsApp ou no chat do site, o `RequestHandoffUseCase` muda a
conversa para modo humano e responde ao cliente. Nenhum aviso vai para a equipe. Quem não está com o painel aberto só
descobre quando o cliente desiste.

## 2. Decisões do dono (2026-12-02)

| Pergunta | Decisão |
|---|---|
| Quando avisar | **No fim do fluxo, quando o cliente decide falar com uma pessoa** (handoff). Um e-mail por handoff, não por mensagem. |
| Canais | WhatsApp **e** chat do site (widget). |
| Quem recebe | **Todos os agentes ativos com papel `admin`** do painel. O endereço do dono entra como e-mail do usuário admin dele, nunca no código. |
| Conteúdo | **Dados do cliente e o que ele descreveu**: nome, telefone e e-mail informados, interesse, sinais extraídos (empresa, cargo, ramo, porte, dor, ferramentas, urgência), motivo do handoff, canal, horário, as mensagens que o cliente escreveu e o botão "Abrir conversa" no painel. |
| Visual | Padrão de e-mail da Ada Technology (logo, cores, rodapé "© 2026 Ada Technology. Todos os direitos reservados."). |

## 3. Requisitos

- **RF1 Gatilho.** Todo `RequestHandoffUseCase.execute` bem-sucedido dispara o aviso. Os 5 motivos (`HANDOFF_REASON`)
  contam: `contact_requested`, `flow_action`, `out_of_flow`, `repeated_fallback` e `unsupported_message`.
- **RF2 Idempotência.** Repetir o handoff da mesma conversa em até 10 minutos (cliente clicando duas vezes, webhook
  repetido pela Meta) não gera um segundo e-mail. Chave: `companyId + sessão + janela de 10 min`.
- **RF3 Fila persistente.** O envio sai pela fila BullMQ do `notification-module` que já existe (`code-standart.md`
  §18). O job leva só ids. Os dados do cliente são lidos na hora do envio.
- **RF4 Falha não quebra a conversa.** Se o aviso falhar ao enfileirar, o handoff do cliente continua. A falha vai para
  o log, sem PII (`security.md` §1).
- **RF5 Modelo editável.** O e-mail é um modelo HTML do módulo de notificação (`email-templates.md`), versionado em
  `apps/api-ada/src/modules/notification/templates/customerHandoff.html` e gravado por chave pelo seed idempotente que
  já existe (`SeedNotificationTemplatesUseCase`). Fica editável na tela de Notificações do painel.
- **RF6 Renderer do produto.** A `api-ada` injeta `providers.templateRenderer` no `createNotificationModule`. Ele:
  - escapa **só os valores**, nunca o texto do modelo;
  - recusa modelo com `script`, `on*`, `javascript:`, `iframe` ou `form` (mesma regra do `validateEmailHtml` do pacote)
    e trata o modelo como inutilizável, sem enviar;
  - gera o `text/plain` a partir do HTML renderizado;
  - mantém corpo sem tag como texto, como hoje (redefinição de senha e aviso de login não mudam).
- **RF7 Variáveis HTML montadas pelo sistema.** `customerDetailsHtml` (tabela com os campos preenchidos) e
  `customerMessagesHtml` (as mensagens do cliente, já escapadas) são montadas no código e entram no catálogo de
  variáveis (`NOTIFICATION_TEMPLATE_VARIABLES`) com o sufixo `Html`. O resto é texto escapado.
- **RF8 Link do painel.** Nova variável `PANEL_PUBLIC_URL` (opcional). Com ela, o botão aponta para a conversa no painel.
  Vazia, o e-mail sai sem botão (capacidade por ausência, como `EMAIL_DRIVER`).
- **RF9 Sem destinatário, sem envio.** Sem admin ativo ou com `EMAIL_DRIVER` vazio: nada é enfileirado e fica um `warn`
  no log, uma vez por handoff.
- **RF10 Log da conversa sem PII.** Corrigir `requestHandoff.use-case.ts`, que hoje grava `whatsappNumber` cru no
  `logger.info`. Passa a usar a máscara central (`src/shared/redaction.ts`).

## 4. Fora do escopo

- Aviso por mensagem individual, push ou WhatsApp para a equipe.
- Resumo diário.
- Preferência por usuário diferente da que o módulo já oferece (a aba Roteamento já desliga a categoria).

## 5. Aceite

1. Em staging, um handoff pelo WhatsApp e outro pelo widget entregam um e-mail cada aos admins, com o layout da Ada,
   os dados do cliente e o botão funcionando. Print do e-mail no Gmail anexado em `evidence.md`.
2. Dois handoffs da mesma conversa em 1 minuto: um e-mail.
3. Fila fora do ar ao enfileirar: o cliente recebe a resposta de handoff normalmente e o log mostra o `warn` sem PII.
4. Modelo com `<script>` salvo pelo painel: o envio é recusado e o log diz por quê.
5. `make validate` verde; `grep` dos logs do teste sem telefone, nome ou texto de mensagem.
