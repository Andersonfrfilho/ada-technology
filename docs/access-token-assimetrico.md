# Access token com chave assimétrica (Ed25519 ou ML-DSA)

O access token do painel tem dois emissores na API: o do atendente (`modules/agent/accessToken.ts`) e o
do `user-module`. Os dois aceitam o token um do outro, então leem **as mesmas chaves**, resolvidas uma
vez em `modules/agent/tokenKeys.ts`.

O algoritmo sai da chave: Ed25519 assina EdDSA, ML-DSA-44/65/87 assina ML-DSA (pós-quântico; precisa
do Bun 1.4+, que é o da imagem). O token ML-DSA-65 tem ~4,6 KB, dentro do limite de 16 KB de cabeçalho
do `Bun.serve`.

## Variáveis (serviço `api`)

| Variável | Papel |
|---|---|
| `TOKEN_SIGNING_PRIVATE_KEY` | Privada PKCS#8 (DER em base64 ou PEM). Ausente = HS256 com `PANEL_JWT_SECRET`. |
| `TOKEN_SIGNING_KEY_ID` | `kid` no cabeçalho. Anda junto com a privada. |
| `TOKEN_SIGNING_ALGORITHM` | Opcional. `HS256` = só valida a chave nova, ainda emite HS256 (passo 1). Outro valor só confirma o da chave. |
| `TOKEN_VERIFICATION_PUBLIC_KEY` / `_KEY_ID` | Chave anterior durante uma rotação. |
| `TOKEN_ACCEPT_LEGACY_HS256` | `false` recusa o HS256 de antes (passo 3, depois do maior prazo vencer). |
| `TOKEN_SIGNING_PRIVATE_KEY_PREVIOUS` | Só do script, para o `--rollback`. A API não lê. |

## Trocar a chave

```bash
./scripts/railway-token-key.sh staging              # ML-DSA-65
./scripts/railway-token-key.sh staging ed25519
./scripts/railway-token-key.sh staging --rollback
```

O script gera a chave localmente, grava pelo `--stdin` (nada vai para argumento ou tela), redeploya e
prova com um token de 60 s em `GET /v1/auth/me` (404 = aceito, 401 = recusado) que a chave nova e os
tokens de antes valem. Falhando, volta as variáveis sozinho. Produção pede `CONFIRM_PRODUCTION=1` e
passa por staging primeiro.

Depois do script, o teste pela tela: entrar, recarregar a página (o refresh emite pela chave nova) e
navegar.
