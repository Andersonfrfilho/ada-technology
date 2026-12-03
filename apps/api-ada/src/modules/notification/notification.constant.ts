/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

/** Prefixo das rotas do modulo. Como no catalogo e na agenda, o painel e o unico consumidor. */
export const NOTIFICATION_BASE_PATH = '/v1/panel/notification';

/**
 * Escopo devolvido ao despachante do modulo para quem e admin do painel.
 *
 * As rotas de template e de politica de categoria sao `admin` e hoje nao declaram
 * `requiredScopes` — a barreira real e o `auth: ADMIN` da rota-ponte. O escopo viaja mesmo assim
 * para o dia em que o pacote declarar, sem o painel descobrir por 403 em producao.
 */
export const NOTIFICATION_ADMIN_SCOPE = 'notification:admin';

/** Idioma e fuso do produto, os mesmos que a agenda ja assume para o time daqui. */
export const NOTIFICATION_DEFAULT_LOCALE = 'pt-BR';
export const NOTIFICATION_DEFAULT_TIMEZONE = 'America/Sao_Paulo';

/**
 * Assunto e chave de template da redefinicao de senha.
 *
 * A categoria e o vocabulario que o painel mostra em "Roteamento"; a chave e o que o
 * `sendNotification` procura na tabela de templates. Ambas sao string estavel: elas entram no
 * historico de entrega e na politica de canal, e renomear depois quebra conversa em andamento
 * (`code-standart.md` §16 — literal repetido vira constante).
 */
export const NOTIFICATION_CATEGORY_AUTH = 'auth.password_reset';
export const NOTIFICATION_TEMPLATE_PASSWORD_RESET = 'auth.password_reset';

/**
 * Aviso de acesso a conta.
 *
 * Categoria SEPARADA da redefinicao de senha, e nao a mesma `auth.*`: sao decisoes de canal
 * diferentes. Redefinicao e recuperacao de acesso e precisa chegar; aviso de login e informativo, e
 * quem nao quiser pode desligar na aba de Roteamento sem afetar o outro. Categoria compartilhada
 * significaria desligar os dois juntos.
 */
export const NOTIFICATION_CATEGORY_LOGIN = 'auth.login_alert';
export const NOTIFICATION_TEMPLATE_LOGIN_ALERT = 'auth.login_alert';

/**
 * Aviso interno de pedido de atendimento humano: o cliente pediu para falar com uma pessoa.
 *
 * Categoria propria, como a do aviso de login: a equipe liga e desliga o aviso em Roteamento sem
 * afetar os e-mails de conta.
 */
export const NOTIFICATION_CATEGORY_CUSTOMER_HANDOFF = 'conversation.customer_handoff';
export const NOTIFICATION_TEMPLATE_CUSTOMER_HANDOFF = 'conversation.customer_handoff';

/**
 * Anexo de e-mail.
 *
 * O teto e o do contrato (`EMAIL_ATTACHMENT_MAX_BYTES`, 25MB): Gmail e Outlook recusam acima, e o
 * SES conta o MIME ja em base64, que infla ~33%.
 */
export const NOTIFICATION_ATTACHMENT_FIELD = 'file';

/**
 * Lista fechada de tipos, e nao "tudo menos executavel".
 *
 * Bloquear por extensao perigosa e corrida perdida — `.scr`, `.hta`, `.iso` e o proximo formato que
 * alguem inventar. Aceitar o que o produto realmente anexa (documento fiscal, comprovante, planilha,
 * imagem) deixa a lista curta e o risco fechado por construcao.
 */
export const NOTIFICATION_ATTACHMENT_CONTENT_TYPES: readonly string[] = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/xml',
  'text/xml',
];

/**
 * Prefixo da chave no bucket. O nome do arquivo NAO entra na chave: `security.md` §7 proibe dado
 * pessoal em nome de chave, e "nota-fiscal-joao-silva.pdf" e dado pessoal. O nome original viaja no
 * corpo da resposta e volta na hora de assinar o download.
 */
export const NOTIFICATION_ATTACHMENT_KEY_PREFIX = 'notification-attachments';

/** Vida da URL assinada que o driver usa para baixar. Curta: ela e credencial de leitura. */
export const NOTIFICATION_ATTACHMENT_SIGNED_URL_SECONDS = 300;

/** A rota de upload do anexo. Fora do `basePath` do modulo: ela e do host, nao do pacote. */
export const NOTIFICATION_ATTACHMENT_UPLOAD_PATH = '/v1/notifications/attachments';

/**
 * Nome da fila no Redis.
 *
 * Prefixado pelo projeto e ambiente como todo recurso (`code-standart.md` §4): dev, staging e um
 * `docker compose` de outra pasta dividiriam o mesmo Redis e consumiriam o job um do outro.
 */
export const NOTIFICATION_QUEUE_NAME = 'notification-dispatch';

/** Envio de teste de um template, para o proprio agente autenticado. */
export const NOTIFICATION_TEMPLATE_TEST_PATH = '/v1/notifications/templates/:key/test';

/** Mesmo formato de `{{campo}}` do renderer padrao do pacote. */
export const EMAIL_TEMPLATE_PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/** Variavel com este sufixo ja e HTML montado pelo sistema e entra sem escape (`email-templates.md` regra 4). */
export const EMAIL_HTML_VARIABLE_SUFFIX = 'Html';

/** Corpo com marcacao (`<b>`, `</p>`, `<!--`): so ele e tratado como e-mail HTML; sem tag segue como texto. */
export const HTML_TAG_PATTERN = /<(?:\/?[a-z][^>]*|!--)>?/i;

/** Alem do validador do layout: o que o modelo nunca pode ter (`email-templates.md` regra 3). */
export const EMAIL_HTML_FORBIDDEN_PATTERNS: readonly { readonly label: string; readonly pattern: RegExp }[] = [
  { label: 'script', pattern: /<script[\s>/]/i },
  { label: 'atributo on*', pattern: /<[^>]*[\s"'/]on[a-z]+\s*=/i },
  { label: 'javascript:', pattern: /<[^>]*javascript\s*:/i },
  { label: 'iframe', pattern: /<iframe[\s>/]/i },
  { label: 'form', pattern: /<form[\s>/]/i },
  { label: 'object', pattern: /<object[\s>/]/i },
  { label: 'embed', pattern: /<embed[\s>/]/i },
  { label: 'base', pattern: /<base[\s>/]/i },
  { label: 'svg', pattern: /<svg[\s>/]/i },
  { label: 'meta http-equiv', pattern: /<meta\b[^>]*\shttp-equiv/i },
];

/** Tag de abertura, para olhar so atributos (texto solto como `href=` fora de tag nao conta). */
export const EMAIL_HTML_OPENING_TAG_PATTERN = /<[a-z][^>]*>/gi;

/** `href`/`src` com valor entre aspas ou sem aspas. */
export const EMAIL_HTML_URL_ATTRIBUTE_PATTERN = /[\s"'/](?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

/** Valor de `href`/`src` ja sem entidades, espacos e controles: so estes inicios sao aceitos. */
export const EMAIL_HTML_ALLOWED_URL_PATTERN = /^(?:https?:|mailto:|tel:|cid:|#)/;

export const EMAIL_HTML_DANGEROUS_URL_SCHEMES = ['javascript:', 'vbscript:', 'data:'] as const;

export const MAX_UNICODE_CODE_POINT = 0x10ffff;

export const HTML_NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  copy: '©',
  mdash: '—',
  ndash: '–',
  hellip: '…',
};

/** Texto do aviso de pedido de atendimento (`customerHandoffPayload.ts`). */
export const CUSTOMER_HANDOFF_FALLBACK_NAME = 'Cliente sem nome';
export const CUSTOMER_HANDOFF_NO_MESSAGES_TEXT = 'O cliente não escreveu mensagens de texto.';
export const CUSTOMER_HANDOFF_MESSAGES_LIMIT = 20;
export const CUSTOMER_HANDOFF_NAME_MAX_LENGTH = 80;
export const CUSTOMER_HANDOFF_MESSAGE_MAX_LENGTH = 1000;
export const CUSTOMER_HANDOFF_TRUNCATION_MARK = '…';
export const CUSTOMER_HANDOFF_BUTTON_LABEL = 'Abrir conversa';
export const CUSTOMER_HANDOFF_LOGO_ALT = 'Ada Technology';

/** Altura do cabecalho `email-header.png` (simbolo + "Ada Technology" em Space Grotesk, horizontal). */
export const CUSTOMER_HANDOFF_LOGO_HEIGHT = 32;

/** Sem telefone nem e-mail, a unica via de retorno e a propria conversa: o e-mail diz isso. */
export const CUSTOMER_HANDOFF_NO_CONTACT = 'Não informado — responda pela conversa';

/** Mesma rota e chave de consulta que o painel usa para abrir uma conversa. */
export const PANEL_CONVERSATIONS_PATH = '/conversas';
export const PANEL_CONVERSATION_QUERY_KEY = 'conversa';

/** Botoes de resposta do aviso. Verde escuro: com texto branco da 5,5:1 (AA); o verde da marca do WhatsApp nao passa. */
export const CUSTOMER_HANDOFF_CONTACT_ACTION = {
  WHATSAPP_LABEL: 'Chamar no WhatsApp',
  WHATSAPP_COLOR: '#0F7A35',
  EMAIL_LABEL: 'Responder por e-mail',
  EMAIL_SUBJECT: 'Ada Technology — seu pedido de atendimento',
} as const;

/** Trecho da mensagem pronta de resposta: "pediu para falar com o nosso time <trecho>". */
export const CUSTOMER_HANDOFF_REPLY_CHANNEL_PHRASE = {
  whatsapp: 'pelo WhatsApp',
  widget: 'pelo nosso site',
} as const;

/** Icone do canal ao lado do rotulo: logo oficial do WhatsApp; no chat do site, o simbolo da Ada. */
export const CUSTOMER_HANDOFF_CHANNEL_ICON_URL = {
  whatsapp: 'https://adatechnology.com.br/email-whatsapp.png',
  widget: 'https://adatechnology.com.br/email-icon.png',
} as const;

export const CUSTOMER_HANDOFF_CHANNEL_ICON_SIZE = 14;

export const CUSTOMER_HANDOFF_CHANNEL_LABEL = {
  whatsapp: 'WhatsApp',
  widget: 'Chat do site',
} as const;

export const CUSTOMER_HANDOFF_REASON_LABEL = {
  contact_requested: 'pediu para falar com a equipe',
  flow_action: 'escolheu falar com a equipe no fluxo',
  out_of_flow: 'saiu do fluxo do robô',
  repeated_fallback: 'o robô não entendeu as respostas',
  unsupported_message: 'enviou áudio, foto ou documento',
} as const;

export const CUSTOMER_HANDOFF_COMPANY_SIZE_LABEL = {
  solo: 'Autônomo',
  pequena: 'Pequena',
  media: 'Média',
  grande: 'Grande',
} as const;

export const CUSTOMER_HANDOFF_URGENCY_LABEL = {
  imediata: 'Imediata',
  curto_prazo: 'Curto prazo',
  pesquisando: 'Pesquisando',
} as const;

export const CUSTOMER_HANDOFF_DETAIL_LABEL = {
  NAME: 'Nome',
  PHONE: 'Telefone',
  CONTACT: 'Contato',
  EMAIL: 'E-mail',
  INTEREST: 'Interesse',
  NEED: 'O que precisa',
  COMPANY: 'Empresa',
  ROLE: 'Cargo',
  SEGMENT: 'Ramo',
  COMPANY_SIZE: 'Porte',
  PAIN: 'Dor principal',
  CURRENT_TOOLS: 'Ferramentas atuais',
  URGENCY: 'Urgência',
} as const;

/** Janela do `dedupeKey` do aviso: o mesmo pedido repetido dentro dela nao gera outro e-mail ao admin. */
export const CUSTOMER_HANDOFF_DEDUPE_WINDOW_MS = 10 * 60 * 1000;

/** Maior que o limite exibido: o transcript traz bot e atendente, e o filtro de inbound corta antes de limitar. */
export const CUSTOMER_HANDOFF_TRANSCRIPT_FETCH_LIMIT = 100;

export const CUSTOMER_HANDOFF_LOG = {
  SESSION_NOT_FOUND: 'Aviso de pedido de atendimento nao enviado: sessao nao encontrada',
  NO_ACTIVE_ADMIN: 'Aviso de pedido de atendimento nao enviado: nenhum admin ativo',
  SEND_FAILED: 'Aviso de pedido de atendimento nao enviado a um admin',
  NOTIFY_FAILED: 'Aviso de pedido de atendimento falhou',
  FLOW_GRAPH_UNAVAILABLE: 'Aviso de pedido de atendimento: grafo do fluxo indisponivel, interesse sai com o id da opcao',
  EMAIL_DISABLED: 'Aviso de pedido de atendimento nao enviado: EMAIL_DRIVER desligado',
} as const;
