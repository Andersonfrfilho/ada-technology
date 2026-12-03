/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import type { MessageRow } from '@adatechnology/meta-whatsapp-module';

import type { ConversationChannel, HandoffReason } from '@/shared/constants/domain.constant';

export type BuildCustomerHandoffPayloadParams = {
  /** `sessions.context` ja lido: carrega `LEAD_CONTEXT_KEY` e `LEAD_SIGNALS_CONTEXT_KEY`. */
  readonly sessionContext: Readonly<Record<string, unknown>>;
  readonly messages: readonly MessageRow[];
  readonly channel: ConversationChannel;
  readonly reason: HandoffReason;
  readonly requestedAt: Date;
  readonly sessionId: string;
  /** Vazio quando o deploy nao configurou `PANEL_PUBLIC_URL`: o e-mail sai sem o botao. */
  readonly panelPublicUrl: string;
  /** Vazio quando nao ha `EMAIL_LOGO_URL`: o cabecalho cai na marca tipografica. */
  readonly logoUrl: string;
};

/** As variaveis do modelo `customerHandoff.html`; as terminadas em `Html` entram sem escape. */
export type CustomerHandoffPayload = {
  readonly customerName: string;
  readonly channelLabel: string;
  readonly requestedAt: string;
  readonly reasonLabel: string;
  readonly logoHtml: string;
  readonly customerDetailsHtml: string;
  readonly customerMessagesHtml: string;
  readonly conversationButtonHtml: string;
};
