/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { describe, expect, it } from 'bun:test';
import { decodeProtectedHeader } from 'jose';
import { generateKeyPairSync } from 'node:crypto';

import { createAgentTokenService } from '@/modules/agent/agentTokenService';
import { resolveTokenKeys, TokenKeyConfigurationError, type TokenKeyEnvironment } from '@/modules/agent/tokenKeys';
import { AGENT_ROLE } from '@/shared/constants/domain.constant';

const SECRET = 'segredo-hs256-de-teste-com-32-bytes!!';
const AGENT = { agentId: '0f4d2a1e-8c6b-4f9a-9d1c-3b5e7a2c6d80', role: AGENT_ROLE.AGENT } as const;

function generatePair(type: string): { privateKey: string; publicKey: string } {
  const pair = generateKeyPairSync(type as 'ed25519');

  return {
    privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
    publicKey: pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  };
}

function hasMlDsa(): boolean {
  try {
    generateKeyPairSync('ml-dsa-65' as 'ed25519');

    return true;
  } catch {
    return false;
  }
}

const current = generatePair('ed25519');
const previous = generatePair('ed25519');

function service(environment: TokenKeyEnvironment, secret: string | undefined = SECRET) {
  return createAgentTokenService({
    keys: resolveTokenKeys(environment, secret),
    issuer: 'api-ada',
    audience: 'painel',
    expiresInSeconds: 900,
  });
}

const step0 = service({});
const step1 = service({
  TOKEN_SIGNING_PRIVATE_KEY: current.privateKey,
  TOKEN_SIGNING_KEY_ID: 'tok-new',
  TOKEN_SIGNING_ALGORITHM: 'HS256',
});
const step2 = service({ TOKEN_SIGNING_PRIVATE_KEY: current.privateKey, TOKEN_SIGNING_KEY_ID: 'tok-new' });
const step3 = service({
  TOKEN_SIGNING_PRIVATE_KEY: current.privateKey,
  TOKEN_SIGNING_KEY_ID: 'tok-new',
  TOKEN_ACCEPT_LEGACY_HS256: 'false',
});

describe('token do atendente: HS256 para chave assimetrica', () => {
  it('passo 0 emite HS256 sem kid, como antes', async () => {
    const token = await step0.sign(AGENT);

    expect(decodeProtectedHeader(token)).toEqual({ alg: 'HS256' });
    expect(await step0.verify(token)).toEqual(AGENT);
  });

  it('passo 1 ainda emite HS256 e ja aceita o EdDSA do passo 2', async () => {
    expect(decodeProtectedHeader(await step1.sign(AGENT)).alg).toBe('HS256');
    expect(await step1.verify(await step2.sign(AGENT))).toEqual(AGENT);
  });

  it('passo 2 emite EdDSA com kid e segue aceitando o HS256 de antes', async () => {
    const token = await step2.sign(AGENT);

    expect(decodeProtectedHeader(token)).toMatchObject({ alg: 'EdDSA', kid: 'tok-new' });
    expect(await step2.verify(token)).toEqual(AGENT);
    expect(await step2.verify(await step0.sign(AGENT))).toEqual(AGENT);
  });

  it('o token assimetrico so carrega o papel, sem dado pessoal', async () => {
    const payload = JSON.parse(atob((await step2.sign(AGENT)).split('.')[1] ?? ''));

    expect(Object.keys(payload).sort()).toEqual(['aud', 'exp', 'iat', 'iss', 'jti', 'role', 'sub']);
  });

  it('passo 3 recusa o HS256', async () => {
    expect(await step3.verify(await step0.sign(AGENT))).toBeUndefined();
    expect(await step3.verify(await step2.sign(AGENT))).toEqual(AGENT);
  });

  it('rotacao: a chave anterior segue valendo pela verificacao', async () => {
    const old = service({ TOKEN_SIGNING_PRIVATE_KEY: previous.privateKey, TOKEN_SIGNING_KEY_ID: 'tok-old' });
    const rotated = service({
      TOKEN_SIGNING_PRIVATE_KEY: current.privateKey,
      TOKEN_SIGNING_KEY_ID: 'tok-new',
      TOKEN_VERIFICATION_PUBLIC_KEY: previous.publicKey,
      TOKEN_VERIFICATION_KEY_ID: 'tok-old',
    });

    expect(await rotated.verify(await old.sign(AGENT))).toEqual(AGENT);
    expect(await step2.verify(await old.sign(AGENT))).toBeUndefined();
  });

  it('outra chave com o mesmo kid e recusada', async () => {
    const forged = service({ TOKEN_SIGNING_PRIVATE_KEY: previous.privateKey, TOKEN_SIGNING_KEY_ID: 'tok-new' });

    expect(await step2.verify(await forged.sign(AGENT))).toBeUndefined();
  });

  it('token de outra plateia e lixo sao recusados', async () => {
    const other = createAgentTokenService({
      keys: resolveTokenKeys({ TOKEN_SIGNING_PRIVATE_KEY: current.privateKey, TOKEN_SIGNING_KEY_ID: 'tok-new' }, SECRET),
      issuer: 'api-ada',
      audience: 'outro',
      expiresInSeconds: 900,
    });

    expect(await step2.verify(await other.sign(AGENT))).toBeUndefined();
    expect(await step2.verify('nao-e-um-jwt')).toBeUndefined();
  });
});

describe('configuracao das chaves', () => {
  it('chave e kid andam juntos', () => {
    expect(() => resolveTokenKeys({ TOKEN_SIGNING_PRIVATE_KEY: current.privateKey }, SECRET)).toThrow(
      TokenKeyConfigurationError,
    );
    expect(() => resolveTokenKeys({ TOKEN_SIGNING_KEY_ID: 'k' }, SECRET)).toThrow(TokenKeyConfigurationError);
  });

  it('chave P-256 e recusada', () => {
    const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const privateKey = pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');

    expect(() => resolveTokenKeys({ TOKEN_SIGNING_PRIVATE_KEY: privateKey, TOKEN_SIGNING_KEY_ID: 'k' }, SECRET)).toThrow(
      /Ed25519 or ML-DSA/,
    );
  });

  it('TOKEN_SIGNING_ALGORITHM que nao bate com a chave e recusado', () => {
    expect(() =>
      resolveTokenKeys(
        { TOKEN_SIGNING_PRIVATE_KEY: current.privateKey, TOKEN_SIGNING_KEY_ID: 'k', TOKEN_SIGNING_ALGORITHM: 'ML-DSA-65' },
        SECRET,
      ),
    ).toThrow(TokenKeyConfigurationError);
  });

  it('sem chave e sem HS256 nao sobe', () => {
    expect(() => resolveTokenKeys({ TOKEN_ACCEPT_LEGACY_HS256: 'false' }, SECRET)).toThrow(TokenKeyConfigurationError);
  });

  it('PEM com \\n literal e aceito', () => {
    const pem = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const keys = resolveTokenKeys(
      { TOKEN_SIGNING_PRIVATE_KEY: pem.replace(/\n/g, '\\n'), TOKEN_SIGNING_KEY_ID: 'k' },
      SECRET,
    );

    expect(keys.signingAlgorithm).toBe('EdDSA');
  });
});

describe.if(hasMlDsa())('token do atendente em ML-DSA', () => {
  let generated: { privateKey: string; publicKey: string } | undefined;
  const postQuantum = () => (generated ??= generatePair('ml-dsa-65'));

  it('chave ML-DSA-65 emite ML-DSA-65 e aceita o EdDSA anterior e o HS256', async () => {
    const pq = service({
      TOKEN_SIGNING_PRIVATE_KEY: postQuantum().privateKey,
      TOKEN_SIGNING_KEY_ID: 'pq-1',
      TOKEN_VERIFICATION_PUBLIC_KEY: current.publicKey,
      TOKEN_VERIFICATION_KEY_ID: 'tok-new',
    });
    const token = await pq.sign(AGENT);

    expect(decodeProtectedHeader(token)).toMatchObject({ alg: 'ML-DSA-65', kid: 'pq-1' });
    expect(await pq.verify(token)).toEqual(AGENT);
    expect(await pq.verify(await step2.sign(AGENT))).toEqual(AGENT);
    expect(await pq.verify(await step0.sign(AGENT))).toEqual(AGENT);
    expect(await step2.verify(token)).toBeUndefined();
  });
});
