/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { describe, expect, test } from 'bun:test';

import { NOTIFICATION_CATEGORIES } from '@/modules/notification/notification.constant';

describe('NOTIFICATION_CATEGORIES', () => {
  test('pedido de atendimento aparece na aba Roteamento', () => {
    expect(NOTIFICATION_CATEGORIES).toContainEqual({
      id: 'conversation.customer_handoff',
      label: 'Pedido de atendimento',
    });
  });
});
