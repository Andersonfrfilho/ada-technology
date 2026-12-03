/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { describe, expect, it } from 'bun:test';

import { renderDefaultTemplate } from '@adatechnology/notification-module';

import { NotificationEmailTemplateInvalidError } from '@/modules/notification/notificationEmailTemplate.error';
import { createAdaTemplateRenderer } from '@/modules/notification/adaTemplateRenderer';

const renderer = createAdaTemplateRenderer();

type RenderInput = {
  body: string;
  subject?: string;
  channel?: 'email' | 'push';
  payload?: Record<string, unknown>;
};

async function render({ body, subject, channel = 'email', payload = {} }: RenderInput) {
  return renderer.render({ body, ...(subject === undefined ? {} : { subject }), channel, payload, locale: 'pt-BR' });
}

const page = (inner: string) =>
  `<html><head><title>t</title><style>p{color:red}</style></head><body><table><tr><td>${inner}</td></tr></table></body></html>`;

describe('adaTemplateRenderer', () => {
  it('escapa o valor, nunca o texto do modelo', async () => {
    const result = await render({ body: page('<p>Ola {{name}}</p>'), payload: { name: '<b>Maria</b>' } });
    expect(result.html).toContain('<p>Ola &lt;b&gt;Maria&lt;/b&gt;</p>');
    expect(result.html).not.toContain('<b>Maria');
  });

  it('variavel terminada em Html entra crua', async () => {
    const result = await render({ body: page('{{itemsHtml}}|{{other}}'), payload: { itemsHtml: '<b>x</b>', other: '<i>' } });
    expect(result.html).toContain('<b>x</b>|&lt;i&gt;');
  });

  it('variavel ausente vira vazio', async () => {
    const result = await render({ body: page('a{{missing}}b') });
    expect(result.html).toContain('>ab<');
  });

  it.each([
    ['script', '<script>alert(1)</script>'],
    ['onclick', '<a href="https://a.com" onclick="x()">a</a>'],
    ['onclick sem aspas', '<a href="https://a.com" onmouseover=x()>a</a>'],
    ['javascript:', '<a href="javascript:alert(1)">a</a>'],
    ['iframe', '<iframe src="https://a.com"></iframe>'],
    ['form', '<form action="https://a.com"></form>'],
    ['on* colado sem espaco', '<a href="https://x.com"onclick="x">a</a>'],
    ['svg com on* depois da barra', '<svg/onload=alert(1)>'],
    ['href data:', '<a href="data:text/html;base64,PHNjcmlwdD4=">a</a>'],
    ['object', '<object data=x></object>'],
    ['embed', '<embed src="https://a.com">'],
    ['meta refresh', '<meta http-equiv="refresh" content="0;url=https://a.com">'],
    ['base', '<base href="https://a.com">'],
    ['javascript: com tab em entidade hex', '<a href="java&#x09;script:alert(1)">a</a>'],
    ['javascript: com entidade decimal', '<a href="&#106;avascript:alert(1)">a</a>'],
    ['javascript: com espaco e maiuscula', '<a href=" JaVa\tScript:alert(1)">a</a>'],
    ['vbscript:', '<a href="vbscript:msgbox(1)">a</a>'],
    ['src data:', '<img src="data:image/png;base64,AAAA">'],
    ['href relativo', '<a href="/x">a</a>'],
  ])('recusa modelo com %s', async (_label, inner) => {
    await expect(render({ body: page(inner) })).rejects.toBeInstanceOf(NotificationEmailTemplateInvalidError);
  });

  it.each([
    ['https', '<a href="https://x.com/a?b=1&amp;c=2">a</a>'],
    ['http', '<a href="http://x.com">a</a>'],
    ['mailto', '<a href="mailto:a@b.com">a</a>'],
    ['tel', '<a href="tel:+5511999990000">a</a>'],
    ['cid', '<img src="cid:logo" alt="x">'],
    ['ancora', '<a href="#topo">a</a>'],
    ['meta charset', '<meta charset="utf-8"><p>x</p>'],
  ])('aceita %s', async (_label, inner) => {
    const result = await render({ body: page(inner) });
    expect(result.html).toContain(inner);
  });

  it('texto "javascript:" escrito pelo cliente (escapado, fora de tag) nao bloqueia', async () => {
    const result = await render({ body: page('<p>{{note}}</p>'), payload: { note: 'javascript: alert(1) <a href="javascript:x">' } });
    expect(result.html).toContain('javascript: alert(1) &lt;a href=');
  });

  it('entidade numerica fora do intervalo Unicode nao lanca RangeError e fica como esta', async () => {
    const result = await render({ body: page('<p>a &#99999999; b &#xFFFFFFFF; c</p>') });
    expect(result.body).toContain('a &#99999999; b &#xFFFFFFFF; c');
  });

  it('recusa HTML que o validador do layout reprova (tabela desbalanceada)', async () => {
    await expect(render({ body: '<html><body><table><tr><td>x</td></tr></body></html>' })).rejects.toBeInstanceOf(
      NotificationEmailTemplateInvalidError,
    );
  });

  it('recusa quando um valor injeta tag proibida por variavel Html', async () => {
    await expect(
      render({ body: page('{{blockHtml}}'), payload: { blockHtml: '<script>x</script>' } }),
    ).rejects.toBeInstanceOf(NotificationEmailTemplateInvalidError);
  });

  it('valor com texto onclick= nao reprova (esta escapado e fora de tag)', async () => {
    const result = await render({ body: page('<p>{{note}}</p>'), payload: { note: 'use onclick=foo' } });
    expect(result.html).toContain('use onclick=foo');
  });

  it('text/plain sem tags, sem style/head, com link como "texto (url)" e paragrafos', async () => {
    const result = await render({
      body: page('<p>Ola   &amp; bem-vinda</p><p>Veja <a href="https://ada.com/x">a conversa</a></p>line1<br>line2'),
      payload: {},
    });
    expect(result.body).not.toMatch(/[<>]/);
    expect(result.body).not.toContain('color:red');
    expect(result.body).toContain('Ola & bem-vinda');
    expect(result.body).toContain('Veja a conversa (https://ada.com/x)');
    expect(result.body).toContain('line1\nline2');
    expect(result.body).toContain('bem-vinda\n\nVeja');
  });

  it('assunto interpolado como texto puro e sem quebra de linha', async () => {
    const result = await render({
      body: page('x'),
      subject: 'Contato de {{name}}',
      payload: { name: 'Maria\r\nBcc: x@y.com <b>' },
    });
    expect(result.title).toBe('Contato de Maria Bcc: x@y.com <b>');
    expect(result.title).not.toMatch(/[\r\n]/);
  });

  it('corpo sem tag fica identico ao renderer padrao', async () => {
    const input = { body: 'Ola {{name}} a < b\nlinha', subject: 'Oi {{name}}', channel: 'email' as const, payload: { name: 'A&B' } };
    expect(await render(input)).toEqual(renderDefaultTemplate({ ...input, locale: 'pt-BR' }));
  });

  it('canal diferente de email fica identico ao renderer padrao', async () => {
    const input = { body: page('{{name}}'), channel: 'push' as const, payload: { name: 'x' } };
    expect(await render(input)).toEqual(renderDefaultTemplate({ ...input, locale: 'pt-BR' }));
  });
});
