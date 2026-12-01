/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { environment } from '@/infra/config/environment';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
} from '@/modules/agent/agent.constant';
import { createAgentTokenService } from '@/modules/agent/agentTokenService';
import { resolveTokenKeys } from '@/modules/agent/tokenKeys';
import type { AuthenticatedAgent } from '@/modules/agent/types/agent.types';

const SECONDS_PER_MINUTE = 60;

export const ACCESS_TOKEN_TTL_SECONDS =
  environment.PANEL_ACCESS_TOKEN_TTL_MINUTES * SECONDS_PER_MINUTE;

/** As mesmas chaves vao para o `user-module` (ver `infra/container.ts`). */
export const accessTokenKeys = resolveTokenKeys(environment, environment.PANEL_JWT_SECRET);

const agentTokens = createAgentTokenService({
  keys: accessTokenKeys,
  issuer: ACCESS_TOKEN_ISSUER,
  audience: ACCESS_TOKEN_AUDIENCE,
  expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
});

export function signAccessToken(agent: AuthenticatedAgent): Promise<string> {
  return agentTokens.sign(agent);
}

/** `undefined` para qualquer token que nao sirva; o motivo nao volta ao cliente. */
export function verifyAccessToken(token: string): Promise<AuthenticatedAgent | undefined> {
  return agentTokens.verify(token);
}
