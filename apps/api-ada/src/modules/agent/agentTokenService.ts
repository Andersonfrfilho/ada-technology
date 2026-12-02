/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import {
  createTokenSigner,
  createTokenVerifier,
  type TokenSigner,
  type TokenVerificationKey,
  type TokenVerifier,
} from '@adatechnology/cryptography';
import { tokenAlgorithmOfKey } from '@adatechnology/user-module';
import { decodeProtectedHeader, jwtVerify, SignJWT } from 'jose';
import { createPublicKey } from 'node:crypto';

import type { ResolvedTokenKeys } from '@/modules/agent/tokenKeys';
import type { AuthenticatedAgent } from '@/modules/agent/types/agent.types';
import { AGENT_ROLE, type AgentRole } from '@/shared/constants/domain.constant';

const LEGACY_ALGORITHM = 'HS256';

export type AgentTokenService = {
  readonly sign: (agent: AuthenticatedAgent) => Promise<string>;
  /**
   * Devolve `undefined` para qualquer token que nao sirva — expirado, adulterado, emitido para outra
   * plateia. O motivo nao volta ao cliente de proposito: dizer "expirado" e "assinatura invalida"
   * separadamente ensina o atacante o que ajustar na proxima tentativa.
   */
  readonly verify: (token: string) => Promise<AuthenticatedAgent | undefined>;
};

export type CreateAgentTokenServiceParams = {
  readonly keys: ResolvedTokenKeys;
  readonly issuer: string;
  readonly audience: string;
  readonly expiresInSeconds: number;
};

function toAgentRole(value: unknown): AgentRole | undefined {
  const roles: readonly string[] = Object.values(AGENT_ROLE);

  return typeof value === 'string' && roles.includes(value) ? (value as AgentRole) : undefined;
}

function toAgent(subject: unknown, role: unknown): AuthenticatedAgent | undefined {
  const agentRole = toAgentRole(role);
  if (typeof subject !== 'string' || subject === '' || !agentRole) return undefined;

  return { agentId: subject, role: agentRole };
}

function verificationKeyMap(keys: ResolvedTokenKeys): Record<string, TokenVerificationKey> {
  const map: Record<string, TokenVerificationKey> = {};
  for (const key of keys.verificationKeys) {
    const publicKey = createPublicKey({ key: Buffer.from(key.publicKey, 'base64'), format: 'der', type: 'spki' });
    map[key.keyId] = { algorithm: tokenAlgorithmOfKey(publicKey), publicKey: key.publicKey };
  }

  return map;
}

function headerAlgorithm(token: string): unknown {
  try {
    return decodeProtectedHeader(token).alg;
  } catch {
    return undefined;
  }
}

export function createAgentTokenService(params: CreateAgentTokenServiceParams): AgentTokenService {
  const { keys, issuer, audience, expiresInSeconds } = params;
  const secretKey = keys.legacySecret ? new TextEncoder().encode(keys.legacySecret) : undefined;
  const signer: TokenSigner | undefined =
    keys.signingKey && keys.signingAlgorithm
      ? createTokenSigner({ algorithm: keys.signingAlgorithm, ...keys.signingKey, issuer, audience })
      : undefined;
  const verificationKeys = verificationKeyMap(keys);
  const algorithms = [...new Set(Object.values(verificationKeys).map((key) => key.algorithm))];
  const verifier: TokenVerifier | undefined =
    algorithms.length > 0 ? createTokenVerifier({ algorithms, keys: verificationKeys, issuer, audience }) : undefined;

  async function signLegacy(agent: AuthenticatedAgent): Promise<string> {
    if (!secretKey) throw new Error('agent token service has neither a signing key nor a secret');

    return new SignJWT({ role: agent.role })
      .setProtectedHeader({ alg: LEGACY_ALGORITHM })
      .setSubject(agent.agentId)
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(`${expiresInSeconds}s`)
      .sign(secretKey);
  }

  async function verifyLegacy(token: string, key: Uint8Array): Promise<AuthenticatedAgent | undefined> {
    try {
      const { payload } = await jwtVerify(token, key, { algorithms: [LEGACY_ALGORITHM], issuer, audience });

      return toAgent(payload.sub, payload.role);
    } catch {
      return undefined;
    }
  }

  return {
    async sign(agent) {
      if (!signer) return signLegacy(agent);
      const signed = await signer.sign({ subject: agent.agentId, expiresInSeconds, claims: { role: agent.role } });

      return signed.token;
    },
    async verify(token) {
      const algorithm = headerAlgorithm(token);
      if (algorithm === LEGACY_ALGORITHM) return secretKey ? verifyLegacy(token, secretKey) : undefined;
      if (typeof algorithm !== 'string' || !verifier || !algorithms.some((known) => known === algorithm)) {
        return undefined;
      }
      const result = await verifier.verify(token);

      return result.status === 'authenticated' ? toAgent(result.token.subject, result.token.claims.role) : undefined;
    },
  };
}
