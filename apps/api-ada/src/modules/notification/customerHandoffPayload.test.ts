/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { describe, expect, it } from 'bun:test';

import { validateEmailHtml } from '@ada/email-layout';
import type { MessageRow } from '@adatechnology/meta-whatsapp-module';

import { createAdaTemplateRenderer } from '@/modules/notification/adaTemplateRenderer';
import { CUSTOMER_HANDOFF_TEMPLATE } from '@/modules/notification/customerHandoffTemplate.constant';
import { buildCustomerHandoffPayload } from '@/modules/notification/customerHandoffPayload';
import type { BuildCustomerHandoffPayloadParams } from '@/modules/notification/types/customerHandoff.types';
import {
  CONVERSATION_CHANNEL,
  HANDOFF_REASON,
  type HandoffReason,
  LEAD_CONTEXT_KEY,
  MESSAGE_DIRECTION,
  MESSAGE_SENDER,
} from '@/shared/constants/domain.constant';
import { LEAD_SIGNALS_CONTEXT_KEY } from '@/modules/conversation/leadSignals.constant';

const SESSION_ID = '33333333-3333-4333-8333-333333333333';

function message(overrides: Partial<MessageRow> & { minute?: number }): MessageRow {
  const { minute = 0, ...rest } = overrides;
  return {
    id: `m-${minute}-${rest.content ?? ''}`,
    direction: MESSAGE_DIRECTION.INBOUND,
    sender: MESSAGE_SENDER.CUSTOMER,
    type: 'text',
    content: 'Oi',
    createdAt: new Date(Date.UTC(2026, 11, 2, 17, minute)),
    ...rest,
  } as unknown as MessageRow;
}

function build(overrides: Partial<BuildCustomerHandoffPayloadParams> = {}) {
  return buildCustomerHandoffPayload({
    sessionContext: {},
    messages: [],
    channel: CONVERSATION_CHANNEL.WHATSAPP,
    reason: HANDOFF_REASON.CONTACT_REQUESTED,
    requestedAt: new Date('2026-12-02T17:30:00.000Z'),
    sessionId: SESSION_ID,
    whatsappNumber: '5511988887777',
    panelPublicUrl: 'https://painel.exemplo.com.br/',
    logoUrl: 'https://exemplo.com.br/logo.png',
    ...overrides,
  });
}

describe('buildCustomerHandoffPayload', () => {
  it('usa o nome do contexto e a reserva quando falta', () => {
    expect(build({ sessionContext: { [LEAD_CONTEXT_KEY.NAME]: 'Maria Exemplo' } }).customerName).toBe('Maria Exemplo');
    expect(build().customerName).toBe('Cliente sem nome');
  });

  it('interesse mostra o titulo da opcao do fluxo; id sem titulo fica como esta', () => {
    const interestTitles = new Map([['pessoa', '🙋 Falar com o time']]);
    const titled = build({ sessionContext: { [LEAD_CONTEXT_KEY.INTEREST]: 'pessoa' }, interestTitles });
    expect(titled.customerDetailsHtml).toContain('🙋 Falar com o time');
    expect(titled.customerDetailsHtml).not.toContain('>pessoa<');

    const untitled = build({ sessionContext: { [LEAD_CONTEXT_KEY.INTEREST]: 'outro' }, interestTitles });
    expect(untitled.customerDetailsHtml).toContain('>outro<');
  });

  it('nome com mais de 80 caracteres e cortado em 80 com reticencias', () => {
    const long = build({ sessionContext: { [LEAD_CONTEXT_KEY.NAME]: 'a'.repeat(200) } });
    expect(long.customerName).toBe(`${'a'.repeat(79)}…`);
    expect(long.customerName).toHaveLength(80);
    expect(build({ sessionContext: { [LEAD_CONTEXT_KEY.NAME]: 'a'.repeat(80) } }).customerName).toBe('a'.repeat(80));
  });

  it('mensagem com mais de 1000 caracteres e cortada em 1000 com reticencias', () => {
    const { customerMessagesHtml } = build({ messages: [message({ content: 'b'.repeat(5000) })] });
    expect(customerMessagesHtml).toContain(`${'b'.repeat(999)}…`);
    expect(customerMessagesHtml).not.toContain('b'.repeat(1000));
  });

  it('campo ausente ou vazio nao gera linha', () => {
    const { customerDetailsHtml } = build({
      channel: CONVERSATION_CHANNEL.WIDGET,
      sessionContext: { [LEAD_CONTEXT_KEY.NAME]: 'Maria', [LEAD_CONTEXT_KEY.EMAIL]: '  ' },
    });
    expect(customerDetailsHtml).toContain('Nome');
    expect(customerDetailsHtml).not.toContain('E-mail');
    expect(customerDetailsHtml).not.toContain('Telefone');
    expect(customerDetailsHtml).not.toContain('Empresa');
  });

  it('mostra telefone e e-mail completos, interesse e sinais com rotulos pt-BR', () => {
    const { customerDetailsHtml } = build({
      sessionContext: {
        [LEAD_CONTEXT_KEY.NAME]: 'Maria',
        [LEAD_CONTEXT_KEY.PHONE]: '5511988887777',
        [LEAD_CONTEXT_KEY.EMAIL]: 'maria@exemplo.com.br',
        [LEAD_CONTEXT_KEY.INTEREST]: 'Agenda',
        [LEAD_SIGNALS_CONTEXT_KEY]: {
          company: 'Padaria Exemplo',
          role: 'Dona',
          segment: 'Alimentacao',
          companySize: 'pequena',
          pain: 'Perde pedidos',
          currentTools: ['Planilha', 'Caderno'],
          urgency: 'curto_prazo',
        },
      },
    });
    for (const text of [
      '5511988887777',
      'maria@exemplo.com.br',
      'Agenda',
      'Padaria Exemplo',
      'Dona',
      'Alimentacao',
      'Pequena',
      'Perde pedidos',
      'Planilha, Caderno',
      'Curto prazo',
      'Dor principal',
      'Ferramentas atuais',
      'Urgência',
      'Porte',
      'Ramo',
      'Cargo',
    ]) {
      expect(customerDetailsHtml).toContain(text);
    }
  });

  it('telefone vem de leadPhone ou, na falta, de leadContact', () => {
    expect(build({ sessionContext: { [LEAD_CONTEXT_KEY.CONTACT]: '5511900001111' } }).customerDetailsHtml).toContain(
      '5511900001111',
    );
    const both = build({
      sessionContext: { [LEAD_CONTEXT_KEY.PHONE]: '5511911112222', [LEAD_CONTEXT_KEY.CONTACT]: '5511900001111' },
    });
    expect(both.customerDetailsHtml).toContain('5511911112222');
    expect(both.customerDetailsHtml).not.toContain('5511900001111');
  });

  it('leadContact com @ entra como e-mail, e nao como telefone', () => {
    const payload = build({
      channel: CONVERSATION_CHANNEL.WIDGET,
      sessionContext: { [LEAD_CONTEXT_KEY.CONTACT]: 'ana@exemplo.com' },
    });
    expect(payload.customerDetailsHtml).toContain('E-mail');
    expect(payload.customerDetailsHtml).toContain('ana@exemplo.com');
    expect(payload.customerDetailsHtml).not.toContain('Telefone');
    expect(payload.customerDetailsHtml).not.toContain('Não informado');
  });

  it('no WhatsApp, e-mail em leadContact convive com o numero da conversa como telefone', () => {
    const payload = build({ sessionContext: { [LEAD_CONTEXT_KEY.CONTACT]: 'ana@exemplo.com' } });
    expect(payload.customerDetailsHtml).toContain('ana@exemplo.com');
    expect(payload.customerDetailsHtml).toContain('+5511988887777');
  });

  it('a descricao do projeto entra como "O que precisa", escapada e limitada', () => {
    const payload = build({
      sessionContext: { [LEAD_CONTEXT_KEY.NEED]: 'Quero um <b>bot</b> para agendar consultas' },
    });
    expect(payload.customerDetailsHtml).toContain('O que precisa');
    expect(payload.customerDetailsHtml).toContain('Quero um &lt;b&gt;bot&lt;/b&gt; para agendar consultas');

    const long = build({ sessionContext: { [LEAD_CONTEXT_KEY.NEED]: 'x'.repeat(1500) } }).customerDetailsHtml;
    expect(long).not.toContain('x'.repeat(1001));
  });

  it('o canal sai com o icone: logo do WhatsApp ou simbolo da Ada no chat do site', () => {
    const whatsapp = build({ channel: CONVERSATION_CHANNEL.WHATSAPP }).channelHtml;
    expect(whatsapp).toContain('email-whatsapp.png');
    expect(whatsapp).toContain('WhatsApp');

    const widget = build({ channel: CONVERSATION_CHANNEL.WIDGET }).channelHtml;
    expect(widget).toContain('email-icon.png');
    expect(widget).toContain('Chat do site');
  });

  it('widget sem telefone no contexto nao mostra o sessionId nem a chave da sessao como telefone', () => {
    const payload = build({
      channel: CONVERSATION_CHANNEL.WIDGET,
      whatsappNumber: '900000413',
      sessionContext: { [LEAD_CONTEXT_KEY.NAME]: 'Ana' },
    });
    expect(payload.customerDetailsHtml).not.toContain(SESSION_ID);
    expect(payload.customerDetailsHtml).not.toContain('900000413');
    expect(payload.customerDetailsHtml).not.toContain('Telefone');
  });

  it('sem telefone nem e-mail avisa que o retorno e pela conversa', () => {
    const payload = build({ channel: CONVERSATION_CHANNEL.WIDGET, sessionContext: { [LEAD_CONTEXT_KEY.NAME]: 'Ana' } });
    expect(payload.customerDetailsHtml).toContain('Contato');
    expect(payload.customerDetailsHtml).toContain('Não informado — responda pela conversa');
  });

  it('com e-mail informado nao mostra a linha de contato ausente', () => {
    const payload = build({ channel: CONVERSATION_CHANNEL.WIDGET, sessionContext: { [LEAD_CONTEXT_KEY.EMAIL]: 'ana@exemplo.com' } });
    expect(payload.customerDetailsHtml).not.toContain('Não informado');
  });

  it('no WhatsApp usa o numero da conversa como telefone quando o cliente nao informou outro', () => {
    const payload = build({ sessionContext: { [LEAD_CONTEXT_KEY.NAME]: 'Ana' } });
    expect(payload.customerDetailsHtml).toContain('Telefone');
    expect(payload.customerDetailsHtml).toContain('+5511988887777');
    expect(payload.customerDetailsHtml).not.toContain('Não informado');
  });

  it('no WhatsApp o telefone informado no fluxo tem prioridade sobre o numero da conversa', () => {
    const payload = build({ sessionContext: { [LEAD_CONTEXT_KEY.PHONE]: '(11) 97777-6666' } });
    expect(payload.customerDetailsHtml).toContain('(11) 97777-6666');
    expect(payload.customerDetailsHtml).not.toContain('5511988887777');
  });

  it('escapa HTML no nome, nos detalhes e nas mensagens', () => {
    const payload = build({
      sessionContext: { [LEAD_CONTEXT_KEY.NAME]: '<script>alert(1)</script>', [LEAD_CONTEXT_KEY.INTEREST]: '<b>x</b>' },
      messages: [message({ content: '<script>alert(2)</script>' })],
    });
    // customerName e texto puro: quem escapa e o renderer (`customerHandoffTemplate.test.ts`).
    const { customerName: _customerName, ...htmlVariables } = payload;
    const everything = Object.values(htmlVariables).join('');
    expect(everything).not.toContain('<script>');
    expect(payload.customerDetailsHtml).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(payload.customerMessagesHtml).toContain('&lt;script&gt;');
  });

  it('lista so mensagens inbound do cliente, em ordem cronologica, com horario e quebra de linha', () => {
    const payload = build({
      messages: [
        message({ minute: 5, content: 'segunda' }),
        message({ minute: 1, content: 'primeira\nlinha dois' }),
        message({ minute: 2, content: 'do robo', sender: MESSAGE_SENDER.BOT, direction: MESSAGE_DIRECTION.OUTBOUND }),
        message({ minute: 3, content: 'do agente', sender: MESSAGE_SENDER.AGENT }),
        message({ minute: 4, content: 'saida', direction: MESSAGE_DIRECTION.OUTBOUND }),
        message({ minute: 6, content: null }),
      ],
    });
    const html = payload.customerMessagesHtml;
    expect(html).not.toContain('do robo');
    expect(html).not.toContain('do agente');
    expect(html).not.toContain('saida');
    expect(html.indexOf('primeira')).toBeLessThan(html.indexOf('segunda'));
    expect(html).toContain('primeira<br>linha dois');
    expect(html).toContain('02/12/2026 14:01');
  });

  it('limita a 20 mensagens, ficando com as mais recentes', () => {
    const messages = Array.from({ length: 25 }, (_, index) => message({ minute: index, content: `msg-${index}-fim` }));
    const html = build({ messages }).customerMessagesHtml;
    expect(html.match(/msg-\d+-fim/g)).toHaveLength(20);
    expect(html).not.toContain('msg-4-fim');
    expect(html).toContain('msg-5-fim');
    expect(html).toContain('msg-24-fim');
  });

  it('sem mensagens do cliente diz que nao houve texto', () => {
    expect(build().customerMessagesHtml).toContain('O cliente não escreveu mensagens de texto.');
  });

  it('rotulos de canal, motivo e horario em pt-BR no fuso de Sao Paulo', () => {
    expect(build().channelLabel).toBe('WhatsApp');
    expect(build({ channel: CONVERSATION_CHANNEL.WIDGET }).channelLabel).toBe('Chat do site');
    expect(build().requestedAt).toBe('02/12/2026 às 14:30');
    const expected: Record<HandoffReason, string> = {
      contact_requested: 'pediu para falar com a equipe',
      flow_action: 'escolheu falar com a equipe no fluxo',
      out_of_flow: 'saiu do fluxo do robô',
      repeated_fallback: 'o robô não entendeu as respostas',
      unsupported_message: 'enviou áudio, foto ou documento',
    };
    for (const reason of Object.values(HANDOFF_REASON) as HandoffReason[]) {
      expect(build({ reason }).reasonLabel).toBe(expected[reason]);
    }
  });

  it('botao Abrir conversa com a URL do painel sem barra final e sessionId codificado', () => {
    const html = build({ sessionId: 'a b' }).conversationButtonHtml;
    expect(html).toContain('Abrir conversa');
    expect(html).toContain('href="https://painel.exemplo.com.br/conversas?conversa=a%20b"');
    expect(build({ panelPublicUrl: '' }).conversationButtonHtml).toBe('');
  });

  it('logo por URL ou marca tipografica', () => {
    expect(build().logoHtml).toContain('<img src="https://exemplo.com.br/logo.png"');
    expect(build().logoHtml).toContain('alt="Ada Technology"');
    const typographic = build({ logoUrl: '' }).logoHtml;
    expect(typographic).not.toContain('<img');
    expect(typographic).toContain('ADA');
  });

  it('o payload renderizado com o template real passa sem erro e valida', async () => {
    const payload = build({
      sessionContext: { [LEAD_CONTEXT_KEY.NAME]: 'Maria', [LEAD_CONTEXT_KEY.PHONE]: '5511988887777' },
      messages: [message({ content: 'Quero falar com alguem' })],
    });
    const result = await createAdaTemplateRenderer().render({
      body: CUSTOMER_HANDOFF_TEMPLATE.body,
      subject: CUSTOMER_HANDOFF_TEMPLATE.subject,
      channel: 'email',
      payload,
      locale: 'pt-BR',
    });
    expect(result.title).toBe('Cliente pediu atendimento — Maria');
    expect(result.html).toContain('Quero falar com alguem');
    expect(result.html).not.toContain('{{');
    expect(validateEmailHtml(result.html ?? '').isValid).toBe(true);
  });
});
