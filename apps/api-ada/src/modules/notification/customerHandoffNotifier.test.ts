/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { describe, expect, it } from 'bun:test';

import type { SendNotificationParams } from '@adatechnology/notification-contracts';

import { NotificationEmailTemplateInvalidError } from '@/modules/notification/notificationEmailTemplate.error';
import { DEFAULT_FLOW_KEY } from '@/modules/conversation/conversation.constant';
import { createCustomerHandoffNotifier } from '@/modules/notification/customerHandoffNotifier';
import {
  NOTIFICATION_CATEGORY_CUSTOMER_HANDOFF,
  NOTIFICATION_TEMPLATE_CUSTOMER_HANDOFF,
} from '@/modules/notification/notification.constant';
import type { CustomerHandoffNotifierDependencies } from '@/modules/notification/types/customerHandoff.types';
import {
  AGENT_ROLE,
  CONVERSATION_CHANNEL,
  HANDOFF_REASON,
  LEAD_CONTEXT_KEY,
  MESSAGE_DIRECTION,
  MESSAGE_SENDER,
} from '@/shared/constants/domain.constant';

const SESSION_ID = '33333333-3333-4333-8333-333333333333';
const PHONE = '5511988887777';
const NAME = 'Maria Segredo';
const TEXT = 'texto sigiloso do cliente';
const ADMIN_ONE = { id: 'admin-1', role: AGENT_ROLE.ADMIN };
const ADMIN_TWO = { id: 'admin-2', role: AGENT_ROLE.ADMIN };
const COMMON_AGENT = { id: 'agent-1', role: AGENT_ROLE.AGENT };

type Overrides = Partial<CustomerHandoffNotifierDependencies> & { sent?: SendNotificationParams[] };

function build(overrides: Overrides = {}) {
  const sent: SendNotificationParams[] = overrides.sent ?? [];
  const warnings: { message: string; meta?: Record<string, unknown> }[] = [];
  let currentNow = new Date('2026-12-02T17:30:00.000Z');

  const notifier = createCustomerHandoffNotifier({
    sendNotification: {
      execute: async (params) => {
        sent.push(params);
        return { deduplicated: false };
      },
    },
    agents: { listActive: async () => [ADMIN_ONE, COMMON_AGENT, ADMIN_TWO] },
    sessions: {
      getContext: async () => ({
        id: SESSION_ID,
        context: { [LEAD_CONTEXT_KEY.NAME]: NAME, [LEAD_CONTEXT_KEY.PHONE]: PHONE },
      }),
    },
    transcript: {
      listByConversation: async () =>
        [
          {
            id: 'm1',
            direction: MESSAGE_DIRECTION.INBOUND,
            sender: MESSAGE_SENDER.CUSTOMER,
            content: TEXT,
            createdAt: new Date('2026-12-02T17:00:00.000Z'),
          },
        ] as never,
    },
    getFlowGraph: { execute: async () => undefined },
    now: () => currentNow,
    companyId: 'company-1',
    panelPublicUrl: 'https://painel.exemplo.com.br',
    logoUrl: '',
    logger: { warn: (message, meta) => warnings.push({ message, ...(meta ? { meta } : {}) }) },
    ...overrides,
  });

  return {
    notifier,
    sent,
    warnings,
    setNow: (date: Date) => {
      currentNow = date;
    },
  };
}

const PARAMS = {
  whatsappNumber: PHONE,
  channel: CONVERSATION_CHANNEL.WHATSAPP,
  reason: HANDOFF_REASON.CONTACT_REQUESTED,
} as const;

describe('createCustomerHandoffNotifier', () => {
  it('envia um aviso por admin ativo, com categoria, template e payload', async () => {
    const { notifier, sent } = build();
    await notifier(PARAMS);

    expect(sent.map((item) => item.recipientUserId)).toEqual(['admin-1', 'admin-2']);
    for (const item of sent) {
      expect(item.companyId).toBe('company-1');
      expect(item.category).toBe(NOTIFICATION_CATEGORY_CUSTOMER_HANDOFF);
      expect(item.templateKey).toBe(NOTIFICATION_TEMPLATE_CUSTOMER_HANDOFF);
      expect(item.payload?.customerName).toBe(NAME);
      expect(String(item.payload?.customerMessagesHtml)).toContain(TEXT);
      expect(String(item.payload?.conversationButtonHtml)).toContain(`conversa=${SESSION_ID}`);
    }
  });

  it('agente comum e agente inativo nao recebem', async () => {
    const { notifier, sent } = build({
      agents: { listActive: async () => [COMMON_AGENT, ADMIN_ONE] },
    });
    await notifier(PARAMS);
    expect(sent.map((item) => item.recipientUserId)).toEqual(['admin-1']);

    // `listActive` ja exclui inativo: admin inativo nunca chega a lista.
    const inactive = build({ agents: { listActive: async () => [] } });
    await inactive.notifier(PARAMS);
    expect(inactive.sent).toEqual([]);
  });

  it('sem admin ativo, avisa no log e nao envia', async () => {
    const { notifier, sent, warnings } = build({ agents: { listActive: async () => [COMMON_AGENT] } });
    await notifier(PARAMS);
    expect(sent).toEqual([]);
    expect(warnings).toHaveLength(1);
  });

  it('sessao nao encontrada: warn e nada enviado', async () => {
    const { notifier, sent, warnings } = build({ sessions: { getContext: async () => undefined } });
    await notifier(PARAMS);
    expect(sent).toEqual([]);
    expect(warnings).toHaveLength(1);
  });

  it('erro do modulo vira warn e nao lanca', async () => {
    const { notifier, warnings } = build({
      sendNotification: {
        execute: async () => {
          throw new Error(`falha com ${PHONE}`);
        },
      },
    });
    await expect(notifier(PARAMS)).resolves.toBeUndefined();
    expect(warnings).toHaveLength(2);
  });

  it('modelo invalido: o warn de envio traz os motivos (codigos fixos), sem PII', async () => {
    const { notifier, warnings } = build({
      sendNotification: {
        execute: async () => {
          throw new NotificationEmailTemplateInvalidError(['script', 'atributo on*']);
        },
      },
    });
    await notifier(PARAMS);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]?.meta?.reasons).toBe('Modelo de e-mail invalido: script; atributo on*');
    expect(JSON.stringify(warnings)).not.toContain(PHONE);
  });

  it('modelo invalido lancado na leitura: o warn geral traz os motivos', async () => {
    const { notifier, warnings } = build({
      agents: {
        listActive: async () => {
          throw new NotificationEmailTemplateInvalidError(['iframe']);
        },
      },
    });
    await notifier(PARAMS);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.meta?.reasons).toBe('Modelo de e-mail invalido: iframe');
  });

  it('interesse sai com o titulo da opcao do grafo publicado', async () => {
    const requested: { companyId: string; key: string }[] = [];
    const { notifier, sent } = build({
      sessions: {
        getContext: async () => ({ id: SESSION_ID, context: { [LEAD_CONTEXT_KEY.INTEREST]: 'pessoa' } }),
      },
      getFlowGraph: {
        execute: async (params) => {
          requested.push(params);
          return {
            nodes: {
              outro: { contextKey: 'leadName', options: [['pessoa', 'Errado']] },
              menu: { contextKey: LEAD_CONTEXT_KEY.INTEREST, options: [['pessoa', '🙋 Falar com o time']] },
            },
          };
        },
      },
    });
    await notifier(PARAMS);
    expect(requested).toEqual([{ companyId: 'company-1', key: DEFAULT_FLOW_KEY }]);
    expect(String(sent[0]?.payload?.customerDetailsHtml)).toContain('🙋 Falar com o time');
    expect(String(sent[0]?.payload?.customerDetailsHtml)).not.toContain('Errado');
  });

  it('falha ao ler o grafo nao impede o aviso: cai no id da opcao', async () => {
    const { notifier, sent, warnings } = build({
      sessions: {
        getContext: async () => ({ id: SESSION_ID, context: { [LEAD_CONTEXT_KEY.INTEREST]: 'pessoa' } }),
      },
      getFlowGraph: { execute: async () => Promise.reject(new Error(`boom ${PHONE}`)) },
    });
    await notifier(PARAMS);
    expect(sent).toHaveLength(2);
    expect(String(sent[0]?.payload?.customerDetailsHtml)).toContain('>pessoa<');
    expect(warnings).toHaveLength(1);
    expect(JSON.stringify(warnings)).not.toContain(PHONE);
  });

  it('erro de leitura (agentes, sessao, transcript) vira warn e nao lanca', async () => {
    const failures: Overrides[] = [
      { agents: { listActive: async () => Promise.reject(new Error('boom')) } },
      { sessions: { getContext: async () => Promise.reject(new Error('boom')) } },
      { transcript: { listByConversation: async () => Promise.reject(new Error('boom')) } },
    ];
    for (const failure of failures) {
      const { notifier, sent, warnings } = build(failure);
      await expect(notifier(PARAMS)).resolves.toBeUndefined();
      expect(sent).toEqual([]);
      expect(warnings).toHaveLength(1);
    }
  });

  it('um admin falhando nao impede o outro', async () => {
    const sent: string[] = [];
    const { notifier, warnings } = build({
      sendNotification: {
        execute: async (params) => {
          if (params.recipientUserId === 'admin-1') throw new Error('smtp fora');
          sent.push(params.recipientUserId);
          return {};
        },
      },
    });
    await notifier(PARAMS);
    expect(sent).toEqual(['admin-2']);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.meta?.agentId).toBe('admin-1');
  });

  it('dedupeKey: igual na mesma janela de 10 min, diferente na seguinte, por admin', async () => {
    const { notifier, sent, setNow } = build();
    await notifier(PARAMS);
    setNow(new Date('2026-12-02T17:31:00.000Z'));
    await notifier(PARAMS);
    setNow(new Date('2026-12-02T17:45:00.000Z'));
    await notifier(PARAMS);

    const keys = sent.map((item) => item.dedupeKey);
    expect(keys[0]).toBe(keys[2]);
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys[1]).not.toBe(keys[4]);
    expect(keys[0]).toStartWith(`customer_handoff:${SESSION_ID}:admin-1:`);
    expect(keys[1]).toStartWith(`customer_handoff:${SESSION_ID}:admin-2:`);
  });

  it('logs nao carregam telefone, nome nem texto do cliente', async () => {
    const failing = build({
      sendNotification: {
        execute: async () => {
          throw new Error(`falha ${PHONE} ${NAME} ${TEXT}`);
        },
      },
    });
    await failing.notifier(PARAMS);
    const noAdmin = build({ agents: { listActive: async () => [] } });
    await noAdmin.notifier(PARAMS);
    const readFailure = build({ sessions: { getContext: async () => Promise.reject(new Error(PHONE)) } });
    await readFailure.notifier(PARAMS);

    const logged = JSON.stringify([...failing.warnings, ...noAdmin.warnings, ...readFailure.warnings]);
    for (const secret of [PHONE, NAME, TEXT, 'Segredo']) {
      expect(logged).not.toContain(secret);
    }
    expect(logged).toContain(SESSION_ID);
  });
});
