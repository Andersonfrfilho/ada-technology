/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { DEFAULT_FLOW_KEY } from '@/modules/conversation/conversation.constant';
import { buildCustomerHandoffPayload } from '@/modules/notification/customerHandoffPayload';
import {
  CUSTOMER_HANDOFF_DEDUPE_WINDOW_MS,
  CUSTOMER_HANDOFF_LOG,
  CUSTOMER_HANDOFF_TRANSCRIPT_FETCH_LIMIT,
  NOTIFICATION_CATEGORY_CUSTOMER_HANDOFF,
  NOTIFICATION_TEMPLATE_CUSTOMER_HANDOFF,
} from '@/modules/notification/notification.constant';
import type {
  CustomerHandoffNotifierDependencies,
  NotifyCustomerHandoffParams,
} from '@/modules/notification/types/customerHandoff.types';
import { NotificationEmailTemplateInvalidError } from '@/modules/notification/notificationEmailTemplate.error';
import { AGENT_ROLE, LEAD_CONTEXT_KEY } from '@/shared/constants/domain.constant';

/**
 * Avisa por e-mail os admins ativos de que um cliente pediu atendimento humano.
 *
 * **Nunca lanca.** O handoff do cliente ja foi gravado e respondido quando este aviso roda; falhar
 * aqui por causa de e-mail seria punir o cliente por um problema interno. Todo erro vira `warn`
 * so com ids: o telefone, o nome e o texto do cliente nao entram no log (`security.md` §1), e do
 * erro vai so o nome da classe porque a mensagem de driver/banco costuma carregar os parametros.
 *
 * **`Promise.allSettled`**: um admin com e-mail recusado nao pode deixar o outro sem aviso
 * (`code-standart.md` §15).
 *
 * A sessao vem de `SessionRepository.getContext(companyId, whatsappNumber)`, que ja devolve
 * `sessions.id` (o `?conversa=` do painel) e o `context` no mesmo SELECT; no widget o
 * `whatsappNumber` e o proprio id da sessao do visitante, e e por isso que o telefone so vem do contexto.
 */
export function createCustomerHandoffNotifier(
  dependencies: CustomerHandoffNotifierDependencies,
): (params: NotifyCustomerHandoffParams) => Promise<void> {
  const { logger } = dependencies;

  return async function notifyCustomerHandoff(params: NotifyCustomerHandoffParams): Promise<void> {
    try {
      await sendToAdmins(dependencies, params);
    } catch (error) {
      logger.warn(CUSTOMER_HANDOFF_LOG.NOTIFY_FAILED, describeFailure(error));
    }
  };
}

async function sendToAdmins(
  dependencies: CustomerHandoffNotifierDependencies,
  { whatsappNumber, channel, reason }: NotifyCustomerHandoffParams,
): Promise<void> {
  const { companyId, logger } = dependencies;

  const session = await dependencies.sessions.getContext(companyId, whatsappNumber);
  if (!session) {
    logger.warn(CUSTOMER_HANDOFF_LOG.SESSION_NOT_FOUND, { companyId });
    return;
  }

  const activeAgents = await dependencies.agents.listActive();
  const admins = activeAgents.filter((agent) => agent.role === AGENT_ROLE.ADMIN);
  if (admins.length === 0) {
    logger.warn(CUSTOMER_HANDOFF_LOG.NO_ACTIVE_ADMIN, { companyId, sessionId: session.id });
    return;
  }

  const messages = await dependencies.transcript.listByConversation({
    companyId,
    sessionId: session.id,
    limit: CUSTOMER_HANDOFF_TRANSCRIPT_FETCH_LIMIT,
  });

  const requestedAt = dependencies.now();
  const payload = buildCustomerHandoffPayload({
    sessionContext: session.context,
    messages,
    channel,
    reason,
    requestedAt,
    sessionId: session.id,
    whatsappNumber,
    panelPublicUrl: dependencies.panelPublicUrl,
    logoUrl: dependencies.logoUrl,
    interestTitles: await readInterestTitles(dependencies),
  });
  const dedupeWindow = Math.floor(requestedAt.getTime() / CUSTOMER_HANDOFF_DEDUPE_WINDOW_MS);

  const results = await Promise.allSettled(
    admins.map((admin) =>
      dependencies.sendNotification.execute({
        companyId,
        recipientUserId: admin.id,
        category: NOTIFICATION_CATEGORY_CUSTOMER_HANDOFF,
        templateKey: NOTIFICATION_TEMPLATE_CUSTOMER_HANDOFF,
        payload,
        dedupeKey: `customer_handoff:${session.id}:${admin.id}:${dedupeWindow}`,
      }),
    ),
  );

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') return;
    logger.warn(CUSTOMER_HANDOFF_LOG.SEND_FAILED, {
      sessionId: session.id,
      agentId: admins[index]?.id,
      ...describeFailure(result.reason),
    });
  });
}

// Falha ao ler o grafo nao pode impedir o aviso: o interesse so cai no id da opcao.
async function readInterestTitles({ getFlowGraph, companyId, logger }: CustomerHandoffNotifierDependencies): Promise<ReadonlyMap<string, string>> {
  try {
    const graph = await getFlowGraph.execute({ companyId, key: DEFAULT_FLOW_KEY });
    const interestNodes = Object.values(graph?.nodes ?? {}).filter((node) => node.contextKey === LEAD_CONTEXT_KEY.INTEREST);
    return new Map(interestNodes.flatMap((node) => node.options ?? []));
  } catch (error) {
    logger.warn(CUSTOMER_HANDOFF_LOG.FLOW_GRAPH_UNAVAILABLE, { companyId, error: describeError(error) });
    return new Map();
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

// A mensagem do modelo invalido so tem codigos fixos de motivo, sem dado do cliente.
function describeFailure(error: unknown): { error: string; reasons?: string } {
  const base = { error: describeError(error) };
  return error instanceof NotificationEmailTemplateInvalidError ? { ...base, reasons: error.message } : base;
}
