/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { readFileSync } from 'node:fs';

import type { TemplateVariableDefinition } from '@adatechnology/notification-contracts';

import {
  NOTIFICATION_DEFAULT_LOCALE,
  NOTIFICATION_TEMPLATE_CUSTOMER_HANDOFF,
} from '@/modules/notification/notification.constant';

/**
 * `readFileSync` e nao `import ... with { type: 'text' }`: o typecheck exigiria uma declaracao de
 * modulo `*.html` so para isso, e o Dockerfile da api ja copia `apps/api-ada/` inteiro, entao o
 * arquivo chega ao deploy ao lado do codigo.
 */
const CUSTOMER_HANDOFF_BODY = readFileSync(new URL('./templates/customerHandoff.html', import.meta.url), 'utf8');

/**
 * Aviso para a equipe quando o cliente pede atendimento humano.
 *
 * O visual mora no `.html` (`email-templates.md`); aqui so ficam chave, assunto e o corpo lido do
 * arquivo. Como todo template, e o default de boot: o painel edita sem deploy e o seed nunca
 * sobrescreve.
 */
export const CUSTOMER_HANDOFF_TEMPLATE = {
  key: NOTIFICATION_TEMPLATE_CUSTOMER_HANDOFF,
  channel: 'email',
  locale: NOTIFICATION_DEFAULT_LOCALE,
  subject: 'Cliente pediu atendimento — {{customerName}}',
  body: CUSTOMER_HANDOFF_BODY,
  active: true,
} as const;

const EXAMPLE_LOGO_HTML =
  '<img src="https://adatechnology.com.br/ada-logo.png" alt="Ada Technology" height="44" style="height:44px;width:auto;display:block;border:0;">';

const EXAMPLE_DETAILS_HTML = [
  '<p style="margin:0;font-size:13px;line-height:1.7;color:#0d1b3e;"><strong>Nome:</strong> Maria Exemplo</p>',
  '<p style="margin:0;font-size:13px;line-height:1.7;color:#0d1b3e;"><strong>Telefone:</strong> ****1234</p>',
].join('');

const EXAMPLE_MESSAGES_HTML =
  '<p style="margin:0 0 8px;">Oi, preciso falar com uma pessoa sobre meu pedido.</p><p style="margin:0;">Pode me ajudar?</p>';

const EXAMPLE_BUTTON_HTML =
  '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="#163fae" style="border-radius:10px;"><a href="https://painel.exemplo.com.br/conversas?conversa=exemplo" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">Abrir conversa</a></td></tr></table>';

/**
 * Variaveis terminadas em `Html` sao montadas pelo sistema e entram sem escape (`email-templates.md`
 * regra 4); as demais sao texto escapado. O logo e o botao sao `Html` porque o renderer nao tem
 * condicional: sem `PANEL_PUBLIC_URL` o botao vira string vazia, e sem logo o cabecalho cai na
 * marca tipografica — decisao do sistema, nao do modelo. Todos os exemplos sao ficticios.
 */
const EXAMPLE_CHANNEL_HTML =
  '<img src="https://adatechnology.com.br/email-whatsapp.png" alt="" width="14" height="14" style="display:inline-block;vertical-align:-2px;margin-right:5px;border:0;">WhatsApp';

export const CUSTOMER_HANDOFF_VARIABLES: readonly TemplateVariableDefinition[] = [
  { name: 'customerName', example: 'Maria Exemplo', required: true },
  { name: 'channelLabel', example: 'WhatsApp', required: false },
  { name: 'channelHtml', example: EXAMPLE_CHANNEL_HTML, required: true },
  { name: 'requestedAt', example: '02/12/2026 as 14:30', required: true },
  { name: 'reasonLabel', example: 'Pediu para falar com uma pessoa', required: true },
  { name: 'logoHtml', example: EXAMPLE_LOGO_HTML, required: true },
  { name: 'customerDetailsHtml', example: EXAMPLE_DETAILS_HTML, required: true },
  { name: 'customerMessagesHtml', example: EXAMPLE_MESSAGES_HTML, required: true },
  { name: 'conversationButtonHtml', example: EXAMPLE_BUTTON_HTML, required: false },
];
