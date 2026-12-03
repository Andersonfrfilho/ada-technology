/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { describe, expect, spyOn, test } from 'bun:test';

import type { ChannelAdapterInterface } from '@adatechnology/meta-whatsapp-contracts';
import type { SessionRepository } from '@adatechnology/meta-whatsapp-module';

import { RequestHandoffUseCase } from '@/modules/conversation/requestHandoff.use-case';
import type { NotifyHandoffParams } from '@/modules/conversation/types/conversation.types';
import { CONVERSATION_CHANNEL, HANDOFF_REASON } from '@/shared/constants/domain.constant';
import { logger } from '@/shared/logger';

const COMPANY_ID = 'company-1';
const WHATSAPP_NUMBER = '5511999990000';

function buildHarness(
  options: { readonly channelKind?: string; readonly notifyError?: Error; readonly isNotifyPending?: boolean } = {},
) {
  const calls: string[] = [];
  const notifications: NotifyHandoffParams[] = [];
  const patches: Record<string, unknown>[] = [];

  const sessions = {
    requestHuman: async () => void calls.push('requestHuman'),
    setMode: async () => void calls.push('setMode'),
    setFlowPosition: async () => void calls.push('setFlowPosition'),
    patchContext: async (_companyId: string, _whatsappNumber: string, patch: Record<string, unknown>) => {
      calls.push('patchContext');
      patches.push(patch);
    },
  } as unknown as SessionRepository;

  const channel = {
    ...(options.channelKind ? { channelKind: options.channelKind } : {}),
    sendText: async () => void calls.push('sendText'),
  } as unknown as ChannelAdapterInterface;

  const useCase = new RequestHandoffUseCase({
    sessions,
    companyId: COMPANY_ID,
    notifyHandoff: async (params) => {
      calls.push('notifyHandoff');
      notifications.push(params);
      if (options.isNotifyPending) return new Promise<void>(() => undefined);
      if (options.notifyError) throw options.notifyError;
    },
  });

  return { useCase, channel, calls, notifications, patches };
}

describe('RequestHandoffUseCase / notifyHandoff', () => {
  test('avisa com numero, canal whatsapp e motivo', async () => {
    const { useCase, channel, notifications } = buildHarness();

    await useCase.execute({ whatsappNumber: WHATSAPP_NUMBER, channel, reason: HANDOFF_REASON.OUT_OF_FLOW });

    expect(notifications).toEqual([
      { whatsappNumber: WHATSAPP_NUMBER, channel: CONVERSATION_CHANNEL.WHATSAPP, reason: HANDOFF_REASON.OUT_OF_FLOW },
    ]);
  });

  test('resolve o canal widget pelo adapter', async () => {
    const { useCase, channel, notifications } = buildHarness({ channelKind: CONVERSATION_CHANNEL.WIDGET });

    await useCase.execute({ whatsappNumber: 'visitor-1', channel, reason: HANDOFF_REASON.CONTACT_REQUESTED });

    expect(notifications[0]?.channel).toBe(CONVERSATION_CHANNEL.WIDGET);
    expect(notifications[0]?.reason).toBe(HANDOFF_REASON.CONTACT_REQUESTED);
  });

  test('avisa depois de responder ao cliente', async () => {
    const { useCase, channel, calls } = buildHarness();

    await useCase.execute({ whatsappNumber: WHATSAPP_NUMBER, channel, reason: HANDOFF_REASON.FLOW_ACTION });

    expect(calls.indexOf('sendText')).toBeGreaterThan(calls.indexOf('setMode'));
    expect(calls.indexOf('notifyHandoff')).toBeGreaterThan(calls.indexOf('sendText'));
  });

  test('aviso que falha nao desfaz o handoff: modo trocado e cliente ja respondido', async () => {
    const { useCase, channel, calls } = buildHarness({ notifyError: new Error('falha do aviso') });

    await useCase.execute({ whatsappNumber: WHATSAPP_NUMBER, channel, reason: HANDOFF_REASON.FLOW_ACTION });

    expect(calls).toEqual(['requestHuman', 'setMode', 'setFlowPosition', 'patchContext', 'sendText', 'notifyHandoff']);
  });

  test('execute resolve mesmo com aviso que nunca resolve (Redis pendurado nao trava o webhook)', async () => {
    const { useCase, channel, notifications } = buildHarness({ isNotifyPending: true });

    await useCase.execute({ whatsappNumber: WHATSAPP_NUMBER, channel, reason: HANDOFF_REASON.FLOW_ACTION });

    expect(notifications).toHaveLength(1);
  });

  test('aviso que rejeita vira warn so com o nome do erro, sem telefone', async () => {
    const warnSpy = spyOn(logger, 'warn').mockImplementation(() => undefined);
    const { useCase, channel } = buildHarness({ notifyError: new TypeError(`falha ${WHATSAPP_NUMBER}`) });

    await useCase.execute({ whatsappNumber: WHATSAPP_NUMBER, channel, reason: HANDOFF_REASON.FLOW_ACTION });
    await new Promise((resolve) => setTimeout(resolve, 0));

    const entries = warnSpy.mock.calls.map(([entry]) => entry);
    warnSpy.mockRestore();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.meta).toEqual({ errorName: 'TypeError' });
    expect(JSON.stringify(entries)).not.toContain(WHATSAPP_NUMBER);
  });

  test('log do handoff nao grava o telefone completo, so o mascarado', async () => {
    const infoSpy = spyOn(logger, 'info').mockImplementation(() => undefined);
    const { useCase, channel } = buildHarness();

    await useCase.execute({ whatsappNumber: WHATSAPP_NUMBER, channel, reason: HANDOFF_REASON.FLOW_ACTION });

    const handoffEntries = infoSpy.mock.calls.map(([entry]) => entry).filter((entry) => entry.message === 'conversation handed off');
    infoSpy.mockRestore();
    expect(handoffEntries).toHaveLength(1);
    expect(handoffEntries[0]?.meta).toEqual({ whatsappNumberMasked: '****0000', reason: HANDOFF_REASON.FLOW_ACTION });
    expect(JSON.stringify(handoffEntries)).not.toContain(WHATSAPP_NUMBER);
  });

  test('log do handoff sai mesmo quando o aviso falha', async () => {
    const infoSpy = spyOn(logger, 'info').mockImplementation(() => undefined);
    const { useCase, channel, calls } = buildHarness({ notifyError: new Error('falha do aviso') });

    await useCase.execute({ whatsappNumber: WHATSAPP_NUMBER, channel, reason: HANDOFF_REASON.FLOW_ACTION });

    const handoffEntries = infoSpy.mock.calls.filter(([entry]) => entry.message === 'conversation handed off');
    infoSpy.mockRestore();
    expect(handoffEntries).toHaveLength(1);
    expect(calls.at(-1)).toBe('notifyHandoff');
  });

  test('grava o contexto em andamento do fluxo antes de avisar (ultima resposta do cliente ainda nao esta na sessao)', async () => {
    const { useCase, channel, calls, patches } = buildHarness();

    await useCase.execute({
      whatsappNumber: WHATSAPP_NUMBER,
      channel,
      reason: HANDOFF_REASON.FLOW_ACTION,
      context: { leadEmail: 'cliente@exemplo.test' },
    });

    expect(patches).toEqual([{ leadEmail: 'cliente@exemplo.test', _handoffReason: HANDOFF_REASON.FLOW_ACTION }]);
    expect(calls.indexOf('patchContext')).toBeLessThan(calls.indexOf('notifyHandoff'));
  });
});
