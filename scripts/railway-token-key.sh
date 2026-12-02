#!/usr/bin/env bash
#
# Copyright (c) 2026 Ada Technology. All rights reserved.
#
# This source code is proprietary and confidential. Unauthorized copying,
# modification, distribution, or use of this file, via any medium, is
# strictly prohibited without prior written permission from Ada Technology.
#
# Troca a chave de assinatura do access token (atendente e user-module) num ambiente do Railway.
# Passos e regras em `apps/api-ada/src/modules/agent/tokenKeys.ts` e `docs/access-token-assimetrico.md`.
#
#   ./scripts/railway-token-key.sh staging                 # ML-DSA-65 (padrao)
#   ./scripts/railway-token-key.sh staging ed25519
#   ./scripts/railway-token-key.sh staging --rollback
#   CONFIRM_PRODUCTION=1 ./scripts/railway-token-key.sh production ed25519
#
# - Rode de dentro do repositorio ja ligado ao projeto (`railway link`), como os outros scripts.
# - A chave nasce num `bun` local (1.4+ para ML-DSA) e entra pelo `--stdin`: nunca vira argumento
#   (visivel no `ps`), nunca e impressa. So saem algoritmo, kid e tamanhos.
# - Se ja existe uma chave, ela vira a de verificacao (TOKEN_VERIFICATION_*): quem tem token dela
#   segue logado ate o token vencer. A privada anterior fica em TOKEN_SIGNING_PRIVATE_KEY_PREVIOUS
#   so para o --rollback (a API nao a le).
# - Sem chave anterior, o HS256 de antes segue aceito pelo PANEL_JWT_SECRET.
# - A prova e um token de 60 s (sub inventado) em GET /v1/auth/me: 404 = token aceito (atendente
#   nao existe), 401 = recusado. Se a API nao aceitar a chave nova ou recusar os tokens de antes,
#   as variaveis voltam sozinhas.
# - --rollback desfaz a ultima troca: volta a chave anterior ou, sem ela, apaga as variaveis.

set -euo pipefail

ENVIRONMENT_NAME="${1:-}"
MODE="${2:-ml-dsa-65}"
SERVICE="api"

case "$ENVIRONMENT_NAME" in
  staging) DEFAULT_API_URL="https://api.staging.adatechnology.com.br" ;;
  production) DEFAULT_API_URL="https://api.adatechnology.com.br" ;;
  *)
    echo "uso: $0 <staging|production> [ml-dsa-65|ed25519|--rollback]" >&2
    exit 1
    ;;
esac
API_URL="${API_URL:-$DEFAULT_API_URL}"
case "$MODE" in ml-dsa-65 | ed25519 | --rollback) ;; *)
  echo "algoritmo '$MODE' nao suportado (ml-dsa-65, ed25519 ou --rollback)" >&2
  exit 1
  ;;
esac
if [[ "$ENVIRONMENT_NAME" == "production" && "${CONFIRM_PRODUCTION:-}" != "1" ]]; then
  echo "producao pede CONFIRM_PRODUCTION=1 (e a troca passa por staging primeiro)" >&2
  exit 1
fi
for tool in railway bun curl; do
  command -v "$tool" >/dev/null 2>&1 || { echo "'$tool' nao encontrado no PATH" >&2; exit 1; }
done
if [[ "$MODE" == "ml-dsa-65" ]] && ! bun -e "require('node:crypto').generateKeyPairSync('ml-dsa-65')" >/dev/null 2>&1; then
  echo "ML-DSA pede Bun 1.4+ (bun upgrade) ou use ed25519" >&2
  exit 1
fi

railway environment "$ENVIRONMENT_NAME" >/dev/null

# Le as variaveis do servico uma vez, sem imprimir; `field NOME` tira uma delas.
VARIABLES_JSON="$(railway variables --service "$SERVICE" --json 2>/dev/null)"
field() {
  printf '%s\n%s' "$1" "$VARIABLES_JSON" | bun -e '
    const input = await Bun.stdin.text()
    const newline = input.indexOf("\n")
    const data = JSON.parse(input.slice(newline + 1) || "{}")
    process.stdout.write(String(data[input.slice(0, newline)] ?? ""))
  '
}

CURRENT_PRIVATE_KEY="$(field TOKEN_SIGNING_PRIVATE_KEY)"
CURRENT_KEY_ID="$(field TOKEN_SIGNING_KEY_ID)"
PREVIOUS_PRIVATE_KEY="$(field TOKEN_SIGNING_PRIVATE_KEY_PREVIOUS)"
PREVIOUS_KEY_ID="$(field TOKEN_VERIFICATION_KEY_ID)"

# Assina um token de 60 s com o algoritmo da chave (ou HS256 com o segredo) e devolve o JWT.
# Entrada pelo stdin: "HS256\n\nsegredo" ou "-\nkid\nprivada-base64".
mintProbeToken() {
  bun -e '
    const crypto = require("node:crypto")
    const [mode, keyId, secret] = (await Bun.stdin.text()).split("\n")
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url")
    const names = { ed25519: "EdDSA", "ml-dsa-44": "ML-DSA-44", "ml-dsa-65": "ML-DSA-65", "ml-dsa-87": "ML-DSA-87" }
    const key = mode === "HS256" ? undefined
      : crypto.createPrivateKey({ key: Buffer.from(secret, "base64"), format: "der", type: "pkcs8" })
    const algorithm = key ? names[key.asymmetricKeyType] : "HS256"
    const now = Math.floor(Date.now() / 1000)
    const header = key ? { alg: algorithm, kid: keyId, typ: "JWT" } : { alg: "HS256" }
    const payload = {
      role: "agent", sub: crypto.randomUUID(), iss: "ada-api", aud: "ada-panel",
      iat: now, exp: now + 60, jti: crypto.randomUUID(),
    }
    const signingInput = encode(header) + "." + encode(payload)
    const signature = key ? crypto.sign(null, Buffer.from(signingInput), key)
      : crypto.createHmac("sha256", secret).update(signingInput).digest()
    process.stdout.write(signingInput + "." + signature.toString("base64url"))
  '
}

# 404 = token aceito (o atendente inventado nao existe); 401 = recusado.
probeStatus() {
  local token="$1"
  curl -s -o /dev/null -w '%{http_code}' --max-time 10 \
    -H @<(printf 'Authorization: Bearer %s\n' "$token") "$API_URL/v1/auth/me" 2>/dev/null || true
}

waitForHealth() {
  echo "  aguardando a API voltar..."
  sleep 30
  for attempt in $(seq 1 30); do
    curl -sf --max-time 10 "$API_URL/health" >/dev/null 2>&1 && return 0
    echo "    ($attempt/30)"
    sleep 5
  done
  return 1
}

# O /health responde 200 ainda com o deploy velho no ar: so o token novo aceito prova a versao nova.
waitForNewKey() {
  local keyId="$1" privateKey="$2"
  echo "  aguardando a API aceitar um token da chave nova (kid $keyId)..."
  sleep 30
  for attempt in $(seq 1 40); do
    local status
    status="$(probeStatus "$(printf -- '-\n%s\n%s' "$keyId" "$privateKey" | mintProbeToken)")"
    if [[ "$status" == "404" ]]; then
      echo "  ✓ token da chave nova aceito (a versao nova esta no ar)"
      return 0
    fi
    echo "    ($attempt/40) status $status"
    sleep 6
  done
  return 1
}

# Os tokens de antes seguem valendo? A chave anterior, ou o HS256 pelo PANEL_JWT_SECRET.
checkOldTokens() {
  local status
  if [[ -n "$CURRENT_PRIVATE_KEY" ]]; then
    status="$(probeStatus "$(printf -- '-\n%s\n%s' "$CURRENT_KEY_ID" "$CURRENT_PRIVATE_KEY" | mintProbeToken)")"
    echo "  token da chave anterior (kid $CURRENT_KEY_ID): status $status"
  else
    local legacySecret
    legacySecret="$(field PANEL_JWT_SECRET)"
    [[ -n "$legacySecret" ]] || { echo "  (sem PANEL_JWT_SECRET: nao ha HS256 para conferir)"; return 0; }
    status="$(probeStatus "$(printf 'HS256\n\n%s' "$legacySecret" | mintProbeToken)")"
    echo "  token HS256 de antes (PANEL_JWT_SECRET): status $status"
  fi
  [[ "$status" == "404" ]]
}

setVariable() {
  printf '%s' "$2" | railway variable set "$1" --stdin --service "$SERVICE" --skip-deploys >/dev/null
}
deleteVariables() {
  for name in "$@"; do
    railway variable delete "$name" --service "$SERVICE" --skip-deploys >/dev/null 2>&1 || true
  done
}
redeploy() {
  railway redeploy --service "$SERVICE" --yes >/dev/null
}

restoreState() {
  local privateKey="$1" keyId="$2"
  deleteVariables TOKEN_VERIFICATION_PUBLIC_KEY TOKEN_VERIFICATION_KEY_ID \
    TOKEN_SIGNING_PRIVATE_KEY_PREVIOUS TOKEN_SIGNING_ALGORITHM
  if [[ -n "$privateKey" ]]; then
    setVariable TOKEN_SIGNING_PRIVATE_KEY "$privateKey"
    setVariable TOKEN_SIGNING_KEY_ID "$keyId"
  else
    deleteVariables TOKEN_SIGNING_PRIVATE_KEY TOKEN_SIGNING_KEY_ID
  fi
  redeploy
}

if [[ "$MODE" == "--rollback" ]]; then
  if [[ -z "$CURRENT_PRIVATE_KEY" ]]; then
    echo "Nada a desfazer: $ENVIRONMENT_NAME ja esta sem chave (HS256)."
    exit 0
  fi
  if [[ -n "$PREVIOUS_PRIVATE_KEY" ]]; then
    echo "Desfazendo em $ENVIRONMENT_NAME: volta a chave anterior ($PREVIOUS_KEY_ID)."
  else
    echo "Desfazendo em $ENVIRONMENT_NAME: sem chave anterior, volta ao HS256 do PANEL_JWT_SECRET."
  fi
  restoreState "$PREVIOUS_PRIVATE_KEY" "$PREVIOUS_KEY_ID"
  if waitForHealth; then echo "✓ Desfeito; a API respondeu."; else echo "a API nao respondeu em $API_URL/health" >&2; exit 1; fi
  exit 0
fi

# "algoritmo kid privada-base64" numa linha; a publica sai da privada na API.
GENERATED="$(printf '%s' "$MODE" | bun -e '
  const { generateKeyPairSync } = require("node:crypto")
  const type = (await Bun.stdin.text()).trim()
  const algorithm = type === "ed25519" ? "EdDSA" : "ML-DSA-65"
  const prefix = type === "ed25519" ? "ed" : "pq"
  const keyId = prefix + "-" + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")
  const privateKey = generateKeyPairSync(type).privateKey.export({ format: "der", type: "pkcs8" }).toString("base64")
  process.stdout.write(algorithm + " " + keyId + " " + privateKey)
')"
read -r NEW_ALGORITHM NEW_KEY_ID NEW_PRIVATE_KEY <<<"$GENERATED"
[[ -n "$NEW_PRIVATE_KEY" ]] || { echo "a geracao do par falhou" >&2; exit 1; }
echo "Trocando a chave do access token em $ENVIRONMENT_NAME"
echo "  nova: $NEW_ALGORITHM, kid $NEW_KEY_ID (privada com ${#NEW_PRIVATE_KEY} caracteres)"

if [[ -n "$CURRENT_PRIVATE_KEY" ]]; then
  CURRENT_PUBLIC_KEY="$(printf '%s' "$CURRENT_PRIVATE_KEY" | bun -e '
    const { createPrivateKey, createPublicKey } = require("node:crypto")
    const text = (await Bun.stdin.text()).trim().replace(/\\n/g, "\n")
    const key = text.includes("-----BEGIN") ? createPrivateKey(text)
      : createPrivateKey({ key: Buffer.from(text, "base64"), format: "der", type: "pkcs8" })
    process.stdout.write(createPublicKey(key).export({ format: "der", type: "spki" }).toString("base64"))
  ')"
  echo "  anterior: kid $CURRENT_KEY_ID vira chave de verificacao"
  setVariable TOKEN_VERIFICATION_PUBLIC_KEY "$CURRENT_PUBLIC_KEY"
  setVariable TOKEN_VERIFICATION_KEY_ID "$CURRENT_KEY_ID"
  setVariable TOKEN_SIGNING_PRIVATE_KEY_PREVIOUS "$CURRENT_PRIVATE_KEY"
else
  echo "  sem chave anterior: os tokens HS256 de antes seguem valendo pelo PANEL_JWT_SECRET"
fi
deleteVariables TOKEN_SIGNING_ALGORITHM
setVariable TOKEN_SIGNING_PRIVATE_KEY "$NEW_PRIVATE_KEY"
setVariable TOKEN_SIGNING_KEY_ID "$NEW_KEY_ID"
redeploy

if waitForNewKey "$NEW_KEY_ID" "$NEW_PRIVATE_KEY" && checkOldTokens; then
  echo ""
  echo "✓ $ENVIRONMENT_NAME assina com $NEW_ALGORITHM (kid $NEW_KEY_ID) e os tokens de antes seguem valendo."
  echo "  Falta o teste pela tela: entrar, recarregar a pagina e navegar (o refresh renova o token)."
  echo "  Para desfazer: ./scripts/railway-token-key.sh $ENVIRONMENT_NAME --rollback"
else
  echo "A API nao aceitou a chave nova ou recusou os tokens de antes. Voltando as variaveis..." >&2
  restoreState "$CURRENT_PRIVATE_KEY" "$CURRENT_KEY_ID"
  waitForHealth || true
  exit 1
fi
