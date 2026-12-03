/**
 * Copyright (c) 2026 Ada Technology. All rights reserved.
 *
 * This source code is proprietary and confidential. Unauthorized copying,
 * modification, distribution, or use of this file, via any medium, is
 * strictly prohibited without prior written permission from Ada Technology.
 */

import { FLOW_ACTION_KIND, type FlowGraphData } from '@adatechnology/meta-whatsapp-contracts';

import { DEFAULT_FLOW_KEY } from '@/modules/conversation/conversation.constant';
import {
  SCHEDULING_CONTEXT_KEY,
  SCHEDULING_FLOW_ACTION_KIND,
  SCHEDULING_FLOW_PARAM,
} from '@/modules/scheduling/scheduling.constant';
import { LEAD_CONTEXT_KEY } from '@/shared/constants/domain.constant';

/**
 * O grafo que o bot fala enquanto ninguem editou nada pelo painel.
 *
 * Nao e configuracao de infraestrutura: e o texto que o cliente le. Fica em codigo porque a base
 * precisa nascer com alguma conversa publicada — sem grafo, `AdvanceConversationUseCase` entrega
 * toda mensagem para uma pessoa, e o bot passa a nao existir. A partir da primeira edicao no
 * painel, a versao do banco manda; este arquivo so serve de ponto de partida.
 */
const NODE_ID = {
  MENU: 'menu_inicio',
  ATENDIMENTO: 'produto_atendimento',
  DADOS: 'produto_dados',
  INTEGRACOES: 'produto_integracoes',
  NOME: 'pergunta_nome',
  CONTATO: 'pergunta_contato',
  NECESSIDADE: 'pergunta_necessidade',
  HANDOFF: 'acao_handoff',
  AGENDA_PESSOAS: 'acao_agenda_pessoas',
  AGENDA_PESSOA: 'pergunta_agenda_pessoa',
  AGENDA_HORARIOS: 'acao_agenda_horarios',
  AGENDA_HORARIO: 'pergunta_agenda_horario',
  AGENDA_RESERVA: 'acao_agenda_reserva',
} as const;

const OPTION_ID = {
  ATENDIMENTO: 'atendimento',
  DADOS: 'dados',
  INTEGRACOES: 'integracoes',
  PESSOA: 'pessoa',
  FALAR: 'falar',
  AGENDAR: 'agendar',
  VOLTAR: 'voltar',
} as const;

const CONTEXT_KEY = LEAD_CONTEXT_KEY;

const CONTINUE_QUESTION = 'Quer falar com alguém do time sobre isso?';

/**
 * Duas opcoes: o presenter manda como botao, e botao corta o titulo em 20 caracteres.
 *
 * O emoji entra em todo botao de resposta rapida e conta no orcamento — nesta lista ele ja consome
 * dois dos vinte. Rotulo mais longo nao degrada: a Graph API recusa a mensagem inteira.
 */
const CONTINUE_OPTIONS: [string, string][] = [
  [OPTION_ID.FALAR, '✅ Sim, quero falar'],
  [OPTION_ID.AGENDAR, '📅 Agendar horário'],
  [OPTION_ID.VOLTAR, '🔙 Ver outra opção'],
];

// O nome ja foi perguntado na abertura: daqui o que falta e o contato para retorno.
const CONTINUE_NEXT = {
  byAnswer: {
    [OPTION_ID.FALAR]: NODE_ID.CONTATO,
    [OPTION_ID.AGENDAR]: NODE_ID.AGENDA_PESSOAS,
    [OPTION_ID.VOLTAR]: NODE_ID.MENU,
  },
  default: NODE_ID.HANDOFF,
} as const;

const CHOICE_FALLBACK = 'Essa eu não sei responder 😅 — escolha uma das opções e eu te mostro.';

/**
 * `contextKey` no no de produto guarda o interesse.
 *
 * A resposta do menu vira `leadInterest` no contexto da sessao, que o atendente le na aba de
 * contexto do painel — assim quem assume a conversa ja sabe do que o cliente veio falar.
 */
export const DEFAULT_FLOW_GRAPH: FlowGraphData = {
  key: DEFAULT_FLOW_KEY,
  label: 'Atendimento Ada',
  startNodeId: NODE_ID.NOME,
  version: 1,
  nodes: {
    // Primeira coisa da conversa: o nome. Ele vai para o contexto da sessao antes de qualquer
    // ramificacao, entao o atendente que assumir no meio ja sabe com quem esta falando — mesmo que
    // o cliente desista antes de chegar ao pedido de contato.
    [NODE_ID.NOME]: {
      id: NODE_ID.NOME,
      type: 'question',
      questionType: 'text',
      contextKey: CONTEXT_KEY.NAME,
      directMessage: 'Oi! 👋 Aqui é o assistente da *Ada Technology*.',
      question: 'Antes de começar, como podemos te chamar?',
      next: NODE_ID.MENU,
    },

    [NODE_ID.MENU]: {
      id: NODE_ID.MENU,
      type: 'menu',
      contextKey: CONTEXT_KEY.INTEREST,
      directMessage: 'Prazer! 🙌',
      question: 'Sobre o que você quer saber?',
      fallbackMessage: CHOICE_FALLBACK,
      // Quatro opcoes: passa do teto de botao e sai como lista, onde o titulo cabe em 24.
      options: [
        [OPTION_ID.ATENDIMENTO, '💬 Atendimento WhatsApp'],
        [OPTION_ID.DADOS, '📊 Dashboards e dados'],
        [OPTION_ID.INTEGRACOES, '🔗 Automações e APIs'],
        [OPTION_ID.PESSOA, '🙋 Falar com o time'],
        [OPTION_ID.AGENDAR, '📅 Agendar horário'],
      ],
      next: {
        byAnswer: {
          [OPTION_ID.ATENDIMENTO]: NODE_ID.ATENDIMENTO,
          [OPTION_ID.DADOS]: NODE_ID.DADOS,
          [OPTION_ID.INTEGRACOES]: NODE_ID.INTEGRACOES,
          // Quem pede uma pessoa no menu tambem esta aceitando falar: passa pelo contato antes.
          [OPTION_ID.PESSOA]: NODE_ID.CONTATO,
          [OPTION_ID.AGENDAR]: NODE_ID.AGENDA_PESSOAS,
        },
        default: NODE_ID.HANDOFF,
      },
    },

    [NODE_ID.ATENDIMENTO]: {
      id: NODE_ID.ATENDIMENTO,
      type: 'question',
      questionType: 'choice',
      directMessage:
        '💬 *Plataforma de Atendimento WhatsApp*\n\n'
        + 'O bot roda o fluxo real do seu negócio e chama uma pessoa quando precisa. Vários '
        + 'atendentes na mesma linha oficial da Meta, com histórico completo das conversas.\n\n'
        + '_Mensagem ativa sai por template aprovado._',
      question: CONTINUE_QUESTION,
      fallbackMessage: CHOICE_FALLBACK,
      options: CONTINUE_OPTIONS,
      next: CONTINUE_NEXT,
    },

    [NODE_ID.DADOS]: {
      id: NODE_ID.DADOS,
      type: 'question',
      questionType: 'choice',
      directMessage:
        '📊 *Dashboards e Inteligência de Dados*\n\n'
        + 'Os dados da operação viram painel com os indicadores que importam, relatórios '
        + 'recorrentes e alerta quando algo sai da curva.',
      question: CONTINUE_QUESTION,
      fallbackMessage: CHOICE_FALLBACK,
      options: CONTINUE_OPTIONS,
      next: CONTINUE_NEXT,
    },

    [NODE_ID.INTEGRACOES]: {
      id: NODE_ID.INTEGRACOES,
      type: 'question',
      questionType: 'choice',
      directMessage:
        '🔗 *Automações e Integrações*\n\n'
        + 'Conectamos os sistemas que sua equipe já usa, do CRM ao ERP, por API REST e webhooks '
        + '— e o trabalho manual repetitivo sai da rotina.',
      question: CONTINUE_QUESTION,
      fallbackMessage: CHOICE_FALLBACK,
      options: CONTINUE_OPTIONS,
      next: CONTINUE_NEXT,
    },

    /**
     * O contato so e pedido depois do "sim, quero falar", e um so: WhatsApp ou e-mail, o que o
     * cliente preferir. Exigir os dois custava a conversa a quem so queria ser chamado; o aviso ao
     * admin reconhece qual dos dois veio pelo `@`.
     */
    [NODE_ID.CONTATO]: {
      id: NODE_ID.CONTATO,
      type: 'question',
      questionType: 'text',
      contextKey: CONTEXT_KEY.CONTACT,
      question: 'Combinado! 📩 Qual o melhor contato para retorno? Pode ser WhatsApp com DDD ou e-mail.',
      next: NODE_ID.NECESSIDADE,
    },

    /**
     * A descricao do projeto chega ao admin no aviso por e-mail, e quem atende ja abre a conversa
     * sabendo do que se trata. No chat do site o audio e transcrito e vira a resposta; no WhatsApp o
     * audio ainda nao e transcrito, e o modulo entrega a conversa a uma pessoa — o que tambem serve.
     */
    [NODE_ID.NECESSIDADE]: {
      id: NODE_ID.NECESSIDADE,
      type: 'question',
      questionType: 'text',
      contextKey: CONTEXT_KEY.NEED,
      question: 'Pra adiantar: conta em poucas palavras o que você precisa. Pode escrever ou mandar um áudio 🎙️',
      next: NODE_ID.HANDOFF,
    },

    // Sem `next`: no de handoff que aponta para frente faz o fluxo seguir falando depois de ja
    // ter entregue a conversa para uma pessoa.
    [NODE_ID.HANDOFF]: {
      id: NODE_ID.HANDOFF,
      type: 'action',
      actionKind: FLOW_ACTION_KIND.HANDOFF,
    },

    /**
     * Agendar e uma acao, e nao um no de escolha, porque a lista e dinamica.
     *
     * Quem atende e quais horarios sobraram so se sabe no meio da conversa: `options` no grafo e
     * estatico, entao a acao monta e envia a lista, e o no de pergunta seguinte apenas recolhe a
     * resposta — por isso ele nao declara `question`, ou o cliente leria a mesma frase duas vezes.
     *
     * Sem agenda configurada, sem ninguem com faixa cadastrada ou sem horario livre, o caminho e
     * `unavailableNext`: chamar uma pessoa, nunca deixar a conversa parada num menu vazio.
     */
    [NODE_ID.AGENDA_PESSOAS]: {
      id: NODE_ID.AGENDA_PESSOAS,
      type: 'action',
      actionKind: SCHEDULING_FLOW_ACTION_KIND.LIST_AGENTS,
      actionParams: { [SCHEDULING_FLOW_PARAM.UNAVAILABLE_NEXT]: NODE_ID.HANDOFF },
      next: NODE_ID.AGENDA_PESSOA,
    },

    [NODE_ID.AGENDA_PESSOA]: {
      id: NODE_ID.AGENDA_PESSOA,
      type: 'question',
      questionType: 'text',
      contextKey: SCHEDULING_CONTEXT_KEY.AGENT_ID,
      fallbackMessage: CHOICE_FALLBACK,
      next: NODE_ID.AGENDA_HORARIOS,
    },

    [NODE_ID.AGENDA_HORARIOS]: {
      id: NODE_ID.AGENDA_HORARIOS,
      type: 'action',
      actionKind: SCHEDULING_FLOW_ACTION_KIND.LIST_SLOTS,
      actionParams: {
        [SCHEDULING_FLOW_PARAM.UNAVAILABLE_NEXT]: NODE_ID.HANDOFF,
        [SCHEDULING_FLOW_PARAM.RETRY_NEXT]: NODE_ID.AGENDA_PESSOAS,
      },
      next: NODE_ID.AGENDA_HORARIO,
    },

    [NODE_ID.AGENDA_HORARIO]: {
      id: NODE_ID.AGENDA_HORARIO,
      type: 'question',
      questionType: 'text',
      contextKey: SCHEDULING_CONTEXT_KEY.SLOT,
      fallbackMessage: CHOICE_FALLBACK,
      next: NODE_ID.AGENDA_RESERVA,
    },

    /** Reservado, a conversa termina: quem marcou hora nao precisa de mais menu. */
    [NODE_ID.AGENDA_RESERVA]: {
      id: NODE_ID.AGENDA_RESERVA,
      type: 'action',
      actionKind: SCHEDULING_FLOW_ACTION_KIND.BOOK,
      actionParams: { [SCHEDULING_FLOW_PARAM.RETRY_NEXT]: NODE_ID.AGENDA_HORARIOS },
    },
  },
};
