/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

const UNPROCESSABLE_ENTITY = 422;

/** Modelo de e-mail reprovado na validacao: o envio e recusado em vez de sair com HTML inseguro ou quebrado. */
export class NotificationEmailTemplateInvalidError extends DomainError {
  constructor(reasons: readonly string[]) {
    super({
      code: ERROR_CODES.notification.EMAIL_TEMPLATE_INVALID,
      message: `Modelo de e-mail invalido: ${reasons.join('; ')}`,
      statusCode: UNPROCESSABLE_ENTITY,
    });
  }
}
