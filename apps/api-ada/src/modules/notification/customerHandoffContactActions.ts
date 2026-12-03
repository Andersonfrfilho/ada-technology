/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */


import { EMAIL_PALETTE } from '@ada/email-layout';
import { escapeTemplateHtml } from '@adatechnology/notification-contracts';

import {
  CUSTOMER_HANDOFF_CONTACT_ACTION,
  CUSTOMER_HANDOFF_REPLY_CHANNEL_PHRASE,
} from '@/modules/notification/notification.constant';
import type { RenderContactActionsParams } from '@/modules/notification/types/customerHandoff.types';

const FONT_STACK = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const BRAZIL_COUNTRY_CODE = '55';
const WHATSAPP_ME_URL = 'https://wa.me/';
const LOCAL_PHONE_LENGTHS = new Set([10, 11]);
const INTERNATIONAL_PHONE_LENGTHS = new Set([12, 13]);
const EMAIL_ADDRESS_PATTERN = /^[^\s@<>"(),;:]+@[^\s@<>"(),;:]+\.[^\s@<>"(),;:]+$/;

/**
 * Botoes de resposta do aviso: "Chamar no WhatsApp" (wa.me com a mensagem pronta) e "Responder por
 * e-mail" (mailto com assunto e corpo). Botao de copiar nao existe em e-mail: nenhum cliente roda
 * script. Contato que nao da para transformar em link com seguranca fica so como texto na tabela.
 */
export function renderContactActions(params: RenderContactActionsParams): string {
  const message = buildReplyMessage(params);
  const whatsappDigits = params.phone === undefined ? undefined : toWhatsappDigits(params.phone);
  const email = params.email !== undefined && EMAIL_ADDRESS_PATTERN.test(params.email) ? params.email : undefined;

  const buttons = [
    whatsappDigits === undefined
      ? undefined
      : renderActionButton({
          href: `${WHATSAPP_ME_URL}${whatsappDigits}?text=${encodeURIComponent(message)}`,
          label: CUSTOMER_HANDOFF_CONTACT_ACTION.WHATSAPP_LABEL,
          color: CUSTOMER_HANDOFF_CONTACT_ACTION.WHATSAPP_COLOR,
        }),
    email === undefined
      ? undefined
      : renderActionButton({
          href: `mailto:${email}?subject=${encodeURIComponent(CUSTOMER_HANDOFF_CONTACT_ACTION.EMAIL_SUBJECT)}&body=${encodeURIComponent(message)}`,
          label: CUSTOMER_HANDOFF_CONTACT_ACTION.EMAIL_LABEL,
          color: EMAIL_PALETTE.BRAND,
        }),
  ].filter((button): button is string => button !== undefined);

  if (buttons.length === 0) return '';
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px;"><tr>${buttons.join('')}</tr></table>`;
}

/** So telefone brasileiro (DDD + numero) ou ja com DDI vira link; o resto fica so como texto. */
export function toWhatsappDigits(phone: string): string | undefined {
  const digits = phone.replace(/\D/g, '');
  if (LOCAL_PHONE_LENGTHS.has(digits.length)) return `${BRAZIL_COUNTRY_CODE}${digits}`;
  if (INTERNATIONAL_PHONE_LENGTHS.has(digits.length)) return digits;
  return undefined;
}

function buildReplyMessage({ customerName, channel }: RenderContactActionsParams): string {
  const firstName = customerName?.split(/\s+/)[0];
  const greeting = firstName === undefined || firstName === '' ? 'Olá!' : `Olá, ${firstName}!`;
  return `${greeting} Aqui é da Ada Technology. Você pediu para falar com o nosso time ${CUSTOMER_HANDOFF_REPLY_CHANNEL_PHRASE[channel]}. Como podemos te ajudar?`;
}

function renderActionButton(params: { readonly href: string; readonly label: string; readonly color: string }): string {
  return `<td style="padding:0 8px 8px 0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${params.color}" style="border-radius:8px;"><a href="${escapeTemplateHtml(params.href)}" style="display:inline-block;padding:10px 16px;font:600 13px/1 ${FONT_STACK};color:#ffffff;text-decoration:none;border-radius:8px;">${escapeTemplateHtml(params.label)}</a></td></tr></table></td>`;
}
