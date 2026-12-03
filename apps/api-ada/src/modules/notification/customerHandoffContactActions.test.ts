/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */


import { describe, expect, it } from 'bun:test';

import { renderContactActions, toWhatsappDigits } from '@/modules/notification/customerHandoffContactActions';
import { CONVERSATION_CHANNEL } from '@/shared/constants/domain.constant';

const BASE = { phone: undefined, email: undefined, customerName: 'Ana Souza', channel: CONVERSATION_CHANNEL.WIDGET } as const;

describe('renderContactActions', () => {
  it('telefone vira link do wa.me com DDI 55 e a mensagem pronta', () => {
    const html = renderContactActions({ ...BASE, phone: '(11) 90000-0000' });
    expect(html).toContain('https://wa.me/5511900000000?text=');
    expect(html).toContain('Chamar no WhatsApp');
    expect(html).toContain(encodeURIComponent('Olá, Ana! Aqui é da Ada Technology.'));
    expect(html).toContain(encodeURIComponent('pelo nosso site'));
    expect(html).not.toContain('mailto:');
  });

  it('e-mail vira mailto com assunto e corpo', () => {
    const html = renderContactActions({ ...BASE, email: 'ana@exemplo.com', channel: CONVERSATION_CHANNEL.WHATSAPP });
    expect(html).toContain('mailto:ana@exemplo.com?subject=');
    expect(html).toContain('Responder por e-mail');
    expect(html).toContain(encodeURIComponent('pelo WhatsApp'));
    expect(html).not.toContain('wa.me');
  });

  it('com os dois contatos mostra os dois botoes', () => {
    const html = renderContactActions({ ...BASE, phone: '+5511988887777', email: 'ana@exemplo.com' });
    expect(html).toContain('https://wa.me/5511988887777');
    expect(html).toContain('mailto:ana@exemplo.com');
  });

  it('sem contato utilizavel nao gera botao', () => {
    expect(renderContactActions(BASE)).toBe('');
    expect(renderContactActions({ ...BASE, phone: '1234', email: 'nao-e-email' })).toBe('');
  });

  it('e-mail com caractere que quebraria o link nao vira botao', () => {
    expect(renderContactActions({ ...BASE, email: 'a@b.com?cc=x@y.com' })).not.toContain('mailto:');
    expect(renderContactActions({ ...BASE, email: '"><script>@x.com' })).toBe('');
  });

  it('sem nome a saudacao fica generica', () => {
    const html = renderContactActions({ ...BASE, customerName: undefined, phone: '11900000000' });
    expect(html).toContain(encodeURIComponent('Olá! Aqui é da Ada Technology.'));
  });
});

describe('toWhatsappDigits', () => {
  it('aceita DDD + numero e numero com DDI', () => {
    expect(toWhatsappDigits('11 3333-4444')).toBe('551133334444');
    expect(toWhatsappDigits('55 11 98888-7777')).toBe('5511988887777');
  });

  it('recusa numero curto ou longo demais', () => {
    expect(toWhatsappDigits('99999')).toBeUndefined();
    expect(toWhatsappDigits('12345678901234')).toBeUndefined();
  });
});
