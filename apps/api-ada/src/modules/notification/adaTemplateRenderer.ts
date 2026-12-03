/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { validateEmailHtml } from '@ada/email-layout';
import { escapeTemplateHtml } from '@adatechnology/notification-contracts';
import type { RenderTemplateParams, RenderedTemplate, TemplateRendererPort } from '@adatechnology/notification-contracts';
import { renderDefaultTemplate } from '@adatechnology/notification-module';

import {
  EMAIL_HTML_ALLOWED_URL_PATTERN,
  EMAIL_HTML_DANGEROUS_URL_SCHEMES,
  EMAIL_HTML_FORBIDDEN_PATTERNS,
  EMAIL_HTML_OPENING_TAG_PATTERN,
  EMAIL_HTML_URL_ATTRIBUTE_PATTERN,
  EMAIL_HTML_VARIABLE_SUFFIX,
  EMAIL_TEMPLATE_PLACEHOLDER_PATTERN,
  HTML_NAMED_ENTITIES,
  HTML_TAG_PATTERN,
  MAX_UNICODE_CODE_POINT,
} from '@/modules/notification/notification.constant';
import { NotificationEmailTemplateInvalidError } from '@/modules/notification/notificationEmailTemplate.error';

function stringifyValue(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}

function interpolateEscaped(template: string, payload: RenderTemplateParams['payload']): string {
  return template.replace(EMAIL_TEMPLATE_PLACEHOLDER_PATTERN, (_match, key: string) => {
    const value = stringifyValue(payload[key]);
    return key.endsWith(EMAIL_HTML_VARIABLE_SUFFIX) ? value : escapeTemplateHtml(value);
  });
}

function interpolatePlain(template: string, payload: RenderTemplateParams['payload']): string {
  return template
    .replace(EMAIL_TEMPLATE_PLACEHOLDER_PATTERN, (_match, key: string) => stringifyValue(payload[key]))
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .trim();
}

function decodeCodePoint(match: string, codePoint: number): string {
  return codePoint <= MAX_UNICODE_CODE_POINT ? String.fromCodePoint(codePoint) : match;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);?/g, (match, code: string) => decodeCodePoint(match, Number(code)))
    .replace(/&#x([0-9a-f]+);?/gi, (match, code: string) => decodeCodePoint(match, parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (match, name: string) => HTML_NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

export function convertHtmlToPlainText(html: string): string {
  const text = html
    .replace(/<(head|style)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<a\b[^>]*\bhref\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a\s*>/gi, (_match, url: string, label: string) => {
      const visibleLabel = label.replace(/<[^>]*>/g, '').trim();
      return visibleLabel === '' || visibleLabel === url ? url : `${visibleLabel} (${url})`;
    })
    .replace(/<\/(p|h[1-6]|table)\s*>/gi, '\n\n')
    .replace(/<br\s*\/?>|<\/(tr|div|li)\s*>/gi, '\n')
    .replace(/<\/t[dh]\s*>/gi, ' ')
    .replace(/<[^>]*>/g, '');
  return decodeEntities(text)
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function findUnsafeUrlReasons(html: string): string[] {
  const reasons = new Set<string>();
  for (const [tag] of html.matchAll(EMAIL_HTML_OPENING_TAG_PATTERN)) {
    for (const match of tag.matchAll(EMAIL_HTML_URL_ATTRIBUTE_PATTERN)) {
      const rawValue = match[1] ?? match[2] ?? match[3] ?? '';
      // eslint-disable-next-line no-control-regex
      const url = decodeEntities(rawValue).replace(/[\u0000-\u0020\u007f-\u009f]/g, '').toLowerCase();
      if (EMAIL_HTML_ALLOWED_URL_PATTERN.test(url)) continue;
      reasons.add(EMAIL_HTML_DANGEROUS_URL_SCHEMES.find((scheme) => url.startsWith(scheme)) ?? 'url nao permitida');
    }
  }
  return [...reasons];
}

function assertSafeEmailHtml(html: string): void {
  const reasons = [
    ...EMAIL_HTML_FORBIDDEN_PATTERNS.filter(({ pattern }) => pattern.test(html)).map(({ label }) => label),
    ...findUnsafeUrlReasons(html),
  ];
  const layoutErrors = validateEmailHtml(html)
    .problems.filter((problem) => problem.severity === 'error')
    .map((problem) => problem.code);
  const allReasons = [...new Set([...reasons, ...layoutErrors])];
  if (allReasons.length > 0) throw new NotificationEmailTemplateInvalidError(allReasons);
}

function renderHtmlEmail(params: RenderTemplateParams): RenderedTemplate {
  const html = interpolateEscaped(params.body, params.payload);
  assertSafeEmailHtml(html);
  const body = convertHtmlToPlainText(html);
  const title = params.subject ? interpolatePlain(params.subject, params.payload) : (body.split('\n')[0] ?? '');
  return { title, body, html };
}

export function createAdaTemplateRenderer(): TemplateRendererPort {
  return {
    render(params) {
      const isHtmlEmail = params.channel === 'email' && HTML_TAG_PATTERN.test(params.body);
      return isHtmlEmail ? renderHtmlEmail(params) : renderDefaultTemplate(params);
    },
  };
}
