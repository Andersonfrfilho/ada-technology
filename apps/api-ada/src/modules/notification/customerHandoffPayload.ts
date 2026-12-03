/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { EMAIL_COMPANY, EMAIL_PALETTE } from '@ada/email-layout';
import { escapeTemplateHtml } from '@adatechnology/notification-contracts';
import type { MessageRow } from '@adatechnology/meta-whatsapp-module';

import { LEAD_SIGNALS_CONTEXT_KEY, leadSignalsSchema } from '@/modules/conversation/leadSignals.constant';
import type { LeadSignals } from '@/modules/conversation/leadSignals.constant';
import { renderContactActions } from '@/modules/notification/customerHandoffContactActions';
import {
  CUSTOMER_HANDOFF_BUTTON_LABEL,
  CUSTOMER_HANDOFF_CHANNEL_ICON_SIZE,
  CUSTOMER_HANDOFF_CHANNEL_ICON_URL,
  CUSTOMER_HANDOFF_CHANNEL_LABEL,
  CUSTOMER_HANDOFF_COMPANY_SIZE_LABEL,
  CUSTOMER_HANDOFF_DETAIL_LABEL,
  CUSTOMER_HANDOFF_FALLBACK_NAME,
  CUSTOMER_HANDOFF_LOGO_ALT,
  CUSTOMER_HANDOFF_LOGO_HEIGHT,
  CUSTOMER_HANDOFF_MESSAGES_LIMIT,
  CUSTOMER_HANDOFF_MESSAGE_MAX_LENGTH,
  CUSTOMER_HANDOFF_NAME_MAX_LENGTH,
  CUSTOMER_HANDOFF_NO_CONTACT,
  CUSTOMER_HANDOFF_NO_MESSAGES_TEXT,
  CUSTOMER_HANDOFF_REASON_LABEL,
  CUSTOMER_HANDOFF_TRUNCATION_MARK,
  CUSTOMER_HANDOFF_URGENCY_LABEL,
  NOTIFICATION_DEFAULT_LOCALE,
  NOTIFICATION_DEFAULT_TIMEZONE,
  PANEL_CONVERSATIONS_PATH,
  PANEL_CONVERSATION_QUERY_KEY,
} from '@/modules/notification/notification.constant';
import type {
  BuildCustomerHandoffPayloadParams,
  CustomerHandoffPayload,
  RenderDetailsParams,
} from '@/modules/notification/types/customerHandoff.types';
import { CONVERSATION_CHANNEL, LEAD_CONTEXT_KEY, MESSAGE_DIRECTION, MESSAGE_SENDER } from '@/shared/constants/domain.constant';

const FONT_STACK = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

type DetailRow = readonly [label: string, value: string | undefined];

/**
 * Monta as variaveis do modelo `customerHandoff.html` a partir de dados ja lidos.
 *
 * Pura de proposito: quem le a sessao e o transcript e o notificador, e e esta funcao que carrega a
 * regra (o que aparece, o que e escapado). Telefone e e-mail entram completos porque o e-mail vai
 * para os admins e nao e log (decisao do dono); todo valor passa por `escapeTemplateHtml`.
 */
export function buildCustomerHandoffPayload(params: BuildCustomerHandoffPayloadParams): CustomerHandoffPayload {
  const { sessionContext, channel, reason, requestedAt } = params;

  return {
    customerName: truncate(readText(sessionContext[LEAD_CONTEXT_KEY.NAME]) ?? CUSTOMER_HANDOFF_FALLBACK_NAME, CUSTOMER_HANDOFF_NAME_MAX_LENGTH),
    channelLabel: CUSTOMER_HANDOFF_CHANNEL_LABEL[channel],
    channelHtml: renderChannel(channel),
    requestedAt: `${formatDate(requestedAt)} às ${formatTime(requestedAt)}`,
    reasonLabel: CUSTOMER_HANDOFF_REASON_LABEL[reason],
    logoHtml: renderLogo(params.logoUrl),
    customerDetailsHtml: renderDetails({
      sessionContext,
      interestTitles: params.interestTitles,
      whatsappPhone: channel === CONVERSATION_CHANNEL.WHATSAPP ? params.whatsappNumber : undefined,
      channel,
    }),
    customerMessagesHtml: renderMessages(params.messages),
    conversationButtonHtml: renderConversationButton(params),
  };
}

function readText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function truncateOptional(text: string | undefined, maxLength: number): string | undefined {
  return text === undefined ? undefined : truncate(text, maxLength);
}

function truncate(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - CUSTOMER_HANDOFF_TRUNCATION_MARK.length)}${CUSTOMER_HANDOFF_TRUNCATION_MARK}`;
}

function readSignals(sessionContext: Readonly<Record<string, unknown>>): LeadSignals {
  const parsed = leadSignalsSchema.safeParse(sessionContext[LEAD_SIGNALS_CONTEXT_KEY]);
  return parsed.success ? parsed.data : {};
}

function labelOf(labels: Readonly<Record<string, string>>, key: string | undefined): string | undefined {
  return key === undefined ? undefined : (labels[key] ?? key);
}

function renderDetails({ sessionContext, interestTitles = new Map(), whatsappPhone, channel }: RenderDetailsParams): string {
  const signals = readSignals(sessionContext);
  const label = CUSTOMER_HANDOFF_DETAIL_LABEL;
  const interest = readText(sessionContext[LEAD_CONTEXT_KEY.INTEREST]);
  // No WhatsApp o numero da sessao e o proprio telefone do cliente; no chat do site e so um id.
  // `leadContact` e a resposta livre "WhatsApp ou e-mail": o `@` decide em qual linha ela entra.
  const contact = readText(sessionContext[LEAD_CONTEXT_KEY.CONTACT]);
  const isEmailContact = contact?.includes('@') === true;
  const phone =
    readText(sessionContext[LEAD_CONTEXT_KEY.PHONE]) ??
    (isEmailContact ? undefined : contact) ??
    (whatsappPhone === undefined ? undefined : formatWhatsappPhone(whatsappPhone));
  const email = readText(sessionContext[LEAD_CONTEXT_KEY.EMAIL]) ?? (isEmailContact ? contact : undefined);
  const customerName = readText(sessionContext[LEAD_CONTEXT_KEY.NAME]);
  const rows: readonly DetailRow[] = [
    [label.NAME, customerName],
    [label.PHONE, phone],
    [label.EMAIL, email],
    [label.CONTACT, phone === undefined && email === undefined ? CUSTOMER_HANDOFF_NO_CONTACT : undefined],
    [label.INTEREST, interest === undefined ? undefined : (interestTitles.get(interest) ?? interest)],
    [label.NEED, truncateOptional(readText(sessionContext[LEAD_CONTEXT_KEY.NEED]), CUSTOMER_HANDOFF_MESSAGE_MAX_LENGTH)],
    [label.COMPANY, signals.company],
    [label.ROLE, signals.role],
    [label.SEGMENT, signals.segment],
    [label.COMPANY_SIZE, labelOf(CUSTOMER_HANDOFF_COMPANY_SIZE_LABEL, signals.companySize)],
    [label.PAIN, signals.pain],
    [label.CURRENT_TOOLS, signals.currentTools?.join(', ')],
    [label.URGENCY, labelOf(CUSTOMER_HANDOFF_URGENCY_LABEL, signals.urgency)],
  ];

  const body = rows
    .filter((row): row is readonly [string, string] => row[1] !== undefined && row[1] !== '')
    .map(([rowLabel, value]) => renderDetailRow(rowLabel, value))
    .join('');

  const actions = renderContactActions({ phone, email, customerName, channel });
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0">${body}</table>${actions}`;
}

function formatWhatsappPhone(whatsappNumber: string): string {
  const digits = whatsappNumber.replace(/\D/g, '');
  return digits === '' ? whatsappNumber : `+${digits}`;
}

function renderDetailRow(label: string, value: string): string {
  return `<tr><td style="padding:4px 14px 4px 0;font-family:${FONT_STACK};font-size:12px;line-height:1.5;color:${EMAIL_PALETTE.MUTED};white-space:nowrap;vertical-align:top;">${escapeTemplateHtml(label)}</td><td style="padding:4px 0;font-family:${FONT_STACK};font-size:13px;font-weight:500;line-height:1.5;color:${EMAIL_PALETTE.TEXT};">${escapeTemplateHtml(value)}</td></tr>`;
}

function renderMessages(messages: readonly MessageRow[]): string {
  const customerTexts = messages
    .filter(
      (row) =>
        row.direction === MESSAGE_DIRECTION.INBOUND &&
        row.sender === MESSAGE_SENDER.CUSTOMER &&
        readText(row.content) !== undefined,
    )
    .sort((first, second) => first.createdAt.getTime() - second.createdAt.getTime())
    .slice(-CUSTOMER_HANDOFF_MESSAGES_LIMIT);

  if (customerTexts.length === 0) return escapeTemplateHtml(CUSTOMER_HANDOFF_NO_MESSAGES_TEXT);

  return customerTexts.map(renderMessage).join('');
}

function renderMessage(row: MessageRow): string {
  const text = escapeTemplateHtml(truncate(row.content ?? '', CUSTOMER_HANDOFF_MESSAGE_MAX_LENGTH)).replace(/\r\n|\r|\n/g, '<br>');
  return `<p style="margin:0 0 12px;"><span style="font-size:12px;color:${EMAIL_PALETTE.MUTED};">${formatDate(row.createdAt)} ${formatTime(row.createdAt)}</span><br>${text}</p>`;
}

function renderChannel(channel: BuildCustomerHandoffPayloadParams['channel']): string {
  const size = CUSTOMER_HANDOFF_CHANNEL_ICON_SIZE;
  const icon = `<img src="${CUSTOMER_HANDOFF_CHANNEL_ICON_URL[channel]}" alt="" width="${size}" height="${size}" style="display:inline-block;width:${size}px;height:${size}px;vertical-align:-2px;margin-right:5px;border:0;outline:none;text-decoration:none;">`;
  return `${icon}${escapeTemplateHtml(CUSTOMER_HANDOFF_CHANNEL_LABEL[channel])}`;
}

function renderLogo(logoUrl: string): string {
  if (logoUrl !== '') {
    return `<img src="${escapeTemplateHtml(logoUrl)}" alt="${CUSTOMER_HANDOFF_LOGO_ALT}" height="${CUSTOMER_HANDOFF_LOGO_HEIGHT}" style="height:${CUSTOMER_HANDOFF_LOGO_HEIGHT}px;width:auto;display:block;border:0;outline:none;text-decoration:none;">`;
  }

  return `<span style="font:700 18px/1 ${FONT_STACK};letter-spacing:.14em;color:${EMAIL_PALETTE.TEXT};">ADA</span><span style="font:400 13px/1 ${FONT_STACK};color:${EMAIL_PALETTE.MUTED};padding-left:10px;">${EMAIL_COMPANY.NAME}</span>`;
}

function renderConversationButton({
  panelPublicUrl,
  sessionId,
}: Pick<BuildCustomerHandoffPayloadParams, 'panelPublicUrl' | 'sessionId'>): string {
  if (panelPublicUrl === '') return '';

  const baseUrl = panelPublicUrl.replace(/\/+$/, '');
  const url = `${baseUrl}${PANEL_CONVERSATIONS_PATH}?${PANEL_CONVERSATION_QUERY_KEY}=${encodeURIComponent(sessionId)}`;

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${EMAIL_PALETTE.BRAND}" style="border-radius:10px;"><a href="${escapeTemplateHtml(url)}" style="display:inline-block;padding:14px 28px;font:600 15px/1 ${FONT_STACK};color:#ffffff;text-decoration:none;border-radius:10px;">${CUSTOMER_HANDOFF_BUTTON_LABEL}</a></td></tr></table>`;
}

function formatDate(date: Date): string {
  return formatWithParts(date, { day: '2-digit', month: '2-digit', year: 'numeric' }, ['day', 'month', 'year'], '/');
}

function formatTime(date: Date): string {
  return formatWithParts(date, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, ['hour', 'minute'], ':');
}

function formatWithParts(
  date: Date,
  options: Intl.DateTimeFormatOptions,
  order: readonly Intl.DateTimeFormatPartTypes[],
  separator: string,
): string {
  const parts = new Intl.DateTimeFormat(NOTIFICATION_DEFAULT_LOCALE, {
    ...options,
    timeZone: NOTIFICATION_DEFAULT_TIMEZONE,
  }).formatToParts(date);

  return order.map((type) => parts.find((part) => part.type === type)?.value ?? '').join(separator);
}
