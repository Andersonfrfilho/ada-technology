/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { describe, expect, it } from 'bun:test';

import { validateEmailHtml } from '@ada/email-layout';
import type { NotificationModule } from '@adatechnology/notification-module';

import { createAdaTemplateRenderer } from '@/modules/notification/adaTemplateRenderer';
import {
  CUSTOMER_HANDOFF_TEMPLATE,
  CUSTOMER_HANDOFF_VARIABLES,
} from '@/modules/notification/customerHandoffTemplate.constant';
import { SeedNotificationTemplatesUseCase } from '@/modules/notification/seedNotificationTemplates.use-case';

const examplePayload = Object.fromEntries(CUSTOMER_HANDOFF_VARIABLES.map((variable) => [variable.name, variable.example]));

function renderExample() {
  return createAdaTemplateRenderer().render({
    body: CUSTOMER_HANDOFF_TEMPLATE.body,
    subject: CUSTOMER_HANDOFF_TEMPLATE.subject,
    channel: 'email',
    payload: examplePayload,
    locale: 'pt-BR',
  });
}

describe('customerHandoffTemplate', () => {
  it('renderiza com as variaveis de exemplo e traz os textos-chave', async () => {
    const result = await renderExample();

    expect(result.title).toBe('Cliente pediu atendimento — Maria Exemplo');
    expect(result.html).toContain('Cliente pediu atendimento');
    expect(result.html).toContain('Dados do cliente');
    expect(result.html).toContain('O que o cliente escreveu');
    expect(result.html).toContain('Abrir conversa');
    expect(result.html).toContain('Maria Exemplo');
    expect(result.html).toContain('WhatsApp');
    expect(result.html).toContain('&copy; 2026 Ada Technology. Todos os direitos reservados.');
    expect(result.html).not.toContain('{{');
    expect(result.body).not.toMatch(/<[a-z]/i);
  });

  it('a parte text/plain nao carrega entidade HTML crua', async () => {
    const result = await renderExample();

    expect(result.body).not.toMatch(/&[a-z]+;/i);
    expect(result.body).toContain('© 2026 Ada Technology');
  });

  it('passa no validateEmailHtml sem erro nem aviso, no modelo cru e renderizado', async () => {
    const result = await renderExample();

    for (const html of [CUSTOMER_HANDOFF_TEMPLATE.body, result.html ?? '']) {
      const validation = validateEmailHtml(html);
      expect(validation.problems.filter((problem) => problem.severity === 'error')).toEqual([]);
      expect(validation.isValid).toBe(true);
    }
  });

  it('sem botao nem logo o e-mail continua valido', async () => {
    const result = await createAdaTemplateRenderer().render({
      body: CUSTOMER_HANDOFF_TEMPLATE.body,
      channel: 'email',
      payload: { ...examplePayload, conversationButtonHtml: '' },
      locale: 'pt-BR',
    });
    expect(result.html).not.toContain('Abrir conversa');
    expect(validateEmailHtml(result.html ?? '').isValid).toBe(true);
  });

  it('semear duas vezes nao duplica', async () => {
    const stored: { key: string; channel: string; locale: string }[] = [];
    const notification = {
      useCases: {
        listTemplates: { execute: async () => [...stored] },
        seedDefaultTemplates: {
          execute: async ({ templates }: { templates: typeof stored }) => {
            stored.push(...templates.map(({ key, channel, locale }) => ({ key, channel, locale })));
          },
        },
      },
    } as unknown as NotificationModule;
    const seed = new SeedNotificationTemplatesUseCase(notification, 'company-1');

    const first = await seed.execute();
    const second = await seed.execute();

    expect(first).toBe(3);
    expect(second).toBe(0);
    expect(stored.filter((template) => template.key === CUSTOMER_HANDOFF_TEMPLATE.key)).toHaveLength(1);
  });
});
