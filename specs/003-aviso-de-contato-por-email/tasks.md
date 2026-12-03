# Tasks — Spec 003 Aviso de contato por e-mail

Leia `spec.md` e `plan.md` antes. Uma task por vez, na ordem. Cada task fecha com typecheck + testes da `api-ada` +
commit isolado + linha em `evidence.md`. Branch: `feat/aviso-de-contato-por-email`, a partir de `main`.

| Fase | Modelo | Tasks 🧠 |
|---|---|---|
| 0 — Conferências | `sonnet` | — |
| 1 — Renderer e modelo | `sonnet` | — |
| 2 — Notificador e gatilho | `sonnet` (T2.4 → `haiku`) | — |
| 3 — Verificação | `sonnet` | — |

## Fase 0 — Conferências
> 🤖 Modelo: `sonnet`

- [x] **T0.1 Versão do pacote.** Conferir na rc instalada se existem `providers.templateRenderer` e `idempotencyKey`.
  Registrar em `evidence.md`. Falta algo → subir `notification-module`/`notification-contracts` numa task própria antes
  da Fase 1, com typecheck e testes verdes. Conferir também a rota do painel para abrir uma conversa.

## Fase 1 — Renderer e modelo
> 🤖 Modelo: `sonnet`

- [ ] **T1.1 Renderer (TDD).** `adaTemplateRenderer.ts`. Testes primeiro: valor com `<b>` sai escapado; variável `*Html`
  entra crua; modelo com `<script>`, `onclick=`, `javascript:`, `<iframe>` ou `<form>` é recusado; `text/plain` sem tags;
  corpo sem tag continua igual ao renderer padrão (redefinição de senha e aviso de login intactos).
- [ ] **T1.2 Modelo HTML.** `templates/customerHandoff.html` (tabelas, estilo inline, sem flex/grid/`var(`), logo por
  `{{logoUrl}}`, botão "Abrir conversa" condicionado a `conversationUrl`, rodapé da Ada). Constante + entrada no seed e no
  catálogo de variáveis. Aceite: seed roda duas vezes sem duplicar; prévia na tela de Notificações renderiza o layout.

## Fase 2 — Notificador e gatilho
> 🤖 Modelo: `sonnet` (T2.4 → `haiku`)

- [ ] **T2.1 Payload (TDD).** `customerHandoffPayload.ts`: campo ausente não gera linha vazia; mensagens do cliente
  escapadas; só inbound do cliente; limite de 20; rótulos em pt-BR para canal e motivo.
- [ ] **T2.2 Notificador (TDD).** Um envio por admin ativo; agente comum não recebe; inativo não recebe; sem admin →
  `warn`; erro do módulo → `warn` sem PII e sem lançar; mesma `idempotencyKey` na janela de 10 min.
- [ ] **T2.3 Gatilho e ligação.** Porta `notifyHandoff` no `RequestHandoffUseCase`, ligação no `container.ts`,
  `PANEL_PUBLIC_URL` no `environment.ts` e no `envs/`. Teste: handoff chama o aviso depois de responder ao cliente;
  aviso lançando não impede a resposta.
- [ ] **T2.4 Log sem PII.** Trocar o `whatsappNumber` cru do `logger.info` do handoff pela máscara de
  `src/shared/redaction.ts`. Aceite: teste de log + grep.

## Fase 3 — Verificação
> 🤖 Modelo: `sonnet`

- [ ] **T3.1 Ponta a ponta local.** Mailpit: handoff pelo simulador de WhatsApp e pelo widget; conferir e-mail, layout
  e botão. Print em `evidence.md`.
- [ ] **T3.2 Revisão.** `code-reviewer` (`sonnet`) separado de quem escreveu, com `security.md` §1 em mãos.
- [ ] **T3.3 Staging.** Só com ok do dono: deploy, `PANEL_PUBLIC_URL` no Railway, conferir `EMAIL_DRIVER` de staging e
  produção, e os aceites 1–4 da spec.

## Prompt de execução

```text
/oh-my-claudecode:autopilot Execute a spec specs/003-aviso-de-contato-por-email/ (leia spec.md, plan.md e tasks.md
antes de começar). Uma task por vez, na ordem do tasks.md, na branch feat/aviso-de-contato-por-email.
Modelos: Fases 0, 1, 2 e 3 → executor model=sonnet · T2.4 → executor model=haiku · revisão T3.2 → code-reviewer model=sonnet.
Escalada: gate falhou 2x → sobe um nível (haiku→sonnet→opus) e registra em evidence.md.
Cada task fecha com typecheck + testes da api-ada + commit isolado, evidência em evidence.md.
Pare e pergunte antes de: deploy, mudar variável no Railway, subir versão de pacote @adatechnology, gravar modelo em staging/produção.
```
