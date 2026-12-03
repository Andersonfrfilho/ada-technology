/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import type { SendNotificationParams } from '@adatechnology/notification-contracts';
import type { MessageRow } from '@adatechnology/meta-whatsapp-module';

import type { TranscriptRepositoryInterface } from '@/modules/shared/transcript.types';
import type { ConversationChannel, HandoffReason } from '@/shared/constants/domain.constant';

export type BuildCustomerHandoffPayloadParams = {
  /** `sessions.context` ja lido: carrega `LEAD_CONTEXT_KEY` e `LEAD_SIGNALS_CONTEXT_KEY`. */
  readonly sessionContext: Readonly<Record<string, unknown>>;
  readonly messages: readonly MessageRow[];
  readonly channel: ConversationChannel;
  readonly reason: HandoffReason;
  readonly requestedAt: Date;
  readonly sessionId: string;
  /** Chave da sessao: no WhatsApp e o telefone do cliente, no chat do site e um id interno. */
  readonly whatsappNumber: string;
  /** Vazio quando o deploy nao configurou `PANEL_PUBLIC_URL`: o e-mail sai sem o botao. */
  readonly panelPublicUrl: string;
  /** Vazio quando nao ha `EMAIL_LOGO_URL`: o cabecalho cai na marca tipografica. */
  readonly logoUrl: string;
  /** id da opcao do fluxo -> titulo; sem entrada o interesse sai com o proprio id. */
  readonly interestTitles?: ReadonlyMap<string, string>;
};

/** As variaveis do modelo `customerHandoff.html`; as terminadas em `Html` entram sem escape. */
export type RenderDetailsParams = {
  readonly sessionContext: Readonly<Record<string, unknown>>;
  readonly interestTitles?: ReadonlyMap<string, string> | undefined;
  /** So no canal WhatsApp; vira o telefone quando o cliente nao informou outro. */
  readonly whatsappPhone?: string | undefined;
  readonly channel: ConversationChannel;
};

export type RenderContactActionsParams = {
  readonly phone: string | undefined;
  readonly email: string | undefined;
  readonly customerName: string | undefined;
  readonly channel: ConversationChannel;
};

export type CustomerHandoffPayload = {
  readonly customerName: string;
  readonly channelLabel: string;
  readonly channelHtml: string;
  readonly requestedAt: string;
  readonly reasonLabel: string;
  readonly logoHtml: string;
  readonly customerDetailsHtml: string;
  readonly customerMessagesHtml: string;
  readonly conversationButtonHtml: string;
};

export type CustomerHandoffAgent = {
  readonly id: string;
  readonly role: string;
};

export type CustomerHandoffNotifierDependencies = {
  /** `module.useCases.sendNotification` do `notification-module`. */
  readonly sendNotification: {
    execute(params: SendNotificationParams): Promise<unknown>;
  };
  /** `DrizzleAgentRepository`: so `listActive`; o filtro por admin e do notificador. */
  readonly agents: { listActive(): Promise<readonly CustomerHandoffAgent[]> };
  /** `SessionRepository.getContext` do `meta-whatsapp-module`: devolve `sessions.id` e `context`. */
  readonly sessions: {
    getContext(
      companyId: string,
      whatsappNumber: string,
    ): Promise<{ readonly id: string; readonly context: Record<string, unknown> } | undefined>;
  };
  readonly transcript: TranscriptRepositoryInterface;
  /** `flows.get` do `meta-whatsapp-module`: so o necessario para achar os titulos das opcoes. */
  readonly getFlowGraph: {
    execute(params: { companyId: string; key: string }): Promise<
      | {
          readonly nodes: Readonly<
            Record<string, { readonly contextKey?: string; readonly options?: readonly (readonly [string, string])[] }>
          >;
        }
      | undefined
    >;
  };
  readonly now: () => Date;
  readonly companyId: string;
  readonly panelPublicUrl: string;
  readonly logoUrl: string;
  readonly logger: { warn(message: string, meta?: Record<string, unknown>): void };
};

export type NotifyCustomerHandoffParams = {
  readonly whatsappNumber: string;
  readonly channel: ConversationChannel;
  readonly reason: HandoffReason;
};
