/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { publicKeyFromPrivateKey, tokenAlgorithmOfKey } from '@adatechnology/user-module';
import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';

/**
 * Chaves do access token, lidas das variaveis. O mesmo resultado alimenta o token do atendente
 * (`accessToken.ts`) e o do `user-module`: os dois sistemas aceitam o token um do outro, entao
 * precisam da mesma chave. Passos em `docs/access-token-assimetrico.md`.
 *
 * 0. Sem `TOKEN_SIGNING_PRIVATE_KEY`: HS256 com `PANEL_JWT_SECRET`, como sempre foi.
 * 1. Com a chave e `TOKEN_SIGNING_ALGORITHM=HS256`: valida a chave nova, ainda emite HS256.
 * 2. Sem `TOKEN_SIGNING_ALGORITHM`: emite pela chave (`kid`), ainda aceita o HS256.
 * 3. `TOKEN_ACCEPT_LEGACY_HS256=false` depois do maior prazo vencer: HS256 e recusado.
 *
 * O algoritmo sai da chave: Ed25519 assina EdDSA e ML-DSA-44/65/87 assina ML-DSA (Bun 1.4+).
 * `TOKEN_VERIFICATION_PUBLIC_KEY`/`_KEY_ID` guardam a chave anterior durante uma rotacao.
 */

export type TokenKeyEnvironment = {
  readonly TOKEN_SIGNING_PRIVATE_KEY?: string | undefined;
  readonly TOKEN_SIGNING_KEY_ID?: string | undefined;
  readonly TOKEN_SIGNING_ALGORITHM?: string | undefined;
  readonly TOKEN_VERIFICATION_PUBLIC_KEY?: string | undefined;
  readonly TOKEN_VERIFICATION_KEY_ID?: string | undefined;
  readonly TOKEN_ACCEPT_LEGACY_HS256?: string | undefined;
};

export type SigningKeyAlgorithm = ReturnType<typeof tokenAlgorithmOfKey>;

export type ResolvedTokenKeys = {
  /** Segredo HS256 ainda aceito; `undefined` no passo 3. */
  readonly legacySecret: string | undefined;
  /** Chave de emissao; `undefined` nos passos 0 e 1 (emite HS256). */
  readonly signingKey: { readonly keyId: string; readonly privateKey: string } | undefined;
  /** Algoritmo da chave de emissao (EdDSA ou ML-DSA-*); `undefined` junto com `signingKey`. */
  readonly signingAlgorithm: SigningKeyAlgorithm | undefined;
  /** Publicas aceitas na validacao: a da chave atual e a anterior, se houver. */
  readonly verificationKeys: readonly { readonly keyId: string; readonly publicKey: string }[];
};

export class TokenKeyConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TokenKeyConfigurationError';
  }
}

function present(value: string | undefined): string | undefined {
  const trimmed = value?.trim();

  return trimmed ? trimmed : undefined;
}

/** PEM em variavel de ambiente as vezes chega com `\n` literal. */
function unescapeNewlines(value: string): string {
  return value.replace(/\\n/g, '\n');
}

function readKey(value: string, variable: string, read: () => KeyObject): KeyObject {
  try {
    return read();
  } catch {
    throw new TokenKeyConfigurationError(`${variable} is not a valid key`);
  }
}

function algorithmOf(key: KeyObject, variable: string): SigningKeyAlgorithm {
  try {
    return tokenAlgorithmOfKey(key);
  } catch {
    throw new TokenKeyConfigurationError(`${variable} is not an Ed25519 or ML-DSA key`);
  }
}

function readPrivateKey(value: string): KeyObject {
  return readKey(value, 'TOKEN_SIGNING_PRIVATE_KEY', () =>
    value.includes('-----BEGIN')
      ? createPrivateKey(value)
      : createPrivateKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'pkcs8' }),
  );
}

function readPublicKey(value: string): KeyObject {
  return readKey(value, 'TOKEN_VERIFICATION_PUBLIC_KEY', () =>
    value.includes('-----BEGIN')
      ? createPublicKey(value)
      : createPublicKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'spki' }),
  );
}

function pairOrNothing(first: string | undefined, second: string | undefined, names: string): void {
  if (Boolean(first) !== Boolean(second)) throw new TokenKeyConfigurationError(`${names} go together`);
}

function previousVerificationKey(
  environment: TokenKeyEnvironment,
  signingKeyId: string,
): { keyId: string; publicKey: string } | undefined {
  const keyId = present(environment.TOKEN_VERIFICATION_KEY_ID);
  const publicKeyText = present(environment.TOKEN_VERIFICATION_PUBLIC_KEY);
  pairOrNothing(keyId, publicKeyText, 'TOKEN_VERIFICATION_PUBLIC_KEY and TOKEN_VERIFICATION_KEY_ID');
  if (!keyId || !publicKeyText || keyId === signingKeyId) return undefined;
  const publicKey = readPublicKey(unescapeNewlines(publicKeyText));
  algorithmOf(publicKey, 'TOKEN_VERIFICATION_PUBLIC_KEY');

  return { keyId, publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64') };
}

function signsLegacy(environment: TokenKeyEnvironment, keyAlgorithm: string | undefined): boolean {
  const configured = present(environment.TOKEN_SIGNING_ALGORITHM);
  if (configured === undefined) return keyAlgorithm === undefined;
  if (configured === 'HS256') return true;
  if (configured !== keyAlgorithm) {
    throw new TokenKeyConfigurationError(
      `TOKEN_SIGNING_ALGORITHM=${configured} does not match the ${keyAlgorithm ?? 'missing'} key`,
    );
  }

  return false;
}

export function resolveTokenKeys(
  environment: TokenKeyEnvironment,
  legacySecretValue: string | undefined,
): ResolvedTokenKeys {
  const privateKeyText = present(environment.TOKEN_SIGNING_PRIVATE_KEY);
  const signingKeyId = present(environment.TOKEN_SIGNING_KEY_ID);
  pairOrNothing(privateKeyText, signingKeyId, 'TOKEN_SIGNING_PRIVATE_KEY and TOKEN_SIGNING_KEY_ID');
  const privatePem = privateKeyText ? unescapeNewlines(privateKeyText) : undefined;
  const keyAlgorithm = privatePem
    ? algorithmOf(readPrivateKey(privatePem), 'TOKEN_SIGNING_PRIVATE_KEY')
    : undefined;
  const legacySigning = signsLegacy(environment, keyAlgorithm);
  const acceptLegacy = present(environment.TOKEN_ACCEPT_LEGACY_HS256) !== 'false';
  const legacySecret = acceptLegacy ? present(legacySecretValue) : undefined;
  if (legacySigning && !legacySecret) {
    throw new TokenKeyConfigurationError('signing HS256 needs PANEL_JWT_SECRET and TOKEN_ACCEPT_LEGACY_HS256 not false');
  }
  if (!privatePem || !signingKeyId || !keyAlgorithm) {
    return { legacySecret, signingKey: undefined, signingAlgorithm: undefined, verificationKeys: [] };
  }

  const current = { keyId: signingKeyId, publicKey: publicKeyFromPrivateKey(privatePem) };
  const previous = previousVerificationKey(environment, signingKeyId);

  return {
    legacySecret,
    signingKey: legacySigning ? undefined : { keyId: signingKeyId, privateKey: privatePem },
    signingAlgorithm: legacySigning ? undefined : keyAlgorithm,
    verificationKeys: previous ? [current, previous] : [current],
  };
}
