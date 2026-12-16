import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, Outlet, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from "react-router";
// Fonte única dos tipos de ator e do contexto derivado das regras de perfis (catálogo
// TIPOS_ATOR + consultas da matriz). Os nomes importados são os MESMOS que viviam aqui —
// os call sites existentes não mudam; nada de lista paralela.
import {
  ATOR_CATALOGO,
  TIPOS_ATOR,
  avaliarCoerenciaMatriz,
  atorPorRole,
  candidatosDestinoDetalhado,
  consultaVendaDaLoja,
  labelPerfil,
  leitorExigidoNaOrigem,
  movimentosEnvioDoPerfil,
  perfilMovimentos,
  perfilPorRole,
  podeDeclararCancelado,
  podeEnviarPapel,
  temRecebimentoPapel,
  tiposDeAtorPara,
  type AtorCatalogo,
  type PerfilCatalogo,
  type PerfilRegras,
  type RegraFluxo,
  type Role,
} from "./dominio";
import { SEED_VERSION, carregarMundo, clonarProfundo, limparMundo, salvarMundo } from "./persistencia";
import { useContextoPapel } from "./useContextoPapel";

type Page =
  | "estoque"
  | "recebimento"
  | "enviar"
  | "historico"
  | "habilitacao"
  | "fabricas"
  | "meus-atendentes"
  | "meus-atendentes-novo"
  | "pedidos"
  | "pedidos-sda"
  | "pedidos-sda-novo"
  | "numeracao-solicitada"
  | "numeracao"
  | "automacoes"
  | "solicitar";
type Modal = null | {
  // "venda" saiu (09/12/2026): a venda é declarada inline no Enviar brincos — sem modal
  // de confirmação dedicado (o passo 4 Confirmação cumpre o papel — RN-010).
  // CR-045: "cancelar" abre o formulário do CANCELADO (seleção de pieces + justificativa);
  // `alvo` amarra a piece clicada nos modais de perda (a declaração marca a custódia).
  type: "transferir" | "perda" | "devolver" | "estornar" | "cancelar" | "reset-demo";
  id?: number;
  alvo?: { s1: string; s2: string };
};

// RN-023/RN-030 — Central de Pendências (modelo conceitual): pendência = lançamento
// declarada aguardando decisão; o DECISOR vem da célula da matriz (aprovador SEAPI ou
// DESTINO); estados: ABERTA/APROVADA/RECUSADA/TÁCITA (aceite tácito)/CANCELADA
type Pendencia = {
  id: number;
  movimento:
    | "Transferência"
    | "Venda"
    | "Devolução"
    | "Perda"
    | "Animal Identificado"
    | "Estorno";
  solicitante: string;
  destinatario: string;
  aprovador: "SEAPI" | "DESTINO";
  qtd: number;
  data: string;
  situacao: "ABERTA" | "APROVADA" | "RECUSADA" | "TACITA" | "CANCELADA";
  motivo?: string;
};

function pendenciasSeed(): Pendencia[] {
  return [
    // ABERTA — decisor DESTINO (o produtor decide o aceite)
    {
      id: 1,
      movimento: "Transferência",
      solicitante: "Comercial Rural Tradição Ltda.",
      destinatario: "João Pedro Fagundes",
      aprovador: "DESTINO",
      qtd: 30,
      data: "02/12/2026",
      situacao: "ABERTA",
    },
    // ABERTA — decisor SEAPI... para lançamento da matriz: a perda da loja sob aprovação
    {
      id: 2,
      movimento: "Perda",
      solicitante: "Agropecuária Pampa Sul Ltda.",
      destinatario: "SEAPI",
      aprovador: "SEAPI",
      qtd: 5,
      data: "27/11/2026",
      situacao: "ABERTA",
    },
    // ACEITE AUTOMÁTICO — lançamento sem exigência de aprovação pela matriz
    {
      id: 3,
      movimento: "Transferência",
      solicitante: "Prefeitura Municipal de Bagé",
      destinatario: "Antônio Carlos Silveira",
      aprovador: "DESTINO",
      qtd: 20,
      data: "28/11/2026",
      situacao: "TACITA",
      motivo: "Lançamento sem exigência de aprovação — aceite automático pelo sistema",
    },
    // RECUSADA — o credenciado recusou a compra da loja (CR-026: credenciado compra)
    {
      id: 4,
      movimento: "Venda",
      solicitante: "Agropecuária Pampa Sul Ltda.",
      destinatario: "Maria Inês Ferreira",
      aprovador: "DESTINO",
      qtd: 80,
      data: "30/11/2026",
      situacao: "RECUSADA",
      motivo: "Fora do escopo de compra do credenciado neste momento — quantidade acima da necessidade",
    },
    // APROVADA — o credenciado aprovou a transferência da cooperativa (escopo VIA_INTEGRADORA)
    {
      id: 5,
      movimento: "Transferência",
      solicitante: "Cooperativa Agropecuária Vale do Verde",
      destinatario: "Antônio Carlos Silveira",
      aprovador: "DESTINO",
      qtd: 45,
      data: "29/11/2026",
      situacao: "APROVADA",
    },
    // ABERTA — Perda sob aprovação da SEAPI (a matriz regula Perda — CR-013)
    {
      id: 6,
      movimento: "Perda",
      solicitante: "Comercial Rural Tradição Ltda.",
      destinatario: "SEAPI",
      aprovador: "SEAPI",
      qtd: 5,
      data: "27/11/2026",
      situacao: "ABERTA",
    },
    // APROVADA — Devolução do produtor aceita pela loja (destino)
    {
      id: 7,
      movimento: "Devolução",
      solicitante: "João Pedro Fagundes",
      destinatario: "Agropecuária Pampa Sul Ltda.",
      aprovador: "DESTINO",
      qtd: 8,
      data: "26/11/2026",
      situacao: "APROVADA",
    },
    // CANCELADA — o próprio solicitante cancelou (Animal Identificado aguardando SEAPI — RN-007: lançamento exclusivo do estoque SDA)
    {
      id: 8,
      movimento: "Animal Identificado",
      solicitante: "Estoque central SDA",
      destinatario: "SEAPI",
      aprovador: "SEAPI",
      qtd: 3,
      data: "25/11/2026",
      situacao: "CANCELADA",
    },
    // ABERTA — venda da loja ao credenciado: o CREDENCIADO decide o aceite (CR-026)
    {
      id: 10,
      movimento: "Venda",
      solicitante: "Agropecuária Pampa Sul Ltda.",
      destinatario: "Antônio Carlos Silveira",
      aprovador: "DESTINO",
      qtd: 50,
      data: "02/12/2026",
      situacao: "ABERTA",
    },
    // ABERTA — venda da outra loja para a credenciada Maria Inês (CR-026)
    {
      id: 11,
      movimento: "Venda",
      solicitante: "Comercial Rural Tradição Ltda.",
      destinatario: "Maria Inês Ferreira",
      aprovador: "DESTINO",
      qtd: 25,
      data: "01/12/2026",
      situacao: "ABERTA",
    },
    // ABERTA — perda declarada pelo credenciado sob aprovação da SEAPI
    {
      id: 12,
      movimento: "Perda",
      solicitante: "Antônio Carlos Silveira",
      destinatario: "SEAPI",
      aprovador: "SEAPI",
      qtd: 2,
      data: "30/11/2026",
      situacao: "ABERTA",
    },
  ];
}

type PrototypeContext = {
  role: Role;
  producerAdded: string[];
  openModal: (modal: Modal) => void;
  // opts.fabricaIds — CR-041: quando o recebimento confirmou lançamentos da FÁBRICA, o
  // lançamento na trilha é registrado por receberEnviosFabrica (fechar+abrir, origem =
  // fábrica de origem) — o movimento genérico do seed é suprimido para não duplicar linha.
  completeReceipt: (
    message: string,
    quantity: number,
    opts?: { fabricaIds?: number[] },
  ) => void;
  // RN-006 — crédito imediato na venda: a declaração inline da venda (Enviar brincos,
  // 09/12) alimenta o banner "CRÉDITO IMEDIATO" do estoque do produtor — mesma fatia
  // de mundo que o fluxo dedicado alimentava (a tela dedicada §8 foi removida).
  setProducerAdded: React.Dispatch<React.SetStateAction<string[]>>;
  moves: typeof initialMoves;
  // CR-045 — o trilho do histórico: Perda (nova semântica) e Cancelado registram o
  // lançamento na fatia `moves` (persistida — sobrevive ao F5)
  setMoves: React.Dispatch<React.SetStateAction<typeof initialMoves>>;
  expanded: number | null;
  setExpanded: (id: number | null) => void;
  notify: (message: string) => void;
  requests: RequestRecord[];
  createRequest: (quantity: number, factory: string) => void;
  perfis: PerfilCatalogo[];
  setPerfis: React.Dispatch<React.SetStateAction<PerfilCatalogo[]>>;
  regras: Record<string, PerfilRegras>;
  setRegras: React.Dispatch<React.SetStateAction<Record<string, PerfilRegras>>>;
  auditoriaMatriz: AuditoriaMatrizRow[];
  registraAuditoria: (entry: AuditoriaMatrizRow) => void;
  auditoriaAutomacoes: Record<number, RegistroAuditoria[]>;
  registraEventoAutomacao: (id: number, alvo: string, evento: string, detalhe?: string) => void;
  // Automações de geração (AutomacoesPage) — fatia de mundo persistida: criar, editar,
  // ativar/desativar, excluir e executar sobrevivem ao F5 (a auditoria delas já persistia)
  automacoes: Automacao[];
  setAutomacoes: React.Dispatch<React.SetStateAction<Automacao[]>>;
  auditoriaEstocadores: Record<string, RegistroAuditoria[]>;
  registraEventoEstocador: (nome: string, evento: string, detalhe?: string) => void;
  pedidosSda: PedidoSda[];
  setPedidosSda: React.Dispatch<React.SetStateAction<PedidoSda[]>>;
  // RN-031 — guarda de volume: DESABILITAR = guarda inativa (nenhuma avaliação de volume na
  // declaração; anomalias já registradas permanecem como histórico)
  guardaVolume: { modo: "BLOQUEAR" | "AVISAR" | "DESABILITAR"; multiplicador: number };
  setGuardaVolume: React.Dispatch<
    React.SetStateAction<{ modo: "BLOQUEAR" | "AVISAR" | "DESABILITAR"; multiplicador: number }>
  >;
  anomaliasVolume: { quando: string; ator: string; qty: number; media: number; vezes: number; modo: "BLOQUEAR" | "AVISAR" }[];
  pendencias: Pendencia[];
  setPendencias: React.Dispatch<React.SetStateAction<Pendencia[]>>;
  registraAnomaliaVolume: (entry: {
    quando: string;
    ator: string;
    qty: number;
    media: number;
    vezes: number;
    modo: "BLOQUEAR" | "AVISAR";
  }) => void;
  mediaPedidosAtor: Record<string, number>;
  numSolicitacoes: NumSolicitacao[];
  setNumSolicitacoes: React.Dispatch<React.SetStateAction<NumSolicitacao[]>>;
  // Solicitações AO PNIB (CR-036) — entidade própria, distinta de NumSolicitacao (fábrica→SEAPI)
  solicitacoesPnib: SolicitacaoPnib[];
  setSolicitacoesPnib: React.Dispatch<React.SetStateAction<SolicitacaoPnib[]>>;
  // CR-043 — outbox PNIB (integração de saída): fila de sincronização persistida (nasce vazia)
  outboxPnib: OutboxPnibItem[];
  setOutboxPnib: React.Dispatch<React.SetStateAction<OutboxPnibItem[]>>;
  // CR-042 — anomalias de numeração (colisão de sobreposição): fatia persistida própria,
  // exibida na tab Anomalias da SEAPI sem alterar o modelo das anomalias de volume (RN-031)
  anomaliasNumeracao: AnomaliaNumeracao[];
  registraAnomaliaNumeracao: (entry: AnomaliaNumeracao) => void;
  segmentosProduzidos: SegmentoProduzido[];
  setSegmentosProduzidos: React.Dispatch<React.SetStateAction<SegmentoProduzido[]>>;
  estocadores: Estocador[];
  setEstocadores: React.Dispatch<React.SetStateAction<Estocador[]>>;
  // Rede de titulares do estoque SEAPI (StockPage) — fatia de mundo persistida: o canal de
  // operação "Ligado no novo × Portal Antigo" (RN-013/CR-012) muda na ligação do titular
  holderStocks: TitularEstoqueRow[];
  setHolderStocks: React.Dispatch<React.SetStateAction<TitularEstoqueRow[]>>;
  atendentes: Record<string, Atendente[]>;
  setAtendentes: React.Dispatch<React.SetStateAction<Record<string, Atendente[]>>>;
  // Cadastro de fábricas (CR-035 — fábrica é PJ com atendentes): fatias de mundo persistidas —
  // o cadastro vivo das fábricas e os atendentes POR fábrica (ERR-021 vale por PJ: loja × fábrica)
  fabricas: Fabrica[];
  setFabricas: React.Dispatch<React.SetStateAction<Fabrica[]>>;
  atendentesFabrica: Record<string, Atendente[]>;
  setAtendentesFabrica: React.Dispatch<React.SetStateAction<Record<string, Atendente[]>>>;
  trilhaTransicao: EventoTransicao[];
  registraEventoTransicao: (
    ator: string,
    evento: EventoTransicao["evento"],
    contagens: string,
    motivo?: string,
  ) => void;
  pedidosFabrica: PedidoFabrica[];
  setPedidosFabrica: React.Dispatch<React.SetStateAction<PedidoFabrica[]>>;
  // Faixas de numeração (NumberingPage) — fatia de mundo persistida (`numberingRanges`)
  faixas: typeof numberingRanges;
  setFaixas: React.Dispatch<React.SetStateAction<typeof numberingRanges>>;
  // Conferência de recebimento (ReceivingPage) — fatias de mundo persistidas: leituras
  // acumuladas da conferência (caixas por faixa + unidades do modo Por unidade) e envios
  // em trânsito do titular (`conferenciaRecebimento` × `enviosTransito` no IndexedDB)
  conferenciaRecebimento: CaixaConferencia[];
  setConferenciaRecebimento: React.Dispatch<React.SetStateAction<CaixaConferencia[]>>;
  enviosTransito: EnvioTransito[];
  setEnviosTransito: React.Dispatch<React.SetStateAction<EnvioTransito[]>>;
  // CR-041 (D-6a/D-7a) — recusa pós-envio do envio da FÁBRICA: pelo destinatário na chegada
  // (conferência §7 / tab §5) ou pela SEAPI em trânsito (tab §13), com motivo obrigatório
  // (ERR-064); só envio em trânsito recusa (ERR-065); quem recusa segue a origem informada
  // (ERR-066 — destinatário × SEAPI). Devolve os brincos ao estoque da fábrica (Disponível).
  recusarEnviosFabrica: (
    ids: number[],
    motivo: string,
    origem: "DESTINATARIO" | "SEAPI",
  ) => { ok: boolean; erro?: string };
  // CR-041 (fechar+abrir — §A.2): recebimento confirmado dos lançamentos em trânsito da
  // fábrica fecha a custódia reservada na fábrica e abre a custódia Disponível no destino
  // (os envios comuns do seed seguem o caminho de antes — sem crédito novo).
  receberEnviosFabrica: (ids: number[], role: Role) => void;
};

type NumSolicitacao = {
  id: number;
  qty: number;
  tipo: "INTERNACIONAL" | "SISBOV";
  status: "AGUARDANDO" | "CONCEDIDA" | "CANCELADA";
  data: string;
  vinculada: string;
  // Nome do ator que solicitou a faixa — nesse fluxo, sempre a fábrica
  // (titularPorRole.fabrica). Opcional: registros antigos sem o campo são
  // normalizados na hidratação (comSolicitante) e no render (fallback).
  solicitante?: string;
  inicio?: string;
  fim?: string;
  // Origem do brinco da faixa concedida (RN-008/ADR-010 — TXT_FONTE PNIB × INTERNA);
  // definida pelo operador na aprovação quando a faixa é gerada nova, herdada da faixa
  // quando uma existente é destinada
  origem?: "PNIB" | "Interna";
};

// Solicitação de faixas AO PNIB (CR-036 — integração externa assíncrona): ENTIDADE PRÓPRIA,
// distinta da solicitação da fábrica à SEAPI (NumSolicitacao — §4.6). Toda solicitação nasce
// PENDENTE (a resposta do PNIB é externa e demora — nunca cria faixas na declaração) e evolui
// para ATENDIDA quando o retorno cria as faixas. A faixa atendida é única por solicitação
// (uma solicitação = um intervalo contíguo do padrão Internacional — o PNIB só fornece 076).
// CR-038 (08/12/2026): SEM lote da compra — o identificador do registro é o id interno
// (sequence da fatia); a referência visual na lista é a data da solicitação.
type SolicitacaoPnib = {
  id: number;
  qty: number;
  // CR-042 — ERRO ganhou gatilho real no retorno colidente; CR-043 — a colisão NO RETORNO
  // ganha desfecho estruturado (ATENDIDA_PARCIAL — dupla origem + outbox + lacuna do pool):
  // o valor ERRO volta a ser reservado no fluxo do protótipo (nenhuma linha nova chega lá;
  // linhas legadas continuam renderizando com o badge de erro)
  status: "PENDENTE" | "ATENDIDA" | "ATENDIDA_PARCIAL" | "ERRO";
  dataSolicitacao: string;
  dataAtendimento?: string;
  faixaInicio?: string;
  faixaFim?: string;
  // CR-042 — motivo honesto do ERRO (colisão de numeração no retorno simulado)
  motivoErro?: string;
  // CR-043 — colisão com desfecho estruturado: faixaInicio/faixaFim carregam o intervalo
  // DEVOLVIDO pelo programa (inteiro); o trecho colidente vira dupla origem declarada na
  // faixa interna (sincronizadaPnib) com aviso inicial no outbox, e a lacuna (qty − parte
  // não-colidente) é gerada pelo pool interno (trechoInterno) — se o pool bloquear
  // (teto/colisão), lacunaPendente registra a pendência de geração com honestidade.
  trechoSincronizadoInicio?: string;
  trechoSincronizadoFim?: string;
  trechoInternoInicio?: string;
  trechoInternoFim?: string;
  lacunaPendente?: boolean;
  motivoParcial?: string;
};

// CR-043 — item do OUTBOX PNIB (integração de SAÍDA — sincronização com o programa):
// distinto do outbox transacional do gatilho "pedido recebido" (ADR-023 — outro conceito,
// interno da automação). Nasce com dois tipos de carga: AVISO_INICIAL (os números colidentes
// existem e estão em uso no RS — dupla origem declarada) e MOVIMENTACAO (sincronização
// CONTÍNUA — toda movimentação de custódia de brincos de faixa sincronizada entra aqui).
// O envio é SIMULADO localmente (a integração real não existe no protótipo): Enviar marca
// ENVIADO; Falhar simula uma falha de integração para exercitar o reenvio manual.
type OutboxPnibItem = {
  id: string; // OB-0001 — sequence textual derivada do máximo atual
  tipo: "AVISO_INICIAL" | "MOVIMENTACAO";
  status: "PENDENTE" | "ENVIADO" | "FALHA";
  payload: {
    intervaloInicio?: string; // cru — trecho real (aviso: colidente; movimento: intersectado)
    intervaloFim?: string;
    motivo?: string; // texto honesto da carga
    solicitacaoId?: number; // vínculo com a solicitação PNIB (aviso inicial → badge da linha)
    faixaStart?: string; // faixa marcada de origem do trecho
    movTipo?: string; // Abastecimento/Transferência/Venda/Devolução/Perda
    de?: string;
    para?: string;
    data?: string;
  };
  criadoEm: string;
  criadoHora?: string;
  enviadoEm?: string;
  tentativas: number;
  motivoFalha?: string; // demo — simulação de falha de integração com motivo
};

// CR-042 — anomalia SEAPI de numeração: um intervalo de faixa proposto (geração interna,
// automação do pool ou retorno do PNIB) sobrepõe faixa existente do MESMO tipo (Interna ×
// PNIB × legado em circulação). Modelo PRÓPRIO — não altera o modelo das anomalias de
// volume (RN-031); aparece na tab Anomalias da SEAPI.
type AnomaliaNumeracao = {
  quando: string;
  origem: "GERACAO_INTERNA" | "AUTOMACAO" | "RETORNO_PNIB";
  tipo: string; // código do catálogo (INTERNACIONAL/SISBOV) — formatação do intervalo
  inicio: string; // cru
  fim: string; // cru
  motivo: string; // texto honesto completo do bloqueio
};

// Seeds das solicitações PNIB — faixas PNIB que já existem na régua de demonstração
// (as ATENDIDAS explicam a proveniência das faixas 038/074 da régua) + 1 pendente
// para o estado inicial honesto da integração.
function solicitacoesPnibSeed(): SolicitacaoPnib[] {
  return [
    {
      id: 3,
      qty: 5000,
      status: "PENDENTE",
      dataSolicitacao: "19/06/2025",
    },
    {
      id: 2,
      qty: 2000,
      status: "ATENDIDA",
      dataSolicitacao: "21/04/2025",
      dataAtendimento: "28/04/2025",
      faixaInicio: "076210077234001",
      faixaFim: "076210077236000",
    },
    {
      id: 1,
      qty: 2000,
      status: "ATENDIDA",
      dataSolicitacao: "12/02/2025",
      dataAtendimento: "15/02/2025",
      faixaInicio: "076210077210001",
      faixaFim: "076210077212000",
    },
  ];
}

// Produção POR FAIXA (redesign 04/12/2026 — D2/D3): produção sempre a partir de uma faixa
// concedida — cada registro é um SEGMENTO produzido dela (faixa × ini–fim com os números
// concretos; ini = primeiro ponto não produzido da faixa). A faixa é consumida POR SEGMENTO
// (análogo à partição de custódia do faixaPieces) e a produção parcial é o segmento
// persistido — NÃO há mais escalar de produção (producaoFabrica foi removido, D2 também
// removeu produzidoSemNum: produção sempre requer numeração prévia — CR-018).
// Saldo restante da faixa = qty da faixa − Σ segmentos dela · Prontos totais = Σ segmentos.
type SegmentoProduzido = {
  id: number;
  faixaStart: string; // ref da faixa concedida (numberingRanges.start — chave estável)
  tipo: "INTERNACIONAL" | "SISBOV";
  ini: string;
  fim: string;
  qty: number;
  data: string;
  // CR-041/D-7a: segmento REINTEGRADO por recusa pós-envio/devolução — volta a contar nos
  // prontos (prontoTotalSegmentos); o saldo produzido da faixa usa a marca d'água
  // (produzidoFaixa), que não o conta duplo (os brincos nunca deixaram de existir).
  reintegrado?: boolean;
};

// Offset sobre a sequência do brinco (cru, só dígitos) — soma exata por BigInt com reposição
// do padding (mesma técnica do somarSeq da geração de faixa interna). Preserva o tamanho do
// cru (14/15 dígitos); o formato canônico é aplicado na EXIBIÇÃO (TagNumeroBrinco).
function somarSeqBrinco(seq: string, delta: number): string {
  return String(BigInt(seq) + BigInt(delta)).padStart(seq.length, "0");
}

// Σ de brincos já produzidos de uma faixa — MARCA D'ÁGUA do maior fim já emitido (CR-041):
// considera os segmentos correntes E todas as pieces de custódia geradas da faixa
// (disponíveis, reservadas e já recebidas por destinatários — todas carregam faixaStart).
// O envio consome o segmento, mas os números enviados continuam PRODUZIDOS — sem a marca
// d'água, a próxima produção regrediria o ini e sobreporia intervalos já emitidos. Base do
// saldo restante da faixa (saldoRestanteFaixa) e do ini da próxima produção.
function produzidoFaixa(faixaStart: string, segmentos: SegmentoProduzido[]): number {
  let maior = 0;
  for (const s of segmentos) {
    if (s.faixaStart === faixaStart) maior = Math.max(maior, Number(s.fim));
  }
  for (const pieces of Object.values(faixaPieces)) {
    for (const p of pieces) {
      if (p.faixaStart === faixaStart) maior = Math.max(maior, Number(p.s2));
    }
  }
  return maior > 0 ? maior - Number(faixaStart) + 1 : 0;
}

// Saldo restante NÃO produzido da faixa concedida — base da guarda da produção por faixa
// (e da coluna de saldo na numeração concedida / devolução futura da ADR-030)
function saldoRestanteFaixa(
  faixa: { start: string; qty: number },
  segmentos: SegmentoProduzido[],
): number {
  return faixa.qty - produzidoFaixa(faixa.start, segmentos);
}

// Prontos totais da fábrica — derivação da soma dos segmentos (fonte única: não há escalar
// de produção; o envio valida/consumia contra este total até a seleção manual da Fase 2)
function prontoTotalSegmentos(segmentos: SegmentoProduzido[]): number {
  return segmentos.reduce((t, s) => t + s.qty, 0);
}

// Consumo FIFO dos prontos pelo envio (TRANSIÇÃO Fase 1 — a Fase 2 trocará pela seleção
// manual de faixa/segmento, D1): consome do segmento mais antigo primeiro; segmento
// parcialmente consumido tem o ini AVANÇADO (restam os números ainda não enviados) e o
// esgotado sai da lista. Puro — devolve os restantes E os intervalos efetivamente enviados.
function consumirProntosFIFO(
  segmentos: SegmentoProduzido[],
  qtd: number,
): {
  restantes: SegmentoProduzido[];
  intervalos: { tipo: SegmentoProduzido["tipo"]; ini: string; fim: string }[];
} {
  const ordenados = [...segmentos].sort((a, b) => (a.ini < b.ini ? -1 : a.ini > b.ini ? 1 : 0));
  const restantes: SegmentoProduzido[] = [];
  const intervalos: { tipo: SegmentoProduzido["tipo"]; ini: string; fim: string }[] = [];
  let falta = qtd;
  for (const s of ordenados) {
    if (falta <= 0) {
      restantes.push(s);
      continue;
    }
    if (s.qty <= falta) {
      intervalos.push({ tipo: s.tipo, ini: s.ini, fim: s.fim });
      falta -= s.qty;
    } else {
      intervalos.push({ tipo: s.tipo, ini: s.ini, fim: somarSeqBrinco(s.ini, falta - 1) });
      restantes.push({ ...s, ini: somarSeqBrinco(s.ini, falta), qty: s.qty - falta });
      falta = 0;
    }
  }
  return { restantes, intervalos };
}

// Consumo POR SELEÇÃO (Fase 2 — redesign 04/12/2026, D1): o envio consome EXCLUSIVAMENTE
// os segmentos escolhidos pelo operador no modal de envio — nada de FIFO automático. Cada
// segmento selecionado contribui até o seu saldo, na ordem canônica (ini crescente); o
// corte parcial sai SEMPRE do INÍCIO do saldo restante do segmento (o trecho enviado é
// [ini .. ini+k−1] e o ini do segmento avança k — o que sobra segue contíguo e numerado).
// Segmento totalmente consumido sai da lista; segmento selecionado mas não alcançado
// (soma > qtd) não é tocado; fora da seleção, nada muda. Puro — devolve os restantes E os
// trechos efetivamente enviados.
function consumirSegmentosSelecionados(
  segmentos: SegmentoProduzido[],
  idsSelecionados: number[],
  qtd: number,
): {
  restantes: SegmentoProduzido[];
  intervalos: { tipo: SegmentoProduzido["tipo"]; ini: string; fim: string }[];
} {
  const tocados = new Set(idsSelecionados);
  const escolhidos = segmentos
    .filter((s) => tocados.has(s.id))
    .sort((a, b) => (a.ini < b.ini ? -1 : a.ini > b.ini ? 1 : 0));
  const restantes = segmentos.filter((s) => !tocados.has(s.id));
  const intervalos: { tipo: SegmentoProduzido["tipo"]; ini: string; fim: string }[] = [];
  let falta = qtd;
  for (const s of escolhidos) {
    if (falta <= 0) {
      restantes.push(s);
      continue;
    }
    const k = Math.min(s.qty, falta);
    intervalos.push({ tipo: s.tipo, ini: s.ini, fim: somarSeqBrinco(s.ini, k - 1) });
    falta -= k;
    if (k < s.qty) restantes.push({ ...s, ini: somarSeqBrinco(s.ini, k), qty: s.qty - k });
  }
  return { restantes, intervalos };
}

// Seleção sugerida (Fase 2 — D1): atalho FIFO — política D5 preservada como sugestão
// REVERSÍVEL (pré-marca a seleção; o operador desmarca/troca à mão antes de confirmar).
// Derivada do MESMO consumirProntosFIFO da transição: um segmento foi "tocado" pelo FIFO
// se sumiu dos restantes (consumido inteiro) ou teve ini/qty alterados (parcial).
function sugerirSelecaoFIFO(segmentos: SegmentoProduzido[], qtd: number): number[] {
  if (!(qtd > 0) || !Number.isInteger(qtd)) return [];
  const { restantes } = consumirProntosFIFO(segmentos, qtd);
  return segmentos
    .filter((s) => {
      const r = restantes.find((x) => x.id === s.id);
      return !r || r.ini !== s.ini || r.qty !== s.qty;
    })
    .map((s) => s.id);
}

let faixaConcedidaSeq = 0;
function alocarFaixaConcedida(tipo: "INTERNACIONAL" | "SISBOV", qty: number) {
  faixaConcedidaSeq += 1;
  const prefixo = tipo === "SISBOV" ? "1054300570" : "0762100772";
  const base = 800000 + faixaConcedidaSeq * 1000;
  return {
    inicio: prefixo + String(base + 1).padStart(5, "0"),
    fim: prefixo + String(base + qty).padStart(5, "0"),
  };
}

// Chave de ordenação por data de criação — normaliza o carimbo para AAAAMMDD. Padrão dos
// caminhos de criação é dd/MM/aaaa (toLocaleDateString("pt-BR")); ISO aaaamm-dd também é
// aceito (round-trip da persistência/futuros caminhos). Ausente/inválida vira "00000000"
// (afunda para o fim — nunca quebra o render nem ordena errado).
function chaveDataCadastro(valor: unknown): string {
  if (typeof valor !== "string") return "00000000";
  const br = valor.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return br[3] + br[2] + br[1];
  const iso = valor.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[1] + iso[2] + iso[3];
  return "00000000";
}

function numSolicitacoesSeed(): NumSolicitacao[] {
  return [
    {
      id: 3,
      qty: 240,
      tipo: "SISBOV",
      status: "AGUARDANDO",
      data: "19/06/2025",
      vinculada: "Pedido #47 — Agropecuária Pampa Sul",
      solicitante: titularPorRole.fabrica,
    },
    {
      id: 2,
      qty: 400,
      tipo: "INTERNACIONAL",
      status: "CONCEDIDA",
      data: "15/06/2025",
      vinculada: "Produção para estoque próprio",
      solicitante: titularPorRole.fabrica,
      inicio: "076210077200001",
      fim: "076210077200400",
      origem: "Interna",
    },
    {
      id: 1,
      qty: 700,
      tipo: "SISBOV",
      status: "CONCEDIDA",
      data: "10/06/2025",
      vinculada: "Pedido #45 — Cooperativa Agropecuária Vale do Verde",
      solicitante: titularPorRole.fabrica,
      inicio: "105430057060001",
      fim: "105430057060700",
      origem: "Interna",
    },
    {
      id: 0,
      qty: 300,
      tipo: "INTERNACIONAL",
      status: "CANCELADA",
      data: "02/06/2025",
      vinculada: "Produção para estoque próprio",
      solicitante: titularPorRole.fabrica,
    },
  ];
}

// Normalização tolerante do solicitante (acréscimo 10/12/2026): registro persistido no
// formato antigo SEM o campo hidrata com o titular canônico do fluxo — toda solicitação
// de faixa é da fábrica (titularPorRole.fabrica). Sem bump de SEED_VERSION: fatia
// aditiva, shape compatível (mesmo padrão do campo legado do teto/outbox).
function comSolicitante(s: NumSolicitacao): NumSolicitacao {
  return s.solicitante ? s : { ...s, solicitante: titularPorRole.fabrica };
}

type RequestRecord = {
  id: string;
  factory: string;
  date: string;
  quantity: number;
  status: "Pendente" | "Atendida" | "Recusada";
  updatedAt: string;
  tipoBrinco?: string;
};

type PedidoSda = {
  id: number;
  ator: string;
  municipio: string;
  atendente: string | null;
  tipo: string;
  qtd: number;
  tipoBrinco: string;
  situacao: "SOLICITADO" | "ENVIADO" | "CONCLUIDO" | "RECUSADO";
  data: string;
  mov: string | null;
  fila: "pedido" | "movimentacao";
  aprovador: "SEAPI" | "DESTINO";
  // RN-023: pedidos registrados pela SEAPI dispensam aprovação — o aprovador é quem registra
  origem: "ATOR" | "SEAPI";
  // RN-017/CR-011: origem dos brincos informada pela SEAPI no registro do pedido
  origemBrincos?: "ESTOQUE_CENTRAL" | "FABRICA";
  destinoFabricacao?: "DIRETO" | "SEDE";
  motivo: string | null;
};

// CR-030 (02/12/2026): a ideia de "estilos de numeração" foi DESCONTINUADA — não há dicionário
// mutável, aba de estilos nem ciclo criar/esgotar/reativar. O tipo do brinco segue o CATÁLOGO
// FIXO de tipos abaixo; o prefixo/dígitos totais de cada tipo preservam o padrão de numeração
// usado pela geração do pool interno (faixa interna) e pela guarda de teto (PEND-003).
type TipoBrinco = {
  codigo: string;
  descricao: string;
  prefixo: string;
  digitos: number;
};

const TIPOS_BRINCO: TipoBrinco[] = [
  { codigo: "INTERNACIONAL", descricao: "Internacional (076)", prefixo: "076", digitos: 15 },
  { codigo: "SISBOV", descricao: "Nacional · SISBOV (105)", prefixo: "105", digitos: 14 },
];

// Teto teórico derivado do espaço REAL do tipo: prefixo + 9s até completar o total de dígitos
// (076/15 → 076999999999999 · 105/14 → 10599999999999)
function tetoDe(tipo: Pick<TipoBrinco, "prefixo" | "digitos">): string {
  return tipo.prefixo + "9".repeat(Math.max(0, tipo.digitos - tipo.prefixo.length));
}

// Próximo intervalo do tipo na régua vigente — alocação PURA no módulo, consumida pela
// geração interna (NumberingPage) e pelo retorno do PNIB (CR-036): incrementa a sequência
// do maior fim atual do tipo (comparação lexicográfica, soma por BigInt — sem aritmética de
// Number sobre o número completo) e valida contra o teto teórico do tipo (PEND-003).
// Retorna { inicio, fim } ou { erro } com a mensagem honesta para exibição inline.
function alocarProximaFaixaDoTipo(
  codigoTipo: string,
  qty: number,
  ranges: { tipo: string; start: string; end: string }[],
): { inicio: string; fim: string; numeroProjetado: string } | { erro: string } {
  const tipo = TIPOS_BRINCO.find((e) => e.codigo === codigoTipo);
  if (!tipo) return { erro: "Tipo de brinco inválido." };
  // Prefixo de tamanho variável: estabelecimento (7) entra quando couber (ADR-037 emendado).
  // Total de dígitos pode exceder 15 (padrões futuros) → TODO o cálculo é manipulação de
  // string; a comparação com o teto é normalizada por padStart.
  const temEstabelecimento = tipo.prefixo.length + 7 <= tipo.digitos;
  const estabelecimento =
    !temEstabelecimento
      ? ""
      : tipo.codigo === "SISBOV"
        ? "4300570"
        : tipo.codigo === "INTERNACIONAL"
          ? "2100772"
          : "0000000";
  const seqLen = Math.max(
    1,
    tipo.digitos - tipo.prefixo.length - (temEstabelecimento ? 7 : 0),
  );
  const base = tipo.prefixo + estabelecimento;
  const montar = (seqStr: string) => base + seqStr.padStart(seqLen, "0");
  const doTipo = ranges.filter((r) => r.tipo === codigoTipo);
  // Maior fim atual da régua do tipo — comparação lexicográfica (strings de mesmo comprimento)
  const maxEnd = doTipo.reduce((m, r) => (r.end.length > m.length || r.end > m ? r.end : m), "");
  const seqAtual = doTipo.length > 0 ? maxEnd.slice(-seqLen) : "0".repeat(seqLen - 1) + "1";
  // Incrementa a sequência como string (sem conversão para Number)
  const incrementarSeq = (seq: string): string => {
    const digitos = seq.split("").reverse();
    let i = 0;
    while (i < digitos.length && digitos[i] === "9") {
      digitos[i] = "0";
      i += 1;
    }
    if (i < digitos.length) digitos[i] = String(Number(digitos[i]) + 1);
    else digitos.push("1");
    return digitos.reverse().join("");
  };
  const inicioFaixa = incrementarSeq(seqAtual);
  // FIM potencial = sequência atual + quantidade (soma exata por BigInt sobre a sequência)
  const somarSeq = (seq: string, delta: number): string =>
    String(BigInt(seq.replace(/^0+(?=\d)/, "")) + BigInt(delta)).padStart(seq.length, "0");
  const fimPotencial = somarSeq(seqAtual, qty);
  const teto = tetoDe(tipo);
  const excedeTeto =
    fimPotencial.length > tipo.digitos ||
    fimPotencial.padStart(tipo.digitos, "0") > teto.padStart(tipo.digitos, "0");
  if (excedeTeto) {
    return {
      erro: `A faixa excede o teto do tipo ${tipo.descricao} (teto ${formatarNumeroBrinco(codigoTipo, teto)}) — o número projetado (${formatarNumeroBrinco(codigoTipo, montar(fimPotencial))}) vai além do espaço disponível.`,
    };
  }
  return { inicio: montar(inicioFaixa), fim: montar(fimPotencial), numeroProjetado: montar(fimPotencial) };
}

// CR-042/S-A — barreira de sobreposição: valida o intervalo [inicio..fim] contra TODAS as
// faixas existentes do MESMO tipo (PNIB, INTERNA e as legadas em circulação — modo "Antigo").
// Strings de mesmo comprimento → comparação lexicográfica segura. Retorna a faixa colidente
// (start/end/origem) para as chamadas comporem a mensagem do seu fluxo, ou null quando livre.
function colisaoFaixaNoTipo(
  codigoTipo: string,
  inicio: string,
  fim: string,
  ranges: { tipo: string; start: string; end: string; origem: string }[],
): { start: string; end: string; origem: string } | null {
  const alvo = (v: string) => v.replace(/\D/g, "");
  const i = alvo(inicio);
  const f = alvo(fim);
  for (const r of ranges) {
    if (r.tipo !== codigoTipo) continue;
    const rs = alvo(r.start);
    const re = alvo(r.end);
    if (i <= re && f >= rs) return { start: r.start, end: r.end, origem: r.origem };
  }
  return null;
}

// CR-043 — TODAS as interseções do intervalo [inicio..fim] com as faixas do tipo (o primo
// plural de colisaoFaixaNoTipo): o desfecho estruturado da colisão (CR-043) precisa de cada
// trecho colidente para marcar as faixas e compor os avisos do outbox. Interseções são
// disjuntas entre si (a régua é partição) — a soma dos tamanhos não conta brinco duas vezes.
function colisoesFaixaNoTipo(
  codigoTipo: string,
  inicio: string,
  fim: string,
  ranges: { tipo: string; start: string; end: string; origem: string }[],
): { faixaStart: string; inicio: string; fim: string; origem: string }[] {
  const alvo = (v: string) => v.replace(/\D/g, "");
  const i = alvo(inicio);
  const f = alvo(fim);
  if (!i || !f) return [];
  const saidas: { faixaStart: string; inicio: string; fim: string; origem: string }[] = [];
  for (const r of ranges) {
    if (r.tipo !== codigoTipo) continue;
    const rs = alvo(r.start);
    const re = alvo(r.end);
    if (i <= re && f >= rs) {
      saidas.push({
        faixaStart: r.start,
        inicio: i < rs ? rs : i,
        fim: f > re ? re : f,
        origem: r.origem,
      });
    }
  }
  return saidas.sort((a, b) => (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0));
}

// CR-043 — tamanho de um trecho (cru, só dígitos): números de 14/15 dígitos cabem no Number
// (2^53 ≈ 9e15) — mesma aritmética dos pieces (qty = fim − ini + 1).
function tamanhoTrecho(inicio: string, fim: string): number {
  return Number(fim) - Number(inicio) + 1;
}

// CR-043 — complemento do intervalo [inicio..fim] fora dos trechos colidentes (disjuntos e
// ordenados): os segmentos LIVRES do retorno do PNIB que entram na régua como faixa PNIB
// normal (a parte não-colidente).
function trechosLivresDoIntervalo(
  inicio: string,
  fim: string,
  colisoes: { inicio: string; fim: string }[],
): { inicio: string; fim: string }[] {
  const livres: { inicio: string; fim: string }[] = [];
  let cursor = inicio;
  for (const c of colisoes) {
    if (c.inicio > cursor) livres.push({ inicio: cursor, fim: somarSeqBrinco(c.inicio, -1) });
    if (c.fim >= cursor) cursor = somarSeqBrinco(c.fim, 1);
  }
  if (cursor <= fim) livres.push({ inicio: cursor, fim });
  return livres;
}

// CR-043 — trechos de faixas MARCADAS (sincronizadaPnib) intersectando [inicio..fim]: base
// da sincronização contínua — toda movimentação de custódia cujo intervalo toca um trecho
// sincronizado gera entrada no outbox com o trecho REAL intersectado (payload honesto).
function trechosSincronizados(
  faixas: FaixaNumeracao[],
  inicio: string,
  fim: string,
): { faixaStart: string; inicio: string; fim: string }[] {
  const alvo = (v: string) => v.replace(/\D/g, "");
  const i = alvo(inicio);
  const f = alvo(fim);
  if (!i || !f) return [];
  const trechos: { faixaStart: string; inicio: string; fim: string }[] = [];
  for (const fx of faixas) {
    if (!fx.sincronizadaPnib) continue;
    const s = alvo(fx.start);
    const e = alvo(fx.end);
    if (i <= e && f >= s) {
      trechos.push({
        faixaStart: fx.start,
        inicio: i < s ? s : i,
        fim: f > e ? e : f,
      });
    }
  }
  return trechos;
}

// CR-043 — próxima sequence do outbox (ids textuais OB-NNNN — derivados do máximo atual,
// sem contador persistido separado).
function maiorSeqOutbox(itens: OutboxPnibItem[]): number {
  return itens.reduce((m, o) => Math.max(m, Number(o.id.replace(/\D/g, "")) || 0), 0);
}

// CR-042 — montagem de faixa a partir de um INÍCIO informado (retorno do PNIB simulado e
// override opcional da geração interna): valida formato cru por tipo (dígitos, tamanho e
// prefixo do catálogo) e deriva o fim = início + qty − 1 (soma por BigInt com padding).
function faixaDeInicio(
  codigoTipo: string,
  inicio: string,
  qty: number,
): { inicio: string; fim: string } | { erro: string } {
  const tipo = TIPOS_BRINCO.find((e) => e.codigo === codigoTipo);
  if (!tipo) return { erro: "Tipo de brinco inválido." };
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) {
    return { erro: "Informe a quantidade (número inteiro maior que zero)." };
  }
  const cru = inicio.replace(/\D/g, "");
  if (cru.length !== tipo.digitos) {
    return { erro: `O início da faixa deve ter ${tipo.digitos} dígitos no padrão ${tipo.descricao}.` };
  }
  if (!cru.startsWith(tipo.prefixo)) {
    return { erro: `O início da faixa deve começar com o prefixo ${tipo.prefixo} do tipo escolhido.` };
  }
  return { inicio: cru, fim: somarSeqBrinco(cru, qty - 1) };
}

// Rótulo do tipo do brinco pelo catálogo fixo de tipos — códigos legados
function labelTipoBrinco(tipo: string): string {
  if (tipo === "SISBOV") return "Nacional · SISBOV";
  if (tipo === "INTERNACIONAL") return "Internacional";
  return tipo;
}

// Quantidade da cadeia é INTEIRO > 0 (produção, envio, solicitações de numeração e pedidos):
// rejeita vazio, não-numérico, ≤ 0 e não-inteiro (ex.: 10,5). Utilitária compartilhada —
// PRÉ-REQUISITO de formato antes das checagens de estoque/guarda (ERR-055, déficit,
// concedida). Retorna a mensagem de erro ou null quando a quantidade é válida.
function qtdInvalida(valor: string, rotulo = "quantidade"): string | null {
  const cru = valor.trim();
  const n = Number(cru);
  if (!cru || !Number.isFinite(n)) return `Informe a ${rotulo} (maior que zero).`;
  if (n <= 0) return `A ${rotulo} deve ser maior que zero.`;
  if (!Number.isInteger(n)) return `A ${rotulo} deve ser um número inteiro.`;
  return null;
}

// RN-003 (CR-016/CR-017): pedido da fábrica com origem e ciclo de produção
type PedidoFabrica = {
  id: number;
  store: string;
  city: string;
  origem: "LOJA" | "SEAPI";
  tipo: string;
  qty: number;
  date: string;
  situacao: "PENDENTE" | "EM_PRODUCAO" | "ENVIADO" | "CONCLUIDO" | "RECUSADO";
  motivoRecusa?: string;
  // CR-041/D-6a: origem da recusa pós-envio — o destinatário recusa na chegada (conferência)
  // ou a SEAPI recusa em trânsito — estado honesto de quem recusou, exibido na trilha
  recusaOrigem?: "DESTINATARIO" | "SEAPI";
  destinoSede: boolean;
};

// store = ATOR CANÔNICO do catálogo (dominio.ts — TIPOS_ATOR.ator): o badge de origem do
// pedido na fábrica (origemTipoAtor) casa o store contra o catálogo — nome fora dele cai no
// fallback de nome cru. Seeds alinhados ao catálogo (04/12/2026): "Cooperativa Campos de Cima"
// → "Cooperativa Agropecuária Vale do Verde" (tipo cooperativa) e "Casa Rural Missões Ltda."
// → "Agropecuária Pampa Sul Ltda." (tipo loja — casa agropecuária).
const pedidosFabricaSeed: PedidoFabrica[] = [
  {
    id: 47,
    store: "Agropecuária Pampa Sul Ltda.",
    city: "Pelotas/RS",
    origem: "LOJA",
    tipo: "INTERNACIONAL",
    qty: 240,
    date: "12/06/2025",
    situacao: "PENDENTE",
    destinoSede: false,
  },
  {
    id: 46,
    store: "Cooperativa Agropecuária Vale do Verde",
    city: "Vacaria/RS",
    origem: "LOJA",
    tipo: "SISBOV",
    qty: 500,
    date: "11/06/2025",
    situacao: "EM_PRODUCAO",
    destinoSede: false,
  },
  {
    id: 48,
    store: "Prefeitura Municipal de Bagé",
    city: "Bagé/RS",
    origem: "SEAPI",
    tipo: "SISBOV",
    qty: 380,
    date: "18/06/2025",
    situacao: "PENDENTE",
    destinoSede: false,
  },
  {
    id: 45,
    store: "Estoque central SDA",
    city: "Porto Alegre/RS",
    origem: "SEAPI",
    tipo: "INTERNACIONAL",
    qty: 380,
    date: "10/06/2025",
    situacao: "PENDENTE",
    destinoSede: true,
  },
  {
    id: 42,
    store: "Agropecuária Pampa Sul Ltda.",
    city: "Santo Ângelo/RS",
    origem: "LOJA",
    tipo: "INTERNACIONAL",
    qty: 120,
    date: "08/06/2025",
    situacao: "ENVIADO",
    destinoSede: false,
  },
  {
    id: 40,
    store: "Cooperativa Agropecuária Vale do Verde",
    city: "Vacaria/RS",
    origem: "LOJA",
    tipo: "SISBOV",
    qty: 300,
    date: "02/06/2025",
    situacao: "CONCLUIDO",
    destinoSede: false,
  },
];

// RN-013 (ADR-038): trilha de transição por ator — append-only no produto, lista no protótipo
type EventoTransicao = {
  id: number;
  ator: string;
  evento: "Agendamento" | "Inventário pré" | "Ligação" | "Verificação" | "Reversão";
  executor: string;
  contagens: string;
  data: string;
  motivo?: string;
};

let transicaoSeq = 0;
function eventoTransicao(
  ator: string,
  evento: EventoTransicao["evento"],
  contagens: string,
  data: string,
  motivo?: string,
): EventoTransicao {
  transicaoSeq += 1;
  return { id: transicaoSeq, ator, evento, executor: "seapi.transicao", contagens, data, motivo };
}

const trilhaTransicaoSeed: EventoTransicao[] = [
  eventoTransicao("Paulo Renato Dornelles", "Ligação", "0 custódias · 0 itens — ligação direta", "18/06/2025"),
  eventoTransicao("Antônio Carlos Silveira", "Ligação", "2 custódias · 120 itens", "02/06/2025"),
  eventoTransicao("Agropecuária Pampa Sul Ltda.", "Verificação", "6 custódias · 473 itens — idêntica ao inventário", "02/03/2025"),
  eventoTransicao("Agropecuária Pampa Sul Ltda.", "Ligação", "6 custódias · 473 itens", "02/03/2025"),
  eventoTransicao("Agropecuária Pampa Sul Ltda.", "Inventário pré", "6 custódias · 473 itens", "28/02/2025"),
  eventoTransicao("Agropecuária Pampa Sul Ltda.", "Agendamento", "janela em 02/03/2025", "25/02/2025"),
];

function pedidosSdaSeed(): PedidoSda[] {
  return [
    {
      id: 1,
      ator: "Agropecuária Pampa Sul Ltda.",
      municipio: "Pelotas",
      atendente: "Marina Duarte",
      tipo: "LOJA AGROPECUÁRIA · Ligado no novo",
      qtd: 360,
      tipoBrinco: "INTERNACIONAL",
      situacao: "SOLICITADO",
      data: "16/06/2025",
      mov: null,
      fila: "pedido",
      aprovador: "SEAPI",
      origem: "ATOR",
      motivo: null,
    },
    {
      id: 5,
      ator: "Agropecuária Pampa Sul Ltda.",
      municipio: "Pelotas",
      atendente: "Marina Duarte",
      tipo: "LOJA AGROPECUÁRIA · Ligado no novo",
      qtd: 600,
      tipoBrinco: "INTERNACIONAL",
      situacao: "SOLICITADO",
      data: "05/06/2025",
      mov: null,
      fila: "pedido",
      aprovador: "SEAPI",
      origem: "ATOR",
      motivo: null,
    },
    {
      id: 2,
      ator: "Prefeitura Municipal de Bagé",
      municipio: "Bagé",
      atendente: null,
      tipo: "PREFEITURA · Ligado no novo",
      qtd: 380,
      tipoBrinco: "SISBOV",
      situacao: "ENVIADO",
      data: "15/06/2025",
      mov: "#LAN-2025-1847",
      fila: "pedido",
      aprovador: "SEAPI",
      origem: "ATOR",
      motivo: null,
    },
    {
      id: 3,
      ator: "João Pedro Fagundes",
      municipio: "Dom Pedrito",
      atendente: null,
      tipo: "PRODUTOR · Ligado no novo",
      qtd: 60,
      tipoBrinco: "INTERNACIONAL",
      situacao: "CONCLUIDO",
      data: "14/06/2025",
      mov: "#LAN-2025-1842",
      fila: "pedido",
      aprovador: "SEAPI",
      origem: "ATOR",
      motivo: null,
    },
    {
      id: 4,
      ator: "Comercial Rural Tradição Ltda.",
      municipio: "Santa Maria",
      atendente: "Carlos Menezes",
      tipo: "LOJA AGROPECUÁRIA · Ligado no novo",
      qtd: 240,
      tipoBrinco: "INTERNACIONAL",
      situacao: "RECUSADO",
      data: "13/06/2025",
      mov: null,
      fila: "pedido",
      aprovador: "SEAPI",
      origem: "ATOR",
      motivo:
        "Estoque central sem posição para o tipo solicitado — recomendação: agendar para o próximo atendimento semanal.",
    },
    {
      id: 7,
      ator: "Prefeitura Municipal de Bagé",
      municipio: "Bagé",
      atendente: null,
      tipo: "TRANSFERÊNCIA · PREFEITURA → Habilitado",
      qtd: 20,
      tipoBrinco: "INTERNACIONAL",
      situacao: "SOLICITADO",
      data: "18/06/2025",
      mov: null,
      fila: "movimentacao",
      aprovador: "SEAPI",
      origem: "ATOR",
      motivo: null,
    },
    {
      id: 6,
      ator: "Cooperativa Agropecuária Vale do Verde",
      municipio: "Lajeado",
      atendente: null,
      tipo: "TRANSFERÊNCIA · COOPERATIVA_LEITE → Habilitado",
      qtd: 15,
      tipoBrinco: "SISBOV",
      situacao: "SOLICITADO",
      data: "18/06/2025",
      mov: null,
      fila: "movimentacao",
      aprovador: "SEAPI",
      origem: "ATOR",
      motivo: null,
    },
  ];
}

// PerfilCatalogo / PerfilRegras / RegraFluxo vivem em dominio.ts (fonte única — importados)

type AuditoriaMatrizRow = {
  data: string;
  usuario: string;
  perfil: string;
  celula: string;
  de: string;
  para: string;
};

// Histórico inicial da auditoria da matriz (RN-029) — rastro imutável, mais recente primeiro
const AUDITORIA_SEED: AuditoriaMatrizRow[] = [
  { data: "25/11 09:12", usuario: "victor.souza", perfil: "Produtor", celula: "Venda · Enviar", de: "Bloqueado", para: "Livre" },
  { data: "25/11 08:47", usuario: "seapi.fiscal", perfil: "Cooperativa de Leite", celula: "Transferência · Enviar", de: "Livre", para: "Escopo · 1 ator" },
  { data: "24/11 16:05", usuario: "victor.souza", perfil: "Habilitado", celula: "Venda · Receber", de: "Livre", para: "Com aprovação · destinatário" },
  { data: "24/11 15:58", usuario: "seapi.fiscal", perfil: "Fábrica de brincos", celula: "Abastecimento · Enviar", de: "Bloqueado", para: "Livre" },
];

// Catálogo inicial de perfis de estocador — fonte única para a tela de regras e os filtros do dashboard
const PERFIS_INICIAIS: PerfilCatalogo[] = [
  { code: "LOJA_AGROPECUARIA", desc: "Varejo do agro: vende brincos ao produtor rural no balcão, com leitura do código no ato da venda", holders: 2 },
  { code: "CREDENCIADO", desc: "Estocador credenciado pela SEAPI: mantém estoque próprio e registra lançamentos com os demais titulares da cadeia", holders: 2 },
  { code: "PREFEITURA", desc: "Estoque público municipal: brincos para programas e demandas do município", holders: 1 },
  { code: "COOPERATIVA_LEITE", desc: "Integradora de cooperativa de leite: centraliza brincos para os produtores associados da bacia leiteira", holders: 1 },
  { code: "INSPETORIA", desc: "Unidade da Defesa Agropecuária no município-sede: serviço veterinário oficial com estoque próprio", holders: 0 },
  { code: "POSTO", desc: "Unidade de atendimento da Defesa Agropecuária, vinculada a uma Inspetoria (IDA): atende o produtor na região e se abastece pela IDA de origem", holders: 0 },
  { code: "SEAPI", desc: "Estoque central da Secretaria: mantém o estoque oficial e governa as regras da cadeia de custódia", holders: 1 },
  { code: "FABRICA", desc: "Produz os brincos e declara o envio — o produzido nasce sob CUSTÓDIA da fábrica (CR-041/D-3): Disponível para envio ou Reservado em trânsito até o recebimento", holders: 1 },
  { code: "PRODUTOR", desc: "Fim da linha da custódia: recebe os brincos para aplicar nos animais da produção rural", holders: 1 },
];

// Catálogo único de tipos de ator — TIPOS_ATOR em dominio.ts é a fonte (id/perfil/rótulos/
// ator titular/recebe). Alias compatível: todos os call sites de `roles` continuam iguais.
const roles: { id: Role; label: string; detail: string }[] = TIPOS_ATOR;

const nav: Record<Role, { id: Page; label: string; icon: string }[]> = {
  seapi: [
    { id: "estoque", label: "Estoque", icon: "box" },
    { id: "historico", label: "Lançamentos", icon: "history" },
    { id: "pedidos-sda", label: "Pedidos", icon: "request" },
    { id: "habilitacao", label: "Gestão de estocadores", icon: "users" },
    { id: "fabricas", label: "Agropecuárias e Fábricas", icon: "factory" },
    { id: "numeracao", label: "Gestão de numeração", icon: "hash" },
    { id: "automacoes", label: "Automações de geração", icon: "document" },
  ],
  loja: [
    { id: "estoque", label: "Meu estoque", icon: "box" },
    // "Venda de Brincos" saiu do menu (09/12/2026): a venda é declarada INLINE no passo
    // "Comprador" da tela Enviar brincos — a tela dedicada (/venda) foi removida.
    { id: "meus-atendentes", label: "Meus atendentes", icon: "users" },
    { id: "historico", label: "Lançamentos", icon: "history" },
    { id: "solicitar", label: "Pedidos", icon: "request" },
  ],
  pf: [
    { id: "estoque", label: "Meu estoque", icon: "box" },
    { id: "historico", label: "Lançamentos", icon: "history" },
  ],
  prefeitura: [
    { id: "estoque", label: "Meu estoque", icon: "box" },
    { id: "solicitar", label: "Pedidos", icon: "request" },
    { id: "historico", label: "Lançamentos", icon: "history" },
  ],
  cooperativa: [
    { id: "estoque", label: "Meu estoque", icon: "box" },
    { id: "solicitar", label: "Pedidos", icon: "request" },
    { id: "historico", label: "Lançamentos", icon: "history" },
  ],
  ida: [
    { id: "estoque", label: "Meu estoque", icon: "box" },
    { id: "historico", label: "Lançamentos", icon: "history" },
  ],
  posto: [
    { id: "estoque", label: "Meu estoque", icon: "box" },
    { id: "historico", label: "Lançamentos", icon: "history" },
  ],
  fabrica: [
    { id: "estoque", label: "Meu estoque", icon: "box" },
    { id: "pedidos", label: "Pedidos", icon: "request" },
    { id: "numeracao-solicitada", label: "Solicitar faixa de numeração", icon: "hash" },
    { id: "historico", label: "Lançamentos", icon: "history" },
  ],
  produtor: [
    { id: "estoque", label: "Meu estoque", icon: "box" },
    { id: "historico", label: "Lançamentos", icon: "history" },
  ],
};

// Papéis que tinham "Recebimento" no menu antes do refinamento 03/12 — derivados do
// catálogo único (TIPOS_ATOR.recebe) em dominio.ts (importado — PAPEIS_COM_RECEBIMENTO).

// Ator titular de cada role — derivado do catálogo único em dominio.ts (atorPorRole).

// Papel logado → código do perfil na matriz RN-012 — derivado do catálogo único em
// dominio.ts (perfilPorRole); telas derivadas leem a célula do perfil do logado (RN-033).

const pageMeta: Record<Page, [string, string]> = {
  estoque: ["Estoque", "Consulte os brincos sob custódia e suas situações."],
  recebimento: [
    "Recebimento com leitor",
    "Leia os códigos inicial e final de cada caixa para creditar a faixa no estoque.",
  ],
  historico: [
    "Histórico de lançamentos",
    "Rastreabilidade completa das entradas e saídas de brincos.",
  ],
  habilitacao: [
    "Gestão de estocadores",
    "Habilite pessoas físicas e jurídicas como estocadores, gerencie atendentes e os perfis com suas regras de fluxo.",
  ],
  fabricas: [
    "Agropecuárias e Fábricas",
    "Cadastre as pessoas jurídicas do subsistema — agropecuárias (lojas) e fábricas de brincos — e gerencie os atendentes habilitados por CPF.",
  ],
  "meus-atendentes": [
    "Meus atendentes",
    "Habilite os atendentes da sua loja por CPF — cada atendente opera em nome da PJ.",
  ],
  "meus-atendentes-novo": [
    "Alocar atendente",
    "Busque a pessoa física na base do portal por CPF ou nome e confirme o vínculo — o atendente opera em nome da PJ logada.",
  ],
  "pedidos-sda": [
    "Pedidos",
    "Pedidos de brincos ao estoque central e à fabricação — registre, atenda do estoque ou encaminhe à fabricação.",
  ],
  "pedidos-sda-novo": [
    "Novo pedido de brincos",
    "Registre o pedido de um ator com a origem dos brincos definida no registro — pedido registrado pela SEAPI dispensa aprovação.",
  ],
  "numeracao-solicitada": [
    "Numerações solicitadas à SEAPI",
    "Quando o estoque interno não cobre um pedido, solicite numeração: a SEAPI concede a faixa para a quantidade e você produz com ela.",
  ],
  numeracao: ["Gestão de numeração", "Controle as faixas emitidas pelo PNIB ou internamente."],
  automacoes: [
    "Automações de geração",
    "Configure quando e como o sistema gera faixas automaticamente — origem PNIB ou interna, tipo e atores atendidos.",
  ],
  pedidos: ["Pedidos", "Pedidos aguardando produção e declaração de envio."],
  solicitar: ["Pedidos", "Seus pedidos de brincos à fábrica ou à SEAPI — acompanhe o atendimento."],
  enviar: [
    "Enviar brincos",
    "Declare os lançamentos de saída da sua custódia — os tipos disponíveis derivam da matriz de perfis do seu papel (RN-033).",
  ],
};

function pageTitle(role: Role, page: Page): string {
  if (role === "seapi" && page === "estoque") return "Estoque — gestão";
  return pageMeta[page][0];
}

// pageSubtitle removida — o padrão Vacinação não repete subtítulo institucional na casca
// (um título por página, no header da tela; subtítulos saíram de todas as páginas).

// movimentosEnvioDoPerfil / leitorExigidoNaOrigem vivem em dominio.ts (fonte única,
// importados) — consultas derivadas da matriz vigente, call sites preservados.

const stockBase = [
  {
    start: "076210077200001",
    end: "076210077200240",
    qty: 240,
    status: "Disponível",
    source: "Abastecimento em 16/06/2025",
    fabricante: "Identifica Brasil S.A.",
  },
  {
    start: "076210077200241",
    end: "076210077200330",
    qty: 90,
    status: "Disponível",
    source: "Abastecimento em 02/06/2025",
    fabricante: "Identifica Brasil S.A.",
  },
  {
    start: "076210077200331",
    end: "076210077200365",
    qty: 35,
    status: "Disponível",
    source: "Abastecimento em 20/05/2025",
    fabricante: "Identifica Brasil S.A.",
  },
  {
    start: "076210077200366",
    end: "076210077200370",
    qty: 5,
    status: "Disponível",
    source: "Devolução em 05/06/2025",
    fabricante: "Identifica Brasil S.A.",
  },
  {
    start: "076210077200381",
    end: "076210077200415",
    qty: 35,
    status: "Disponível",
    source: "Abastecimento em 20/05/2025",
    fabricante: "Identifica Brasil S.A.",
  },
  {
    start: "076210077200453",
    end: "076210077200520",
    qty: 68,
    status: "Disponível",
    source: "Abastecimento em 20/05/2025",
    fabricante: "Identifica Brasil S.A.",
  },
];

const producerStock = [
  {
    start: "076210077200371",
    end: "076210077200375",
    qty: 5,
    status: "Disponível",
    source: "Compra em 28/05/2025",
    fabricante: "Identifica Brasil S.A.",
  },
  {
    start: "076210077200376",
    end: "076210077200380",
    qty: 5,
    status: "Usado",
    source: "Compra em 28/05/2025",
    fabricante: "Identifica Brasil S.A.",
  },
  {
    start: "076210077200441",
    end: "076210077200452",
    qty: 12,
    status: "Disponível",
    source: "Compra em 14/06/2025",
    fabricante: "Identifica Brasil S.A.",
  },
];
// Espalhamento das faixas nos titulares — pedaços de cada faixa e onde estão (Opção 3, estado único)
// SISBOV: custódias 14 dígitos, partição da faixa 10543005700501-2200 (sem sobreposição entre titulares);
// INTERNACIONAL (0762100772…): os brincos produzidos pela fábrica foram distribuídos aos titulares —
// a custódia dos BRINCOS fica com eles (a FAIXA teve destino a fábrica — CR-021)
// CR-041 (D-3/D-4): a fábrica TEM custódia do produzido — pieces novas com campos OPCIONAIS
// (sobrevivem ao F5 via clonarProfundo; o seed não ganha pieces de fábrica — a custódia da
// fábrica nasce VAZIA e se povoa pela produção na demo). `reservada` é a marca de reserva
// em trânsito (linha aberta marcada — não-disponível, padrão RN-033), com a trilha em
// `reserva` (pedido, destino, desde); `data`/`faixaStart` amarram a piece ao segmento
// produzido de origem (fonte da reintegração na recusa/devolução — D-7a).
// CR-045 (D-1): `perdida` é a marca da PERDA recuperável — a linha fica ABERTA no declarante
// (não-disponível, mesmo padrão RN-033/reserva) com `perdidaDesde` para a trilha ("perdido
// desde..."); o achado remove a marca (volta a Disponível) e o cancelamento fecha a linha.
type PecaCustodia = {
  titular: string;
  s1: string;
  s2: string;
  qty: number;
  note: string;
  data?: string;
  faixaStart?: string;
  reservada?: boolean;
  reserva?: { pedidoId: number; destino: string; desde: string };
  perdida?: boolean;
  perdidaDesde?: string;
};

const faixaPieces: Record<string, PecaCustodia[]> = {
  "10543005700501": [
    { titular: "Depósito central SEAPI", s1: "10543005700501", s2: "10543005701100", qty: 600, note: "abastecida 03/06" },
    { titular: "Depósito central SEAPI", s1: "10543005701101", s2: "10543005701300", qty: 200, note: "abastecida 05/06" },
    { titular: "Prefeitura Municipal de Bagé", s1: "10543005701301", s2: "10543005701700", qty: 400, note: "distribuída 12/05 — antiga" },
    { titular: "Antônio C. Silveira", s1: "10543005701701", s2: "10543005701800", qty: 100, note: "antiga" },
    { titular: "Depósito central SEAPI", s1: "10543005701801", s2: "10543005702200", qty: 400, note: "abastecida 09/06" },
  ],
  "076210077200001": [
    { titular: "Agropecuária Pampa Sul Ltda.", s1: "076210077200001", s2: "076210077200240", qty: 240, note: "abastecida 16/06" },
    { titular: "Agropecuária Pampa Sul Ltda.", s1: "076210077200241", s2: "076210077200330", qty: 90, note: "abastecida 02/06" },
    { titular: "Agropecuária Pampa Sul Ltda.", s1: "076210077200331", s2: "076210077200365", qty: 35, note: "abastecida 20/05" },
    { titular: "Agropecuária Pampa Sul Ltda.", s1: "076210077200366", s2: "076210077200370", qty: 5, note: "devolução do produtor 05/06" },
    { titular: "Agropecuária Pampa Sul Ltda.", s1: "076210077200381", s2: "076210077200415", qty: 35, note: "abastecida 20/05" },
    { titular: "Agropecuária Pampa Sul Ltda.", s1: "076210077200453", s2: "076210077200520", qty: 68, note: "abastecida 20/05" },
    { titular: "João Pedro Fagundes", s1: "076210077200371", s2: "076210077200375", qty: 5, note: "vendida 28/05" },
    { titular: "João Pedro Fagundes", s1: "076210077200376", s2: "076210077200380", qty: 5, note: "vendida 28/05 (aplicados)" },
    { titular: "João Pedro Fagundes", s1: "076210077200441", s2: "076210077200452", qty: 12, note: "vendida 14/06" },
    { titular: "Antônio C. Silveira", s1: "076210077200421", s2: "076210077200440", qty: 20, note: "transferida 12/06" },
  ],
  "076210077220001": [
    { titular: "Prefeitura Municipal de Bagé", s1: "076210077220001", s2: "076210077220400", qty: 400, note: "distribuída 12/05" },
    { titular: "Prefeitura Municipal de Bagé", s1: "076210077220401", s2: "076210077220560", qty: 160, note: "distribuída 28/05" },
  ],
};

// Restaura os pedaços persistidos NO objeto-módulo (mutação in place — as telas leem
// faixaPieces por referência durante o render; chamada na hidratação, seguida de re-render)
function restaurarFaixaPieces(pedacos: Record<string, PecaCustodia[]>) {
  for (const chave of Object.keys(faixaPieces)) delete faixaPieces[chave];
  for (const [chave, pedacosChave] of Object.entries(pedacos)) faixaPieces[chave] = pedacosChave;
}

// ── CR-041 — custódia da fábrica (D-3/D-4/D-6a/D-7a) ─────────────────────────────
// O titular de custódia da fábrica logada (catálogo dominio.ts — os pieces novos usam o
// nome exato; casamento por primeira palavra do contagemEstoqueAtor não colide com os
// seeds "Identifica Brasil S.A."/"Brinco Sul Indústria").
const FABRICA_CUSTODIA = atorPorRole.fabrica;

const hojeCurto = () => new Date().toLocaleDateString("pt-BR");

// Rótulo de destino do lançamento em trânsito da fábrica (D-4): produção para a sede entra
// na custódia central da SEAPI ("Depósito central SEAPI" — mesmo titular do estoque central
// no estado único); envio direto segue ao solicitante do pedido.
function destinoDoEnvio(order: PedidoFabrica): string {
  return order.destinoSede ? "Depósito central SEAPI" : order.store;
}

// Produção abre a custódia de cada brinco NA FÁBRICA (D-3 — modelo uniforme: produzir =
// entrar na fábrica, inclusive produção para estoque próprio sem pedido). Piece Disponível,
// amarrada ao segmento produzido (faixaStart) para reintegração e para a tabela §6.1.
function abrirCustodiaFabrica(
  faixaStart: string,
  ini: string,
  fim: string,
  qty: number,
  vinculo: string,
) {
  const data = hojeCurto();
  (faixaPieces[faixaStart] ??= []).push({
    titular: FABRICA_CUSTODIA,
    s1: ini,
    s2: fim,
    qty,
    note: `produção em ${data} — custódia da fábrica (${vinculo})`,
    data,
    faixaStart,
  });
}

// Declaração de envio = LANÇAMENTO com reserva (D-4): o trecho [ini..fim] sai da
// disponibilidade da custódia da fábrica e fica MARCADO em trânsito — a linha fica aberta
// com a marca (mesmo modelo da reserva RN-023). O trecho enviado pode atravessar MAIS DE
// UMA piece disponível (cortes parciais + reintegrações deixam pieces contíguas vizinhas) —
// cada sub-trecho intersectado vira uma piece reservada do mesmo pedido; a liberação
// (pedidoId) e a transferência (fechar+abrir) trabalham sobre o conjunto.
function reservarCustodiaFabrica(
  ini: string,
  fim: string,
  pedidoId: number,
  destino: string,
): void {
  const desde = hojeCurto();
  const nomeFabrica = FABRICA_CUSTODIA.split(" ")[0];
  for (const pieces of Object.values(faixaPieces)) {
    const alvos = pieces
      .filter(
        (p) =>
          !p.reservada &&
          p.titular.split(" ")[0] === nomeFabrica &&
          p.s1 <= fim &&
          ini <= p.s2,
      )
      .sort((a, b) => (a.s1 < b.s1 ? -1 : a.s1 > b.s1 ? 1 : 0));
    for (const p of alvos) {
      const trechoIni = p.s1 < ini ? ini : p.s1;
      const trechoFim = p.s2 > fim ? fim : p.s2;
      if (Number(trechoFim) < Number(trechoIni)) continue;
      const partes: PecaCustodia[] = [];
      if (p.s1 < trechoIni) {
        partes.push({
          titular: p.titular,
          s1: p.s1,
          s2: somarSeqBrinco(trechoIni, -1),
          qty: Number(trechoIni) - Number(p.s1),
          note: p.note,
          data: p.data,
          faixaStart: p.faixaStart,
        });
      }
      partes.push({
        titular: p.titular,
        s1: trechoIni,
        s2: trechoFim,
        qty: Number(trechoFim) - Number(trechoIni) + 1,
        note: `${p.note} — reservada em trânsito (pedido #${pedidoId})`,
        data: p.data,
        faixaStart: p.faixaStart,
        reservada: true,
        reserva: { pedidoId, destino, desde },
      });
      if (trechoFim < p.s2) {
        partes.push({
          titular: p.titular,
          s1: somarSeqBrinco(trechoFim, 1),
          s2: p.s2,
          qty: Number(p.s2) - Number(trechoFim),
          note: p.note,
          data: p.data,
          faixaStart: p.faixaStart,
        });
      }
      pieces.splice(pieces.indexOf(p), 1, ...partes);
    }
  }
}

// Recusa pós-envio (D-6a) — remove a marca de reserva dos brincos do pedido: a piece volta
// à DISPONIBILIDADE da fábrica com note de histórico (motivo + quem recusou — trilha D-7a).
// Devolve as pieces liberadas (faixaStart/intervalo) para a reintegração do segmento.
function liberarReservaFabrica(pedidoId: number, quem: string, motivo: string): PecaCustodia[] {
  const liberadas: PecaCustodia[] = [];
  for (const pieces of Object.values(faixaPieces)) {
    for (const p of pieces) {
      if (p.reservada && p.reserva?.pedidoId === pedidoId) {
        p.reservada = false;
        p.reserva = undefined;
        p.note = `${p.note.replace(/ — reservada em trânsito \(pedido #\d+\)/, "")} — RECUSADO por ${quem} em ${hojeCurto()} (motivo: ${motivo})`;
        liberadas.push(p);
      }
    }
  }
  return liberadas;
}

// Recebimento confirmado — fechar+abrir (§A.2): a custódia marcada da fábrica fecha e a
// custódia do destinatário abre Disponível no mesmo intervalo (a linha do titular sai).
// A transferência é POR LANÇAMENTO EM TRÂNSITO (intervalo [ini..fim] da linha concluída):
// um pedido pode ter vários lançamentos em trânsito — receber uma caixa conclui só a linha
// correspondente, e o restante do pedido segue reservado na fábrica.
function transferirCustodiaRecebida(
  pedidoId: number,
  destinatario: string,
  ini: string,
  fim: string,
): number {
  let qty = 0;
  for (const [chave, pieces] of Object.entries(faixaPieces)) {
    const alvos = pieces.filter(
      (p) =>
        p.reservada &&
        p.reserva?.pedidoId === pedidoId &&
        p.s1 >= ini &&
        p.s2 <= fim,
    );
    for (const p of alvos) {
      qty += p.qty;
      pieces.splice(pieces.indexOf(p), 1);
      (faixaPieces[chave] ??= []).push({
        titular: destinatario,
        s1: p.s1,
        s2: p.s2,
        qty: p.qty,
        note: `abastecida em ${hojeCurto()} — recebida da fábrica (pedido #${pedidoId})`,
        data: hojeCurto(),
        faixaStart: p.faixaStart,
      });
    }
  }
  return qty;
}

// ── CR-045 — PERDA recuperável (D-1) · ACHADO (D-2) · CANCELADO (D-3) ───────────────
// Helpers de estado único sobre faixaPieces (mesmo padrão de corte das pieces da
// reservarCustodiaFabrica: trechos parciais viram pieces novas nas bordas). O casamento
// de titular é pelo nome tolerante (mesmoTitular) + alias do estoque central SEAPI.
// Todas as operações ignoram pieces aplicadas (nota "aplicados") e reservadas em trânsito
// (não-disponíveis — RN-033): perdido/cancelado só alcança o que está sob posse efetiva.

// D-1 — PERDA recuperável: o trecho [ini..fim] na custódia do titular sai da DISPONIBILIDADE
// e fica MARCADO Perdido (linha aberta no declarante, padrão RN-033/reserva). A custódia
// NÃO fecha — o lançamento Perda registra a trilha e a piece carrega "perdido desde".
function marcarPerdidaCustodia(
  titular: string,
  ini: string,
  fim: string,
): void {
  const desde = hojeCurto();
  for (const pieces of Object.values(faixaPieces)) {
    const alvos = pieces
      .filter(
        (p) =>
          !p.reservada &&
          !p.perdida &&
          !p.note.includes("aplicados") &&
          mesmoTitular(p.titular, titular) &&
          p.s1 <= fim &&
          ini <= p.s2,
      )
      .sort((a, b) => (a.s1 < b.s1 ? -1 : a.s1 > b.s1 ? 1 : 0));
    for (const p of alvos) {
      const trechoIni = p.s1 < ini ? ini : p.s1;
      const trechoFim = p.s2 > fim ? fim : p.s2;
      if (Number(trechoFim) < Number(trechoIni)) continue;
      const partes: PecaCustodia[] = [];
      if (p.s1 < trechoIni) {
        partes.push({
          titular: p.titular,
          s1: p.s1,
          s2: somarSeqBrinco(trechoIni, -1),
          qty: Number(trechoIni) - Number(p.s1),
          note: p.note,
          data: p.data,
          faixaStart: p.faixaStart,
        });
      }
      partes.push({
        titular: p.titular,
        s1: trechoIni,
        s2: trechoFim,
        qty: Number(trechoFim) - Number(trechoIni) + 1,
        note: `${p.note} — perdido em ${desde}`,
        data: p.data,
        faixaStart: p.faixaStart,
        perdida: true,
        perdidaDesde: desde,
      });
      if (trechoFim < p.s2) {
        partes.push({
          titular: p.titular,
          s1: somarSeqBrinco(trechoFim, 1),
          s2: p.s2,
          qty: Number(p.s2) - Number(trechoFim),
          note: p.note,
          data: p.data,
          faixaStart: p.faixaStart,
        });
      }
      pieces.splice(pieces.indexOf(p), 1, ...partes);
    }
  }
}

// D-2 — ACHADO: o brinco foi encontrado — a marca Perdido sai do trecho (a piece volta a
// DISPOSIÇÃO do mesmo titular, sem passagem pela matriz). Devolve a quantidade achada
// (0 = nenhum trecho perdido no intervalo) e registra a trilha na própria piece.
function marcarAchadoCustodia(titular: string, ini: string, fim: string): number {
  let achados = 0;
  for (const pieces of Object.values(faixaPieces)) {
    for (const p of [...pieces]) {
      if (!p.perdida || !mesmoTitular(p.titular, titular)) continue;
      if (p.s1 < ini || fim < p.s2) continue; // só o trecho integral é achável no ato
      achados += p.qty;
      p.perdida = false;
      p.perdidaDesde = undefined;
      p.note = `${p.note} — encontrado em ${hojeCurto()} (de volta à custódia de ${titular})`;
    }
  }
  return achados;
}

// D-3 — CANCELADO: fecha a custódia do trecho DEFINITIVAMENTE (§A.2 fecha-sem-abrir) —
// a piece sai do estado (sem recebimento, sem volta). Alcance: trecho Disponível OU
// Perdido (o cancelamento fecha o perdido sem precisar do achado). Devolve a quantidade
// cancelada (0 = nada a cancelar no intervalo).
function cancelarCustodiaDefinitiva(titular: string, ini: string, fim: string): number {
  let cancelados = 0;
  for (const pieces of Object.values(faixaPieces)) {
    const alvos = pieces
      .filter(
        (p) =>
          !p.reservada &&
          !p.note.includes("aplicados") &&
          mesmoTitular(p.titular, titular) &&
          p.s1 <= fim &&
          ini <= p.s2,
      )
      .sort((a, b) => (a.s1 < b.s1 ? -1 : a.s1 > b.s1 ? 1 : 0));
    for (const p of alvos) {
      const trechoIni = p.s1 < ini ? ini : p.s1;
      const trechoFim = p.s2 > fim ? fim : p.s2;
      if (Number(trechoFim) < Number(trechoIni)) continue;
      cancelados += Number(trechoFim) - Number(trechoIni) + 1;
      const partes: PecaCustodia[] = [];
      if (p.s1 < trechoIni) {
        partes.push({
          titular: p.titular,
          s1: p.s1,
          s2: somarSeqBrinco(trechoIni, -1),
          qty: Number(trechoIni) - Number(p.s1),
          note: p.note,
          data: p.data,
          faixaStart: p.faixaStart,
          perdida: p.perdida,
          perdidaDesde: p.perdidaDesde,
        });
      }
      if (trechoFim < p.s2) {
        partes.push({
          titular: p.titular,
          s1: somarSeqBrinco(trechoFim, 1),
          s2: p.s2,
          qty: Number(p.s2) - Number(trechoFim),
          note: p.note,
          data: p.data,
          faixaStart: p.faixaStart,
          perdida: p.perdida,
          perdidaDesde: p.perdidaDesde,
        });
      }
      pieces.splice(pieces.indexOf(p), 1, ...partes);
    }
  }
  return cancelados;
}

// Linha NOVA do histórico para as saídas na posse do titular (CR-045 — Perda recuperável
// e Cancelado): id derivado do máximo vigente, data/hora do ato, destino "—", justificativa
// obrigatória no rastro (exibida no detalhe e na auditoria do lançamento).
function registrarLancamentoSaida(
  setMoves: React.Dispatch<React.SetStateAction<MovimentoHistorico[]>>,
  dados: {
    tipo: "Perda" | "Cancelado";
    titular: string;
    qtd: number;
    items: string;
    motivo: string;
  },
) {
  setMoves((prev) => [
    {
      id: Math.max(1800, ...prev.map((m) => m.id)) + 1,
      date: hojeCurto(),
      time: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      type: dados.tipo,
      from: dados.titular,
      to: "—",
      qty: dados.qtd,
      read: "—",
      state: "Concluído",
      used: false,
      items: dados.items,
      motivo: dados.motivo,
    },
    ...prev,
  ]);
}

// Reintegração do segmento (detalhe de implementação — D-7a): recusa/devolução devolvem os
// brincos ao disponível da fábrica, e os PRONTOS precisam cobri-los de novo (ERR-055
// derivado do estado). O segmento reintegrado carrega `reintegrado` — o saldo restante da
// faixa (saldoRestanteFaixa) o desconsidera, senão a faixa concedida teria saldo negativo.
function reintegrarSegmento(
  segmentos: SegmentoProduzido[],
  faixaStart: string | undefined,
  ini: string,
  fim: string,
): SegmentoProduzido[] {
  if (!faixaStart) return segmentos;
  return [
    ...segmentos,
    {
      id: Math.max(0, ...segmentos.map((s) => s.id)) + 1,
      faixaStart,
      tipo: (faixaStart.startsWith("105") ? "SISBOV" : "INTERNACIONAL") as SegmentoProduzido["tipo"],
      ini,
      fim,
      qty: Number(fim) - Number(ini) + 1,
      data: hojeCurto(),
      reintegrado: true,
    },
  ];
}

// CR-043 — faixa da régua com TIPO EXPLÍITO: a marca de sincronização PNIB (opcional) vive
// aqui — fatia aditiva (faixas antigas hidratam sem ela, padrão CR-042).
type FaixaNumeracao = {
  start: string;
  end: string;
  qty: number;
  tipo: "INTERNACIONAL" | "SISBOV";
  origem: "PNIB" | "Interna";
  // "Em distribuição" existe no fluxo manual de distribuição (distribuição parcial da faixa)
  situacao: "Disponível" | "Distribuída" | "Em distribuição";
  destino: string | null;
  dataCadastro: string;
  fonteInterna: boolean;
  criadoPor: string;
  modoGeracao: string;
  // CR-043 — dupla origem declarada: o PNIB devolveu números que JÁ existem nesta faixa
  // (colisão CR-042 com desfecho estruturado CR-043). Os brincos nossos permanecem; o trecho
  // colidente fica marcado e TODA movimentação de custódia que o intersectar entra no outbox
  // PNIB (sincronização contínua). O pool interno segue evitando a faixa (partição da régua
  // intacta — a marca não cria segunda faixa sobreposta).
  sincronizadaPnib?: boolean;
  sincronizadaPnibDesde?: string;
  sincronizadaPnibTrecho?: { inicio: string; fim: string };
};

const numberingRanges: FaixaNumeracao[] = [
  // Semântica oficial (ADR-037 emendado, PEND-003): INTERNACIONAL 076+2100772+seq 5 = 15 dígitos ·
  // SISBOV 105+4300570+seq 4 = 14 dígitos. Situações válidas: Disponível × Distribuída (§A.4);
  // destino de faixa é FÁBRICA (CR-021) — os brincos produzidos é que seguem aos titulares;
  // régua = partição (sem sobreposição de intervalos).
  { start: "10543005700001", end: "10543005700500", qty: 500, tipo: "SISBOV", origem: "Interna", situacao: "Distribuída", destino: "Brinco Sul Indústria", dataCadastro: "18/01/2024", fonteInterna: true, criadoPor: "Régua do programa (antiga)", modoGeracao: "Antigo" },
  { start: "076210077200001", end: "076210077210000", qty: 10000, tipo: "INTERNACIONAL", origem: "Interna", situacao: "Distribuída", destino: "Identifica Brasil S.A.", dataCadastro: "02/03/2025", fonteInterna: true, criadoPor: "Geração automática — reposição de estoque", modoGeracao: "Automática" },
  { start: "076210077210001", end: "076210077212000", qty: 2000, tipo: "INTERNACIONAL", origem: "PNIB", situacao: "Distribuída", destino: "Brinco Sul Indústria", dataCadastro: "15/02/2025", fonteInterna: false, criadoPor: "Autorização PNIB nº 038/2025 — SEAPI", modoGeracao: "Manual" },
  { start: "076210077220001", end: "076210077226000", qty: 6000, tipo: "INTERNACIONAL", origem: "Interna", situacao: "Distribuída", destino: "Identifica Brasil S.A.", dataCadastro: "05/05/2025", fonteInterna: true, criadoPor: "Ana R. Farias — SEAPI", modoGeracao: "Manual" },
  { start: "10543005700501", end: "10543005702200", qty: 1700, tipo: "SISBOV", origem: "Interna", situacao: "Distribuída", destino: "Identifica Brasil S.A.", dataCadastro: "01/06/2025", fonteInterna: true, criadoPor: "Geração automática — reposição de estoque", modoGeracao: "Automática" },
  { start: "076210077226001", end: "076210077230000", qty: 4000, tipo: "INTERNACIONAL", origem: "Interna", situacao: "Disponível", destino: null, dataCadastro: "12/06/2025", fonteInterna: true, criadoPor: "Carlos M. Duarte — SEAPI", modoGeracao: "Manual" },
  { start: "076210077230001", end: "076210077234000", qty: 4000, tipo: "INTERNACIONAL", origem: "PNIB", situacao: "Disponível", destino: null, dataCadastro: "20/06/2025", fonteInterna: false, criadoPor: "Autorização PNIB nº 121/2025 — SEAPI", modoGeracao: "Manual" },
  { start: "076210077234001", end: "076210077236000", qty: 2000, tipo: "INTERNACIONAL", origem: "PNIB", situacao: "Distribuída", destino: "Identifica Brasil S.A.", dataCadastro: "28/04/2025", fonteInterna: false, criadoPor: "Autorização PNIB nº 074/2025 — SEAPI", modoGeracao: "Manual" },
  { start: "10543005702201", end: "10543005706200", qty: 4000, tipo: "SISBOV", origem: "Interna", situacao: "Disponível", destino: null, dataCadastro: "12/06/2025", fonteInterna: true, criadoPor: "Carlos M. Duarte — SEAPI", modoGeracao: "Manual" },
];

// Recorte canônico das faixas concedidas à fábrica (situacao "Distribuída" + destino =
// titular da fábrica — MESMO recorte escrito pela concessão na NumeracaoFabricaPage).
// Ordenadas pela data de criação desc (mesma chave da listagem da Gestão de Numeração).
// Fonte da produção por faixa: cada faixa entra no seletor com seu SALDO RESTANTE
// (qty − Σ segmentos produzidos dela — ver saldoRestanteFaixa).
function faixasConcedidasDaFabrica(faixas: typeof numberingRanges, fabrica: string) {
  return faixas
    .filter((r) => r.situacao === "Distribuída" && r.destino === fabrica)
    .sort((a, b) => {
      const ka = chaveDataCadastro(a.dataCadastro);
      const kb = chaveDataCadastro(b.dataCadastro);
      if (ka !== kb) return kb < ka ? -1 : kb > ka ? 1 : 0;
      return 0;
    });
}

// Fábricas habilitadas para distribuição de faixas (o destino sempre é uma fábrica — ADR-035):
// promovidas a ESTADO de mundo (fatia `fabricas`) — o cadastro vivo é a tela de Cadastro de
// Fábricas e a nova fábrica passa a existir para todos os fluxos (autocomplete da distribuição,
// fila da fábrica). Seeds alinhados aos nomes antes mockados — faixaPieces/titularPorRole
// continuam casando ("Identifica Brasil S.A.", "Brinco Sul Indústria").

// Linha do histórico de lançamentos — forma única dos seeds; CR-045 acrescenta o tipo
// "Cancelado" (declarado no runtime) e `motivo` (justificativa obrigatória de Perda/
// Cancelado, exibida no detalhe e na auditoria do lançamento).
type MovimentoHistorico = {
  id: number;
  date: string;
  time: string;
  type: string;
  from: string;
  to: string;
  qty: number;
  read: string;
  state: string;
  used: boolean;
  items: string;
  link?: string;
  motivo?: string;
};

const initialMoves: MovimentoHistorico[] = [
  // Estocador municipal (Prefeitura de Bagé) — recebimento, transferências no município, perda e Animal Identificado
  {
    id: 1860,
    date: "18/06/2025",
    time: "10:41",
    type: "Abastecimento",
    from: "Estoque central SDA",
    to: "Prefeitura Municipal de Bagé",
    qty: 300,
    read: "2 códigos/caixa",
    state: "Concluído",
    used: false,
    items: "076210077200900 a 076210077201199",
  },
  {
    id: 1859,
    date: "17/06/2025",
    time: "16:05",
    type: "Transferência",
    from: "Prefeitura Municipal de Bagé",
    to: "Agropecuária Pampa Sul",
    qty: 120,
    read: "Faixa",
    state: "Concluído",
    used: false,
    items: "076210077200900 a 076210077201019",
  },
  {
    id: 1858,
    date: "17/06/2025",
    time: "15:22",
    type: "Transferência",
    from: "Prefeitura Municipal de Bagé",
    to: "Maria Inês Ferreira",
    qty: 60,
    read: "Unitária",
    state: "Concluído",
    used: false,
    items: "076210077201020 a 076210077201079",
  },
  {
    id: 1857,
    date: "16/06/2025",
    time: "11:48",
    type: "Perda",
    from: "Prefeitura Municipal de Bagé",
    to: "—",
    qty: 8,
    read: "—",
    state: "Concluído",
    used: false,
    items: "076210077201080 a 076210077201087",
  },
  {
    id: 1856,
    date: "15/06/2025",
    time: "09:30",
    type: "Animal Identificado",
    from: "Prefeitura Municipal de Bagé",
    to: "—",
    qty: 4,
    read: "—",
    state: "Concluído",
    used: false,
    items: "076210077201088 a 076210077201091",
  },
  // Fábrica (Identifica Brasil) — recebimento de numeração da SEAPI e envios a estocadores
  {
    id: 1855,
    date: "18/06/2025",
    time: "08:15",
    type: "Abastecimento",
    from: "Estoque central SDA",
    to: "Identifica Brasil S.A.",
    qty: 200,
    read: "Faixa",
    state: "Concluído",
    used: false,
    items: "105430055953128 a 105430055953327",
  },
  {
    id: 1854,
    date: "17/06/2025",
    time: "14:50",
    type: "Transferência",
    from: "Identifica Brasil S.A.",
    to: "Comercial Rural Tradição Ltda.",
    qty: 150,
    read: "2 códigos/caixa",
    state: "Concluído",
    used: false,
    items: "076210077201100 a 076210077201249",
  },
  // Cooperativa de Leite (Vale do Verde) — recebimento, transferência a credenciado e perda
  {
    id: 1853,
    date: "17/06/2025",
    time: "09:12",
    type: "Abastecimento",
    from: "Estoque central SDA",
    to: "Cooperativa Vale do Verde",
    qty: 180,
    read: "2 códigos/caixa",
    state: "Concluído",
    used: false,
    items: "105430055953328 a 105430055953507",
  },
  {
    id: 1852,
    date: "16/06/2025",
    time: "13:37",
    type: "Transferência",
    from: "Cooperativa Vale do Verde",
    to: "Antônio C. Silveira",
    qty: 90,
    read: "Faixa",
    state: "Concluído",
    used: false,
    items: "105430055953328 a 105430055953417",
  },
  {
    id: 1851,
    date: "15/06/2025",
    time: "08:44",
    type: "Perda",
    from: "Cooperativa Vale do Verde",
    to: "—",
    qty: 6,
    read: "—",
    state: "Concluído",
    used: false,
    items: "105430055953418 a 105430055953423",
  },
  // IDA — Inspetoria de Defesa Agropecuária
  {
    id: 1850,
    date: "16/06/2025",
    time: "10:20",
    type: "Abastecimento",
    from: "Estoque central SDA",
    to: "Inspetoria de Defesa Agropecuária",
    qty: 200,
    read: "2 códigos/caixa",
    state: "Concluído",
    used: false,
    items: "076210077201250 a 076210077201449",
  },
  {
    id: 1849,
    date: "15/06/2025",
    time: "14:03",
    type: "Transferência",
    from: "Inspetoria de Defesa Agropecuária",
    to: "Antônio C. Silveira",
    qty: 75,
    read: "Unitária",
    state: "Concluído",
    used: false,
    items: "076210077201250 a 076210077201324",
  },
  {
    id: 1848,
    date: "14/06/2025",
    time: "16:12",
    type: "Perda",
    from: "Inspetoria de Defesa Agropecuária",
    to: "—",
    qty: 3,
    read: "—",
    state: "Concluído",
    used: false,
    items: "076210077201325 a 076210077201327",
  },
  // EDA — Escritório de Defesa Agropecuária
  {
    id: 1846,
    date: "16/06/2025",
    time: "11:05",
    type: "Abastecimento",
    from: "Estoque central SDA",
    to: "Escritório de Defesa Agropecuária",
    qty: 150,
    read: "2 códigos/caixa",
    state: "Concluído",
    used: false,
    items: "105430055953508 a 105430055953657",
  },
  {
    id: 1845,
    date: "15/06/2025",
    time: "15:41",
    type: "Transferência",
    from: "Escritório de Defesa Agropecuária",
    to: "Agropecuária Pampa Sul",
    qty: 40,
    read: "Unitária",
    state: "Concluído",
    used: false,
    items: "105430055953508 a 105430055953547",
  },
  {
    id: 1844,
    date: "14/06/2025",
    time: "10:58",
    type: "Animal Identificado",
    from: "Escritório de Defesa Agropecuária",
    to: "—",
    qty: 5,
    read: "—",
    state: "Concluído",
    used: false,
    items: "105430055953548 a 105430055953552",
  },
  {
    id: 1847,
    date: "16/06/2025",
    time: "14:32",
    type: "Abastecimento",
    from: "Identifica Brasil S.A.",
    to: "Agropecuária Pampa Sul",
    qty: 240,
    read: "2 códigos/caixa",
    state: "Concluído",
    used: false,
    items: "076210077200001 a 076210077200240",
  },
  {
    id: 1841,
    date: "14/06/2025",
    time: "09:18",
    type: "Venda",
    from: "Agropecuária Pampa Sul",
    to: "João Pedro Fagundes",
    qty: 12,
    read: "Unitária",
    state: "Concluído",
    used: false,
    items: "076210077200441 a 076210077200452",
  },
  {
    id: 1836,
    date: "12/06/2025",
    time: "16:05",
    type: "Transferência",
    from: "Agropecuária Pampa Sul",
    to: "Antônio C. Silveira",
    qty: 20,
    read: "Faixa",
    state: "Concluído",
    used: true,
    items: "076210077200421 a 076210077200440",
  },
  {
    id: 1829,
    date: "10/06/2025",
    time: "11:41",
    type: "Perda",
    from: "Agropecuária Pampa Sul",
    to: "—",
    qty: 5,
    read: "Unitária",
    state: "Concluído",
    used: false,
    items: "076210077200416 a 076210077200420",
  },
  {
    id: 1815,
    date: "05/06/2025",
    time: "10:22",
    type: "Devolução",
    from: "João Pedro Fagundes",
    to: "Agropecuária Pampa Sul",
    qty: 5,
    read: "Sistema",
    state: "Concluído",
    used: false,
    items: "076210077200366 a 076210077200370",
    link: "#LAN-2025-1791",
  },
  {
    id: 1808,
    date: "03/06/2025",
    time: "17:05",
    type: "Animal Identificado",
    from: "Estoque central SDA",
    to: "—",
    qty: 4,
    read: "Sistema",
    state: "Concluído",
    used: false,
    items: "076210077200381 a 076210077200384",
  },
  {
    id: 1800,
    date: "01/06/2025",
    time: "09:47",
    type: "Estorno",
    from: "SEAPI — fiscal estadual",
    to: "Agropecuária Pampa Sul",
    qty: 20,
    read: "Sistema",
    state: "Concluído",
    used: false,
    items: "076210077220401 a 076210077220420",
  },
  {
    id: 1806,
    date: "02/06/2025",
    time: "11:12",
    type: "Abastecimento",
    from: "Identifica Brasil S.A.",
    to: "Agropecuária Pampa Sul",
    qty: 90,
    read: "2 códigos/caixa",
    state: "Concluído",
    used: false,
    items: "076210077200241 a 076210077200330",
  },
  {
    id: 1791,
    date: "28/05/2025",
    time: "15:40",
    type: "Venda",
    from: "Agropecuária Pampa Sul",
    to: "João Pedro Fagundes",
    qty: 15,
    read: "Unitária",
    state: "Concluído",
    used: false,
    items: "076210077200366 a 076210077200380",
  },
  {
    id: 1780,
    date: "20/05/2025",
    time: "09:05",
    type: "Abastecimento",
    from: "Identifica Brasil S.A.",
    to: "Agropecuária Pampa Sul",
    qty: 190,
    read: "2 códigos/caixa",
    state: "Concluído",
    used: false,
    items: "076210077200331 a 076210077200520",
  },
];

const SEAPI_LABEL = "SEAPI";

// Tipo de ator por titular — base dos rótulos de natureza na Rota da custódia (dados demonstrativos)
const tipoAtorPorNome: Record<string, string> = {
  "Identifica Brasil S.A.": "Fábrica de brincos",
  "Agropecuária Pampa Sul": "Loja Agropecuária",
  "João Pedro Fagundes": "Produtor rural",
  "Antônio C. Silveira": "Estocador habilitado (PF)",
  "SEAPI — fiscal estadual": "SEAPI — estoque central",
};
const tipoAtor = (nome: string) =>
  tipoAtorPorNome[nome] ?? (nome === "—" ? "—" : "Titular do estoque");

// Titular de custódia de cada papel — filtra o histórico por ator (dados demonstrativos).
// A SEAPI é a exceção: visão de governança, consulta a cadeia inteira (Opção 3 §4.6).
const titularPorRole: Record<Role, string> = {
  seapi: "SEAPI — fiscal estadual",
  loja: "Agropecuária Pampa Sul",
  pf: "Antônio C. Silveira",
  prefeitura: "Prefeitura Municipal de Bagé",
  cooperativa: "Cooperativa Vale do Verde",
  ida: "Inspetoria de Defesa Agropecuária",
  posto: "Escritório de Defesa Agropecuária",
  fabrica: "Identifica Brasil S.A.",
  produtor: "João Pedro Fagundes",
};

// CR-045 — titular de custódia do logado nas operações do estado único (perda/achado/
// cancelamento): a SEAPI custodia os pieces semeados como "Depósito central SEAPI"
// (alias canônico do estoque central — mesmo titular); os demais pelo ator do catálogo.
const titularCustodiaDoRole = (role: Role): string =>
  role === "seapi" ? "Depósito central SEAPI" : atorPorRole[role];

// Rótulo do titular NAS LINHAS do histórico (CR-045): os seeds usam as formas curtas
// ("Agropecuária Pampa Sul") e o filtro da tela de Lançamentos casa com igualdade exata
// — as linhas novas seguem a MESMA convenção; a SEAPI assina pelo estoque central real.
const rotuloLancamentoDoRole = (role: Role): string =>
  role === "seapi" ? "Depósito central SEAPI" : titularPorRole[role];

const initialRequests: RequestRecord[] = [
  {
    id: "0048",
    factory: SEAPI_LABEL,
    date: "18/06/2025",
    quantity: 240,
    status: "Pendente",
    updatedAt: "18/06/2025 às 15:42",
  },
  {
    id: "0047",
    factory: "Identifica Brasil S.A.",
    date: "12/06/2025",
    quantity: 240,
    status: "Pendente",
    updatedAt: "12/06/2025 às 10:18",
    tipoBrinco: "INTERNACIONAL",
  },
  {
    id: "0039",
    factory: "Brinco Sul Indústria Ltda.",
    date: "28/05/2025",
    quantity: 500,
    status: "Atendida",
    updatedAt: "02/06/2025 às 16:42",
    tipoBrinco: "SISBOV",
  },
  {
    id: "0031",
    factory: "Identifica Brasil S.A.",
    date: "02/05/2025",
    quantity: 120,
    status: "Recusada",
    updatedAt: "03/05/2025 às 09:27",
    tipoBrinco: "INTERNACIONAL",
  },
];

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    box: (
      <>
        <path d="m4 7 8-4 8 4-8 4-8-4Z" />
        <path d="m4 7 8 4 8-4v10l-8 4-8-4V7Z" />
        <path d="M12 11v10" />
      </>
    ),
    scan: (
      <>
        <path d="M3 6V4a1 1 0 0 1 1-1h2M18 3h2a1 1 0 0 1 1 1v2M21 18v2a1 1 0 0 1-1 1h-2M6 21H4a1 1 0 0 1-1-1v-2" />
        <path d="M7 8v8M10 8v8M14 8v8M17 8v8" />
      </>
    ),
    history: (
      <>
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
        <path d="M3 3v5h5M12 7v5l3 2" />
      </>
    ),
    users: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM17 11l2 2 4-4" />
      </>
    ),
    hash: (
      <>
        <path d="M5 9h14M4 15h14M10 3 8 21M16 3l-2 18" />
      </>
    ),
    sale: (
      <>
        <path d="M3 3h2l2.4 11.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.6L21 7H6M10 21h.01M18 21h.01" />
      </>
    ),
    request: (
      <>
        <path d="M12 3v12M7 10l5 5 5-5" />
        <path d="M5 21h14" />
      </>
    ),
    factory: (
      <>
        <path d="M3 21V9l6 3V9l6 3V5h6v16H3Z" />
        <path d="M7 17h2M13 17h2" />
      </>
    ),
    chevron: <path d="m9 18 6-6-6-6" />,
    activity: <path d="M22 12h-4l-3 9L9 3l-3 9H2" />,
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    alert: (
      <>
        <path d="M12 3 2 21h20L12 3Z" />
        <path d="M12 9v5M12 18h.01" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    transfer: (
      <>
        <path d="M17 3l4 4-4 4M3 7h18M7 21l-4-4 4-4M21 17H3" />
      </>
    ),
    trash: (
      <>
        <path d="M4 7h16M9 11v6M15 11v6M6 7l1 14h10l1-14M9 7V4h6v3" />
      </>
    ),
    eye: (
      <>
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
  };
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.box}
    </svg>
  );
}

function formatTag(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("105") && digits.length === 14) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 5)}.${digits.slice(5, 13)}-${digits.slice(13)}`;
  }
  // Total acima de 15 dígitos (padrões futuros) permanece íntegro na exibição — sem truncar
  const d = digits.length > 15 ? digits : digits.padEnd(15, "0").slice(0, 15);
  return `${d.slice(0, 3)}.${d.slice(3, 5)}.${d.slice(5, -1)}-${d.slice(-1)}`;
}

// DV do SISBOV — dígito verificador do número cru de 14 dígitos, módulo 11 com os
// multiplicadores documentados no legado (LEGACY_CONTEXT §SDA_BRINCO.NRO_BRINCO:
// {7,6,5,4,3,2,9,8,7,6,5,4,3,2}). A redução final segue o módulo 11 padrão
// (resto < 2 → 0; senão 11 − resto) — ponto aberto de confirmação com o cliente.
function dvSisbov(cru: string): string {
  const mult = [7, 6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d = cru.replace(/\D/g, "").slice(0, 14).padStart(14, "0");
  let soma = 0;
  for (let i = 0; i < 14; i++) soma += Number(d[i]) * mult[i];
  const resto = soma % 11;
  return String(resto < 2 ? 0 : 11 - resto);
}

// Tipo da numeração pelos dígitos (fallback quando o chamador não conhece o tipo)
function tipoDaNumeracao(valor: string): string {
  const d = valor.replace(/\D/g, "");
  if (d.startsWith("105") && d.length === 14) return "SISBOV";
  if (d.startsWith("076") && d.length === 15) return "INTERNACIONAL";
  return "";
}

// Formato de exibição POR TIPO de numeração (regra do operador: SISBOV tem DV;
// Internacional NÃO tem). Agrupamento próprio por tipo:
// · SISBOV (105): UM ÚNICO PONTO após o prefixo — o restante cru (11 dígitos:
//   estabelecimento + sequência) + DV após traço → 105.43005700001-6 (decisão 03/12)
// · INTERNACIONAL (076): UM ÚNICO PONTO após o prefixo — o restante cru, sem
//   demais agrupamentos e sem DV → 076.210077200241 (decisão do operador)
function formatarNumeroBrinco(tipo: string | undefined, valor: string): string {
  const d = valor.replace(/\D/g, "");
  const t = tipo || tipoDaNumeracao(valor);
  if (t === "SISBOV" && d.startsWith("105") && d.length === 14) {
    return `${d.slice(0, 3)}.${d.slice(3)}-${dvSisbov(d)}`;
  }
  if (t === "INTERNACIONAL" && d.startsWith("076") && d.length === 15) {
    return `${d.slice(0, 3)}.${d.slice(3)}`;
  }
  return formatTag(valor);
}

// Exibição em tela do número por tipo — DV do SISBOV em segmento próprio e destacado;
// Internacional renderizado sem segmento de DV. Usado na Gestão de Numeração e páginas
// da numeração (faixas, detalhe, auditoria, fábrica e solicitada).
function TagNumeroBrinco({ tipo, valor }: { tipo?: string; valor: string }) {
  const t = tipo || tipoDaNumeracao(valor);
  const d = valor.replace(/\D/g, "");
  if (t === "SISBOV" && d.startsWith("105") && d.length === 14) {
    return (
      <span
        className="num-brinco num-brinco--sisbov"
        title="Nacional · SISBOV — cru de 14 dígitos + dígito verificador (destacado)"
      >
        {d.slice(0, 3)}.{d.slice(3)}
        <span className="num-brinco-dv">-{dvSisbov(d)}</span>
      </span>
    );
  }
  if (t === "INTERNACIONAL" && d.startsWith("076") && d.length === 15) {
    return (
      <span
        className="num-brinco num-brinco--internacional"
        title="Internacional — 15 dígitos, sem dígito verificador"
      >
        {d.slice(0, 3)}.{d.slice(3)}
      </span>
    );
  }
  return <span className="num-brinco">{formatTag(valor)}</span>;
}

// Exibição dos códigos da tela de Recebimento — regra do operador: os DOIS padrões
// saem pelo formatador canônico por tipo (Internacional 076 → 076.210077200241,
// decisão 02/12; SISBOV 105 → 105.43005700001-6, decisão 03/12). Padrão fora do
// par conhecido segue o fallback de formatarNumeroBrinco. Validação segue sobre
// o valor cru; isso é display.
function formatarCodigoRecebimento(valor: string): string {
  return formatarNumeroBrinco(tipoDaNumeracao(valor), valor);
}

function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: string }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

function ModalShell({
  title,
  subtitle,
  children,
  onClose,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div className="modal-head">
          <div>
            <h2 id="modal-title">{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <div className="toast">
      <span className="toast-check">
        <Icon name="check" size={15} />
      </span>
      <div>
        <strong>Operação concluída</strong>
        <p>{message}</p>
      </div>
      <button onClick={onClose}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="page-skeleton" aria-label="Carregando conteúdo">
      <div className="skeleton-line short" />
      <div className="skeleton-line title" />
      <div className="skeleton-line medium" />
      <div className="skeleton-cards">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="skeleton-panel">
        <i />
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}

export default function Prototype() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const routeRole = params.role;
  const pathSegments = location.pathname.split("/").filter(Boolean);
  const isPedidoSdaFormPage =
    pathSegments.length === 3 && pathSegments[1] === "pedidos-sda" && pathSegments[2] === "novo";
  const isPedidoSdaDetailPage =
    pathSegments.length === 3 &&
    pathSegments[1] === "pedidos-sda" &&
    /^\d+$/.test(pathSegments[2] ?? "");
  const routePage = isPedidoSdaFormPage ? "pedidos-sda-novo" : pathSegments[1];
  const role: Role = roles.some((item) => item.id === routeRole) ? (routeRole as Role) : "loja";
  const [regras, setRegras] = useState(perfilRulesSeed);
  const navDoPapel = nav[role];
  // "enviar" não está no menu (acesso via botão "Novo lançamento" na tela de Lançamentos —
  // refinamento 03/12), mas segue sendo página válida do papel: entra em allowedPages pela
  // mesma derivação da matriz (RN-033) — ORIGEM ≠ BLOQUEIO; fábrica fora (ENVIO_FABRICA, CR-013).
  const podeEnviarNestePapel = podeEnviarPapel(role, regras);
  // "recebimento" também saiu do menu (refinamento 03/12 — dropdown no "Novo lançamento"),
  // mas segue página válida dos papéis que o tinham: mantém-se em allowedPages para a
  // guarda não expulsar /recebimento para o fallback (allowedPages[0] — estoque).
  const recebeNestePapel = temRecebimentoPapel(role);
  const allowedPages = [
    ...navDoPapel.map((item) => item.id),
    ...(podeEnviarNestePapel ? (["enviar"] as Page[]) : []),
    ...(recebeNestePapel ? (["recebimento"] as Page[]) : []),
  ];
  const page: Page = allowedPages.includes(routePage as Page)
    ? (routePage as Page)
    : isPedidoSdaFormPage
      ? "pedidos-sda"
      : allowedPages[0];
  const isMovementItemsPage =
    page === "historico" &&
    pathSegments.length === 4 &&
    pathSegments[2] !== undefined &&
    pathSegments[3] === "itens";
  const isTagDetailPage =
    page === "estoque" &&
    pathSegments.length === 4 &&
    pathSegments[2] === "brinco" &&
    pathSegments[3] !== undefined;
  const isRequestDetailPage =
    page === "solicitar" && pathSegments.length === 3 && pathSegments[2] !== undefined;
  const isRangeDetailPage =
    page === "numeracao" && pathSegments.length === 3 && pathSegments[2] !== undefined && pathSegments[2] !== "dashboard";
  const isNumeracaoDashboard = page === "numeracao" && pathSegments.length === 3 && pathSegments[2] === "dashboard";
  const isEstocadoresSubPage =
    page === "habilitacao" &&
    ((pathSegments.length === 3 &&
      (pathSegments[2] === "dashboard" ||
        pathSegments[2] === "novo" ||
        pathSegments[2] === "regras" ||
        pathSegments[2] === "auditoria" ||
        pathSegments[2] === "estocador-auditoria" ||
        pathSegments[2] === "saude")) ||
      (pathSegments.length === 4 && pathSegments[2] === "estocador"));
  const isEstocadorDetalhePage =
    page === "habilitacao" && pathSegments.length === 4 && pathSegments[2] === "estocador";
  const isHabilitacaoNovoPage =
    page === "habilitacao" && pathSegments.length === 3 && pathSegments[2] === "novo";
  // Ficha da fábrica (/fabricas/:nome) e vínculo de atendente (/fabricas/vinculo) — subpáginas
  // com herói próprio, no padrão das fichas da Habilitação (a casca não repete o título).
  const isFabricaSubPage =
    page === "fabricas" && pathSegments.length === 3 && pathSegments[2] !== undefined;
  // Página dedicada de alocação de atendentes (/meus-atendentes/novo) — herói próprio (a
  // casca não repete o título) e excluída da canonização de URL (mesmo tratamento de
  // isPedidoSdaFormPage). Guarda de papel natural: "meus-atendentes" só está no menu da
  // loja — outro papel na URL resolve page para o fallback e o redirect canônico age.
  const isMeusAtendentesNovoPage =
    page === "meus-atendentes" &&
    pathSegments.length === 3 &&
    pathSegments[2] === "novo";
  const isEstoqueTitularPage =
    page === "estoque" &&
    pathSegments.length === 3 &&
    (pathSegments[2] === "estocador" || pathSegments[2] === "faixa");
  const isFaixaAuditoriaPage =
    page === "numeracao" && pathSegments.length === 4 && pathSegments[3] === "auditoria";
  const isHistoricoDetailPage =
    page === "historico" && pathSegments.length === 3 && pathSegments[2] !== undefined;
  const isHistoricoAuditoriaPage =
    page === "historico" &&
    pathSegments.length === 4 &&
    pathSegments[3] === "auditoria";
  const isAutomacoesAuditoriaPage =
    page === "automacoes" && pathSegments.length === 3 && pathSegments[2] === "auditoria";
  // Padrão Vacinação: UM título por página, no header da própria tela (título ⟷ actions,
  // extremidades opostas). A casca renderiza título APENAS onde a página não tem o dela —
  // detalhes sem header próprio (Itens do lançamento) e fluxos sem título próprio
  // (recebimento, venda, solicitar, pedidos, novo pedido SDA). Páginas de listagem
  // e detalhes COM header próprio (estoque, historico, habilitacao, fabricas, pedidos-sda,
  // numeracao, automacoes, numeracao-solicitada, enviar,
  // auditorias, detalhes com h1/h2 hero) não repetem o título na casca. Subtítulo
  // institucional saiu de todas as páginas.
  const exibeTituloCasca =
    isMovementItemsPage ||
    isPedidoSdaFormPage ||
    (page === "solicitar" && !isRequestDetailPage) ||
    page === "recebimento" ||
    page === "pedidos";
  const headingTitle = isMovementItemsPage ? "Itens do lançamento" : pageTitle(role, page);
  const [modal, setModal] = useState<Modal>(null);
  const [toast, setToast] = useState("");
  // producerAdded (RN-006) — banner "CRÉDITO IMEDIATO" no estoque do produtor. O ESCRITOR
  // agora é a declaração inline da venda no Enviar brincos (09/12 — a tela dedicada saiu);
  // consumidor: StockPage do papel produtor.
  const [producerAdded, setProducerAdded] = useState<string[]>([]);
  const [perfis, setPerfis] = useState<PerfilCatalogo[]>(PERFIS_INICIAIS);
  const [auditoriaMatriz, setAuditoriaMatriz] = useState<AuditoriaMatrizRow[]>(AUDITORIA_SEED);
  const [auditoriaAutomacoes, setAuditoriaAutomacoes] = useState(auditoriaAutomacoesSeed);
  const [auditoriaEstocadores, setAuditoriaEstocadores] = useState(auditoriaEstocadoresSeed);
  // Automações de geração — fatia de mundo elevada ao contexto (AutomacoesPage consumia
  // estado local: automações criadas/editadas/ativadas/excluídas sumiam no F5)
  const [automacoes, setAutomacoes] = useState(automacoesIniciais);
  const [moves, setMoves] = useState(initialMoves);
  const [requests, setRequests] = useState<RequestRecord[]>(initialRequests);
  const [pedidosSda, setPedidosSda] = useState<PedidoSda[]>(pedidosSdaSeed);
  const [numSolicitacoes, setNumSolicitacoes] = useState<NumSolicitacao[]>(numSolicitacoesSeed);
  // Solicitações AO PNIB (CR-036) — fatia de mundo persistida: nasce PENDENTE e o "processar
  // retorno" (simulação da integração) cria as faixas e move para ATENDIDA
  const [solicitacoesPnib, setSolicitacoesPnib] = useState<SolicitacaoPnib[]>(solicitacoesPnibSeed);
  // CR-043 — outbox PNIB (integração de SAÍDA): fatia de mundo persistida, nasce VAZIA
  // (aditiva — sem SEED_VERSION, padrão CR-042). Recebe o aviso inicial na colisão do
  // retorno PNIB e TODA movimentação de custódia de brincos de faixa sincronizada
  // (sincronização contínua). Envio simulado localmente (sem integração real no demo).
  const [outboxPnib, setOutboxPnib] = useState<OutboxPnibItem[]>([]);
  const [guardaVolume, setGuardaVolume] = useState<{
    modo: "BLOQUEAR" | "AVISAR" | "DESABILITAR";
    multiplicador: number;
  }>({
    modo: "BLOQUEAR",
    multiplicador: 3,
  });
  const [anomaliasVolume, setAnomaliasVolume] = useState<
    { quando: string; ator: string; qty: number; media: number; vezes: number; modo: "BLOQUEAR" | "AVISAR" }[]
  >([
    {
      quando: "05/06/2025",
      ator: "Comercial Rural Tradição Ltda.",
      qty: 1800,
      media: 240,
      vezes: 7.5,
      modo: "BLOQUEAR",
    },
    {
      quando: "05/06/2025",
      ator: "Agropecuária Pampa Sul Ltda.",
      qty: 600,
      media: 120,
      vezes: 5,
      modo: "AVISAR",
    },
  ]);
  // CR-042 — anomalias de numeração (colisão de sobreposição): nasce VAZIA (nenhuma anomalia
  // semeada — honesto: o seed da régua não tem sobreposição)
  const [anomaliasNumeracao, setAnomaliasNumeracao] = useState<AnomaliaNumeracao[]>([]);
  const [pendencias, setPendencias] = useState<Pendencia[]>(pendenciasSeed());
  // Média mensal de pedidos por ator — baseline da guarda de volume (RN-031, dados demonstrativos)
  const mediaPedidosAtor: Record<string, number> = {
    "Agropecuária Pampa Sul Ltda.": 120,
    "Cooperativa Agropecuária Vale do Verde": 90,
    "Comercial Rural Tradição Ltda.": 240,
    "Prefeitura Municipal de Bagé": 380,
  };
  // Produção POR FAIXA (redesign 04/12/2026): fatia de mundo persistida — segmentos prontos
  // por faixa concedida. Seed zerado: a demo COMEÇA sem produção, mas a fábrica já tem
  // numeração concedida (faixas "Distribuída" destino fábrica do seed acima) — o estado
  // vazio de "Brincos prontos" informa o saldo disponível e aponta para a produção.
  const [segmentosProduzidos, setSegmentosProduzidos] = useState<SegmentoProduzido[]>([]);
  const [estocadores, setEstocadores] = useState<Estocador[]>(estocadoresBase);
  // Rede de titulares do estoque SEAPI — fatia de mundo elevada ao contexto (a ligação do
  // titular no novo canal era perdida no F5)
  const [holderStocks, setHolderStocks] = useState<TitularEstoqueRow[]>(holderStocksSeed);
  const [atendentes, setAtendentes] = useState(atendentesSeed);
  // Cadastro de fábricas (CR-035) — fatias de mundo persistidas: cadastro vivo das fábricas
  // (ex-FABRICAS_MOCK) e atendentes POR fábrica (mesmo formato do Record de atendentes).
  const [fabricas, setFabricas] = useState<Fabrica[]>(fabricasSeed);
  const [atendentesFabrica, setAtendentesFabrica] = useState(atendentesFabricaSeed);
  const [trilhaTransicao, setTrilhaTransicao] = useState<EventoTransicao[]>(trilhaTransicaoSeed);
  const [pedidosFabrica, setPedidosFabrica] = useState<PedidoFabrica[]>(pedidosFabricaSeed);
  // Faixas de numeração (NumberingPage) — fatia de mundo `numberingRanges`. A lista é
  // mutável na página (geração de faixa interna × situação na distribuição) e o ponteiro
  // da régua NÃO se persiste: é derivado do maior `end` por tipo na geração — lista
  // restaurada ⇒ régua correta, sem sobreposição de intervalos.
  const [faixas, setFaixas] = useState(numberingRanges);
  // Conferência de recebimento (ReceivingPage) — fatias de mundo persistidas: as leituras
  // acumuladas (caixas por faixa + unidades qty 1 do modo Por unidade) e os envios em
  // trânsito sobrevivem ao reload (F5) como o resto do mundo; leituras começam vazias e os
  // envios do seed de demonstração. Estado de UI da página (forma de receber, erro, leitura
  // em curso, aba ativa) continua LOCAL e nunca persiste.
  const [conferenciaRecebimento, setConferenciaRecebimento] = useState<CaixaConferencia[]>([]);
  const [enviosTransito, setEnviosTransito] = useState<EnvioTransito[]>(enviosTransitoSeed);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const currentRole = roles.find((r) => r.id === role)!;

  // ── Persistência da demo (persistencia.ts — IndexedDB puro) ─────────────────
  // Fatias de ESTADO DE MUNDO observadas para o save com debounce; estado de UI (abas,
  // modais, toasts, steps, loading, busca/filtros) nunca persiste. Render inicial usa os
  // seeds; a hidratação é async e aplica o mundo salvo em seguida.
  const hidratadoRef = useRef(false);
  const [, setHidratadoTick] = useState(0);
  const composerRef = useRef<() => Record<string, unknown>>(() => ({}));

  function composeEstadoMundo(): Record<string, unknown> {
    return {
      regras,
      moves,
      pendencias,
      producerAdded,
      perfis,
      auditoriaMatriz,
      auditoriaAutomacoes,
      auditoriaEstocadores,
      automacoes,
      requests,
      pedidosSda,
      numSolicitacoes,
      solicitacoesPnib,
      outboxPnib,
      guardaVolume,
      anomaliasVolume,
      anomaliasNumeracao,
      segmentosProduzidos,
      estocadores,
      holderStocks,
      atendentes,
      fabricas,
      atendentesFabrica,
      trilhaTransicao,
      transicaoSeq,
      pedidosFabrica,
      faixaPieces: clonarProfundo(faixaPieces),
      faixaConcedidaSeq,
      numberingRanges: faixas,
      conferenciaRecebimento,
      enviosTransito,
    };
  }
  composerRef.current = composeEstadoMundo;

  function aplicarEstadoMundo(estado: Record<string, unknown>) {
    if (estado.faixaConcedidaSeq != null) faixaConcedidaSeq = estado.faixaConcedidaSeq as number;
    if (estado.numberingRanges) setFaixas(estado.numberingRanges as typeof numberingRanges);
    if (estado.faixaPieces && typeof estado.faixaPieces === "object") {
      restaurarFaixaPieces(clonarProfundo(estado.faixaPieces) as typeof faixaPieces);
    }
    if (estado.regras) setRegras(estado.regras as Record<string, PerfilRegras>);
    if (estado.moves) setMoves(estado.moves as typeof initialMoves);
    if (estado.pendencias) setPendencias(estado.pendencias as Pendencia[]);
    if (estado.producerAdded) setProducerAdded(estado.producerAdded as string[]);
    if (estado.perfis) setPerfis(estado.perfis as PerfilCatalogo[]);
    if (estado.auditoriaMatriz)
      setAuditoriaMatriz(estado.auditoriaMatriz as AuditoriaMatrizRow[]);
    if (estado.auditoriaAutomacoes)
      setAuditoriaAutomacoes(
        estado.auditoriaAutomacoes as Record<number, RegistroAuditoria[]>,
      );
    if (estado.auditoriaEstocadores)
      setAuditoriaEstocadores(estado.auditoriaEstocadores as Record<string, RegistroAuditoria[]>);
    if (estado.automacoes) setAutomacoes(estado.automacoes as Automacao[]);
    if (estado.requests) setRequests(estado.requests as RequestRecord[]);
    if (estado.pedidosSda) setPedidosSda(estado.pedidosSda as PedidoSda[]);
    if (estado.numSolicitacoes)
      // Normalização tolerante: registros no formato antigo (sem `solicitante`) carregam
      // com o titular canônico do fluxo — coerentes com a coluna "Solicitante" da SEAPI
      setNumSolicitacoes(
        (estado.numSolicitacoes as NumSolicitacao[]).map(comSolicitante),
      );
    if (estado.solicitacoesPnib)
      setSolicitacoesPnib(estado.solicitacoesPnib as SolicitacaoPnib[]);
    // CR-043 — fatia aditiva: registro antigo SEM outbox hidrata com o default seguro
    // (outbox vazia — nada foi sincronizado ainda) — sem bump de SEED_VERSION.
    if (estado.outboxPnib) setOutboxPnib(estado.outboxPnib as OutboxPnibItem[]);
    if (estado.guardaVolume)
      setGuardaVolume(
        estado.guardaVolume as {
          modo: "BLOQUEAR" | "AVISAR" | "DESABILITAR";
          multiplicador: number;
        },
      );
    if (estado.anomaliasVolume)
      setAnomaliasVolume(
        estado.anomaliasVolume as {
          quando: string;
          ator: string;
          qty: number;
          media: number;
          vezes: number;
          modo: "BLOQUEAR" | "AVISAR";
        }[],
      );
    // CR-042 — fatia aditiva: registro antigo SEM ela hidrata com o default seguro
    // (anomalias vazias) — sem bump de SEED_VERSION. Registro ANTIGO COM a fatia de teto
    // do pool (removida — CR-042 revisado, decisão do operador): a propriedade
    // desconhecida é simplesmente IGNORADA (a hidratação só lê as fatias conhecidas) e some
    // do IndexedDB no próximo save, que não a compõe mais.
    if (estado.anomaliasNumeracao)
      setAnomaliasNumeracao(estado.anomaliasNumeracao as AnomaliaNumeracao[]);
    if (estado.segmentosProduzidos)
      setSegmentosProduzidos(estado.segmentosProduzidos as SegmentoProduzido[]);
    if (estado.estocadores) setEstocadores(estado.estocadores as Estocador[]);
    if (estado.holderStocks) setHolderStocks(estado.holderStocks as TitularEstoqueRow[]);
    if (estado.atendentes) setAtendentes(estado.atendentes as Record<string, Atendente[]>);
    if (estado.fabricas) setFabricas(estado.fabricas as Fabrica[]);
    if (estado.atendentesFabrica)
      setAtendentesFabrica(estado.atendentesFabrica as Record<string, Atendente[]>);
    if (estado.trilhaTransicao) {
      const trilha = estado.trilhaTransicao as EventoTransicao[];
      setTrilhaTransicao(trilha);
      // Contador de ids da trilha acompanha o maior id restaurado — registro antigo SEM a
      // fatia `transicaoSeq` não gera colisão de ids nos novos eventos (key={ev.id})
      const maxId = Math.max(0, ...trilha.map((evento) => evento.id));
      if (maxId > transicaoSeq) transicaoSeq = maxId;
    }
    if (estado.transicaoSeq != null) transicaoSeq = estado.transicaoSeq as number;
    if (estado.pedidosFabrica)
      setPedidosFabrica(estado.pedidosFabrica as PedidoFabrica[]);
    // Registro antigo SEM estas fatias (guard != null) hidrata com os defaults seguros:
    // leituras vazias e envios do seed — sem bump de seedVersion necessário (mudança
    // aditiva, shape compatível).
    if (estado.conferenciaRecebimento)
      setConferenciaRecebimento(estado.conferenciaRecebimento as CaixaConferencia[]);
    if (estado.enviosTransito)
      setEnviosTransito(estado.enviosTransito as EnvioTransito[]);
  }

  // Hydration no mount: carrega o registro do IndexedDB; seedVersion diferente da vigente
  // → descarta e re-semeia (proteção contra seeds velhos quando editamos a demo).
  useEffect(() => {
    let ativo = true;
    (async () => {
      const registro = await carregarMundo();
      if (!ativo) return;
      if (registro) {
        if (registro.seedVersion === SEED_VERSION && registro.estado) {
          aplicarEstadoMundo(registro.estado);
        } else {
          void limparMundo();
        }
      }
      hidratadoRef.current = true;
      setHidratadoTick((tick) => tick + 1); // re-render: telas releem faixaPieces restaurada
    })();
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save com debounce (~500ms) observando as fatias de estado de mundo. O intervalo cobre
  // mutações fora do estado React (faixaPieces mutada in place na distribuição de faixas)
  // e o pagehide é a rede de segurança no fechamento da aba.
  useEffect(() => {
    if (!hidratadoRef.current) return;
    const timer = window.setTimeout(() => {
      void salvarMundo(composerRef.current());
    }, 500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    regras,
    moves,
    pendencias,
    producerAdded,
    perfis,
    auditoriaMatriz,
    auditoriaAutomacoes,
    auditoriaEstocadores,
    automacoes,
    requests,
    pedidosSda,
    numSolicitacoes,
    guardaVolume,
    anomaliasVolume,
    anomaliasNumeracao,
    segmentosProduzidos,
    estocadores,
    holderStocks,
    atendentes,
    fabricas,
    atendentesFabrica,
    trilhaTransicao,
    pedidosFabrica,
    faixas,
    conferenciaRecebimento,
    enviosTransito,
    solicitacoesPnib,
  ]);
  useEffect(() => {
    const intervalo = window.setInterval(() => {
      if (hidratadoRef.current) void salvarMundo(composerRef.current());
    }, 10000);
    const aoDescarregar = () => {
      if (hidratadoRef.current) void salvarMundo(composerRef.current());
    };
    window.addEventListener("pagehide", aoDescarregar);
    return () => {
      window.clearInterval(intervalo);
      window.removeEventListener("pagehide", aoDescarregar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const canonicalPath = `/${role}/${page}`;
    if (
      location.pathname !== canonicalPath &&
      !isMovementItemsPage &&
      !isTagDetailPage &&
      !isRequestDetailPage &&
      !isPedidoSdaFormPage &&
      !isPedidoSdaDetailPage &&
      !isRangeDetailPage &&
      !isNumeracaoDashboard &&
      !isEstocadoresSubPage &&
      !isEstoqueTitularPage &&
      !isFaixaAuditoriaPage &&
      !isAutomacoesAuditoriaPage &&
      !isHistoricoDetailPage &&
      !isHistoricoAuditoriaPage &&
      !isEstocadorDetalhePage &&
      !isFabricaSubPage &&
      !isMeusAtendentesNovoPage
    ) {
      navigate(canonicalPath, { replace: true });
    }
  }, [
    isAutomacoesAuditoriaPage,
    isEstocadoresSubPage,
    isEstocadorDetalhePage,
    isFabricaSubPage,
    isFaixaAuditoriaPage,
    isHistoricoDetailPage,
    isHistoricoAuditoriaPage,
    isMeusAtendentesNovoPage,
    isMovementItemsPage,
    isPedidoSdaDetailPage,
    isRequestDetailPage,
    isTagDetailPage,
    location.pathname,
    navigate,
    page,
    role,
  ]);

  function registraAnomaliaVolume(entry: {
    quando: string;
    ator: string;
    qty: number;
    media: number;
    vezes: number;
    modo: "BLOQUEAR" | "AVISAR";
  }) {
    setAnomaliasVolume((current) => [entry, ...current]);
  }
  // CR-042 — anomalias de numeração (colisão de sobreposição): mais recente primeiro, mesmo padrão
  function registraAnomaliaNumeracao(entry: AnomaliaNumeracao) {
    setAnomaliasNumeracao((current) => [entry, ...current]);
  }

  // CR-043 — sincronização CONTÍNUA com o PNIB: função CENTRAL da movimentação → outbox.
  // Toda movimentação de custódia cujo intervalo intersecta faixa marcada sincronizadaPnib
  // gera entrada MOVIMENTACAO com a carga real do movimento (tipo, de, para, trecho
  // intersectado, data). Chamada nos pontos onde os moves são criados (recebimento comum,
  // recebimento da fábrica e devolução) — nunca espalhado pelas telas.
  function registrarSincronizacaoMovimento(mov: {
    tipo: string;
    de: string;
    para: string;
    inicio: string;
    fim: string;
    data: string;
  }) {
    const trechos = trechosSincronizados(faixas, mov.inicio, mov.fim);
    if (trechos.length === 0) return;
    setOutboxPnib((current) => {
      let seq = maiorSeqOutbox(current);
      const novos: OutboxPnibItem[] = trechos.map((t) => {
        seq += 1;
        return {
          id: `OB-${String(seq).padStart(4, "0")}`,
          tipo: "MOVIMENTACAO",
          status: "PENDENTE",
          payload: {
            intervaloInicio: t.inicio,
            intervaloFim: t.fim,
            faixaStart: t.faixaStart,
            movTipo: mov.tipo,
            de: mov.de,
            para: mov.para,
            data: mov.data,
            motivo: `Movimentação de brincos com numeração compartilhada com o PNIB — trecho ${formatarNumeroBrinco("INTERNACIONAL", t.inicio)} a ${formatarNumeroBrinco("INTERNACIONAL", t.fim)}.`,
          },
          criadoEm: hojeCurto(),
          criadoHora: new Date().toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
          }),
          tentativas: 0,
        };
      });
      return [...novos, ...current];
    });
  }
  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 4200);
  }

  function changeRole(next: Role) {
    const allowed = nav[next].map((item) => item.id);
    const destination = allowed.includes(page) ? page : allowed[0];
    showLoading();
    navigate(`/${next}/${destination}`);
  }

  function showLoading() {
    setLoading(true);
    window.setTimeout(() => setLoading(false), 320);
  }

  function finishMovement(message: string) {
    setModal(null);
    notify(message);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="state-mark">
            <span>RS</span>
          </div>
          <div className="brand-copy">
            <span>PORTAL</span>
            <strong>SEAPI</strong>
          </div>
          <div className="product-name">
            <b>Sistema de Identificação Animal</b>
            <span>Cadeia de Custódia de Brincos</span>
          </div>
        </div>
        <div className="top-actions">
          <div className="environment">
            <span></span> Ambiente de demonstração
          </div>
          <button
            className="btn secondary small"
            onClick={() => setModal({ type: "reset-demo" })}
          >
            Reiniciar demonstração
          </button>
          <label className="role-picker">
            <span>Visualizando como</span>
            <select value={role} onChange={(e) => changeRole(e.target.value as Role)}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label} — {r.detail}
                </option>
              ))}
            </select>
          </label>
          <div className="avatar">{currentRole.label.slice(0, 2).toUpperCase()}</div>
        </div>
      </header>

      <aside className="sidebar">
        <div className="actor-card">
          <div className="actor-icon">
            {role === "seapi"
              ? "SF"
              : role === "fabrica"
                ? "FB"
                : role === "produtor"
                  ? "PR"
                  : role === "pf"
                    ? "PF"
                    : "PJ"}
          </div>
          <div>
            <small>PERFIL ATIVO</small>
            <strong>{currentRole.label}</strong>
            <span>{currentRole.detail}</span>
          </div>
        </div>
        <nav>
          <small>CADEIA DE CUSTÓDIA</small>
          {navDoPapel
            .filter((item) => !(role === "seapi" && item.id === "automacoes"))
            .map((item) => (
            <Link
              key={item.id}
              to={`/${role}/${item.id}`}
              className={page === item.id ? "active" : ""}
              onClick={() => item.id !== page && showLoading()}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {page === item.id && <Icon name="chevron" size={15} />}
            </Link>
          ))}
        </nav>
        <div className="sidebar-help">
          <Icon name="alert" size={19} />
          <div>
            <strong>Precisa de ajuda?</strong>
            <span>Consulte o manual operacional</span>
          </div>
        </div>
        <div className="sidebar-foot">Versão de demonstração 1.4.0</div>
      </aside>

      <main>
        {loading && <PageSkeleton />}
        {!isTagDetailPage &&
          !isNumeracaoDashboard &&
          !isPedidoSdaDetailPage &&
          !isEstocadorDetalhePage &&
          !isHabilitacaoNovoPage &&
          !isFabricaSubPage &&
          !isMeusAtendentesNovoPage && (
          <div className="page-heading">
            <div>
              <div className="breadcrumb">
                Início <span>/</span>
                {isMovementItemsPage ? (
                  <>
                    <Link to={`/${role}/historico`}>Lançamentos</Link>
                    <span>/</span> Itens
                  </>
                ) : isPedidoSdaDetailPage ? (
                  <>
                    <Link to={`/${role}/pedidos-sda`}>Aprovações</Link>
                    <span>/</span> Detalhes
                  </>
                ) : isRequestDetailPage ? (
                  <>
                    <Link to={`/${role}/solicitar`}>Solicitar brincos</Link>
                    <span>/</span> Detalhes
                  </>
                ) : isRangeDetailPage ? (
                  <>
                    <Link to={`/${role}/numeracao`}>Gestão de numeração</Link>
                    <span>/</span> Detalhes
                  </>
                ) : (
                  pageTitle(role, page)
                )}
              </div>
              {exibeTituloCasca && <h1>{headingTitle}</h1>}
            </div>
          </div>
        )}
        <Outlet
          context={
            {
              role,
              producerAdded,
              setProducerAdded,
              openModal: setModal,
              // CR-045 — Perda/Cancelado registram o lançamento no histórico (fatia `moves`)
              setMoves,
              completeReceipt: (message: string, quantity: number, opts) => {
                notify(message);
                if (opts?.fabricaIds?.length) return; // trilha registrada por receberEnviosFabrica
                setMoves((prev) => [
                  {
                    id: 1842,
                    date: "18/06/2025",
                    time: "15:42",
                    type: "Abastecimento",
                    from: "Identifica Brasil S.A.",
                    to: titularPorRole[currentRole.id] ?? currentRole.detail,
                    qty: quantity,
                    read: "2 códigos/caixa",
                    state: "Concluído",
                    used: false,
                    items: "076210077200001 a 076210077200240",
                  },
                  ...prev,
                ]);
                // CR-043 — sincronização contínua: o recebimento registrado intersecta
                // faixas sincronizadas? → entrada MOVIMENTACAO no outbox (mesma carga do move)
                registrarSincronizacaoMovimento({
                  tipo: "Abastecimento",
                  de: "Identifica Brasil S.A.",
                  para: titularPorRole[currentRole.id] ?? currentRole.detail,
                  inicio: "076210077200001",
                  fim: "076210077200240",
                  data: "18/06/2025",
                });
              },
              // CR-041/D-6a — recusa pós-envio: motivo obrigatório (ERR-064), só trânsito
              // recusa (ERR-065 — a linha deixa de existir na conclusão/recusa) e a origem
              // da recusa vem do chamador (ERR-066 — destinatário §5/§7 × SEAPI §13). Os
              // brincos do pedido voltam à DISPONIBILIDADE da fábrica (a marca de reserva é
              // removida com note de histórico) e o segmento é REINTEGRADO nos prontos
              // (D-7a — detalhe de implementação); o pedido vai a RECUSADO com o motivo.
              recusarEnviosFabrica: (ids, motivo, origem) => {
                const texto = motivo.trim();
                if (!texto)
                  return {
                    ok: false,
                    erro: "ERR-064 — motivo obrigatório na recusa pós-envio.",
                  };
                const alvos = enviosTransito.filter((e) => ids.includes(e.id) && e.daFabrica);
                if (alvos.length === 0)
                  return {
                    ok: false,
                    erro: "ERR-065 — recusa permitida apenas com o envio em trânsito (ENVIADO): envio concluído ou já recusado não recusa.",
                  };
                const quem = origem === "SEAPI" ? "SEAPI (em trânsito)" : "destinatário (na chegada)";
                for (const e of alvos) {
                  if (e.pedidoId != null) {
                    const liberadas = liberarReservaFabrica(e.pedidoId, quem, texto);
                    // Reintegração do segmento (D-7a — detalhe de implementação): cada piece
                    // liberada volta aos PRONTOS com `reintegrado` (não conta no saldo
                    // produzido da faixa — ver produzidoFaixa), para o envio poder reenviar.
                    for (const p of liberadas) {
                      setSegmentosProduzidos((cur) =>
                        reintegrarSegmento(cur, p.faixaStart, p.s1, p.s2),
                      );
                    }
                    setPedidosFabrica((current) =>
                      current.map((o) =>
                        o.id === e.pedidoId
                          ? {
                              ...o,
                              situacao: "RECUSADO",
                              motivoRecusa: texto,
                              recusaOrigem: origem,
                            }
                          : o,
                      ),
                    );
                  }
                }
                setEnviosTransito((current) => current.filter((x) => !ids.includes(x.id)));
                notify(
                  `Envio recusado por ${quem} — motivo registrado na trilha; os brincos voltaram ao estoque da fábrica como Disponível (CR-041/D-6a).`,
                );
                return { ok: true };
              },
              // CR-041 — fechar+abrir (§A.2): o recebimento confirmado de CADA lançamento em
              // trânsito da fábrica fecha a custódia reservada do SEU intervalo e abre a
              // custódia Disponível no destino, com o lançamento Abastecimento na trilha
              // (from = fábrica de origem). O restante do pedido segue reservado.
              receberEnviosFabrica: (ids, papelRole) => {
                const alvos = enviosTransito.filter((e) => ids.includes(e.id) && e.daFabrica);
                if (alvos.length === 0) return;
                const destinatario = atorPorRole[papelRole];
                let qtyTotal = 0;
                const origens = new Set<string>();
                for (const e of alvos) {
                  if (e.pedidoId == null) continue;
                  qtyTotal += transferirCustodiaRecebida(
                    e.pedidoId,
                    destinatario,
                    e.inicio,
                    e.fim,
                  );
                  origens.add(e.origem);
                  // Reintegração NÃO acontece aqui — os brincos deixaram a fábrica de vez
                  // (o saldo restante da faixa permanece; a custódia abre no destinatário).
                }
                if (qtyTotal > 0) {
                  setMoves((prev) => [
                    {
                      id: Math.max(0, ...prev.map((m) => m.id)) + 1,
                      date: new Date().toLocaleDateString("pt-BR"),
                      time: new Date().toLocaleTimeString("pt-BR", {
                        hour: "2-digit",
                        minute: "2-digit",
                      }),
                      type: "Abastecimento",
                      from: [...origens].join(", "),
                      to: destinatario,
                      qty: qtyTotal,
                      read: "2 códigos/caixa",
                      state: "Concluído",
                      used: false,
                      items: alvos.map((e) => `${e.inicio} a ${e.fim}`).join(", "),
                    },
                    ...prev,
                  ]);
                  // CR-043 — sincronização contínua por lançamento recebido: o intervalo
                  // real de cada envio intersecta faixa sincronizada → MOVIMENTACAO no outbox
                  const hojeMov = new Date().toLocaleDateString("pt-BR");
                  for (const e of alvos) {
                    registrarSincronizacaoMovimento({
                      tipo: "Abastecimento",
                      de: e.origem,
                      para: destinatario,
                      inicio: e.inicio,
                      fim: e.fim,
                      data: hojeMov,
                    });
                  }
                }
              },
              // startSale/saleReset removidos (09/12/2026) — a venda é declarada inline
              // no Enviar brincos; o crédito imediato (producerAdded) é da página de envio.
              moves,
              expanded,
              setExpanded,
              notify,
              requests,
              pedidosSda,
              setPedidosSda,
              guardaVolume,
              setGuardaVolume,
              anomaliasVolume,
              anomaliasNumeracao,
              registraAnomaliaNumeracao,
              pendencias,
              setPendencias,
              registraAnomaliaVolume,
              mediaPedidosAtor,
              numSolicitacoes,
              setNumSolicitacoes,
              solicitacoesPnib,
              setSolicitacoesPnib,
              outboxPnib,
              setOutboxPnib,
              segmentosProduzidos,
              setSegmentosProduzidos,
              estocadores,
              setEstocadores,
              holderStocks,
              setHolderStocks,
              atendentes,
              setAtendentes,
              fabricas,
              setFabricas,
              atendentesFabrica,
              setAtendentesFabrica,
              trilhaTransicao,
              registraEventoTransicao: (
                ator: string,
                evento: EventoTransicao["evento"],
                contagens: string,
                motivo?: string,
              ) =>
                setTrilhaTransicao((current) => [
                  eventoTransicao(ator, evento, contagens, new Date().toLocaleDateString("pt-BR"), motivo),
                  ...current,
                ]),
              pedidosFabrica,
              setPedidosFabrica,
              faixas,
              setFaixas,
              conferenciaRecebimento,
              setConferenciaRecebimento,
              enviosTransito,
              setEnviosTransito,
              perfis,
              setPerfis,
              regras,
              setRegras,
              auditoriaMatriz,
              registraAuditoria: (entry: AuditoriaMatrizRow) =>
                setAuditoriaMatriz((current) => [entry, ...current]),
              auditoriaAutomacoes,
              automacoes,
              setAutomacoes,
              registraEventoAutomacao: (id: number, alvo: string, evento: string, detalhe?: string) =>
                setAuditoriaAutomacoes((current) => ({
                  ...current,
                  [id]: [
                    { quando: agoraAuditoria(), usuario: "seapi.fiscal", evento, detalhe, alvo },
                    ...(current[id] ?? []),
                  ],
                })),
              auditoriaEstocadores,
              registraEventoEstocador: (nome: string, evento: string, detalhe?: string) =>
                setAuditoriaEstocadores((current) => ({
                  ...current,
                  [nome]: [
                    { quando: agoraAuditoria(), usuario: "seapi.fiscal", evento, detalhe },
                    ...(current[nome] ?? []),
                  ],
                })),
              createRequest: (quantity: number, factory: string, tipoBrinco?: string) => {
                // Rodada 10/12/2026 — data REAL de hoje, dd/mm/aaaa construído com
                // dia/mês/ano explícitos (sem depender do motor de locale do browser):
                // o caminho antigo gravava a data do seed demo ("18/06/2025") hardcoded,
                // então todo pedido novo nascia com data mais de um ano no passado.
                const hoje = (() => {
                  const d = new Date();
                  return `${String(d.getDate()).padStart(2, "0")}/${String(
                    d.getMonth() + 1,
                  ).padStart(2, "0")}/${d.getFullYear()}`;
                })();
                const agora = `${hoje} às ${new Date().toLocaleTimeString("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}`;
                setRequests((current) => {
                  const nextId = String(
                    Math.max(...current.map((request) => Number(request.id))) + 1,
                  ).padStart(4, "0");
                  return [
                    {
                      id: nextId,
                      factory,
                      date: hoje,
                      quantity,
                      status: "Pendente",
                      updatedAt: agora,
                      tipoBrinco,
                    },
                    ...current,
                  ];
                });
                // Ponte em runtime (bug 10/12/2026 — fila da fábrica): pedido com destino
                // FÁBRICA também entra na fatia pedidosFabrica — a MESMA que a tela de
                // Pedidos da fábrica (/fabrica/pedidos) lê. Antes o submit só gravava em
                // `requests` (lista do solicitante): a fila era populada só pelas seeds
                // (origem LOJA históricas) e pelo repasse da SEAPI, e a promessa do modal
                // ("A fábrica receberá a solicitação imediatamente") não se cumpria.
                // Status inicial PENDENTE (mesmo estado pré-aceite dos seeds de origem
                // LOJA); id no padrão da casa (Math.max+1 da própria fatia — mesma técnica
                // do repasse SEAPI no atendimento da SEAPI); solicitante = ator canônico
                // do catálogo (origemTipoAtor da fila resolve o tipo e o envio declarado
                // depois casa com a aba Recebimentos pelo mesmo nome — enviosFabricaDoTitular).
                if (factory !== SEAPI_LABEL) {
                  const municipio = ATOR_CATALOGO.find(
                    (a) => a.nome === atorPorRole[role],
                  )?.municipio;
                  setPedidosFabrica((current) => [
                    {
                      id: Math.max(0, ...current.map((p) => p.id)) + 1,
                      store: atorPorRole[role],
                      city: municipio ? `${municipio}/RS` : "",
                      origem: "LOJA",
                      tipo: tipoBrinco ?? "INTERNACIONAL",
                      qty: quantity,
                      date: hoje,
                      situacao: "PENDENTE",
                      destinoSede: false,
                    },
                    ...current,
                  ]);
                }
                notify(
                  factory === SEAPI_LABEL
                    ? "Solicitação enviada à SEAPI. Ao atender, a SEAPI escolherá o tipo de brinco e a fábrica — uma faixa dedicada será gerada automaticamente para o pedido."
                    : "Solicitação enviada à fábrica. Acompanhe a fila de fabricação pela fábrica — o status do seu pedido acompanha o atendimento.",
                );
              },
            } satisfies PrototypeContext
          }
        />
      </main>

      {modal?.type === "transferir" && (
        <TransferModal close={() => setModal(null)} finish={finishMovement} />
      )}
      {modal?.type === "perda" && (
        <LossModal
          close={() => setModal(null)}
          // CR-045 (D-1): a perda NÃO fecha a custódia — a piece clicada fica ABERTA no
          // titular com a marca Perdido (não-disponível) e o lançamento entra no histórico.
          finish={(mensagem) => {
            const alvo = modal.alvo;
            if (alvo) {
              marcarPerdidaCustodia(titularCustodiaDoRole(role), alvo.s1, alvo.s2);
              registrarLancamentoSaida(setMoves, {
                tipo: "Perda",
                titular: rotuloLancamentoDoRole(role),
                qtd: Number(alvo.s2) > Number(alvo.s1) ? Number(alvo.s2) - Number(alvo.s1) + 1 : 1,
                items: `${alvo.s1} a ${alvo.s2}`,
                motivo: "Perda declarada pelo titular no estoque.",
              });
            }
            finishMovement(mensagem);
          }}
          exigeLeitor={leitorExigidoNaOrigem(perfilPorRole[role], "Perda", regras)}
        />
      )}
      {/* CR-045 (D-3) — CANCELADO: formulário próprio (seleção de pieces Disponíveis OU
          Perdidas + justificativa) com a validação pela célula da matriz. A confirmação
          fecha a custódia DEFINITIVAMENTE (fecha-sem-abrir) e registra o lançamento. */}
      {modal?.type === "cancelar" && (
        <CanceladoModal
          close={() => setModal(null)}
          regras={regras}
          perfil={perfilPorRole[role]}
          ator={titularCustodiaDoRole(role)}
          finish={(resultado) => {
            registrarLancamentoSaida(setMoves, {
              tipo: "Cancelado",
              titular: rotuloLancamentoDoRole(role),
              qtd: resultado.qtd,
              items: resultado.items,
              motivo: resultado.motivo,
            });
            finishMovement(resultado.mensagem);
          }}
        />
      )}
      {modal?.type === "devolver" && (
        <ReverseModal
          close={() => setModal(null)}
          exigeLeitor={leitorExigidoNaOrigem(perfilPorRole[role], "Devolução", regras)}
          finish={() => {
            setMoves((prev) => [
              {
                id: 1843,
                date: "18/06/2025",
                time: "15:44",
                type: "Devolução",
                from: "João Pedro Fagundes",
                to: "Agropecuária Pampa Sul",
                qty: 12,
                read: "Sistema",
                state: "Concluído",
                used: false,
                items: "076210077200381 a 076210077200392",
                link: "#LAN-2025-1841",
              },
              ...prev,
            ]);
            // CR-043 — sincronização contínua: devolução registrada no intervalo do move
            registrarSincronizacaoMovimento({
              tipo: "Devolução",
              de: "João Pedro Fagundes",
              para: "Agropecuária Pampa Sul",
              inicio: "076210077200381",
              fim: "076210077200392",
              data: "18/06/2025",
            });
            finishMovement("Devolução registrada e vinculada ao lançamento original.");
          }}
        />
      )}
      {modal?.type === "estornar" && (
        <VoidModal
          close={() => setModal(null)}
          finish={() =>
            finishMovement("Estorno registrado com justificativa e trilha de auditoria.")
          }
        />
      )}
      {modal?.type === "reset-demo" && (
        <ModalShell
          title="Reiniciar demonstração"
          subtitle="O mundo da demo volta ao estado inicial das seeds."
          onClose={() => setModal(null)}
        >
          <div className="modal-body">
            <p>
              Tudo o que foi criado ou alterado nesta demonstração — lançamentos, pedidos,
              estoques, pendências e as regras da matriz — será descartado e o ambiente
              recarregará com os dados originais.
            </p>
            <div className="modal-actions">
              <button className="btn secondary" onClick={() => setModal(null)}>
                Cancelar
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  void limparMundo().then(() => window.location.reload());
                }}
              >
                Reiniciar agora
              </button>
            </div>
          </div>
        </ModalShell>
      )}
      {toast && <Toast message={toast} onClose={() => setToast("")} />}
    </div>
  );
}

export function ModulePage({ page }: { page: Page }) {
  const context = useOutletContext<PrototypeContext>();
  const isNumeracaoDashboard = page === "numeracao" && window.location.pathname.split("/").pop() === "dashboard";
  // Página de detalhe dedicada: /habilitacao/estocador/<nome>
  const habilitacaoSegs = window.location.pathname.split("/").filter(Boolean);
  const ehHabilitacaoEstocador =
    page === "habilitacao" && habilitacaoSegs.length === 4 && habilitacaoSegs[2] === "estocador";

  switch (page) {
    case "enviar":
      return (
        <EnviarBrincosPage
          role={context.role}
          regras={context.regras}
          moves={context.moves}
          notify={context.notify}
          setMoves={context.setMoves}
          setSegmentosProduzidos={context.setSegmentosProduzidos}
          setProducerAdded={context.setProducerAdded}
        />
      );
    case "estoque": {
      // Fábrica: /fabrica/estoque é o estoque do DOMÍNIO dela — CUSTÓDIA DO PRODUZIDO
      // (CR-041/D-3: a premissa "nunca tem posse" caiu), brincos prontos e numeração
      // concedida (read-only).
      if (context.role === "fabrica") {
        return (
          <FabricaEstoquePage
            role={context.role}
            faixas={context.faixas}
            segmentosProduzidos={context.segmentosProduzidos}
          />
        );
      }
      const sub = window.location.pathname.split("/").pop();
      if (sub === "estocador") {
        const nome = new URLSearchParams(window.location.search).get("nome") ?? "";
        return <EstoqueTitularPage role={context.role} nome={nome} regras={context.regras} />;
      }
      if (sub === "faixa") {
        const params = new URLSearchParams(window.location.search);
        return (
          <ProdutorFaixaDetailPage
            s1={params.get("s1") ?? ""}
            s2={params.get("s2") ?? ""}
          />
        );
      }
      return (
        <StockPage
          role={context.role}
          producerAdded={context.producerAdded}
          onModal={context.openModal}
          notify={context.notify}
          regras={context.regras}
          holderStocks={context.holderStocks}
          setHolderStocks={context.setHolderStocks}
        />
      );
    }
    case "recebimento":
      return (
        <ReceivingPage
          role={context.role}
          regras={context.regras}
          onSuccess={context.completeReceipt}
          boxes={context.conferenciaRecebimento}
          setBoxes={context.setConferenciaRecebimento}
          envios={context.enviosTransito}
          setEnvios={context.setEnviosTransito}
          recusarEnviosFabrica={context.recusarEnviosFabrica}
          receberFabrica={context.receberEnviosFabrica}
        />
      );
    // case "venda" removido (09/12/2026 — decisão do operador): a tela dedicada da venda
    // saiu — a venda é declarada INLINE no passo "Comprador" do Enviar brincos (acima).
    case "historico":
      return (
        <HistoryPage
          role={context.role}
          moves={context.moves}
          onModal={context.openModal}
          pendencias={context.pendencias}
          setPendencias={context.setPendencias}
          notify={context.notify}
          regras={context.regras}
        />
      );
    case "habilitacao": {
      const sub = window.location.pathname.split("/").pop();
      if (sub === "auditoria")
        return <AuditoriaRegrasPage role={context.role} auditoriaMatriz={context.auditoriaMatriz} />;
      if (sub === "saude")
        return (
          <SaudeConfiguracaoPage
            role={context.role}
            regras={context.regras}
            perfis={context.perfis}
          />
        );
      if (sub === "dashboard")
        return (
          <EstocadoresDashboard
            role={context.role}
            perfis={context.perfis}
            auditoriaMatriz={context.auditoriaMatriz}
          />
        );
      if (sub === "novo")
        return (
          <HabilitacaoNovoPage
            notify={context.notify}
            role={context.role}
            perfis={context.perfis}
            regras={context.regras}
            estocadores={context.estocadores}
            atendentes={context.atendentes}
            setAtendentes={context.setAtendentes}
            registraEventoEstocador={context.registraEventoEstocador}
          />
        );
      if (sub === "regras")
        return (
          <EstocadoresRegrasPage
            notify={context.notify}
            role={context.role}
            perfis={context.perfis}
            setPerfis={context.setPerfis}
            regras={context.regras}
            setRegras={context.setRegras}
            registraAuditoria={context.registraAuditoria}
          />
        );
      if (sub === "estocador-auditoria")
        return (
          <AuditoriaEstocadorPage
            role={context.role}
            auditoriaEstocadores={context.auditoriaEstocadores}
          />
        );
      // Página de detalhe dedicada: /habilitacao/estocador/<nome> (4 segmentos)
      if (ehHabilitacaoEstocador) return <EstocadorDetalhePage />;
      return (
        <EstocadoresPage
          notify={context.notify}
          role={context.role}
          estocadores={context.estocadores}
          setEstocadores={context.setEstocadores}
          atendentes={context.atendentes}
          setAtendentes={context.setAtendentes}
          auditoriaEstocadores={context.auditoriaEstocadores}
          registraEventoEstocador={context.registraEventoEstocador}
          registraEventoTransicao={context.registraEventoTransicao}
        />
      );
    }
    case "fabricas": {
      const fabricasSegs = window.location.pathname.split("/").filter(Boolean);
      const fabricasSub = fabricasSegs[2];
      if (fabricasSub === "vinculo")
        return <FabricaAtendenteVinculoPage />;
      if (fabricasSegs.length === 3 && fabricasSub) return <FabricaDetalhePage />;
      return (
        <FabricasPage
          notify={context.notify}
          role={context.role}
          fabricas={context.fabricas}
          setFabricas={context.setFabricas}
          atendentesFabrica={context.atendentesFabrica}
          atendentes={context.atendentes}
          estocadores={context.estocadores}
          setEstocadores={context.setEstocadores}
        />
      );
    }
    case "meus-atendentes":
      return <MeusAtendentesPage />;
    case "meus-atendentes-novo":
      return <AlocarAtendentesPage />;
    case "pedidos-sda":
      return (
        <PedidosSdaPage
          notify={context.notify}
          pedidos={context.pedidosSda}
          setPedidos={context.setPedidosSda}
          pedidosFabrica={context.pedidosFabrica}
          setPedidosFabrica={context.setPedidosFabrica}
          fabricas={context.fabricas}
          anomaliasVolume={context.anomaliasVolume}
        />
      );
    case "pedidos-sda-novo":
      return (
        <PedidoSdaFormPage
          notify={context.notify}
          role={context.role}
          pedidos={context.pedidosSda}
          setPedidos={context.setPedidosSda}
          guardaVolume={context.guardaVolume}
          mediaPedidosAtor={context.mediaPedidosAtor}
          registraAnomaliaVolume={context.registraAnomaliaVolume}
        />
      );
    case "numeracao":
      if (isNumeracaoDashboard) {
        return <NumberingDashboard role={context.role} fabricas={context.fabricas} />;
      }
      return (
        <NumberingPage
          notify={context.notify}
          role={context.role}
          ranges={context.faixas}
          setRanges={context.setFaixas}
          fabricas={context.fabricas}
          solicitacoesPnib={context.solicitacoesPnib}
          setSolicitacoesPnib={context.setSolicitacoesPnib}
          registraAnomaliaNumeracao={context.registraAnomaliaNumeracao}
          outboxPnib={context.outboxPnib}
          setOutboxPnib={context.setOutboxPnib}
        />
      );
    case "automacoes": {
      const sub = window.location.pathname.split("/").pop();
      if (sub === "auditoria")
        return (
          <AuditoriaAutomacoesPage
            role={context.role}
            auditoriaAutomacoes={context.auditoriaAutomacoes}
          />
        );
      return (
        <AutomacoesPage
          notify={context.notify}
          role={context.role}
          auditoriaAutomacoes={context.auditoriaAutomacoes}
          registraEventoAutomacao={context.registraEventoAutomacao}
          automacoes={context.automacoes}
          setAutomacoes={context.setAutomacoes}
          faixas={context.faixas}
          setFaixas={context.setFaixas}
          registraAnomaliaNumeracao={context.registraAnomaliaNumeracao}
          numSolicitacoes={context.numSolicitacoes}
          setNumSolicitacoes={context.setNumSolicitacoes}
        />
      );
    }
    case "pedidos":
      return (
        <FactoryPage
          notify={context.notify}
          role={context.role}
          pedidosFabrica={context.pedidosFabrica}
          setPedidosFabrica={context.setPedidosFabrica}
          numSolicitacoes={context.numSolicitacoes}
          setNumSolicitacoes={context.setNumSolicitacoes}
          faixas={context.faixas}
          segmentosProduzidos={context.segmentosProduzidos}
          setSegmentosProduzidos={context.setSegmentosProduzidos}
          setEnviosTransito={context.setEnviosTransito}
        />
      );
    case "numeracao-solicitada":
      return (
        <NumeracoesSolicitadasPage
          notify={context.notify}
          numSolicitacoes={context.numSolicitacoes}
          setNumSolicitacoes={context.setNumSolicitacoes}
          segmentosProduzidos={context.segmentosProduzidos}
        />
      );
    case "solicitar":
      return (
        <PedidosSolicitantePage
          role={context.role}
          requests={context.requests}
          onCreate={context.createRequest}
          envios={context.enviosTransito}
          boxes={context.conferenciaRecebimento}
          recusarEnviosFabrica={context.recusarEnviosFabrica}
        />
      );
  }
}

export function MovementItemsPage() {
  const { movementId } = useParams();
  const context = useOutletContext<PrototypeContext>();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("Todos");
  const [currentPage, setCurrentPage] = useState(1);
  const movement = context.moves.find((item) => String(item.id) === movementId);

  if (!movement) {
    return (
      <section className="panel movement-not-found">
        <div className="empty">
          <div>
            <Icon name="alert" size={27} />
          </div>
          <strong>Lançamento não encontrado</strong>
          <span>O registro informado não existe ou não está disponível para este perfil.</span>
          <Link className="btn secondary" to={`/${context.role}/historico`}>
            Voltar ao histórico
          </Link>
        </div>
      </section>
    );
  }

  const firstNumber = movement.items.match(/\d{15}/)?.[0] ?? "076210077200001";
  const movementItems = Array.from({ length: movement.qty }, (_, index) => {
    const number = String(Number(firstNumber) + index).padStart(15, "0");
    const status =
      movement.type === "Perda"
        ? "Perdido"
        : movement.type === "Cancelado"
          ? "Cancelado"
          : movement.used && index < Math.min(5, movement.qty)
            ? "Usado"
            : movement.type === "Abastecimento" || movement.type === "Devolução"
              ? "Disponível"
              : "Transferido";
    return {
      number,
      status,
      sequence: index + 1,
    };
  });
  const normalizedQuery = query.replace(/\D/g, "");
  const filteredItems = movementItems.filter(
    (item) =>
      (!normalizedQuery || item.number.includes(normalizedQuery)) &&
      (statusFilter === "Todos" || item.status === statusFilter),
  );
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const visibleItems = filteredItems.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function filterByStatus(value: string) {
    setStatusFilter(value);
    setCurrentPage(1);
  }

  return (
    <>
      <div className="movement-detail-actions">
        <Link className="back-link" to={`/${context.role}/historico`}>
          <span>←</span> Voltar ao histórico
        </Link>
        <span>Lançamento auditável · somente leitura</span>
      </div>

      <section className="movement-overview">
        <article className="movement-primary">
          <span>LANÇAMENTO</span>
          <strong>#LAN-2025-{movement.id}</strong>
          <Badge
            tone={
              movement.type === "Perda" || movement.type === "Cancelado"
                ? "red"
                : movement.type === "Venda"
                  ? "blue"
                  : movement.type === "Devolução"
                    ? "purple"
                    : "neutral"
            }
          >
            {movement.type}
          </Badge>
        </article>
        <article>
          <span>DATA E HORA</span>
          <strong>{movement.date}</strong>
          <small>{movement.time}</small>
        </article>
        <article>
          <span>ORIGEM</span>
          <strong>{movement.from}</strong>
          <small>Custodiante anterior</small>
        </article>
        <div className="movement-arrow">→</div>
        <article>
          <span>DESTINO</span>
          <strong>{movement.to}</strong>
          <small>Custodiante atual</small>
        </article>
        <article>
          <span>QUANTIDADE</span>
          <strong>{movement.qty}</strong>
          <small>brincos vinculados</small>
        </article>
      </section>

      <section className="panel movement-items-panel">
        <div className="panel-head">
          <div>
            <h2>Brincos vinculados</h2>
            <p>Relação individual dos itens que compõem o lançamento.</p>
          </div>
          <div className="movement-read">
            <Icon name="scan" size={17} />
            <span>
              LEITURA
              <strong>{movement.read}</strong>
            </span>
          </div>
        </div>
        <div className="filters">
          <div className="search-field movement-item-search">
            <Icon name="search" />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setCurrentPage(1);
              }}
              placeholder="Buscar número do brinco..."
            />
          </div>
          <select value={statusFilter} onChange={(event) => filterByStatus(event.target.value)}>
            <option>Todos</option>
            <option>Disponível</option>
            <option>Transferido</option>
            <option>Usado</option>
            <option>Perdido</option>
            <option>Cancelado</option>
          </select>
          <span className="result-count">{filteredItems.length} itens encontrados</span>
        </div>
        {visibleItems.length > 0 ? (
          <div className="table-wrap">
            <table className="movement-items-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Identificação do brinco</th>
                  <th>Situação atual</th>
                  <th>Origem</th>
                  <th>Destino</th>
                  <th>Conferência</th>
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((item, index) => (
                  <tr key={`${item.number}-${index}`}>
                    <td className="item-sequence">{String(item.sequence).padStart(3, "0")}</td>
                    <td>
                      <div className="movement-tag">
                        <span className="barcode-mark" aria-hidden="true" />
                        <strong>{formatarCodigoRecebimento(item.number)}</strong>
                      </div>
                    </td>
                    <td>
                      <Badge
                        tone={
                          item.status === "Usado" || item.status === "Perdido" || item.status === "Cancelado"
                            ? "red"
                            : item.status === "Disponível"
                              ? "green"
                              : "blue"
                        }
                      >
                        {item.status}
                      </Badge>
                    </td>
                    <td>{movement.from}</td>
                    <td>{movement.to}</td>
                    <td>
                      <span className="audit-check">
                        <Icon name="check" size={14} /> Rastreado
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty movement-items-empty">
            <div>
              <Icon name="search" size={25} />
            </div>
            <strong>Nenhum item encontrado</strong>
            <span>Altere os filtros ou busque outra numeração.</span>
          </div>
        )}
        <div className="panel-foot">
          <span>
            Exibindo {visibleItems.length ? (currentPage - 1) * pageSize + 1 : 0}–
            {Math.min(currentPage * pageSize, filteredItems.length)} de {filteredItems.length} itens
          </span>
          <div className="pagination">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
            >
              ‹
            </button>
            <button className="current">{currentPage}</button>
            {currentPage < totalPages && (
              <button onClick={() => setCurrentPage(currentPage + 1)}>{currentPage + 1}</button>
            )}
            <button
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
            >
              ›
            </button>
          </div>
        </div>
      </section>
    </>
  );
}

// Página dedicada de detalhes do lançamento — padrão dos detalhes (hero + painéis)
export function MovementDetailPage() {
  const { movementId } = useParams();
  const context = useOutletContext<PrototypeContext>();
  const role = context.role;
  const movement = context.moves.find((item) => String(item.id) === movementId);

  if (!movement) {
    return (
      <section className="panel movement-not-found">
        <div className="empty">
          <div>
            <Icon name="alert" size={27} />
          </div>
          <strong>Lançamento não encontrado</strong>
          <span>O registro informado não existe ou não está disponível para este perfil.</span>
          <Link className="btn secondary" to={`/${context.role}/historico`}>
            Voltar aos lançamentos
          </Link>
        </div>
      </section>
    );
  }

  return (
    <>
      <div className="tag-detail-actions tag-detail-hero">
        <Link
          className="tag-back-link"
          to={`/${role}/historico`}
          aria-label="Voltar aos lançamentos"
        >
          ←
        </Link>
        <div className="tag-detail-hero-copy">
          <div>
            <h1>Lançamento #LAN-2025-{movement.id}</h1>
            <Badge
              tone={
                movement.type === "Perda" || movement.type === "Cancelado"
                  ? "red"
                  : movement.type === "Devolução"
                    ? "purple"
                    : movement.type === "Venda"
                      ? "blue"
                      : "neutral"
              }
            >
              {movement.type}
            </Badge>
          </div>
          <p>
            {movement.qty.toLocaleString("pt-BR")} brincos &middot;{" "}
            {movement.date} às {movement.time} &middot; leitura de barras realizada
          </p>
        </div>
        <Link className="btn secondary" to={`/${role}/historico/${movement.id}/auditoria`}>
          <Icon name="history" size={15} /> Auditoria do lançamento
        </Link>
      </div>

      <div className="tag-detail-grid">
        <section className="panel tag-info-panel custody-panel">
          <div className="panel-head">
            <div>
              <h2>Dados do lançamento</h2>
              <p>Informações completas do registro</p>
            </div>
            <div className="stat-icon blue">
              <Icon name="history" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Tipo de lançamento</dt>
                <dd>{movement.type}</dd>
              </div>
              <div>
                <dt>Data e hora</dt>
                <dd>{movement.date} às {movement.time}</dd>
              </div>
              <div>
                <dt>Quantidade de brincos</dt>
                <dd>{movement.qty.toLocaleString("pt-BR")}</dd>
              </div>
              <div>
                <dt>Brincos</dt>
                <dd>{movement.items}</dd>
              </div>
              {/* CR-045 — justificativa obrigatória no rastro das saídas na posse do titular */}
              {movement.motivo && (
                <div>
                  <dt>Justificativa</dt>
                  <dd>{movement.motivo}</dd>
                </div>
              )}
              <div>
                <dt>Registro de leitura</dt>
                <dd>
                  <span className="audit-check">
                    <Icon name="check" size={14} /> Leitura de barras realizada
                  </span>
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="panel tag-info-panel origin-panel">
          <div className="panel-head">
            <div>
              <h2>Rota da custódia</h2>
              <p>De quem saiu e para quem foi</p>
            </div>
            <div className="stat-icon green">
              <Icon name="transfer" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Origem — quem enviou</dt>
                <dd>
                  <strong>{movement.from}</strong>
                  <small>{tipoAtor(movement.from)}</small>
                </dd>
              </div>
              <div>
                <dt>Destino — quem recebeu</dt>
                <dd>
                  {movement.to}
                  <small>{tipoAtor(movement.to)}</small>
                </dd>
              </div>
              <div>
                <dt>Situação</dt>
                <dd>
                  <Badge tone="green">{movement.state}</Badge>
                </dd>
              </div>
              <div>
                <dt>Lançamento vinculado</dt>
                <dd>{movement.link ?? "—"}</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </>
  );
}

// Página dedicada de auditoria do lançamento — rastro derivado do registro
export function AuditoriaMovimentacaoPage() {
  const { movementId } = useParams();
  const context = useOutletContext<PrototypeContext>();
  const role = context.role;
  const movement = context.moves.find((item) => String(item.id) === movementId);
  const auditoria: RegistroAuditoria[] = [];
  if (movement) {
    auditoria.push({
      quando: `${movement.date} ${movement.time}`,
      usuario: "sistema",
      evento: "Lançamento registrado",
      detalhe: `${movement.type} · ${movement.qty.toLocaleString("pt-BR")} brincos · leitura de barras realizada`,
    });
    // CR-045 — saída na posse do titular (Perda/Cancelado): a custódia não abre em ninguém
    if (movement.motivo) {
      auditoria.push({
        quando: movement.date,
        usuario: movement.from,
        evento: `Justificativa do ${movement.type.toLowerCase()}`,
        detalhe: movement.motivo,
      });
    }
    auditoria.push({
      quando: movement.date,
      usuario: "sistema",
      evento:
        movement.to === "—"
          ? movement.type === "Cancelado"
            ? "Cancelado — custódia fechada definitivamente (sem recebimento e sem volta)"
            : "Saída na posse do titular — sem custódia de destino"
          : "Custódia encerrada na origem e aberta no destino",
      detalhe:
        movement.to === "—"
          ? `${movement.from} (${tipoAtor(movement.from)}) → —`
          : `${movement.from} (${tipoAtor(movement.from)}) → ${movement.to} (${tipoAtor(movement.to)})`,
    });
    if (movement.used) {
      auditoria.push({
        quando: "—",
        usuario: "sistema",
        evento: "Brincos aplicados a animal",
        detalhe: "reversão apenas por estorno da SEAPI (RN-005)",
      });
    }
    if (movement.link) {
      auditoria.push({
        quando: "—",
        usuario: "sistema",
        evento: "Vinculado ao lançamento original",
        detalhe: `${movement.link} · Venda original`,
      });
    }
    auditoria.push({
      quando: movement.date,
      usuario: "sistema",
      evento: `Situação final: ${movement.state}`,
    });
  }
  return (
    <div className="page-container">
      <section className="header">
        <h3>Auditoria do lançamento</h3>
        <div className="header-actions">
          <Link className="btn secondary voltar-pill" to={`/${role}/historico/${movementId ?? ""}`}>
            ← Voltar ao lançamento
          </Link>
        </div>
      </section>
      <div className="dash-note">
        <span>
          {movement
            ? `Rastro do registro #LAN-2025-${movement.id} — derivado do próprio registro e dos vínculos de custódia. O rastro é imutável e acompanha o ciclo de vida do lançamento.`
            : "Lançamento não localizado — volte ao histórico."}
        </span>
      </div>
      <BlocoAuditoria
        registros={auditoria}
        titulo={movement ? `#LAN-2025-${movement.id}` : "Sem lançamento"}
        subtitulo="Do evento mais recente para o mais antigo"
      />
    </div>
  );
}

export function TagDetailPage() {
  const { tagNumber } = useParams();
  const context = useOutletContext<PrototypeContext>();
  const number = (tagNumber ?? "").replace(/\D/g, "");
  const range = stockBase.find(
    (item) => Number(number) >= Number(item.start) && Number(number) <= Number(item.end),
  );
  // Estado único: a custódia real do brinco vem das passagens (faixaPieces) — cobre sub-faixas
  // de qualquer titular (ex.: produtor) que não estejam no stockBase do estoque da agropecuária
  const piece = Object.values(faixaPieces)
    .flat()
    .find((p) => Number(number) >= Number(p.s1) && Number(number) <= Number(p.s2));

  if (number.length !== 15 || (!range && !piece)) {
    return (
      <section className="panel movement-not-found">
        <div className="empty">
          <div>
            <Icon name="alert" size={27} />
          </div>
          <strong>Brinco não encontrado</strong>
          <span>O item informado não pertence ao estoque consultado.</span>
          <Link className="btn secondary" to={`/${context.role}/estoque`}>
            Voltar ao estoque
          </Link>
        </div>
      </section>
    );
  }

  const holder = piece?.titular ?? (context.role === "produtor" ? "João Pedro Fagundes" : "Agropecuária Pampa Sul Ltda.");
  const holderType =
    holder === "João Pedro Fagundes"
      ? "Produtor rural"
      : context.role === "produtor"
        ? "Produtor rural"
        : "Estocador";
  const status = piece
    ? piece.perdida
      ? "Perdido" // CR-045 (D-1) — linha aberta marcada no titular
      : piece.note.includes("aplicados")
        ? "Usado"
        : "Disponível"
    : range?.status ?? "Disponível";
  const entradaCustodia = piece?.note ?? range?.source ?? "Recebimento em 16/06/2025";
  const faixaOrigemInicio = piece?.s1 ?? range?.start ?? number;
  const faixaOrigemFim = piece?.s2 ?? range?.end ?? number;

  return (
    <>
      <div className="tag-detail-actions tag-detail-hero">
        <Link
          className="tag-back-link"
          to={`/${context.role}/estoque`}
          aria-label="Voltar ao estoque"
        >
          ←
        </Link>
        <div className="tag-detail-hero-copy">
          <div>
            <h1>Brinco {formatarCodigoRecebimento(number)}</h1>
            {/* CR-045: Perdido em amarelo — estado provisório (achado devolve à disposição) */}
            <Badge tone={status === "Usado" ? "red" : status === "Perdido" ? "yellow" : "green"}>
              {status}
            </Badge>
          </div>
          <p>Sob custódia de {holder} — {entradaCustodia}</p>
        </div>
      </div>

      <div className="tag-detail-grid">
        <section className="panel tag-info-panel custody-panel">
          <div className="panel-head">
            <div>
              <h2>Custódia atual</h2>
              <p>Responsável pelo item neste momento</p>
            </div>
            <div className="stat-icon green">
              <Icon name="users" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Titular</dt>
                <dd>{holder}</dd>
              </div>
              <div>
                <dt>Tipo de custodiante</dt>
                <dd>{holderType}</dd>
              </div>
              <div>
                <dt>Município</dt>
                <dd>Bagé/RS</dd>
              </div>
              <div>
                <dt>Entrada no estoque</dt>
                <dd>{entradaCustodia}</dd>
              </div>
              <div>
                <dt>Dias sob custódia</dt>
                <dd>2 dias</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="panel tag-info-panel origin-panel">
          <div className="panel-head">
            <div>
              <h2>Origem e fabricação</h2>
              <p>Dados da faixa que originou o brinco</p>
            </div>
            <div className="stat-icon blue">
              <Icon name="factory" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Faixa de origem</dt>
                <dd>
                  {formatarCodigoRecebimento(faixaOrigemInicio)} a {formatarCodigoRecebimento(faixaOrigemFim)}
                </dd>
              </div>
              <div>
                <dt>Origem da numeração</dt>
                <dd>PNIB</dd>
              </div>
              <div>
                <dt>Fábrica</dt>
                <dd>Identifica Brasil S.A.</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>

      <section className="panel tag-timeline-panel">
        <div className="panel-head">
          <div>
            <h2>Linha do tempo da cadeia de custódia</h2>
            <p>Eventos preservados para rastreabilidade e auditoria.</p>
          </div>
        </div>
        <div className="custody-timeline custody-timeline-refined">
          <article>
            <div className="timeline-marker">
              <Icon name="hash" size={16} />
            </div>
            <div className="timeline-copy">
              <span>04/06/2025 · 09:15</span>
              <strong>Numeração autorizada pelo PNIB</strong>
              <p>Faixa disponibilizada à SEAPI para fabricação.</p>
            </div>
            <Badge tone="blue">Origem</Badge>
          </article>
          <article>
            <div className="timeline-marker">
              <Icon name="factory" size={16} />
            </div>
            <div className="timeline-copy">
              <span>12/06/2025 · 16:40</span>
              <strong>Envio declarado pela fábrica</strong>
              <p>Caixa 01 declarada com código inicial e código final.</p>
            </div>
            <Badge tone="neutral">Fabricação</Badge>
          </article>
          <article className="current">
            <div className="timeline-marker">
              <Icon name="scan" size={16} />
            </div>
            <div className="timeline-copy">
              <span>16/06/2025 · 14:32</span>
              <strong>Recebido pela Agropecuária Pampa Sul</strong>
              <p>Faixa conferida por leitura dos dois códigos da caixa.</p>
              <Link to={`/${context.role}/historico/1847/itens`}>
                #LAN-2025-1847 · Ver lançamento
              </Link>
            </div>
            <Badge tone="green">Custódia atual</Badge>
          </article>
        </div>
      </section>
    </>
  );
}

type RegistroAuditoria = {
  quando: string;
  usuario: string;
  evento: string;
  detalhe?: string;
  alvo?: string;
};

const agoraAuditoria = () =>
  new Date().toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

const dataDe = (texto: string) => texto.match(/\d{2}\/\d{2}\/\d{4}/)?.[0] ?? "—";

// Bloco de auditoria reutilizável — histórico imutável de uma entidade (estocador, faixa, automação)
function BlocoAuditoria({
  registros,
  titulo = "Auditoria",
  subtitulo = "Do evento mais recente para o mais antigo",
}: {
  registros: RegistroAuditoria[];
  titulo?: string;
  subtitulo?: string;
}) {
  return (
    <section className="panel audit-block-panel">
      <div className="panel-head">
        <div>
          <h2>{titulo}</h2>
          <p>{subtitulo}</p>
        </div>
        <span className="head-badge">{registros.length} registros</span>
      </div>
      {registros.length === 0 ? (
        <p className="aging-note" style={{ padding: "0 20px 14px" }}>
          Nenhum evento registrado.
        </p>
      ) : (
        <table className="history-table">
          <thead>
            <tr>
              <th>Quando</th>
              <th>Usuário</th>
              <th>Evento</th>
              <th>Detalhe</th>
            </tr>
          </thead>
          <tbody>
            {registros.map((r, i) => (
              <tr key={i}>
                <td>{r.quando}</td>
                <td>{r.usuario}</td>
                <td>{r.evento}</td>
                <td>{r.detalhe ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function RangeDetailPage() {
  const { rangeId } = useParams();
  const context = useOutletContext<PrototypeContext>();
  // Estado elevado (faixas do outlet) — cobre faixas geradas/concedidas na sessão; o
  // fallback sintético permanece só para IDs avulsos fora do estado
  const range = context.faixas.find((r) => r.start === rangeId || r.end === rangeId)
    // Fallback para faixas geradas dinamicamente (pool ou manual) que não estão na const global
    ?? (rangeId ? {
      // Generalizado para o comprimento do próprio rangeId (SISBOV 14 × INTERNACIONAL 15)
      start: rangeId.padStart(rangeId.length, "0"),
      end: rangeId.padStart(rangeId.length, "0"),
      qty: 0,
      tipo: rangeId.startsWith("105") ? "SISBOV" : "INTERNACIONAL",
      origem: "Interna",
      situacao: "Disponível",
      destino: null,
      dataCadastro: new Date().toLocaleDateString("pt-BR"),
      fonteInterna: true,
      criadoPor: "Não registrado — faixa avulsa",
      modoGeracao: "Antigo",
    } : undefined);

  if (!range) {
    return (
      <section className="panel movement-not-found">
        <div className="empty">
          <div>
            <Icon name="alert" size={27} />
          </div>
          <strong>Faixa não encontrada</strong>
          <span>A faixa de numeração informada não foi localizada.</span>
          <Link className="btn secondary" to={`/${context.role}/numeracao`}>
            Voltar à gestão de numeração
          </Link>
        </div>
      </section>
    );
  }

  return (
    <>
      <div className="tag-detail-actions tag-detail-hero">
        <Link
          className="tag-back-link"
          to={`/${context.role}/numeracao`}
          aria-label="Voltar à gestão de numeração"
        >
          ←
        </Link>
        <div className="tag-detail-hero-copy">
          <div>
            <h1>
              Faixa <TagNumeroBrinco tipo={range.tipo} valor={range.start} /> a{" "}
              <TagNumeroBrinco tipo={range.tipo} valor={range.end} />
            </h1>
            <Badge tone={range.situacao === "Disponível" ? "green" : "yellow"}>
              {range.situacao}
            </Badge>
          </div>
          <p>
            {range.qty.toLocaleString("pt-BR")} brincos &middot;{" "}
            {labelTipoBrinco(range.tipo)} &middot;{" "}
            {range.origem === "PNIB" ? "Autorizado pelo PNIB" : "Faixa interna SDA"}
          </p>
        </div>
        <Link
          className="btn secondary"
          to={`/${context.role}/numeracao/${range.start}/auditoria`}
        >
          <Icon name="history" size={15} /> Auditoria da faixa
        </Link>
      </div>

      <div className="tag-detail-grid">
        <section className="panel tag-info-panel custody-panel">
          <div className="panel-head">
            <div>
              <h2>Dados da faixa</h2>
              <p>Informações completas da numeração</p>
            </div>
            <div className="stat-icon blue">
              <Icon name="hash" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Intervalo</dt>
                <dd>
                  <TagNumeroBrinco tipo={range.tipo} valor={range.start} /> a{" "}
                  <TagNumeroBrinco tipo={range.tipo} valor={range.end} />
                </dd>
              </div>
              <div>
                <dt>Quantidade de brincos</dt>
                <dd>{range.qty.toLocaleString("pt-BR")}</dd>
              </div>
              <div>
                <dt>Tipo</dt>
                <dd>{labelTipoBrinco(range.tipo)}</dd>
              </div>
              <div>
                <dt>Origem</dt>
                <dd>{range.origem === "PNIB" ? "PNIB — Programa Nacional de Identificação de Bovinos" : "Interna — faixa gerida pela SDA"}</dd>
              </div>
              <div>
                <dt>Fonte</dt>
                <dd>{range.fonteInterna ? "Produção interna SDA" : "Autorização externa (PNIB)"}</dd>
              </div>
              <div>
                <dt>Data de cadastro</dt>
                <dd>{range.dataCadastro}</dd>
              </div>
              <div>
                <dt>Gerado por</dt>
                <dd>{range.criadoPor}</dd>
              </div>
              <div>
                <dt>Modo de geração</dt>
                <dd>{range.modoGeracao}</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="panel tag-info-panel origin-panel">
          <div className="panel-head">
            <div>
              <h2>Destino e situação</h2>
              <p>Onde a faixa está alocada</p>
            </div>
            <div className="stat-icon green">
              <Icon name="box" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Situação atual</dt>
                <dd>
                  <Badge tone={range.situacao === "Disponível" ? "green" : "yellow"}>
                    {range.situacao}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt>Brincos distribuídos</dt>
                <dd>
                  {(faixaPieces[range.start] ?? [])
                    .reduce((n, p) => n + p.qty, 0)
                    .toLocaleString("pt-BR")}{" "}
                  de {range.qty.toLocaleString("pt-BR")}
                </dd>
              </div>
              <div>
                <dt>Destinatário</dt>
                <dd>{range.destino ?? "Estoque central SDA"}</dd>
              </div>
              <div>
                <dt>Disponível para distribuição</dt>
                <dd>{range.situacao === "Disponível" ? "Sim" : "Não"}</dd>
              </div>
              <div>
                <dt>Fabricante associado</dt>
                <dd>{range.destino && range.situacao === "Distribuída" ? range.destino : "—"}</dd>
              </div>
            </dl>
          </div>
        </section>

      </div>

      <section className="panel faixa-pieces-panel">
          <div className="panel-head">
            <div>
              <h2>Brincos por titular</h2>
              <p>Os brincos desta faixa e o titular de cada bloco</p>
            </div>
            <Badge tone="purple">
              {(faixaPieces[range.start] ?? []).length} pedaços
            </Badge>
          </div>
          {(faixaPieces[range.start] ?? []).length > 0 ? (
            <div className="table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Titular</th>
                    <th>Intervalo</th>
                    <th>Brincos</th>
                    <th>Origem da posse</th>
                  </tr>
                </thead>
                <tbody>
                  {(faixaPieces[range.start] ?? []).map((p, i) => (
                    <tr key={i}>
                      <td>
                        <strong>{p.titular}</strong>
                      </td>
                      <td>
                        <TagNumeroBrinco tipo={range.tipo} valor={p.s1} /> a{" "}
                        <TagNumeroBrinco tipo={range.tipo} valor={p.s2} />
                      </td>
                      <td>
                        <strong>{p.qty.toLocaleString("pt-BR")}</strong>
                      </td>
                      <td>{p.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="pieces-empty">
              Faixa íntegra no estoque central — sem espalhamento entre titulares.
            </p>
          )}
        </section>

      <section className="panel tag-timeline-panel">
        <div className="panel-head">
          <div>
            <h2>Linha do tempo da faixa</h2>
            <p>Eventos desde o cadastro até a situação atual.</p>
          </div>
        </div>
        <div className="timeline-alternate">
          <div className="line"></div>
          <div className="timeline-items">
            <div className="timeline-item left">
              <div className="content">
                <small>{range.dataCadastro}</small>
                <h4>
                  {range.origem === "PNIB"
                    ? "Numeração autorizada pelo PNIB"
                    : "Faixa interna gerada pela SDA"}
                </h4>
                <p>
                  Gerada por {range.criadoPor}
                  {range.modoGeracao !== "Antigo" && ` (${range.modoGeracao.toLowerCase()})`} ·{" "}
                  {range.qty.toLocaleString("pt-BR")} brincos &middot;{" "}
                  {labelTipoBrinco(range.tipo)}
                </p>
              </div>
              <div className="dot"></div>
            </div>

            {range.situacao === "Distribuída" && range.destino && (
              <div className="timeline-item right">
                <div className="dot"></div>
                <div className="content">
                  <small>{range.dataCadastro}</small>
                  <h4>Distribuída para {range.destino}</h4>
                  <p>
                    Faixa alocada para fabricação dos brincos sob responsabilidade do destinatário.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

// Rede de titulares do estoque SEAPI — seed da fatia de mundo `holderStocks` (o canal
// "Ligado no novo × Portal Antigo" muda na ligação do titular e sobrevive ao F5)
type TitularEstoqueRow = {
  select: string;
  titular: string;
  doc: string;
  perfil: string;
  canal: "NOVO" | "PORTAL";
  ranges: number;
  brincos: number;
};

const holderStocksSeed: TitularEstoqueRow[] = [
  {
    select: "Agropecuária Pampa Sul Ltda.",
    titular: "Agropecuária Pampa Sul Ltda.",
    doc: "05.043.762/0001-68",
    perfil: "PJ · LOJA_AGROPECUARIA",
    canal: "NOVO",
    ranges: 6,
    brincos: 473,
  },
  {
    select: "Antônio Carlos Silveira — PF",
    titular: "Antônio Carlos Silveira",
    doc: "123.456.789-00",
    perfil: "PF · CREDENCIADO",
    canal: "NOVO",
    ranges: 2,
    brincos: 120,
  },
  {
    select: "João Pedro Fagundes — Produtor",
    titular: "João Pedro Fagundes",
    doc: "234.567.890-11",
    perfil: "PRODUTOR",
    canal: "NOVO",
    ranges: 3,
    brincos: 22,
  },
  {
    select: "Prefeitura Municipal de Bagé — Portal Antigo",
    titular: "Prefeitura Municipal de Bagé",
    doc: "92.876.543/0001-10",
    perfil: "PREFEITURA",
    canal: "PORTAL",
    ranges: 3,
    brincos: 960,
  },
  {
    select: "Depósito central SEAPI",
    titular: "Depósito central SEAPI",
    doc: "10.000.000/0001-91",
    perfil: "SEAPI",
    canal: "NOVO",
    ranges: 3,
    brincos: 1200,
  },
];

function StockPage({
  role,
  producerAdded,
  onModal,
  notify,
  regras,
  holderStocks,
  setHolderStocks,
}: {
  role: Role;
  producerAdded: string[];
  onModal: (m: Modal) => void;
  // CR-045 — o achado confirma no próprio estoque (toast de trilha) e a declaração do
  // CANCELADO é regulada pela célula da matriz do perfil (RN-033: BLOQUEIO = ausente).
  notify: (m: string) => void;
  regras: Record<string, PerfilRegras>;
  holderStocks: TitularEstoqueRow[];
  setHolderStocks: React.Dispatch<React.SetStateAction<TitularEstoqueRow[]>>;
}) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"range" | "item">("range");
  const [buscaEstoque, setBuscaEstoque] = useState("");
  const [situacaoEstoque, setSituacaoEstoque] = useState("Todas as situações");
  const [holder, setHolder] = useState(
    role === "pf"
      ? "Antônio Carlos Silveira — PF"
      : role === "produtor"
        ? "João Pedro Fagundes — Produtor"
        : "Agropecuária Pampa Sul Ltda.",
  );
  const isLegado = role === "seapi" && holder.startsWith("Prefeitura Municipal de Bagé");
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const showDetail = role !== "seapi";
  const ligarAtor = (sel: string) =>
    setHolderStocks((list) =>
      list.map((h) => (h.select === sel ? { ...h, canal: "NOVO" as const } : h)),
    );
  const custodiaTotal = holderStocks.reduce((n, h) => n + h.brincos, 0);
  const legadoBrincos = holderStocks
    .filter((h) => h.canal === "PORTAL")
    .reduce((n, h) => n + h.brincos, 0);
  const subFaixasTotal = holderStocks.reduce((n, h) => n + h.ranges, 0);
  // CR-045 (D-3) — a declaração do CANCELADO é derivada da matriz (RN-033): o acesso ao
  // formulário existe quando a célula Cancelado · Enviar do perfil não está bloqueada
  // (seed: só a SEAPI — que MAY delegar pela matriz, efeito prospectivo).
  const podeCancelar = podeDeclararCancelado(perfilPorRole[role], regras);
  // Estoque do titular — derivado dos pedaços por titular do estado único (faixaPieces, Opção 3)
  const titularAtual =
    holderStocks.find((h) => h.select === holder)?.titular ?? holder;
  const blocosDoTitular: {
    start: string;
    end: string;
    qty: number;
    source: string;
    status: string;
    fabricante: string;
    perdida?: boolean;
  }[] = [];
  for (const pieces of Object.values(faixaPieces)) {
    for (const p of pieces) {
      if (p.titular !== titularAtual) continue;
      blocosDoTitular.push({
        start: p.s1,
        end: p.s2,
        qty: p.qty,
        source: p.note,
        // CR-045 (D-1): a marca Perdido sobrepõe a Disponibilidade — a linha fica aberta
        // no titular até o achado (volta a Disponível) ou o cancelamento (fecha).
        status: p.perdida ? "Perdido" : p.note.includes("aplicados") ? "Usado" : "Disponível",
        fabricante: "Identifica Brasil S.A.",
        perdida: p.perdida,
      });
    }
  }
  const blocosFiltrados = blocosDoTitular.filter((s) => {
    if (situacaoEstoque !== "Todas as situações" && s.status !== situacaoEstoque) return false;
    const q = buscaEstoque.trim().toLowerCase();
    if (q && !`${s.start} ${s.end} ${s.fabricante}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const brincosDoTitular = blocosDoTitular.flatMap((b) =>
    Array.from({ length: b.qty }, (_, i) => ({
      number: String(Number(b.start) + i).padStart(15, "0"),
      faixa: `${formatarCodigoRecebimento(b.start)} a ${formatarCodigoRecebimento(b.end)}`,
      fabricante: b.fabricante,
      status: b.status,
      entrada: b.source,
    })),
  );
  const brincosFiltrados = brincosDoTitular.filter((s) => {
    if (situacaoEstoque !== "Todas as situações" && s.status !== situacaoEstoque) return false;
    return s.number.toLowerCase().includes(buscaEstoque.trim().toLowerCase());
  });
  const activeFilterCount = [
    situacaoEstoque !== "Todas as situações",
    buscaEstoque.trim() !== "",
  ].filter(Boolean).length;
  function clearFilters() {
    setBuscaEstoque("");
    setSituacaoEstoque("Todas as situações");
  }
  // RN-032: filtros da listagem de titulares da SEAPI — busca, perfil e canal de operação
  const [buscaTitular, setBuscaTitular] = useState("");
  const [perfilTitular, setPerfilTitular] = useState("Todos os perfis");
  const [canalTitular, setCanalTitular] = useState("Todos os canais");
  const [filtrosTitularesAbertos, setFiltrosTitularesAbertos] = useState(true);
  const perfisTitulares = Array.from(new Set(holderStocks.map((h) => h.perfil))).sort();
  const titularesFiltrados = holderStocks.filter((h) => {
    if (perfilTitular !== "Todos os perfis" && h.perfil !== perfilTitular) return false;
    if (canalTitular !== "Todos os canais" && h.canal !== canalTitular) return false;
    const q = buscaTitular.trim().toLowerCase();
    if (q && !`${h.titular} ${h.doc}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const activeFilterCountTitulares = [
    buscaTitular.trim() !== "",
    perfilTitular !== "Todos os perfis",
    canalTitular !== "Todos os canais",
  ].filter(Boolean).length;
  function clearTitularesFilters() {
    setBuscaTitular("");
    setPerfilTitular("Todos os perfis");
    setCanalTitular("Todos os canais");
  }
  return (
    <>
      <section className="header">
        <h3>{role === "seapi" ? "Estoque da rede de estocadores" : "Meu estoque"}</h3>
        <div className="header-actions">
          {role === "seapi" ? (
            <span className="head-badge">
              {titularesFiltrados.length === holderStocks.length
                ? `${holderStocks.length} titulares com estoque`
                : `${titularesFiltrados.length} de ${holderStocks.length} titulares`}
            </span>
          ) : (
            <>
              {/* CR-045 (D-3) — entrada do CANCELADO derivada da matriz (RN-033): só existe
                  quando a célula Cancelado · Enviar do perfil não está bloqueada */}
              {podeCancelar && (
                <button
                  className="btn danger"
                  onClick={() => onModal({ type: "cancelar" })}
                  title="A perda definitiva — os brincos saem de circulação para sempre, com justificativa"
                >
                  <Icon name="trash" size={14} /> Declarar cancelado
                </button>
              )}
              <div className="segmented">
                <button className={mode === "range" ? "selected" : ""} onClick={() => setMode("range")}>
                  Por faixa
                </button>
                <button className={mode === "item" ? "selected" : ""} onClick={() => setMode("item")}>
                  Por brinco
                </button>
              </div>
            </>
          )}
        </div>
      </section>
      {showDetail && (
        <form className="filters-card" onSubmit={(e) => e.preventDefault()}>
          <div className="filters-header">
            <button type="button" className="filters-toggle" onClick={() => setFiltersExpanded((v) => !v)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d={filtersExpanded ? "M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" : "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"}/>
              </svg>
              <span className="filters-title">Filtros</span>
              {activeFilterCount > 0 && <span className="filter-count-badge">{activeFilterCount}</span>}
            </button>
            <div className="filters-header-actions">
              <button type="button" className="btn-search">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                Pesquisar
              </button>
              <button type="button" className="btn-clear" onClick={clearFilters}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
                Limpar
              </button>
            </div>
          </div>
          {filtersExpanded && (
            <div className="filters-body">
              <div className="filter-row filter-row--full">
                <div className="search-field filter-field">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                  </svg>
                  <input
                    placeholder="Buscar por numeração ou fabricante..."
                    value={buscaEstoque}
                    onChange={(e) => setBuscaEstoque(e.target.value)}
                  />
                </div>
              </div>
              <div className="filter-row">
                <select className="filter-field" value={situacaoEstoque} onChange={(e) => setSituacaoEstoque(e.target.value)}>
                  <option>Todas as situações</option>
                  <option>Disponível</option>
                  <option>Perdido</option>
                  <option>Usado</option>
                </select>
              </div>
            </div>
          )}
        </form>
      )}
      {role === "seapi" && (
        <form className="filters-card" onSubmit={(e) => e.preventDefault()}>
          <div className="filters-header">
            <button type="button" className="filters-toggle" onClick={() => setFiltrosTitularesAbertos((v) => !v)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d={filtrosTitularesAbertos ? "M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" : "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"}/>
              </svg>
              <span className="filters-title">Filtros</span>
              {activeFilterCountTitulares > 0 && <span className="filter-count-badge">{activeFilterCountTitulares}</span>}
            </button>
            <div className="filters-header-actions">
              <button type="button" className="btn-search">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                Pesquisar
              </button>
              <button type="button" className="btn-clear" onClick={clearTitularesFilters}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
                Limpar
              </button>
            </div>
          </div>
          {filtrosTitularesAbertos && (
            <div className="filters-body">
              <div className="filter-row filter-row--full">
                <div className="search-field filter-field">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                  </svg>
                  <input
                    placeholder="Buscar por titular ou CNPJ/CPF..."
                    value={buscaTitular}
                    onChange={(e) => setBuscaTitular(e.target.value)}
                  />
                </div>
              </div>
              <div className="filter-row">
                <select className="filter-field" value={perfilTitular} onChange={(e) => setPerfilTitular(e.target.value)}>
                  <option>Todos os perfis</option>
                  {perfisTitulares.map((p) => (
                    <option key={p} value={p}>
                      {p.split(" · ").map((parte) => labelPerfil(parte)).join(" · ")}
                    </option>
                  ))}
                </select>
                <select className="filter-field" value={canalTitular} onChange={(e) => setCanalTitular(e.target.value)}>
                  <option value="Todos os canais">Todos os canais</option>
                  <option value="NOVO">Ligado no novo</option>
                  <option value="PORTAL">Portal Antigo</option>
                </select>
              </div>
            </div>
          )}
        </form>
      )}
      {role === "seapi" && (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Titulares e seus estoques</h2>
              <p>Visão consolidada — clique em um titular para abrir a posição detalhada dele</p>
            </div>
            <Badge tone="blue">{titularesFiltrados.length} titulares</Badge>
          </div>
          <div className="table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Titular</th>
                  <th>Perfil / natureza</th>
                  <th>Canal de operação</th>
                  <th>Blocos de brincos</th>
                  <th>Brincos</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {titularesFiltrados.map((h) => (
                  <tr key={h.select} className={holder === h.select ? "expanded-row" : ""}>
                    <td>
                      <strong>{h.titular}</strong>
                      <small style={{ display: "block", color: "#59697c" }}>{h.doc}</small>
                    </td>
                    <td>
                      {h.perfil
                        .split(" · ")
                        .map((parte) => labelPerfil(parte))
                        .join(" · ")}
                    </td>
                    <td>
                      <Badge tone={h.canal === "NOVO" ? "blue" : "neutral"}>
                        {h.canal === "NOVO" ? "Ligado no novo" : "Portal Antigo"}
                      </Badge>
                    </td>
                    <td>{h.ranges}</td>
                    <td>
                      <strong>{h.brincos.toLocaleString("pt-BR")}</strong>
                    </td>
                    <td>
                      <div className="action-cell">
                        <button
                          className="btn secondary"
                          onClick={() =>
                            navigate(
                              `/${role}/estoque/estocador?nome=${encodeURIComponent(h.select)}`,
                            )
                          }
                        >
                          <Icon name="eye" size={15} /> Abrir estoque
                        </button>
                        {h.canal === "PORTAL" && (
                          <button className="btn secondary" onClick={() => ligarAtor(h.select)}>
                            <Icon name="zap" size={15} /> Ligar no novo
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {titularesFiltrados.length === 0 && (
                  <tr>
                    <td colSpan={6}>
                      <span className="busca-vazia">
                        Nenhum titular para os filtros aplicados — limpe um filtro para ver a rede.
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="panel-foot">
            <span>Consolidado de todos os titulares · visão de gestão administrativa</span>
          </div>
        </section>
      )}
      {showDetail && (
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Brincos em estoque</h2>
            <p>
              {/* Painel só renderiza com showDetail (role !== "seapi") — a variante
                  "seapi" era inacessível (TS2367) e foi removida sem mudança de comportamento */}
              Posição atual por numeração e situação
              {mode === "range"
                ? ` · ${blocosFiltrados.length} de ${blocosDoTitular.length} faixas no recorte`
                : ` · ${brincosFiltrados.length} de ${brincosDoTitular.length} brincos no recorte`}
            </p>
          </div>
        </div>
        {mode === "range" ? (
          <div className="range-list">
            {blocosFiltrados.map((s, i) => (
              <article
                className={`range-card ${role === "produtor" ? "clicavel" : ""}`}
                key={s.start}
                title={role === "produtor" ? "Ver o detalhe desta faixa" : undefined}
                onClick={
                  role === "produtor"
                    ? () => navigate(`/${role}/estoque/faixa?s1=${s.start}&s2=${s.end}`)
                    : undefined
                }
              >
                <div className="range-stripe"></div>
                <div className="range-main">
                  <div>
                    <span className="eyebrow">FAIXA {String(i + 1).padStart(2, "0")}</span>
                    <strong>
                      {formatarCodigoRecebimento(s.start)} <em>a</em> {formatarCodigoRecebimento(s.end)}
                    </strong>
                    <small>{s.source}</small>
                    <small className="range-fabricante">
                      <Icon name="factory" size={11} />
                      Fabricante: {s.fabricante}
                    </small>
                  </div>
                </div>
                <div className="range-qty">
                  <strong>{s.qty}</strong>
                  <span>brincos</span>
                </div>
                {/* CR-045 (D-1): Perdido em amarelo (estado provisório — o achado devolve) ×
                    Usado em vermelho (definitivo) */}
                <Badge
                  tone={
                    s.status === "Disponível"
                      ? "green"
                      : s.status === "Perdido"
                        ? "yellow"
                        : "red"
                  }
                >
                  {s.status}
                </Badge>
                {role !== "produtor" && !isLegado && (
                  <div className="row-actions">
                    {s.perdida ? (
                      /* CR-045 (D-2) — ACHADO: o declarante confirma que o brinco foi
                          encontrado e ele volta a Disponível na própria custódia, sem
                          passagem pela matriz; a trilha fica na piece e no toast. */
                      <button
                        className="text-btn"
                        title="O brinco foi encontrado — confirme o achado e ele volta a Disponível na sua custódia"
                        onClick={() => {
                          const achados = marcarAchadoCustodia(titularAtual, s.start, s.end);
                          notify(
                            achados > 0
                              ? `Brinco perdido encontrado — ${achados.toLocaleString("pt-BR")} ${achados === 1 ? "brinco volta" : "brincos voltam"} à custódia de ${titularAtual} como Disponível.`
                              : "Nenhum trecho perdido corresponde a este intervalo.",
                          );
                        }}
                      >
                        <Icon name="search" /> Brinco encontrado
                      </button>
                    ) : (
                      <>
                        <button
                          title="Demonstração — na implementação, a disponibilidade vem da matriz de regras do perfil"
                          onClick={() => onModal({ type: "transferir" })}
                        >
                          <Icon name="transfer" /> Transferir
                        </button>
                        {/* CR-045 (D-1): a perda marca a custódia — a piece clicada fica
                            aberta no titular com a marca Perdido (não fecha a custódia) */}
                        <button
                          className="danger-link"
                          title="Registra a perda — os brincos ficam marcados como Perdidos na sua custódia até o achado ou cancelamento"
                          onClick={() => onModal({ type: "perda", alvo: { s1: s.start, s2: s.end } })}
                        >
                          <Icon name="trash" /> Perda
                        </button>
                      </>
                    )}
                  </div>
                )}
              </article>
            ))}
            {role === "produtor" && producerAdded.length > 0 && (
              <article className="range-card fresh">
                <div className="range-stripe"></div>
                <div className="range-main">
                  <div>
                    <span className="eyebrow">CRÉDITO IMEDIATO · AGORA</span>
                    <strong>
                      {formatarCodigoRecebimento(producerAdded[0])} <em>a</em>{" "}
                      {formatarCodigoRecebimento(producerAdded[producerAdded.length - 1])}
                    </strong>
                    <small>Venda pela Agropecuária Pampa Sul</small>
                  </div>
                </div>
                <div className="range-qty">
                  <strong>{producerAdded.length}</strong>
                  <span>brincos</span>
                </div>
                <Badge tone="green">Disponível</Badge>
              </article>
            )}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Identificação do brinco</th>
                  <th>Faixa</th>
                  <th>Fabricante</th>
                  <th>Situação</th>
                  <th>Entrada no estoque</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {brincosFiltrados.map((b, index) => (
                  <tr key={`${b.number}-${index}`}>
                    <td className="tag-number">
                      <Link to={`/${role}/estoque/brinco/${b.number}`}>{formatarCodigoRecebimento(b.number)}</Link>
                    </td>
                    <td>
                      <Link to={`/${role}/estoque/brinco/${b.number}`}>{b.faixa}</Link>
                    </td>
                    <td>{b.fabricante}</td>
                    <td>
                      {/* CR-045: Perdido em amarelo — estado provisório (achado devolve) */}
                      <Badge
                        tone={
                          b.status === "Usado"
                            ? "red"
                            : b.status === "Perdido"
                              ? "yellow"
                              : "green"
                        }
                      >
                        {b.status}
                      </Badge>
                    </td>
                    <td>{b.entrada}</td>
                    <td>
                      <Link
                        className="icon-btn detail-link"
                        to={`/${role}/estoque/brinco/${b.number}`}
                        aria-label={`Ver detalhes do brinco ${formatarCodigoRecebimento(b.number)}`}
                        title="Ver detalhes do brinco"
                      >
                        <Icon name="eye" size={17} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="panel-foot">
          <span>
            Exibindo {mode === "range" ? blocosFiltrados.length : brincosFiltrados.length} de{" "}
            {blocosDoTitular.length} registros · estoque central como origem única
          </span>
          <div className="pagination">
            <button disabled>‹</button>
            <button className="current">1</button>
            <button>2</button>
            <button>3</button>
            <button>›</button>
          </div>
        </div>
      </section>
      )}
    </>
  );
}

const MAX_BRINCOS_POR_CAIXA = 1000;
// RN-021 (teto oficial confirmado pelo cliente): Internacional (076) tem 15 dígitos; Nacional · SISBOV (105) tem 14
const DIGITOS_POR_PREFIXO: Record<string, number> = { "076": 15, "105": 14 };

// Página dedicada do estoque de um titular (SEAPI) — substitui a visão de detalhe embutida
function EstoqueTitularPage({
  role,
  nome,
  regras,
}: {
  role: Role;
  nome: string;
  // CR-045 — a declaração do CANCELADO na custódia própria é regulada pela matriz (RN-033)
  regras: Record<string, PerfilRegras>;
}) {
  const navigate = useNavigate();
  // Ações do titular na custódia própria (CR-045): achado (toast) e CANCELADO (modal) —
  // o contexto da casca fornece notify/openModal sem prop-drilling pelo ModulePage.
  const casca = useOutletContext<PrototypeContext>();
  const [mode, setMode] = useState<"range" | "item">("range");
  const [buscaEstoque, setBuscaEstoque] = useState("");
  const [situacaoEstoque, setSituacaoEstoque] = useState("Todas as situações");
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const holder = nome || "Agropecuária Pampa Sul Ltda.";
  const isLegado = holder.startsWith("Prefeitura Municipal de Bagé");
  const titularAtual = holder.replace(/ — (PF|Produtor|Portal Antigo)$/, "");
  // CR-045 — operações do titular SÓ na custódia própria: o cancelamento é da posse do
  // declarante ("da sua custódia") e o achado é confirmado pelo declarante. A SEAPI
  // custodia os pieces como "Depósito central SEAPI" (alias canônico do estoque central).
  const ehMinhaCustodia =
    role !== "fabrica" &&
    (mesmoTitular(titularAtual, atorPorRole[role]) ||
      (role === "seapi" && titularAtual === "Depósito central SEAPI"));
  const podeCancelar =
    ehMinhaCustodia && podeDeclararCancelado(perfilPorRole[role], regras) && !isLegado;
  const blocosDoTitular: {
    start: string;
    end: string;
    qty: number;
    source: string;
    status: string;
    fabricante: string;
    perdida?: boolean;
  }[] = [];
  for (const pieces of Object.values(faixaPieces)) {
    for (const p of pieces) {
      if (p.titular !== titularAtual) continue;
      blocosDoTitular.push({
        start: p.s1,
        end: p.s2,
        qty: p.qty,
        source: p.note,
        // CR-045 (D-1): a marca Perdido sobrepõe a Disponibilidade — linha aberta no titular
        status: p.perdida ? "Perdido" : p.note.includes("aplicados") ? "Usado" : "Disponível",
        fabricante: "Identifica Brasil S.A.",
        perdida: p.perdida,
      });
    }
  }
  const blocosFiltrados = blocosDoTitular.filter((s) => {
    if (situacaoEstoque !== "Todas as situações" && s.status !== situacaoEstoque) return false;
    const q = buscaEstoque.trim().toLowerCase();
    if (q && !`${s.start} ${s.end} ${s.fabricante}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const brincosDoTitular = blocosDoTitular.flatMap((b) =>
    Array.from({ length: b.qty }, (_, i) => ({
      number: String(Number(b.start) + i).padStart(15, "0"),
      faixa: `${formatarCodigoRecebimento(b.start)} a ${formatarCodigoRecebimento(b.end)}`,
      fabricante: b.fabricante,
      status: b.status,
      entrada: b.source,
    })),
  );
  const brincosFiltrados = brincosDoTitular.filter((s) => {
    if (situacaoEstoque !== "Todas as situações" && s.status !== situacaoEstoque) return false;
    return s.number.toLowerCase().includes(buscaEstoque.trim().toLowerCase());
  });
  const activeFilterCount = [
    situacaoEstoque !== "Todas as situações",
    buscaEstoque.trim() !== "",
  ].filter(Boolean).length;
  function clearFilters() {
    setBuscaEstoque("");
    setSituacaoEstoque("Todas as situações");
  }
  return (
    <>
      <section className="header">
        <h3>Estoque do titular</h3>
        <div className="header-actions">
          <Link className="btn secondary voltar-pill" to={`/${role}/estoque`}>
            ← Voltar à rede
          </Link>
          {/* CR-045 (D-3) — CANCELADO na custódia PRÓPRIA (o cancelamento é da posse do
              declarante): entrada derivada da matriz (RN-033), seed só para a SEAPI */}
          {podeCancelar && (
            <button
              className="btn danger"
              onClick={() => casca.openModal({ type: "cancelar" })}
              title="A perda definitiva — os brincos da sua custódia saem de circulação para sempre, com justificativa"
            >
              <Icon name="trash" size={14} /> Declarar cancelado
            </button>
          )}
          <div className="segmented">
            <button className={mode === "range" ? "selected" : ""} onClick={() => setMode("range")}>
              Por faixa
            </button>
            <button className={mode === "item" ? "selected" : ""} onClick={() => setMode("item")}>
              Por brinco
            </button>
          </div>
        </div>
      </section>
      {isLegado && (
        <div className="danger-banner amber legacy-banner">
          <Icon name="history" />
          <div>
            <strong>Titular ainda operando pelo Portal Antigo · somente consulta aqui</strong>
            <span>
              O estoque dele é o mesmo registro do novo (estado único). Os lançamentos de
              brincos do titular continuam no portal até a ligação — quando a SEAPI ativa o
              acesso dele aqui.
            </span>
          </div>
        </div>
      )}
      <form className="filters-card" onSubmit={(e) => e.preventDefault()}>
        <div className="filters-header">
          <button type="button" className="filters-toggle" onClick={() => setFiltersExpanded((v) => !v)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d={filtersExpanded ? "M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" : "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"}/>
            </svg>
            <span className="filters-title">Filtros</span>
            {activeFilterCount > 0 && <span className="filter-count-badge">{activeFilterCount}</span>}
          </button>
          <div className="filters-header-actions">
            <button type="button" className="btn-search">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              Pesquisar
            </button>
            <button type="button" className="btn-clear" onClick={clearFilters}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
              Limpar
            </button>
          </div>
        </div>
        {filtersExpanded && (
          <div className="filters-body">
            <div className="filter-row filter-row--full">
              <div className="search-field filter-field">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                <input
                  placeholder="Buscar por numeração ou fabricante..."
                  value={buscaEstoque}
                  onChange={(e) => setBuscaEstoque(e.target.value)}
                />
              </div>
            </div>
            <div className="filter-row">
              <select className="filter-field" value={situacaoEstoque} onChange={(e) => setSituacaoEstoque(e.target.value)}>
                <option>Todas as situações</option>
                <option>Disponível</option>
                <option>Perdido</option>
                <option>Usado</option>
              </select>
            </div>
          </div>
        )}
      </form>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Brincos em estoque</h2>
            <p>
              {holder}
              {mode === "range"
                ? ` · ${blocosFiltrados.length} de ${blocosDoTitular.length} faixas no recorte`
                : ` · ${brincosFiltrados.length} de ${brincosDoTitular.length} brincos no recorte`}
            </p>
          </div>
        </div>
        {mode === "range" ? (
          <div className="range-list">
            {blocosFiltrados.map((s, i) => (
              <article
                className={`range-card ${role === "produtor" ? "clicavel" : ""}`}
                key={s.start}
                title={role === "produtor" ? "Ver o detalhe desta faixa" : undefined}
                onClick={
                  role === "produtor"
                    ? () => navigate(`/${role}/estoque/faixa?s1=${s.start}&s2=${s.end}`)
                    : undefined
                }
              >
                <div className="range-stripe"></div>
                <div className="range-main">
                  <div>
                    <span className="eyebrow">FAIXA {String(i + 1).padStart(2, "0")}</span>
                    <strong>
                      {formatarCodigoRecebimento(s.start)} <em>a</em> {formatarCodigoRecebimento(s.end)}
                    </strong>
                    <small>{s.source}</small>
                    <small className="range-fabricante">
                      <Icon name="factory" size={11} />
                      Fabricante: {s.fabricante}
                    </small>
                  </div>
                </div>
                <div className="range-qty">
                  <strong>{s.qty}</strong>
                  <span>brincos</span>
                </div>
                {/* CR-045 (D-1): Perdido em amarelo — estado provisório (achado devolve) */}
                <Badge
                  tone={
                    s.status === "Disponível"
                      ? "green"
                      : s.status === "Perdido"
                        ? "yellow"
                        : "red"
                  }
                >
                  {s.status}
                </Badge>
                {/* CR-045 — achado SÓ na custódia própria do declarante (D-2 — sem matriz) */}
                {ehMinhaCustodia && s.perdida && !isLegado && (
                  <div className="row-actions">
                    <button
                      className="text-btn"
                      title="O brinco foi encontrado — confirme o achado e ele volta a Disponível na sua custódia"
                      onClick={() => {
                        const achados = marcarAchadoCustodia(titularAtual, s.start, s.end);
                        casca.notify(
                          achados > 0
                            ? `Brinco perdido encontrado — ${achados.toLocaleString("pt-BR")} ${achados === 1 ? "brinco volta" : "brincos voltam"} à custódia de ${titularAtual} como Disponível.`
                            : "Nenhum trecho perdido corresponde a este intervalo.",
                        );
                      }}
                    >
                      <Icon name="search" /> Brinco encontrado
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Identificação do brinco</th>
                  <th>Faixa</th>
                  <th>Fabricante</th>
                  <th>Situação</th>
                  <th>Entrada no estoque</th>
                </tr>
              </thead>
              <tbody>
                {brincosFiltrados.slice(0, 50).map((b, index) => (
                  <tr key={`${b.number}-${index}`}>
                    <td className="tag-number">{formatarCodigoRecebimento(b.number)}</td>
                    <td>{b.faixa}</td>
                    <td>{b.fabricante}</td>
                    <td>
                      {/* CR-045: Perdido em amarelo — estado provisório (achado devolve) */}
                      <Badge
                        tone={
                          b.status === "Usado"
                            ? "red"
                            : b.status === "Perdido"
                              ? "yellow"
                              : "green"
                        }
                      >
                        {b.status}
                      </Badge>
                    </td>
                    <td>{b.entrada}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="panel-foot">
          <span>
            Exibindo {mode === "range" ? blocosFiltrados.length : brincosFiltrados.length} de{" "}
            {blocosDoTitular.length} registros · estoque central como origem única
          </span>
        </div>
      </section>
    </>
  );
}

// Detalhe da faixa na visão do Produtor — o card da faixa no estoque abre esta página com
// o intervalo, a origem (venda registrada pela loja) e os brincos com a situação deles
function ProdutorFaixaDetailPage({ s1, s2 }: { s1: string; s2: string }) {
  const navigate = useNavigate();
  const piece = Object.values(faixaPieces)
    .flat()
    .find((p) => p.s1 === s1 && p.s2 === s2);
  if (!piece) {
    return (
      <section className="panel movement-not-found">
        <div className="empty">
          <div>
            <Icon name="alert" size={27} />
          </div>
          <strong>Faixa não encontrada</strong>
          <span>O intervalo informado não pertence ao estoque consultado.</span>
          <button className="btn secondary" onClick={() => navigate("/produtor/estoque")}>
            Voltar ao estoque
          </button>
        </div>
      </section>
    );
  }
  const status = piece.note.includes("aplicados") ? "Usado" : "Disponível";
  const usado = status === "Usado";
  const padrao = piece.s1.startsWith("076") ? "Internacional (076)" : "Nacional · SISBOV (105)";
  const dataEntrada = `${piece.note.match(/\d{2}\/\d{2}/)?.[0] ?? "—"}/2025`;
  const brincos = Array.from({ length: piece.qty }, (_, i) => ({
    number: String(Number(piece.s1) + i).padStart(15, "0"),
    status,
  }));
  return (
    <>
      <div className="tag-detail-actions tag-detail-hero">
        <Link className="tag-back-link" to="/produtor/estoque" aria-label="Voltar ao estoque">
          ←
        </Link>
        <div className="tag-detail-hero-copy">
          <div>
            <h1>
              Faixa {formatarCodigoRecebimento(piece.s1)} a {formatarCodigoRecebimento(piece.s2)}
            </h1>
            <Badge tone={usado ? "red" : "green"}>{status}</Badge>
          </div>
          <p>
            {piece.qty} brincos sob a sua custódia &middot; venda registrada pela loja
            agropecuária &middot; leitura de barras realizada
          </p>
        </div>
      </div>

      <div className="tag-detail-grid">
        <section className="panel tag-info-panel custody-panel">
          <div className="panel-head">
            <div>
              <h2>Dados da faixa</h2>
              <p>Informações completas do bloco que está com você</p>
            </div>
            <div className="stat-icon blue">
              <Icon name="hash" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Intervalo</dt>
                <dd>
                  {formatarCodigoRecebimento(piece.s1)} a {formatarCodigoRecebimento(piece.s2)}
                </dd>
              </div>
              <div>
                <dt>Quantidade de brincos</dt>
                <dd>{piece.qty}</dd>
              </div>
              <div>
                <dt>Padrão da numeração</dt>
                <dd>{padrao}</dd>
              </div>
              <div>
                <dt>Origem da entrada</dt>
                <dd>Venda registrada pela loja agropecuária</dd>
              </div>
              <div>
                <dt>Data da entrada</dt>
                <dd>{dataEntrada}</dd>
              </div>
              <div>
                <dt>Registro de leitura</dt>
                <dd>
                  <span className="audit-check">
                    <Icon name="check" size={14} /> Leitura de barras realizada na venda
                  </span>
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="panel tag-info-panel origin-panel">
          <div className="panel-head">
            <div>
              <h2>Sua custódia</h2>
              <p>O estado dos brincos enquanto estão com você</p>
            </div>
            <div className="stat-icon green">
              <Icon name="box" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Titular da custódia</dt>
                <dd>
                  <strong>{piece.titular}</strong>
                  <small>Produtor rural — fim da linha da custódia</small>
                </dd>
              </div>
              <div>
                <dt>Situação atual</dt>
                <dd>
                  <Badge tone={usado ? "red" : "green"}>
                    {usado ? "Aplicados a animal" : "Disponíveis para aplicação"}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt>Fabricante</dt>
                <dd>Identifica Brasil S.A.</dd>
              </div>
              <div>
                <dt>Reversão</dt>
                <dd>
                  {usado
                    ? "Aplicados a animal — só revertem por estorno da SEAPI"
                    : "Ainda podem voltar à loja por devolução"}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </div>

      <section className="panel faixa-pieces-panel">
        <div className="panel-head">
          <div>
            <h2>Brincos desta faixa</h2>
            <p>A situação de cada brinco acompanha a faixa</p>
          </div>
          <Badge tone={usado ? "red" : "green"}>{piece.qty} brincos {usado ? "aplicados" : "disponíveis"}</Badge>
        </div>
        <div className="table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>Identificação do brinco</th>
                <th>Padrão</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>
              {brincos.map((b, index) => (
                <tr key={`${b.number}-${index}`}>
                  <td className="tag-number">{formatarCodigoRecebimento(b.number)}</td>
                  <td>{padrao}</td>
                  <td>
                    <Badge tone={b.status === "Usado" ? "red" : "green"}>{b.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

// ================================================================
// Tela — Enviar brincos (modular por papel — RN-033/CR-033)
// Espelho modular do Recebimento: lista os lançamentos com ORIGEM ≠ BLOQUEIO na matriz do
// perfil logado; o destino de cada declaração é a interseção ESCOPO origem × DESTINO do
// candidato (RN-033). O tipo com fluxo dedicado (Venda — CR-026) vira deep link para a tela
// existente; os demais são declarados INLINE aqui
// (padrão para tipos novos), com modo leitor quando a célula ORIGEM exige (CR-033 — mesmo
// padrão visual do Recebimento). A fábrica não recebe a tela (ENVIO_FABRICA fora da matriz).
// ================================================================

// Casamento tolerante de titular (nível demo): os lançamentos usam formas curtas do nome
// ("Agropecuária Pampa Sul" × "Agropecuária Pampa Sul Ltda.", "Antônio C. Silveira" ×
// "Antônio Carlos Silveira") — prefixo ou primeira+última palavra iguais = mesmo titular
function mesmoTitular(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[.\u2014\u2013-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const na = norm(a);
  const nb = norm(b);
  if (na === nb || na.startsWith(nb) || nb.startsWith(na)) return true;
  const ta = na.split(" ");
  const tb = nb.split(" ");
  return ta[0] === tb[0] && ta[ta.length - 1] === tb[tb.length - 1];
}

// CR-041/D-4: lançamentos em trânsito da FÁBRICA destinados ao titular do papel — fonte NOVA
// das tabs Recebimentos (§5/§13: "a cara fica, a fonte muda" — o componente compartilhado
// lê o lançamento em trânsito da fábrica, que nasce da marca de reserva dos brincos
// produzidos). A SEAPI enxerga os destinos da sede ("Depósito central SEAPI" — o rótulo do
// estoque central é a mesma custódia); os demais casam pelo nome tolerante.
function enviosFabricaDoTitular(envios: EnvioTransito[], role: Role): EnvioTransito[] {
  const alvo = atorPorRole[role];
  return envios.filter((e) => {
    if (!e.daFabrica) return false;
    const destino = e.destino ?? "";
    if (role === "seapi") return /central|seapi/i.test(destino);
    return mesmoTitular(destino, alvo);
  });
}

// Perfil da matriz de um ator pelo nome (D-7a — devolução lê a célula do ator anterior):
// casa pelo catálogo único (dominio.ts) com casamento tolerante. Fora do catálogo → null
// (a checagem não trava: ator sem perfil conhecido segue elegível como antes — regressão).
function perfilDeAtor(nome: string): string | null {
  const tipo = TIPOS_ATOR.find((t) => mesmoTitular(t.ator, nome));
  return tipo ? tipo.perfil : null;
}

// candidatosDestino vive em dominio.ts (fonte única, importado) — interseção dos dois lados
// da matriz (RN-033), call sites preservados.

// Fluxo em steps da tela Enviar brincos (decisão do operador: layout mais clean) —
// tradução do "novo lançamento" do Ajuste de Saldo (MFE Angular) para a linguagem
// visual do protótipo: mat-stepper linear → stepper visual; tipo-card → grid de cards
// do passo 1; floating-navigation → barra fixa Voltar/Continuar/Concluir. Passos
// condicionais como no visibleSteps do MFE: o rótulo/conteúdo do passo 2 muda conforme
// o tipo escolhido; o tipo com fluxo dedicado (Venda) NAVEGA
// no clique (deep link) sem avançar passo. A declaração antiga inline (cards com form
// por tipo) foi absorvida pelos passos 2 e 3 — entrada da faixa por leitura (HID):
// com o flag ORIGEM da célula, os campos ficam readOnly (modo leitor — CR-033); sem o
// flag, a digitação manual é aceita como no Recebimento (o sistema valida o formato,
// não o hardware — RN-002).

// Ícone do card por tipo de lançamento (passo 1 — padrão tipo-card do Ajuste de Saldo)
const enviarIcone: Record<string, string> = {
  Venda: "sale",
  "Transferência": "transfer",
  "Devolução": "history",
  Perda: "alert",
  "Animal Identificado": "eye",
};

// Descrição curta do card — a definição completa (movimentoDesc) segue no
// selection-summary "Tipo selecionado:" abaixo do grid (cards sem InfoTip desde 03/12).
// Sem "Animal Identificado": o tipo não é mais declarado nesta tela (o filtro de
// tiposVisiveis o exclui sempre — identificação é ato de rastreabilidade do monolito).
const enviarDescricaoCurta: Record<string, string> = {
  Venda:
    "Venda de brincos ao comprador — escolha o comprador, leia os brincos e confirme antes de concluir.",
  "Transferência": "Muda a custódia entre dois estocadores, sem venda — a exigência de leitura na declaração segue a regra do seu perfil na matriz.",
  "Devolução": "O brinco volta ao estoque de origem enquanto não foi aplicado a um animal.",
  Perda: "Brinco perdido ou extraviado — fica marcado como Perdido na sua custódia até o achado (volta a Disponível) ou o cancelamento (perda definitiva).",
};

// Passo 2 condicional por tipo (espírito do visibleSteps do stepper do MFE): o rótulo
// do passo e o cabeçalho mudam conforme o lançamento escolhido.
function rotuloPasso2(movimento: string): string {
  if (movimento === "Transferência") return "Destino";
  if (movimento === "Venda") return "Comprador";
  if (movimento === "Devolução") return "Lançamento a devolver";
  return "Justificativa";
}

const passo2Cabecalho: Record<string, [string, string]> = {
  "Transferência": [
    "Escolha o tipo e o destinatário do envio",
    "O tipo vem da interseção dos escopos na matriz; o destinatário é um titular habilitado daquele tipo.",
  ],
  // Venda inline (09/12 — ex-tela dedicada): mesma escolha em DOIS NÍVEIS da Transferência,
  // com os compradores elegíveis derivados da matriz (CR-026 — o seed dá Produtor + Habilitado).
  Venda: [
    "Escolha o tipo de perfil e o comprador da venda",
    "O tipo vem dos compradores elegíveis na matriz (interseção dos escopos); o comprador é um titular pesquisável daquele tipo, nunca o próprio logado.",
  ],
  "Devolução": [
    "Escolha o lançamento a devolver",
    "Só é devolvível o que entrou para a sua custódia com brincos ainda não aplicados.",
  ],
  "Perda": [
    "Descreva a justificativa da perda",
    'Sem destinatário — o destino é "—": os brincos ficam na sua custódia, marcados como Perdidos, até o achado (volta a Disponível) ou o cancelamento.',
  ],
};

function EnviarBrincosPage({
  role,
  regras,
  moves,
  notify,
  setMoves,
  setSegmentosProduzidos,
  setProducerAdded,
}: {
  role: Role;
  regras: Record<string, PerfilRegras>;
  moves: typeof initialMoves;
  notify: (m: string) => void;
  // CR-045 — a Perda (semântica nova) registra o lançamento na fatia `moves`
  setMoves: React.Dispatch<React.SetStateAction<typeof initialMoves>>;
  // CR-041/D-7a: a devolução de brincos recebidos da fábrica REINTEGRA o segmento nos
  // prontos da fábrica (fatia de mundo — os brincos existem de novo no disponível dela)
  setSegmentosProduzidos: React.Dispatch<React.SetStateAction<SegmentoProduzido[]>>;
  // RN-006 — crédito imediato na venda: alimenta o banner "CRÉDITO IMEDIATO" no estoque
  // do produtor quando o comprador é o titular do papel (mesma fatia de mundo que o fluxo
  // dedicado alimentava — a tela dedicada foi removida em 09/12).
  setProducerAdded: React.Dispatch<React.SetStateAction<string[]>>;
}) {
  // Contexto do papel centralizado no hook (fonte: dominio.ts) — perfil, ator titular,
  // movimentos de envio, leitor e candidatos derivam da matriz vigente (RN-033)
  const papel = useContextoPapel(role, regras);
  const perfil = papel.perfil;
  const ator = papel.ator;
  // Todos os tipos são INLINE nesta tela (09/12/2026 — decisão do operador): o card Venda
  // deixa de ter deep link para a tela dedicada (removida — CR-026 segue valendo no passo
  // "Comprador"); a Transferência (RN-030) já era inline para TODOS os papéis desde 03/12
  // (tela dedicada do produtor descontinuada). O card seleciona como qualquer tipo.
  // Animal Identificado NÃO é declarado nesta tela (decisão do operador): a identificação do
  // animal é ato de rastreabilidade — registro de animal no monolito (RN-013/CR-012) — e tem
  // página própria; o movimento continua na matriz (RN-007/RN-012 regulam a custódia), só não
  // é declarado aqui.
  const tiposVisiveis = papel.movimentosEnvio.filter((m) => m !== "Animal Identificado");

  // Estado do fluxo em steps — 1 Tipo de lançamento → 2 Destino/condição → 3 Leitura & confirmação
  const [passo, setPasso] = useState(1);
  const [tipo, setTipo] = useState<string | null>(null);
  // Destino em DOIS níveis (Transferência — rodada 08/12): destinoTipo guarda o CODE do
  // perfil escolhido (candidatosDestinoDetalhado) e destino segue guardando o NOME do
  // ator destinatário escolhido na busca do catálogo único (ATOR_CATALOGO).
  const [destinoTipo, setDestinoTipo] = useState("");
  const [buscaDestino, setBuscaDestino] = useState("");
  // A lista de titulares abre SÓ com o input em foco/digitação — não ao selecionar o tipo
  // (padrão autocomplete); foco + portal (createPortal no body) evita o auto-open e o
  // recorte do menu por ancestral com overflow (o card do stepper clipava os resultados).
  const [focoDestino, setFocoDestino] = useState(false);
  const boxDestinoRef = useRef<HTMLDivElement | null>(null);
  const [destino, setDestino] = useState("");
  const [lancamentoId, setLancamentoId] = useState<number | null>(null);
  const [motivo, setMotivo] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [erro, setErro] = useState("");
  // Passo 3 com DUAS visões (Transferência — 08/12; mesmo design canônico do Recebimento):
  // "faixa" = visão histórica (2 códigos) · "unidade" = seleção brinco a brinco (manual
  // pela custódia do remetente SEM exigência de leitor; via leitura HID COM exigência).
  // ACUMULATIVO (09/12 — decisão do operador): a faixa lida e as unidades avulsas CONVIVEM
  // no mesmo envio (mesmo modelo do Recebimento — RN-015/ADR-032); trocar de visão NÃO
  // descarta a seleção em curso, só a leitura dos campos do modo anterior sai.
  const [modoSelecao, setModoSelecao] = useState<"faixa" | "unidade">("faixa");
  const [buscaUnidade, setBuscaUnidade] = useState("");
  const [unidadesSelecionadas, setUnidadesSelecionadas] = useState<string[]>([]);
  const [unitCode, setUnitCode] = useState("");
  const refUnit = useRef<HTMLInputElement | null>(null);

  // RN-009 — a venda exige leitura obrigatória SEMPRE: o flag ORIGEM é redundante para
  // venda (dominio.ts), então a página força o modo leitor para o tipo Venda mesmo com a
  // célula LIVRE na matriz — sem alterar o seed (a venda não tem modo manual).
  const leitorExigido =
    !!tipo && (tipo === "Venda" || papel.exigeLeitor(tipo, "origem"));
  // Venda inline (09/12) ganha as MESMAS duas visões da Transferência — Por faixa ×
  // Por unidade — ambas SOMENTE leitura (RN-009; sem lista manual mesmo com célula LIVRE).
  const modoUnidade =
    (tipo === "Transferência" || tipo === "Venda") && modoSelecao === "unidade";

  // Custódia do remetente — números individuais disponíveis na posse do logado, derivados
  // de faixaPieces como o EstoqueTitularPage faz (peças do titular → flatMap; peças com
  // note "aplicados" = Usado ficam FORA do envio). CR-045 (RN-033): peças PERDIDAS também
  // ficam fora — não-disponíveis até o achado ou cancelamento (a declaração do envio só
  // alcança o que está sob posse efetiva). O casamento de titular é pela PRIMEIRA
  // PALAVRA do nome (padrão vigente de contagemEstoqueAtor): o seed de faixaPieces usa a
  // forma curta "Antônio C. Silveira" e o catálogo "Antônio Carlos Silveira" — primeira
  // palavra igual = mesmo titular (nível demo).
  const custodiaDoRemetente: { code: string; faixa: string }[] = (() => {
    // Mesmo titular da custódia — convenção de primeira palavra (padrão contagemEstoqueAtor,
    // por causa do seed "Antônio C. Silveira" × catálogo "Antônio Carlos Silveira") + ALIAS
    // canônico: o ator logado SEAPI custodia os pieces seedados como "Depósito central
    // SEAPI" (nome longo é o rótulo do estoque central — mesmo titular).
    const primeiraPalavra = ator.split(" ")[0];
    const ehMinhaCustodia = (titular: string) =>
      titular.split(" ")[0] === primeiraPalavra ||
      (ator === "SEAPI" && titular === "Depósito central SEAPI");
    const pecas: { code: string; faixa: string }[] = [];
    for (const pieces of Object.values(faixaPieces)) {
      for (const p of pieces) {
        if (!ehMinhaCustodia(p.titular)) continue;
        if (p.note.includes("aplicados")) continue;
        if (p.perdida) continue; // CR-045 — Perdido não entra em envio algum (RN-033)
        for (let i = 0; i < p.qty; i++) {
          // Number() derruba o zero à esquerda dos 076 — padStart recupera com o COMPRIMENTO
          // original do seed (15 p/ Internacional, 14 p/ SISBOV), sem inventar dígito.
          pecas.push({
            code: String(Number(p.s1) + i).padStart(p.s1.length, "0"),
            faixa: `${formatarCodigoRecebimento(p.s1)} a ${formatarCodigoRecebimento(p.s2)}`,
          });
        }
      }
    }
    return pecas;
  })();

  // Devolução: escolher o lançamento RECEBIDO a devolver — só o que entrou para a custódia
  // do logado com brincos ainda não aplicados (RN-005); o modelo do modal existente (§11).
  // CR-041/D-7a: a devolução alcança o ENVIO DA FÁBRICA e vai SEMPRE ao ator anterior,
  // condicionada à célula Devolução · Receber do ATOR ANTERIOR autorizar receber de quem
  // devolve (RN-005/012) — lê a MATRIZ vigente, sem trava de código: célula BLOQUEIO deixa
  // o candidato fora (fluxo indisponível de forma honesta) e a SEAPI reabre no editor da
  // matriz (efeito prospectivo — RN-029).
  const recebidos =
    tipo === "Devolução"
      ? moves.filter(
          (m) =>
            mesmoTitular(m.to, ator) &&
            m.state === "Concluído" &&
            !m.used &&
            ["Abastecimento", "Venda", "Transferência"].includes(m.type),
        )
      : [];
  function devolucaoAutorizadaPelaMatriz(from: string): boolean {
    const perfilOrigem = perfilDeAtor(from);
    if (!perfilOrigem) return true; // ator sem perfil conhecido — não trava (regressão)
    const destino = regras[perfilOrigem]?.["Devolução"]?.destino;
    if (!destino || destino.tipo === "LIVRE") return true;
    if (destino.tipo === "BLOQUEIO") return false;
    return (destino.alvos ?? []).includes(perfil);
  }
  const recebidosBloqueados = recebidos.filter((m) => !devolucaoAutorizadaPelaMatriz(m.from));
  const recebidosElegiveis = recebidos.filter((m) => devolucaoAutorizadaPelaMatriz(m.from));
  const lancamentoEscolhido = recebidosElegiveis.find((m) => m.id === lancamentoId) ?? null;

  // Candidatos do destino em dois níveis (variante detalhada — code+label, dominio.ts):
  // a interseção RN-033 de sempre, agora casando o tipo escolhido com o catálogo de atores.
  // Na Venda, a MESMA mecânica lista os compradores elegíveis (CR-026 — o seed dá Produtor
  // e Habilitado: CREDENCIADO e PRODUTOR têm Venda/DESTINO LIVRE; os demais, BLOQUEIO).
  const candidatos =
    tipo === "Transferência" || tipo === "Venda"
      ? candidatosDestinoDetalhado(perfil, tipo, regras)
      : [];
  // Atores do catálogo único do tipo de perfil escolhido — SEM o próprio ator logado
  // (não se envia para si; casamento tolerante pelo nome, mesmo modelo dos lançamentos).
  const atoresDestino = ATOR_CATALOGO.filter(
    (a) => a.tipos.includes(destinoTipo) && !mesmoTitular(a.nome, ator),
  );
  const resultadosDestino = atoresDestino.filter((a) =>
    `${a.nome} ${a.doc}`.toLowerCase().includes(buscaDestino.trim().toLowerCase()),
  );
  const destinoAtor = atoresDestino.find((a) => a.nome === destino) ?? null;
  const faixaQtd =
    inicio && fim && Number(fim) > Number(inicio) ? Number(fim) - Number(inicio) + 1 : 0;
  const leituraRecebida = !!inicio && !!fim;
  // 09/12 — seleção ACUMULATIVA do envio: a faixa consolidada (ambos os códigos lidos com
  // intervalo válido) e as unidades avulsas convivem no MESMO envio; o total é a soma e a
  // sobreposição entre as duas seleções é erro honesto nas duas direções (§19.3).
  const temFaixa = leituraRecebida && faixaQtd > 0;
  const totalEnvio = faixaQtd + unidadesSelecionadas.length;

  // ===== Modo POR UNIDADE do envio (Transferência — 08/12) =====
  // SEM exigência de leitor → seleção MANUAL na lista da custódia do remetente
  // (buscaUnidade filtra por código; cap de render evita lista gigante — honesto com a
  // contagem). COM exigência → seleção VIA LEITURA (mesmo modelo HID do Recebimento:
  // um código por leitura, Enter confirma, campo limpa e o foco fica pronto).
  const unidadesBuscadas = custodiaDoRemetente.filter((p) =>
    p.code.includes(buscaUnidade.replace(/\D/g, "")),
  );
  const LIMITE_LISTA_UNIDADES = 50;
  function validarUnidadeEnvio(code: string): string[] {
    const erros: string[] = [];
    if (code.length < 3 || !/^(105|076)/.test(code)) {
      erros.push("Leia códigos iniciados por 105 (Nacional · SISBOV) ou 076 (Internacional).");
      return erros;
    }
    const esperado = DIGITOS_POR_PREFIXO[code.slice(0, 3)];
    if (!esperado || code.length !== esperado) {
      erros.push(
        "Código incompleto — o padrão Internacional (076) tem 15 dígitos e o SISBOV (105) tem 14.",
      );
      return erros;
    }
    if (unidadesSelecionadas.includes(code)) {
      erros.push("Brinco já selecionado — cada unidade entra uma única vez no envio.");
      return erros;
    }
    if (!custodiaDoRemetente.some((p) => p.code === code)) {
      erros.push("Brinco não está na sua custódia — só pode enviar quem está sob a sua posse.");
      return erros;
    }
    // 09/12 — consistência entre as seleções acumuladas: a unidade lida não pode cair
    // DENTRO da faixa já selecionada do mesmo envio (erro honesto, padrão do Recebimento).
    if (temFaixa) {
      const n = Number(code);
      if (n >= Number(inicio) && n <= Number(fim)) {
        erros.push(
          `Brinco já selecionado — integra a faixa ${formatarCodigoRecebimento(inicio)} → ${formatarCodigoRecebimento(fim)} do envio.`,
        );
        return erros;
      }
    }
    return erros;
  }
  function adicionarUnidade(valor = unitCode) {
    const code = valor.replace(/\D/g, "");
    const erros = validarUnidadeEnvio(code);
    if (erros.length > 0) {
      setErro(erros[0]);
      // Retry de entrada, mesmo padrão do Recebimento: a leitura rejeitada NÃO fica presa
      // no campo — limpa e o foco fica pronto para o leitor repetir.
      setUnitCode("");
      refUnit.current?.focus();
      return;
    }
    setUnidadesSelecionadas((corrente) => [...corrente, code]);
    setUnitCode("");
    // A adição de uma unidade fora da faixa NÃO resolve a sobreposição já apontada — o
    // erro da faixa continua valendo; qualquer outro erro de leitura rejeitada sai.
    setErro(erro.startsWith("A faixa inclui") ? erro : "");
    refUnit.current?.focus();
  }
  // "Simular leitura" do modo unidade: o próximo brinco AINDA NÃO SELECIONADO e FORA da
  // faixa consolidada (09/12 — faixa e unidades convivem no envio; a simulação acumula de
  // forma legítima, deixando as unidades DENTRO da faixa para o erro honesto de
  // sobreposição — mesmo espírito do simularUnidade do Recebimento).
  function simularUnidadeEnvio() {
    const dentroDaFaixa = (code: string) =>
      temFaixa && Number(code) >= Number(inicio) && Number(code) <= Number(fim);
    const proximo = custodiaDoRemetente.find(
      (p) => !unidadesSelecionadas.includes(p.code) && !dentroDaFaixa(p.code),
    );
    if (!proximo) {
      setErro("Todos os brincos disponíveis na sua custódia já foram selecionados.");
      return;
    }
    adicionarUnidade(proximo.code);
  }
  // Seleção manual na lista (clique alterna; o código vem da própria custódia — formato e
  // posse passam por definição, mas a sobreposição com a faixa consolidada segue valendo)
  function alternarUnidade(code: string) {
    if (unidadesSelecionadas.includes(code)) {
      removerUnidade(code);
      return;
    }
    const erros = validarUnidadeEnvio(code);
    if (erros.length > 0) {
      setErro(erros[0]);
      return;
    }
    setUnidadesSelecionadas((corrente) => [...corrente, code]);
    setErro(erro.startsWith("A faixa inclui") ? erro : "");
  }
  function removerUnidade(code: string) {
    const restante = unidadesSelecionadas.filter((c) => c !== code);
    setUnidadesSelecionadas(restante);
    // Sem a unidade removida, a sobreposição com a faixa consolidada pode deixar de valer:
    // se o erro atual era o da faixa, reavalia com o restante (limpa quando saiu de cena;
    // outros erros permanecem — a remoção não resolve nada além da sobreposição).
    if (leituraRecebida) {
      const sobreposicao = erroSobreposicaoFaixa(inicio, fim, restante);
      setErro(sobreposicao || (erro.startsWith("A faixa inclui") ? "" : erro));
    }
  }

  function validarFaixa(iV: string, fV: string): string[] {
    const erros: string[] = [];
    const ok = (c: string) => /^105\d{11}$/.test(c) || /^076\d{12}$/.test(c);
    if (!ok(iV) || !ok(fV)) {
      erros.push("Leia códigos completos — 105 (Nacional · SISBOV, 14 dígitos) ou 076 (Internacional, 15 dígitos).");
      return erros;
    }
    if (iV.slice(0, 3) !== fV.slice(0, 3)) erros.push("A faixa não pode misturar padrões de numeração (105 × 076).");
    else if (iV === fV) erros.push("Código inicial e final idênticos — uma faixa nunca contém um único brinco.");
    else if (Number(fV) < Number(iV)) erros.push("O código final deve ser maior que o código inicial.");
    return erros;
  }

  // 09/12 — consistência na outra direção: a faixa declarada não pode conter unidades já
  // selecionadas do mesmo envio (erro honesto, com a contagem; 1 unidade no singular).
  function erroSobreposicaoFaixa(iV: string, fV: string, lista: string[]): string {
    if (lista.length === 0) return "";
    const dentro = lista.filter((c) => Number(c) >= Number(iV) && Number(c) <= Number(fV));
    if (dentro.length === 0) return "";
    return dentro.length === 1
      ? "A faixa inclui 1 unidade já selecionada — remova-a ou ajuste a faixa."
      : `A faixa inclui ${dentro.length} unidades já selecionadas — remova-as ou ajuste a faixa.`;
  }

  function concluirLeitura(iV: string, fV: string) {
    const erros = validarFaixa(iV, fV);
    if (erros.length === 0 && tipo === "Devolução" && lancamentoEscolhido) {
      const partes = lancamentoEscolhido.items.split(" a ").map((x) => Number(x.replace(/\D/g, "")));
      if (Number(iV) < partes[0] || Number(fV) > partes[1]) {
        erros.push("A faixa lida não corresponde ao lançamento escolhido — confira a leitura.");
      }
    }
    if (erros.length === 0) {
      const sobreposicao = erroSobreposicaoFaixa(iV, fV, unidadesSelecionadas);
      if (sobreposicao) erros.push(sobreposicao);
    }
    setErro(erros[0] ?? "");
  }

  // Trocou o lançamento escolhido (ou o tipo) com leitura já feita: revalida a faixa lida
  useEffect(() => {
    if (leituraRecebida) concluirLeitura(inicio, fim);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lancamentoId, tipo]);

  // Simulação alimenta os campos como o leitor HID — na Devolução, com a faixa do lançamento escolhido
  function faixaDaSimulacao(): [string, string] {
    if (tipo === "Devolução" && lancamentoEscolhido) {
      const partes = lancamentoEscolhido.items.split(" a ").map((x) => x.replace(/\D/g, ""));
      return [partes[0], partes[1]];
    }
    return ["076210077200001", "076210077200240"];
  }
  function simularInicio() {
    const [a] = faixaDaSimulacao();
    setInicio(a);
    if (fim) concluirLeitura(a, fim);
  }
  function simularFim() {
    const [, b] = faixaDaSimulacao();
    setFim(b);
    concluirLeitura(inicio || faixaDaSimulacao()[0], b);
  }

  // Card inline seleciona (indicador + selection-summary) e habilita o Continuar —
  // o card de tipo com fluxo dedicado NAVEGA no clique (deep link — Link no JSX)
  function selecionarTipo(m: string) {
    if (tipo === m) return;
    setTipo(m);
    setDestino("");
    setDestinoTipo("");
    setBuscaDestino("");
    setModoSelecao("faixa");
    setBuscaUnidade("");
    setUnidadesSelecionadas([]);
    setUnitCode("");
    setLancamentoId(null);
    setMotivo("");
    setInicio("");
    setFim("");
    setErro("");
  }

  // "Novo envio" do header (espelho do restart_alt do MFE) e reset pós-declaração
  function resetarFluxo() {
    setPasso(1);
    setTipo(null);
    setDestino("");
    setDestinoTipo("");
    setBuscaDestino("");
    setModoSelecao("faixa");
    setBuscaUnidade("");
    setUnidadesSelecionadas([]);
    setUnitCode("");
    setLancamentoId(null);
    setMotivo("");
    setInicio("");
    setFim("");
    setErro("");
  }

  // Troca de visão do passo 3 (Transferência/Venda — 09/12): a seleção ACUMULA entre as
  // visões — faixa lida + unidades avulsas convivem no mesmo envio (mesmo modelo do
  // Recebimento, RN-015/ADR-032; aqui é seleção do que enviar e a mistura é legítima).
  // Só a leitura EM CURSO do modo anterior sai (código pela metade e o filtro da busca não
  // sobrevivem à troca); a seleção consolidada é REVALIDADA — sobreposição faixa ×
  // unidades continua bloqueando nas duas visões.
  function trocarModoSelecao(modo: "faixa" | "unidade") {
    setModoSelecao(modo);
    setUnitCode("");
    setBuscaUnidade("");
    if (leituraRecebida) concluirLeitura(inicio, fim);
    else setErro("");
  }

  // Continuar: tipo escolhido no passo 1; tipo de perfil + destinatário/comprador escolhidos
  // no 2 (Transferência × Venda — destino em dois níveis), lançamento escolhido (Devolução)
  // ou justificativa preenchida (Perda); seleção válida no 3 (leitura — 09/12: o passo 3
  // ficou SÓ a seleção, o resumo mudou para o passo 4). Concluir: passo 4 com a seleção
  // ainda válida e sem erro. 09/12 — ACUMULATIVO: vale o TOTAL do envio (> 0 — faixa OU
  // unidades OU ambos, sem sobreposição — o erro honesto bloqueia nas duas direções).
  const selecaoValida = totalEnvio > 0;
  const podeAvancar =
    passo === 1
      ? !!tipo
      : passo === 2
        ? tipo === "Transferência" || tipo === "Venda"
          ? !!destino
          : tipo === "Devolução"
            ? !!lancamentoEscolhido
            : !!motivo.trim()
        : selecaoValida && !erro;
  const podeConcluir = passo === 4 && selecaoValida && !erro;
  const fluxoEmProgresso =
    tipo !== null ||
    passo > 1 ||
    inicio !== "" ||
    fim !== "" ||
    motivo !== "" ||
    destino !== "" ||
    destinoTipo !== "" ||
    unidadesSelecionadas.length > 0 ||
    unitCode !== "" ||
    lancamentoId !== null;

  // Steps visíveis (espírito do visibleSteps do MFE): só o passo 1 até o tipo ser escolhido;
  // escolhido um tipo inline, o fluxo vira 4 passos — o passo 4 CONFIRMAÇÃO (09/12) resume
  // as escolhas anteriores para TODOS os tipos (o resumo que vivia no passo 3 mudou para cá)
  const passos =
    tipo === null
      ? [{ id: 1, label: "Tipo de lançamento" }]
      : [
          { id: 1, label: "Tipo de lançamento" },
          { id: 2, label: rotuloPasso2(tipo) },
          { id: 3, label: "Leitura dos brincos" },
          { id: 4, label: "Confirmação" },
        ];

  function declarar() {
    // 09/12 — quantidade = TOTAL combinado do envio (faixa + unidades avulsas); o notify
    // menciona a composição quando o envio é misto e só o número quando single-mode.
    const qtd = totalEnvio;
    const composicao =
      temFaixa && unidadesSelecionadas.length > 0
        ? ` (faixa + ${unidadesSelecionadas.length} ${unidadesSelecionadas.length === 1 ? "unidade avulsa" : "unidades avulsas"})`
        : "";
    if (tipo === "Transferência") {
      // A mensagem usa o NOME DO ATOR de destino (destino = titular do catálogo, não o
      // rótulo do perfil) — a custódia muda entre titulares concretos.
      notify(`${qtd} brincos transferidos para ${destino}${composicao} — lançamento registrado na cadeia de custódia.`);
    } else if (tipo === "Devolução") {
      // CR-041/D-7a: devolução de brincos recebidos do ENVIO DA FÁBRICA — o brinco volta à
      // custódia do ator anterior (a fábrica) como Disponível, e o segmento é reintegrado
      // nos prontos da fábrica (detalhe de implementação — os brincos existem de novo lá).
      // Devolução é faixa-only (sem toggle) — a seleção acumulativa não alcança este tipo.
      const faixaLida = temFaixa ? { ini: inicio, fim: fim, qtd: faixaQtd } : null;
      if (
        lancamentoEscolhido &&
        perfilDeAtor(lancamentoEscolhido.from) === "FABRICA" &&
        faixaLida &&
        faixaLida.qtd > 0
      ) {
        devolverCustodiaFabrica(lancamentoEscolhido.from, faixaLida.ini, faixaLida.fim, faixaLida.qtd);
        notify(
          `Devolução registrada — ${qtd} brincos retornam à custódia da fábrica (${lancamentoEscolhido.from}) como Disponível, vinculados ao lançamento #${lancamentoEscolhido.id} (CR-041/D-7a — célula Devolução · Receber da matriz).`,
        );
      } else {
        notify(`Devolução registrada — ${qtd} brincos retornam ao estoque de origem, vinculados ao lançamento #${lancamentoEscolhido?.id}.`);
      }
    } else if (tipo === "Venda") {
      // CR-039 — o desfecho vem da célula Venda · Receber do COMPRADOR: sem APROVACAO a
      // venda é definitiva no ato (só devolução/estorno depois); com APROVACAO nasce
      // pendência na Central com reserva na custódia da vendedora.
      if (vendaSobAprovacao) {
        const aprovador =
          destinoRegraVenda?.aprovacao?.aprovador === "SEAPI" ? "a SEAPI" : "o comprador";
        notify(
          `Venda declarada — ${qtd} brincos para ${destino}${composicao} aguardam aprovação de ${aprovador}: pendência aberta na Central com reserva na sua custódia.`,
        );
      } else {
        // RN-006 — crédito imediato: quando o comprador é o titular do papel produtor,
        // o banner "CRÉDITO IMEDIATO" acende no estoque dele (mesma fatia de mundo que
        // o fluxo dedicado alimentava). 09/12 — as tags vêm da seleção COMBINADA: a faixa
        // lida expande para os N brincos do intervalo + as unidades avulsas lidas.
        if (destino === atorPorRole.produtor) {
          const tags = [
            ...(temFaixa
              ? Array.from({ length: faixaQtd }, (_, i) =>
                  String(Number(inicio) + i).padStart(inicio.length, "0"),
                )
              : []),
            ...unidadesSelecionadas,
          ];
          setProducerAdded(tags);
        }
        notify(
          `${qtd} brincos vendidos para ${destino}${composicao} — custódia creditada ao comprador no ato. Venda definitiva: a saída posterior é apenas por devolução/estorno.`,
        );
      }
    } else {
      // CR-045 (D-1/D-2) — PERDA recuperável: a custódia NÃO fecha. O trecho declarado
      // (faixa lida + unidades avulsas) fica MARCADO Perdido na custódia do declarante
      // (não-disponível até o achado ou cancelamento) e o lançamento entra no histórico.
      // O titular da custódia resolve pelo alias canônico (SEAPI = "Depósito central SEAPI").
      const custodiaDeclarante = titularCustodiaDoRole(role);
      let qtdPerdida = 0;
      const trechos: string[] = [];
      if (temFaixa) {
        marcarPerdidaCustodia(custodiaDeclarante, inicio, fim);
        qtdPerdida += faixaQtd;
        trechos.push(`${inicio} a ${fim}`);
      }
      for (const code of unidadesSelecionadas) {
        marcarPerdidaCustodia(custodiaDeclarante, code, code);
        qtdPerdida += 1;
        trechos.push(code);
      }
      registrarLancamentoSaida(setMoves, {
        tipo: "Perda",
        titular: rotuloLancamentoDoRole(role),
        qtd: qtdPerdida || qtd,
        items: trechos.join(" · "),
        motivo: motivo.trim(),
      });
      notify(
        `Perda registrada — ${qtdPerdida} ${qtdPerdida === 1 ? "brinco fica" : "brincos ficam"} marcados como Perdidos na sua custódia (fora de venda e transferência). Encontrou? Confirme o achado no estoque.`,
      );
    }
    resetarFluxo();
  }

  // CR-041/D-7a — retorno de custódia: remove o trecho [ini..fim] da custódia do logado
  // (partindo a piece) e abre o trecho na custódia do ator anterior (a fábrica) como
  // Disponível, com note de histórico; o segmento correspondente é REINTEGRADO nos prontos
  // da fábrica (não conta no saldo produzido da faixa — ver produzidoFaixa).
  function devolverCustodiaFabrica(
    fabrica: string,
    ini: string,
    fim: string,
    qtd: number,
  ) {
    let faixaStart: string | undefined;
    for (const pieces of Object.values(faixaPieces)) {
      const idx = pieces.findIndex(
        (p) =>
          !p.reservada &&
          !p.perdida && // CR-045 — perdido não devolve (fora de toda seleção — RN-033)
          p.titular.split(" ")[0] === ator.split(" ")[0] &&
          p.s1 <= ini &&
          fim <= p.s2,
      );
      if (idx === -1) continue;
      const p = pieces[idx];
      faixaStart = p.faixaStart;
      const partes: PecaCustodia[] = [];
      if (p.s1 < ini) {
        partes.push({
          titular: p.titular,
          s1: p.s1,
          s2: somarSeqBrinco(ini, -1),
          qty: Number(ini) - Number(p.s1),
          note: p.note,
          data: p.data,
          faixaStart: p.faixaStart,
        });
      }
      if (fim < p.s2) {
        partes.push({
          titular: p.titular,
          s1: somarSeqBrinco(fim, 1),
          s2: p.s2,
          qty: Number(p.s2) - Number(fim),
          note: p.note,
          data: p.data,
          faixaStart: p.faixaStart,
        });
      }
      pieces.splice(idx, 1, ...partes);
      break;
    }
    (faixaPieces[faixaStart ?? ini] ??= []).push({
      titular: fabrica,
      s1: ini,
      s2: fim,
      qty: qtd,
      note: `devolução em ${hojeCurto()} — recebida de volta do comprador (CR-041/D-7a)`,
      data: hojeCurto(),
      faixaStart,
    });
    setSegmentosProduzidos((cur) => reintegrarSegmento(cur, faixaStart, ini, fim));
  }

  const cab2 = (tipo && passo2Cabecalho[tipo]) ?? ["", ""];
  // CR-039 — verdade do desfecho na venda: a célula Venda · Receber do COMPRADOR escolhido
  // define se a venda é definitiva no ato ou nasce pendência com reserva na vendedora.
  const destinoRegraVenda =
    tipo === "Venda" && destinoTipo
      ? regras[destinoTipo]?.["Venda"]?.destino
      : undefined;
  const vendaSobAprovacao = !!destinoRegraVenda?.aprovacao;
  const resumoDestino = !tipo
    ? "—"
    : tipo === "Transferência" || tipo === "Venda"
      ? destino || "—"
      : tipo === "Devolução"
        ? lancamentoEscolhido
          ? `#${lancamentoEscolhido.id} · ${lancamentoEscolhido.type} de ${lancamentoEscolhido.from}`
          : "—"
        : "— (fica na sua custódia, marcado como Perdido)";

  return (
    <div className="page-container">
      {/* Header padrão das demais telas (breadcrumb da casca + h3 ⟷ actions) — o painel
          começa direto no stepper; o título saiu do panel-head interno (padronização) */}
      <section className="header">
        <h3>Enviar brincos</h3>
        <div className="header-actions">
          <button
            className="btn secondary"
            onClick={resetarFluxo}
            disabled={!fluxoEmProgresso}
            title="Recomeçar o fluxo do início"
          >
            <Icon name="history" size={13} /> Novo envio
          </button>
        </div>
      </section>
      <section className="panel">
        {tiposVisiveis.length === 0 ? (
          <div className="empty">
            <div>
              <Icon name="transfer" size={27} />
            </div>
            <strong>Nenhum lançamento disponível para envio neste perfil</strong>
            <span>
              A matriz de regras de fluxo não autoriza envios para {labelPerfil(perfil)} —
              a SEAPI pode abrir editando a matriz em Perfis e regras de fluxo; o efeito é
              prospectivo.
            </span>
          </div>
        ) : (
          <div className="enviar-fluxo">
            {/* Stepper visual — tradução do mat-stepper linear do Ajuste de Saldo: estados
                concluído (✓, clicável para voltar), atual (destacado) e futuro (neutro) */}
            <div className="enviar-stepper">
              {passos.map((p, i) => (
                <Fragment key={p.id}>
                  {i > 0 && <span className={"stepper-conector" + (passo > p.id ? " feito" : "")} />}
                  <button
                    type="button"
                    className={
                      "enviar-step" + (passo === p.id ? " atual" : passo > p.id ? " feito" : "")
                    }
                    disabled={passo <= p.id}
                    onClick={() => passo > p.id && setPasso(p.id)}
                    title={passo > p.id ? "Voltar a este passo" : undefined}
                  >
                    <span className="step-dot">
                      {passo > p.id ? <Icon name="check" size={13} /> : p.id}
                    </span>
                    <span className="step-rotulo">{p.label}</span>
                  </button>
                </Fragment>
              ))}
            </div>

            {/* Passo 1 — Tipo de lançamento (padrão tipo-lancamento do Ajuste de Saldo) */}
            {passo === 1 && (
              <div className="passo-conteudo">
                <div className="passo-cabecalho">
                  <h4>Selecione o tipo de lançamento</h4>
                  <p>Escolha uma das opções abaixo para continuar</p>
                </div>
                <div className="tipos-grid">
                  {tiposVisiveis.map((m) => {
                    const selecionado = tipo === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        className={"tipo-card" + (selecionado ? " selecionado" : "")}
                        onClick={() => selecionarTipo(m)}
                      >
                        {selecionado && (
                          <span className="tipo-selecao-indicador">
                            <Icon name="check" size={13} />
                          </span>
                        )}
                        <div className="tipo-card-head">
                          <span className="tipo-icon">
                            <Icon name={enviarIcone[m] ?? "box"} size={18} />
                          </span>
                          <h5 className="tipo-nome">{m}</h5>
                        </div>
                        <p className="tipo-descricao">{enviarDescricaoCurta[m] ?? ""}</p>
                        <div className="tipo-badges">
                          {papel.exigeLeitor(m, "origem") && (
                            <span title="A célula Enviar do seu perfil exige leitura — a declaração opera em modo leitor">
                              <Badge tone="purple">Exige leitor no envio</Badge>
                            </span>
                          )}
                          {/* Venda: a exigência de leitura é RN-009 (o flag ORIGEM é
                              redundante) — o badge da matriz não a representa */}
                          {m === "Venda" && (
                            <span title="A venda exige leitura sempre — o passo de leitura opera em modo leitor">
                              <Badge tone="purple">Leitura obrigatória</Badge>
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                {tipo && (
                  <div className="selecao-resumo">
                    <div className="selecao-resumo-card">
                      <span className="tipo-icon">
                        <Icon name={enviarIcone[tipo] ?? "box"} size={18} />
                      </span>
                      <div className="selecao-resumo-conteudo">
                        <h6>Tipo selecionado:</h6>
                        <strong>{tipo}</strong>
                        {/* Definição completa do tipo (movimentoDesc) — a explicação que
                            era do tooltip "i" do card, agora mora aqui (cards sem InfoTip) */}
                        <p>{movimentoDesc[tipo] ?? enviarDescricaoCurta[tipo] ?? ""}</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Passo 2 — Destino/condição do tipo (rótulo e conteúdo condicionais) */}
            {passo === 2 && tipo && (
              <div className="passo-conteudo">
                <div className="passo-cabecalho">
                  <h4>{cab2[0]}</h4>
                  <p>{cab2[1]}</p>
                </div>
                <div className="passo-form">
                  {(tipo === "Transferência" || tipo === "Venda") && (
                    <>
                      {/* Destino em DOIS NÍVEIS (rodada 08/12; Venda inline 09/12 usa a MESMA
                          mecânica com os compradores elegíveis pela matriz — CR-026): tipo de
                          perfil (candidatosDestinoDetalhado) → destinatário/comprador pesquisável
                          do catálogo único de atores (ATOR_CATALOGO). Grid 2 colunas; empilha em
                          tela estreita. Reset/validação idênticos: trocar o tipo limpa o ator;
                          Continuar exige ator escolhido. */}
                      <div className="destino-duo">
                        <label className="scan-input compact">
                          <span>
                            {tipo === "Venda"
                              ? "TIPO DE PERFIL — COMPRADORES ELEGÍVEIS PELA MATRIZ"
                              : "TIPO DE PERFIL — INTERSEÇÃO DOS ESCOPOS"}
                          </span>
                          {/* A caixa visual da casa é o .scan-input > div — o select
                             precisa viver DENTRO dela para ficar idêntico ao input do
                             destinatário ao lado (sem o div ele renderiza cru/nativo). */}
                          <div>
                            <select
                              value={destinoTipo}
                              onChange={(e) => {
                                // Trocou o tipo: o ator escolhido não sobrevive (só valem
                                // titulares do tipo vigente)
                                setDestinoTipo(e.target.value);
                                setDestino("");
                                setBuscaDestino("");
                              }}
                            >
                              <option value="">Selecione o tipo de perfil...</option>
                              {candidatos.map((c) => (
                                <option key={c.code} value={c.code}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </label>
                        <label className="scan-input compact">
                          <span>
                            {tipo === "Venda"
                              ? "COMPRADOR — BUSCAR POR NOME OU DOC *"
                              : "DESTINATÁRIO — BUSCAR POR NOME OU DOC *"}
                          </span>
                          <div className="autocomplete-box" ref={boxDestinoRef}>
                            <input
                              value={destino || buscaDestino}
                              placeholder={
                                destinoTipo
                                  ? "Digite para buscar ou escolha na lista..."
                                  : "Escolha o tipo de perfil primeiro..."
                              }
                              disabled={!destinoTipo}
                              onFocus={() => setFocoDestino(true)}
                              onBlur={() => setFocoDestino(false)}
                              onChange={(e) => {
                                setBuscaDestino(e.target.value);
                                setDestino("");
                              }}
                            />
                            {/* Listagem dos atores do tipo — abre SÓ com o input em foco
                                (não ao selecionar o tipo) e via PORTAL no body: ancestral
                                com overflow clipava o menu absoluto e cortava resultados.
                                A busca filtra por nome e documento; os itens usam
                                onMouseDown preventDefault para o blur não comer o clique. */}
                            {destinoTipo && !destino && focoDestino && boxDestinoRef.current && createPortal(
                              <div
                                className="autocomplete-menu"
                                style={{
                                  position: "absolute",
                                  top:
                                    boxDestinoRef.current.getBoundingClientRect().bottom +
                                    window.scrollY +
                                    6,
                                  left:
                                    boxDestinoRef.current.getBoundingClientRect().left +
                                    window.scrollX,
                                  width:
                                    boxDestinoRef.current.getBoundingClientRect().width,
                                }}
                              >
                                {atoresDestino.length === 0 ? (
                                  <div className="autocomplete-empty">
                                    Nenhum titular deste tipo na base de cadastro — escolha
                                    outro tipo de perfil.
                                  </div>
                                ) : resultadosDestino.length === 0 ? (
                                  <div className="autocomplete-empty">
                                    Nenhum ator deste tipo encontrado para "{buscaDestino}".
                                  </div>
                                ) : (
                                  <>
                                    {resultadosDestino.slice(0, LIMITE_LISTA_UNIDADES).map((a) => (
                                      <button
                                        key={a.doc}
                                        type="button"
                                        className="atendente-item"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => {
                                          setDestino(a.nome);
                                          setBuscaDestino("");
                                        }}
                                      >
                                        <span className="initials">{a.natureza}</span>
                                        <span className="atendente-info">
                                          <strong>{a.nome}</strong>
                                          <small>
                                            {a.doc} · {a.municipio} ·{" "}
                                            {a.tipos.map((t) => labelPerfil(t)).join(", ")}
                                          </small>
                                        </span>
                                      </button>
                                    ))}
                                    {resultadosDestino.length > LIMITE_LISTA_UNIDADES && (
                                      <div className="autocomplete-empty">
                                        Mostrando os primeiros {LIMITE_LISTA_UNIDADES} de{" "}
                                        {resultadosDestino.length} — refine a busca.
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>,
                              document.body
                            )}
                          </div>
                        </label>
                      </div>
                      {destinoAtor && (
                        <div className="allocation-note">
                          <Icon name="users" />
                          <div>
                            <span>
                              {tipo === "Venda" ? "COMPRADOR SELECIONADO" : "DESTINATÁRIO SELECIONADO"}
                            </span>
                            <strong>{destinoAtor.nome}</strong>
                            <small>
                              {destinoAtor.doc} · {destinoAtor.municipio}
                            </small>
                          </div>
                          <Badge tone="green">Na base de cadastro</Badge>
                        </div>
                      )}
                      {candidatos.length === 0 && (
                        <p className="modal-copy">
                          Nenhum tipo de perfil elegível — a interseção entre o seu escopo de envio
                          e o destino dos candidatos está vazia na matriz.
                        </p>
                      )}
                    </>
                  )}
                  {tipo === "Devolução" && (
                    <>
                      <label className="scan-input compact">
                        <span>LANÇAMENTO RECEBIDO A DEVOLVER — SOMENTE BRINCOS NÃO APLICADOS</span>
                        <select
                          value={lancamentoId ?? ""}
                          onChange={(e) => {
                            setLancamentoId(e.target.value ? Number(e.target.value) : null);
                            setInicio("");
                            setFim("");
                            setErro("");
                          }}
                        >
                          <option value="">Selecione o lançamento recebido...</option>
                          {recebidosElegiveis.map((m) => (
                            <option key={m.id} value={m.id}>
                              #{m.id} · {m.type} de {m.from} · {m.qty} brincos · {m.date}
                            </option>
                          ))}
                        </select>
                      </label>
                      {recebidosBloqueados.length > 0 && (
                        <p className="modal-copy">
                          {recebidosBloqueados.length} lançamento(s) recebido(s){" "}
                          {recebidosBloqueados.length === 1 ? "fica" : "ficam"} fora da devolução: a
                          célula <strong>Devolução · Receber</strong> do ator anterior (
                          {[...new Set(recebidosBloqueados.map((m) => m.from))].join(", ")}) está em{" "}
                          <Badge tone="red">Bloqueio</Badge> na matriz (RN-012 — D-7a: devolução é
                          sempre para o ator anterior). A SEAPI pode reabrir editando a matriz em
                          Perfis e regras de fluxo — o efeito é prospectivo.
                        </p>
                      )}
                      {recebidosElegiveis.length === 0 && (
                        <p className="modal-copy">
                          Nenhum lançamento recebido elegível para devolução — só é devolvível o que
                          entrou para a sua custódia com brincos ainda não aplicados, com a célula
                          Devolução · Receber do ator anterior aberta na matriz (CR-041/D-7a).
                        </p>
                      )}
                    </>
                  )}
                  {tipo === "Perda" && (
                    <label className="scan-input compact">
                      <span>JUSTIFICATIVA OBRIGATÓRIA</span>
                      <textarea
                        value={motivo}
                        onChange={(e) => setMotivo(e.target.value)}
                        maxLength={300}
                        placeholder="Descreva as circunstâncias da perda..."
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            {/* Passo 3 — Leitura (SÓ a seleção desde 09/12 — o resumo/confirmação mudou para
                o passo 4): DUAS VISÕES na Transferência e na Venda inline (mesmo design canônico
                do Recebimento — Por faixa × Por unidade); modo leitor quando a célula ORIGEM
                exige (CR-033) ou quando o tipo é Venda (RN-009 — sempre), valendo nas DUAS
                visões — a venda não tem modo manual mesmo com a célula LIVRE; Devolução/Perda
                permanecem só por faixa */}
            {passo === 3 && tipo && (
              <div className="passo-conteudo">
                <div className="passo-cabecalho">
                  <h4>
                    {modoUnidade
                      ? leitorExigido
                        ? "Leia os brincos a enviar, um a um"
                        : "Selecione os brincos a enviar"
                      : "Leia a faixa a enviar"}
                  </h4>
                  <p>
                    {modoUnidade
                      ? leitorExigido
                        ? "Somente o leitor, um código por vez — o campo limpa e o foco fica pronto para a próxima unidade."
                        : "Escolha unidade a unidade entre os brincos disponíveis na custódia do seu perfil."
                      : leitorExigido
                        ? tipo === "Venda"
                          ? "Somente o leitor: a venda exige leitura obrigatória — a entrada manual está bloqueada."
                          : "Somente o leitor: a célula Enviar do seu perfil exige leitura — a entrada manual está bloqueada."
                        : "Leitor HID ou digitação manual — o sistema valida o formato, não o hardware."}
                  </p>
                </div>
                <div className="passo-form">
                  {/* Banner SÓ para células marcadas na matriz — a Venda NÃO tem banner
                      (09/12): o cabeçalho do passo + os campos readOnly com "Simular
                      leitura" já comunicam a exigência */}
                  {leitorExigido && tipo !== "Venda" && (
                    <div className="info-note" style={{ marginTop: 0, borderColor: "#8b6ce0" }}>
                      <Icon name="scan" size={16} />
                      <span>
                        <Badge tone="purple">Leitor exigido pela matriz</Badge>{" "}
                        {`A célula Enviar do seu perfil (${labelPerfil(perfil)} · ${tipo} · Enviar) exige a leitura do brinco eletrônico`}{" "}
                        — {tipo === "Transferência" ? "nas duas formas de seleção (por faixa e por unidade) " : "os campos abaixo "}
                        aceitam somente o leitor; use <strong>Simular leitura</strong> para
                        demonstrar. A entrada manual está bloqueada.
                      </span>
                    </div>
                  )}
                  {(tipo === "Transferência" || tipo === "Venda") && (
                    <div className="receb-modo-row" style={{ marginTop: 0 }}>
                      <span className="receb-modo-label">Forma de seleção</span>
                      <div className="segmented receb-modo-toggle">
                        <button
                          className={!modoUnidade ? "selected" : ""}
                          onClick={() => trocarModoSelecao("faixa")}
                        >
                          Por faixa
                        </button>
                        <button
                          className={modoUnidade ? "selected" : ""}
                          onClick={() => trocarModoSelecao("unidade")}
                        >
                          Por unidade
                        </button>
                      </div>
                    </div>
                  )}
                  {!modoUnidade && (
                    <>
                      <div className="dual-barcode-reader">
                        <label className="scan-input">
                          <span>1 · CÓDIGO INICIAL DA FAIXA</span>
                          <div>
                            <Icon name="scan" />
                            <input
                              autoFocus
                              inputMode="numeric"
                              maxLength={15}
                              readOnly={leitorExigido}
                              value={inicio}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, "").slice(0, 15);
                                setInicio(digits);
                              }}
                              onKeyDown={(e) => e.key === "Enter" && concluirLeitura(inicio, fim)}
                              placeholder="Código inicial (105 ou 076)"
                            />
                            <button onClick={simularInicio}>
                              {leitorExigido ? "Simular leitura" : "Simular"}
                            </button>
                          </div>
                        </label>
                        <div className="barcode-connector">→</div>
                        <label className="scan-input">
                          <span>2 · CÓDIGO FINAL DA FAIXA</span>
                          <div>
                            <Icon name="scan" />
                            <input
                              inputMode="numeric"
                              maxLength={15}
                              readOnly={leitorExigido}
                              value={fim}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, "").slice(0, 15);
                                setFim(digits);
                              }}
                              onKeyDown={(e) => e.key === "Enter" && concluirLeitura(inicio, fim)}
                              placeholder="Código final (105 ou 076)"
                            />
                            <button onClick={simularFim}>
                              {leitorExigido ? "Simular leitura" : "Simular"}
                            </button>
                          </div>
                        </label>
                      </div>
                      {leitorExigido && (
                        <div className="envio-status" style={{ display: "flex", alignItems: "center", gap: 10, margin: 0 }}>
                          <Badge tone={inicio || fim ? "green" : "yellow"}>
                            {inicio || fim ? "Leitura recebida" : "Aguardando o leitor…"}
                          </Badge>
                          <small style={{ color: "#84909e" }}>
                            {tipo === "Venda"
                              ? "Entrada manual bloqueada — a venda é sempre por leitura obrigatória."
                              : "Entrada manual desabilitada pela matriz — o foco permanece nos campos do leitor."}
                          </small>
                        </div>
                      )}
                    </>
                  )}
                  {modoUnidade && (leitorExigido ? (
                    <>
                      {/* Por unidade COM exigência de leitor — nada de lista manual: mesmo
                          modelo HID do modo Por unidade do Recebimento (um código por leitura,
                          Enter confirma, campo limpa, foco pronto para a próxima) */}
                      <div className="unit-barcode-reader">
                        <label className="scan-input">
                          <span>CÓDIGO DO BRINCO</span>
                          <div>
                            <Icon name="scan" />
                            <input
                              autoFocus
                              ref={refUnit}
                              inputMode="numeric"
                              maxLength={15}
                              readOnly
                              value={unitCode}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, "").slice(0, 15);
                                setUnitCode(digits);
                                const esperado = DIGITOS_POR_PREFIXO[digits.slice(0, 3)];
                                if (esperado && digits.length === esperado) adicionarUnidade(digits);
                              }}
                              onKeyDown={(e) => e.key === "Enter" && adicionarUnidade()}
                              placeholder="Código do brinco (105 ou 076)"
                            />
                            <button onClick={simularUnidadeEnvio}>Simular leitura</button>
                          </div>
                        </label>
                      </div>
                      <div className="envio-status" style={{ display: "flex", alignItems: "center", gap: 10, margin: 0 }}>
                        <Badge tone={unitCode ? "green" : "yellow"}>
                          {unitCode ? "Leitura recebida" : "Aguardando o leitor…"}
                        </Badge>
                        <small style={{ color: "#84909e" }}>
                          {tipo === "Venda"
                            ? "Entrada manual bloqueada — a venda é sempre por leitura obrigatória."
                            : "Entrada manual desabilitada pela matriz — o foco permanece no campo do leitor."}
                        </small>
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Por unidade SEM exigência de leitor — seleção MANUAL na custódia do
                          remetente (lista pesquisável por código; clique/checkbox adiciona) */}
                      <label className="scan-input compact">
                        <span>BUSCAR NA SUA CUSTÓDIA — POR CÓDIGO</span>
                        <div>
                          <Icon name="scan" />
                          <input
                            value={buscaUnidade}
                            onChange={(e) => setBuscaUnidade(e.target.value)}
                            placeholder="Digite parte do código do brinco..."
                          />
                        </div>
                      </label>
                      <div className="envio-unit-list">
                        {custodiaDoRemetente.length === 0 ? (
                          <div className="autocomplete-empty">
                            Nenhum brinco disponível na sua custódia — brincos já aplicados
                            (usados) não são transferíveis.
                          </div>
                        ) : unidadesBuscadas.length === 0 ? (
                          <div className="autocomplete-empty">
                            Nenhum brinco encontrado para "{buscaUnidade}".
                          </div>
                        ) : (
                          <>
                            {unidadesBuscadas.slice(0, LIMITE_LISTA_UNIDADES).map((p) => {
                              const sel = unidadesSelecionadas.includes(p.code);
                              return (
                                <button
                                  key={p.code}
                                  type="button"
                                  className={"envio-unit-item" + (sel ? " selecionado" : "")}
                                  onClick={() => alternarUnidade(p.code)}
                                >
                                  <span className={"envio-unit-check" + (sel ? " on" : "")}>✓</span>
                                  <strong className="tag-number">{formatarCodigoRecebimento(p.code)}</strong>
                                  <small>{p.faixa}</small>
                                </button>
                              );
                            })}
                            {unidadesBuscadas.length > LIMITE_LISTA_UNIDADES && (
                              <div className="autocomplete-empty">
                                Mostrando os primeiros {LIMITE_LISTA_UNIDADES} de{" "}
                                {unidadesBuscadas.length.toLocaleString("pt-BR")} brincos — refine
                                a busca para ver o restante.
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </>
                  ))}
                  {/* Chips das unidades avulsas (09/12 — visíveis nas DUAS visões quando
                      houver: a seleção acumula entre as formas e a remoção individual fica
                      acessível de qualquer visão) + total acumulado do envio ao vivo */}
                  {unidadesSelecionadas.length > 0 && (
                    <div>
                      <span className="filter-label" style={{ display: "block", marginBottom: 8 }}>
                        UNIDADES AVULSAS ({unidadesSelecionadas.length}) — CLIQUE PARA REMOVER
                      </span>
                      <div className="chip-set">
                        {unidadesSelecionadas.map((code) => (
                          <button
                            key={code}
                            type="button"
                            className="chip active"
                            onClick={() => removerUnidade(code)}
                            title="Remover da seleção"
                          >
                            {formatarCodigoRecebimento(code)} ×
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {totalEnvio > 0 && (
                    <div className="envio-status" style={{ display: "flex", alignItems: "center", gap: 10, margin: 0 }}>
                      <Badge tone="green">
                        {`Total do envio: ${totalEnvio.toLocaleString("pt-BR")} ${totalEnvio === 1 ? "brinco" : "brincos"}`}
                      </Badge>
                      <small style={{ color: "#84909e" }}>
                        {[
                          temFaixa ? `faixa de ${faixaQtd.toLocaleString("pt-BR")} brincos` : "",
                          unidadesSelecionadas.length > 0
                            ? `${unidadesSelecionadas.length.toLocaleString("pt-BR")} ${unidadesSelecionadas.length === 1 ? "unidade avulsa" : "unidades avulsas"}`
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" + ")}
                      </small>
                    </div>
                  )}
                  {erro && (
                    <p className="dual-reader-error">
                      <Icon name="alert" size={14} />
                      {erro}
                    </p>
                  )}
                  <span className="passo-dica">
                    {tipo === "Transferência" || tipo === "Venda"
                      ? "A seleção acumula entre as formas — faixa e unidades avulsas convivem no mesmo envio; o próximo passo resume as escolhas."
                      : "Seleção concluída — o próximo passo resume as escolhas antes da declaração."}
                  </span>
                </div>
              </div>
            )}

            {/* Passo 4 — CONFIRMAÇÃO das escolhas (NOVO — 09/12): o resumo que vivia no passo
                3 mudou para cá; TODOS os tipos inline terminam neste passo com o botão Concluir.
                Na Venda, o passo carrega a verdade do CR-039 — sem APROVACAO na célula do
                comprador a venda é definitiva no ato (só devolução/estorno depois); com
                APROVACAO nasce pendência na Central com reserva na vendedora. */}
            {passo === 4 && tipo && (
              <div className="passo-conteudo">
                <div className="passo-cabecalho">
                  <h4>Confirme as escolhas do envio</h4>
                  <p>
                    Revise o resumo — a declaração registra o lançamento na cadeia de custódia e
                    reinicia o fluxo.
                  </p>
                </div>
                <div className="passo-form">
                  <div className="envio-resumo">
                    <div className="envio-resumo-linha">
                      <span>Tipo de lançamento</span>
                      <strong>{tipo}</strong>
                    </div>
                    <div className="envio-resumo-linha">
                      <span>{rotuloPasso2(tipo)}</span>
                      <strong>{resumoDestino}</strong>
                    </div>
                    {tipo === "Perda" && (
                      <div className="envio-resumo-linha">
                        <span>Texto declarado</span>
                        <strong>
                          {motivo.trim()
                            ? motivo.trim().length > 80
                              ? `${motivo.trim().slice(0, 77)}…`
                              : motivo.trim()
                            : "—"}
                        </strong>
                      </div>
                    )}
                    {tipo === "Venda" && (
                      <div className="envio-resumo-linha">
                        <span>Leitura</span>
                        <strong>Obrigatória (somente leitor)</strong>
                      </div>
                    )}
                    {/* 09/12 — ACUMULATIVO: as linhas convivem quando houver (faixa +
                        unidades avulsas no mesmo envio) e o total é a soma das duas */}
                    {temFaixa && (
                      <>
                        <div className="envio-resumo-linha">
                          <span>Faixa</span>
                          <strong>{`${formatarCodigoRecebimento(inicio)} → ${formatarCodigoRecebimento(fim)}`}</strong>
                        </div>
                        <div className="envio-resumo-linha">
                          <span>Quantidade da faixa</span>
                          <strong>{`${faixaQtd.toLocaleString("pt-BR")} brincos`}</strong>
                        </div>
                      </>
                    )}
                    {unidadesSelecionadas.length > 0 && (
                      <div className="envio-resumo-linha">
                        <span>Unidades avulsas</span>
                        <strong>
                          {`${unidadesSelecionadas.length.toLocaleString("pt-BR")} ${unidadesSelecionadas.length === 1 ? "brinco" : "brincos"}`}
                        </strong>
                      </div>
                    )}
                    {totalEnvio > 0 && (
                      <div className="envio-resumo-linha">
                        <span>Total do envio</span>
                        <strong>{`${totalEnvio.toLocaleString("pt-BR")} brincos`}</strong>
                      </div>
                    )}
                  </div>
                  {tipo === "Venda" &&
                    (vendaSobAprovacao ? (
                      <div className="info-note" style={{ borderColor: "#eba539" }}>
                        <Icon name="alert" size={16} />
                        <span>
                          O comprador exige <strong>aprovação</strong> nesta configuração da matriz
                          ({destinoRegraVenda?.aprovacao?.aprovador === "SEAPI" ? "aprovador SEAPI" : "aprovador destino"}) —
                          a declaração abre <strong>pendência na Central de Pendências</strong> e
                          <strong> reserva os brincos na sua custódia</strong> até o aceite; a
                          recusa retorna o brinco ao seu estoque (CR-039).
                        </span>
                      </div>
                    ) : (
                      <div className="danger-banner amber">
                        <Icon name="alert" />
                        <div>
                          <strong>A venda é definitiva no ato</strong>
                          <span>
                            Sem aprovação na célula do comprador, os brincos são creditados a{" "}
                            {destino || "—"} na declaração; depois, a saída é apenas por
                            devolução/estorno (CR-039).
                          </span>
                        </div>
                      </div>
                    ))}
                  {erro && (
                    <p className="dual-reader-error">
                      <Icon name="alert" size={14} />
                      {erro}
                    </p>
                  )}
                  <span className="passo-dica">
                    Concluir declara o lançamento — confira o resumo antes de seguir.
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Floating navigation — barra fixa Voltar/Continuar/Concluir (espelho do
          floating-navigation do Ajuste de Saldo), com desabilitados corretos por passo —
          4 passos: Continuar até o 3 (seleção), Concluir no 4 (confirmação) */}
      {tiposVisiveis.length > 0 && (
        <div className="enviar-flutuante">
          {passo > 1 && (
            <button
              type="button"
              className="enviar-voltar"
              onClick={() => setPasso(passo - 1)}
              title="Voltar"
            >
              <Icon name="chevron" size={16} />
            </button>
          )}
          {passo < 4 ? (
            <button
              type="button"
              className="btn primary"
              disabled={!podeAvancar}
              onClick={() => setPasso(passo + 1)}
            >
              Continuar <Icon name="chevron" size={13} />
            </button>
          ) : (
            <button type="button" className="btn primary" disabled={!podeConcluir} onClick={declarar}>
              Concluir <Icon name="check" size={13} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Fatias de MUNDO da conferência de recebimento (ReceivingPage — persistidas via
// PrototypeContext/IndexedDB): as leituras acumuladas da conferência (caixa por faixa OU
// unidade qty 1 do modo Por unidade — start === end) e os envios em trânsito do titular
// (pedidos de fábrica/SEAPI e transferências aguardando a confirmação por leitura — RN-014:
// ENVIADO → CONCLUIDO). Vivem no estado global; a página só mantém estado de UI local
// (forma de receber, erro, leitura em curso, aba) — a conferência em curso sobrevive ao
// reload (F5) como o resto do mundo persistido.
type CaixaConferencia = {
  id: number;
  start: string;
  end: string;
  quantity: number;
  envioId: number | null;
};

type EnvioTransito = {
  id: number;
  tipo: "abastecimento" | "transferencia";
  origem: string;
  quantidade: number;
  inicio: string;
  fim: string;
  dataEnvio: string;
  // CR-041 (D-4/D-6a): lançamento em trânsito da FÁBRICA — campos opcionais (seeds antigos
  // seguem válidos). `daFabrica` marca a fonte nova; `pedidoId` amarra o lançamento ao
  // pedido da fila (reserva na custódia, recusa, fila); `destino` permite a tab Recebimentos
  // separar o que vem para a custódia de quem vê (antes a lista era global — demo).
  daFabrica?: boolean;
  pedidoId?: number;
  destino?: string;
};

const enviosTransitoSeed: EnvioTransito[] = [
  { id: 1, tipo: "abastecimento", origem: "Identifica Brasil S.A.", quantidade: 240, inicio: "076210077200001", fim: "076210077200240", dataEnvio: "16/06/2025" },
  { id: 2, tipo: "abastecimento", origem: "Brinco Sul Indústria", quantidade: 150, inicio: "10512345678901", fim: "10512345679050", dataEnvio: "17/06/2025" },
  { id: 3, tipo: "transferencia", origem: "Prefeitura Municipal de Bagé", quantidade: 120, inicio: "076210077200241", fim: "076210077200360", dataEnvio: "18/06/2025" },
];

function ReceivingPage({
  role,
  regras,
  onSuccess,
  boxes,
  setBoxes,
  envios,
  setEnvios,
  recusarEnviosFabrica,
  receberFabrica,
}: {
  role: Role;
  regras: Record<string, PerfilRegras>;
  // CR-041: opts.fabricaIds suprime o movimento genérico do seed — a trilha do recebimento
  // da fábrica é registrada por receberFabrica (fechar+abrir, from = fábrica de origem)
  onSuccess: (
    message: string,
    quantity: number,
    opts?: { fabricaIds?: number[] },
  ) => void;
  boxes: CaixaConferencia[];
  setBoxes: React.Dispatch<React.SetStateAction<CaixaConferencia[]>>;
  envios: EnvioTransito[];
  setEnvios: React.Dispatch<React.SetStateAction<EnvioTransito[]>>;
  // CR-041/D-6a: recusa pós-envio na chegada — motivo obrigatório (ERR-064), só trânsito
  // recusa (ERR-065); recusar descarta a conferência do pedido recusado.
  recusarEnviosFabrica: (
    ids: number[],
    motivo: string,
    origem: "DESTINATARIO" | "SEAPI",
  ) => { ok: boolean; erro?: string };
  // CR-041: fechar+abrir — recebimento confirmado do envio da fábrica abre a custódia no
  // destinatário (os envios comuns do seed seguem o caminho de antes).
  receberFabrica: (ids: number[], role: Role) => void;
}) {
  // Modularização pela matriz (RN-033/PERFIS §3.3): a tela valida a célula de Recebimento
  // (Abastecimento · lado Receber/DESTINO) do PERFIL do logado — BLOQUEIO → recebimento
  // indisponível (ausente do acesso); flag exigeLeitor → modo leitor (entrada manual bloqueada);
  // sem exigência → fluxo manual de sempre. Efeito prospectivo: editou a matriz, a tela muda.
  // Contexto do papel via hook (dominio.ts) — a leitura do lado DESTINO vem de exigeLeitor.
  const papel = useContextoPapel(role, regras);
  const perfil = papel.perfil;
  const recebimentoBloqueado =
    (papel.regrasDoPerfil?.["Abastecimento"]?.destino?.tipo ?? "LIVRE") === "BLOQUEIO";
  const leitorExigido = !recebimentoBloqueado && papel.exigeLeitor("Abastecimento", "destino");
  const [startCode, setStartCode] = useState("");
  const [endCode, setEndCode] = useState("");
  // Leituras acumuladas (boxes) ELEVADAS ao PrototypeContext (fatia `conferenciaRecebimento`
  // — persistida): chegam via props, sem useState local — F5 preserva a conferência em curso.
  const [error, setError] = useState("");
  const refStart = useRef<HTMLInputElement | null>(null);
  const refEnd = useRef<HTMLInputElement | null>(null);
  const totalQuantity = boxes.reduce((total, box) => total + box.quantity, 0);
  // Modo por unidade: entradas com start === end são brincos lidos a unidade (qty 1) — contagem
  // própria para o resumo da conferência (mistura caixas × unidades é legítima na mesma lista).
  const unidadesNaConferencia = boxes.filter((b) => b.start === b.end).length;
  const caixasNaConferencia = boxes.length - unidadesNaConferencia;
  // Crédito na confirmação, semântica por forma: caixas creditam COMO HOJE (faixa inteira,
  // inclusive as sem vínculo — o operador decide); unidades (start === end) só creditam COM
  // vínculo (envioId !== null) — brinco órfão fica fora do crédito (ERR-057/RN-015). Num
  // fluxo 100% por faixa o valor é idêntico ao totalQuantity — comportamento preservado.
  const qtyCreditada = boxes.reduce(
    (n, b) => (b.start === b.end ? (b.envioId !== null ? n + 1 : n) : n + b.quantity),
    0,
  );

  // Forma de receber (decisão do operador): POR FAIXA (padrão — 2 códigos da caixa) × POR
  // UNIDADE (brinco a brinco — RN-015/ADR-032: faixa fracionada não permite leitura por faixa,
  // ERR-057; o modo unitário também resolve caixa com unidades de pedidos diferentes). As duas
  // formas CONVIVEM na mesma conferência: caixas fechadas por faixa + restante fracionado a
  // unidade acumulam na mesma lista — a troca só descarta a leitura em curso.
  const [modoLeitura, setModoLeitura] = useState<"faixa" | "unidade">("faixa");
  const [unitCode, setUnitCode] = useState("");
  const refUnit = useRef<HTMLInputElement | null>(null);

  // ── CR-041/D-6a — recusa pós-envio na chegada ────────────────────────────────
  // Envios da FÁBRICA em conferência (com ao menos uma caixa/unidade vinculada): o botão
  // "Recusar envio" fica ao lado de Confirmar e abre modal com motivo OBRIGATÓRIO
  // (ERR-064 — sem motivo, confirmar segue desabilitado). Recusar descarta a conferência
  // do pedido recusado e devolve os brincos ao estoque da fábrica (Disponível).
  const [recusaAberta, setRecusaAberta] = useState(false);
  const [motivoRecusa, setMotivoRecusa] = useState("");
  const [erroRecusa, setErroRecusa] = useState("");
  const fabricaEmConferencia = envios.filter(
    (e) => e.daFabrica && boxes.some((b) => b.envioId === e.id),
  );
  function confirmarRecusa() {
    const texto = motivoRecusa.trim();
    if (!texto) return; // ERR-064 — motivo obrigatório
    const ids = fabricaEmConferencia.map((e) => e.id);
    const r = recusarEnviosFabrica(ids, texto, "DESTINATARIO");
    if (!r.ok) {
      setErroRecusa(r.erro ?? "Não foi possível recusar o envio.");
      return;
    }
    // A conferência do pedido recusado é DESCARTADA — as demais caixas seguem na lista.
    const idsSet = new Set(ids);
    setBoxes((current) => current.filter((b) => !idsSet.has(b.envioId ?? -1)));
    setRecusaAberta(false);
    setMotivoRecusa("");
    setErroRecusa("");
  }

  // Envios em trânsito para este titular ELEVADOS ao PrototypeContext (fatia `enviosTransito`
  // — persistida; seed em `enviosTransitoSeed`): chegam via props, sem useState local — F5
  // preserva os envios ainda não confirmados. Pode haver VÁRIOS simultâneos.

  // Progresso por pedido — agregação do estado da página (sem campo novo no domínio):
  // brincos já lidos e vinculados a cada envio ÷ total esperado do envio. O vínculo acontece
  // na leitura, antes de Confirmar — o progresso acompanha a conferência em tempo real.
  const progressoEnvios = envios.map((env) => {
    const recebidos = boxes
      .filter((b) => b.envioId === env.id)
      .reduce((n, b) => n + b.quantity, 0);
    const pct =
      env.quantidade > 0 ? Math.min(100, Math.round((recebidos / env.quantidade) * 100)) : 0;
    return { env, recebidos, pct, faltam: Math.max(0, env.quantidade - recebidos) };
  });
  const pedidosEmConferencia = progressoEnvios.filter((p) => p.recebidos > 0);

  // Conferência: contra o envio SELECIONADO — ou o envio localizado automaticamente pela faixa lida.
  // Modo unidade (param unidade): a quantidade esperada NÃO é divergência por si (o brinco entra
  // um a um) — diverge quando as unidades já vinculadas ao envio EXCEDEM o esperado ou quando o
  // brinco não contém em nenhum envio (órfã — sem crédito).
  function divergenciasDaCaixa(box: {
    start: string;
    end: string;
    quantity: number;
    envioId: number | null;
  }, unidade = false): string[] {
    const alvo = envios.find((e) => e.id === box.envioId);
    if (!alvo) {
      return [
        unidade
          ? "Brinco fora de qualquer envio em trânsito — unidade em divergência, não é creditada."
          : "Sem vínculo com os envios em trânsito — verifique a qual envio esta caixa pertence antes de confirmar.",
      ];
    }
    if (unidade) {
      const motivosUnidade: string[] = [];
      const vinculadas = boxes
        .filter((b) => b.envioId === alvo.id)
        .reduce((n, b) => n + b.quantity, 0);
      if (vinculadas > alvo.quantidade) {
        motivosUnidade.push(
          `Unidades já vinculadas a este envio (${vinculadas}) excedem a quantidade esperada (${alvo.quantidade})`,
        );
      }
      return motivosUnidade;
    }
    const motivos: string[] = [];
    if (Number(box.start) < Number(alvo.inicio) || Number(box.end) > Number(alvo.fim)) {
      motivos.push("Faixa fora do intervalo esperado pelo envio");
    }
    if (box.quantity !== alvo.quantidade) {
      motivos.push(`Quantidade lida (${box.quantity}) difere da esperada (${alvo.quantidade})`);
    }
    return motivos;
  }

  function normalizeCode(value: string) {
    return value.replace(/\D/g, "");
  }

  // Camada de validações do recebimento (RN-002/004/021) — vale para o leitor HID em qualquer campo.
  // O comprimento é POR PADRÃO: Internacional (076) = 15 dígitos; Nacional · SISBOV (105) = 14.
  function validarFaixa(start: string, end: string): string[] {
    const erros: string[] = [];
    const prefixoValido = (c: string) => c.length >= 3 && /^(105|076)/.test(c);
    if (!prefixoValido(start) || !prefixoValido(end)) {
      erros.push("Leia códigos iniciados por 105 (Nacional · SISBOV) ou 076 (Internacional).");
      return erros;
    }
    const lenInicio = DIGITOS_POR_PREFIXO[start.slice(0, 3)];
    const lenFim = DIGITOS_POR_PREFIXO[end.slice(0, 3)];
    if (start.length !== lenInicio || end.length !== lenFim) {
      erros.push(
        "Código incompleto — o padrão Internacional (076) tem 15 dígitos e o SISBOV (105) tem 14.",
      );
      return erros;
    }
    if (start === end) {
      erros.push(
        "Código inicial e final idênticos — uma caixa nunca contém um único brinco. Confira a leitura.",
      );
      return erros;
    }
    if (start.slice(0, 3) !== end.slice(0, 3)) {
      erros.push(
        "Códigos de padrões diferentes (105 × 076) — a caixa não pode misturar padrões de numeração.",
      );
      return erros;
    }
    if (Number(end) < Number(start)) {
      erros.push("O código final deve ser maior que o código inicial.");
      return erros;
    }
    const quantidade = Number(end) - Number(start) + 1;
    if (quantidade > MAX_BRINCOS_POR_CAIXA) {
      erros.push(
        `A faixa lida contém ${quantidade.toLocaleString("pt-BR")} brincos — acima do máximo de ${MAX_BRINCOS_POR_CAIXA} por caixa. Provável erro de leitura.`,
      );
    }
    const s = Number(start);
    const e = Number(end);
    const conflito = boxes.find((b) => s <= Number(b.end) && Number(b.start) <= e);
    if (conflito) {
      erros.push(
        `Sobreposição com a caixa já lida (${formatarCodigoRecebimento(conflito.start)} → ${formatarCodigoRecebimento(conflito.end)}) — o mesmo brinco não pode entrar duas vezes na conferência.`,
      );
    }
    return erros;
  }

  // Modelo HID: o leitor de código de barras age como teclado — digita os 15 dígitos e confirma
  // com Enter. O foco avança sozinho (início → final → nova caixa) e a conferência flui sem
  // tocar no mouse. Falhou a validação: os campos são limpos e a leitura pode ser refeita
  // imediatamente (retry) — a mensagem de erro segue visível até a próxima tentativa.
  function addBox(startValue = startCode, endValue = endCode) {
    const start = normalizeCode(startValue);
    const end = normalizeCode(endValue);
    const erros = validarFaixa(start, end);
    if (erros.length > 0) {
      setError(erros[0]);
      // Retry de entrada: a leitura rejeitada NÃO fica presa nos campos — limpamos os dois e o
      // foco volta ao código inicial. Modo leitor: os campos são readOnly, então sem a limpeza
      // não haveria caminho de retry ("Simular leitura" substitui o valor antigo sem precisar
      // apagar); modo manual: campos vazios e editáveis
      // de novo, sem disabled/readOnly residual do estado de erro. A validação em si não muda
      // (RN-002/004/021).
      setStartCode("");
      setEndCode("");
      refStart.current?.focus();
      return false;
    }
    // vínculo automático: o envio cujo intervalo contém a faixa lida identifica o pedido de origem
    const s = Number(start);
    const e = Number(end);
    const envio =
      envios.find((env) => s >= Number(env.inicio) && e <= Number(env.fim)) ??
      null;
    setBoxes((current) => [
      ...current,
      {
        id: Date.now(),
        start,
        end,
        quantity: Number(end) - Number(start) + 1,
        envioId: envio?.id ?? null,
      },
    ]);
    setStartCode("");
    setEndCode("");
    setError("");
    refStart.current?.focus();
    return true;
  }
  function avancarInicio(valor = startCode) {
    const digits = normalizeCode(valor);
    const esperado = DIGITOS_POR_PREFIXO[digits.slice(0, 3)];
    if (esperado && digits.length === esperado) {
      refEnd.current?.focus();
    } else {
      setError(
        "Leia o código inicial completo — 15 dígitos (076) ou 14 dígitos (105).",
      );
    }
  }
  function simularInicio() {
    const code = "076210077200001";
    setStartCode(code);
    avancarInicio(code);
  }
  function simularFim() {
    const code = "076210077200240";
    setEndCode(code);
    addBox(startCode, code);
  }

  // ===== Modo POR UNIDADE (RN-015/ADR-032 — ERR-057) =====
  // Um único código por leitura — brinco a brinco. Mesmo modelo HID da faixa: o leitor digita
  // os dígitos e confirma com Enter. Valida prefixo/comprimento (RN-002/004) e duplicidade
  // (o mesmo brinco não entra duas vezes — nem solto, nem dentro de caixa já lida). O campo
  // start === end marca a entrada como unidade na lista de conferência.
  function validarUnidade(code: string): string[] {
    const erros: string[] = [];
    const prefixoValido = code.length >= 3 && /^(105|076)/.test(code);
    if (!prefixoValido) {
      erros.push("Leia códigos iniciados por 105 (Nacional · SISBOV) ou 076 (Internacional).");
      return erros;
    }
    const esperado = DIGITOS_POR_PREFIXO[code.slice(0, 3)];
    if (code.length !== esperado) {
      erros.push(
        "Código incompleto — o padrão Internacional (076) tem 15 dígitos e o SISBOV (105) tem 14.",
      );
      return erros;
    }
    const n = Number(code);
    const duplicado = boxes.find((b) => n >= Number(b.start) && n <= Number(b.end));
    if (duplicado) {
      erros.push(
        duplicado.start === duplicado.end
          ? "Brinco já lido na conferência — o mesmo brinco não pode entrar duas vezes."
          : `Brinco já lido — integra a caixa ${formatarCodigoRecebimento(duplicado.start)} → ${formatarCodigoRecebimento(duplicado.end)} da conferência.`,
      );
    }
    return erros;
  }

  function addUnit(valor = unitCode) {
    const code = normalizeCode(valor);
    const erros = validarUnidade(code);
    if (erros.length > 0) {
      setError(erros[0]);
      // Retry de entrada, mesmo padrão do modo faixa: a leitura rejeitada NÃO fica presa no
      // campo — limpa e o foco fica pronto para o leitor repetir (no modo leitor, "Simular
      // leitura" substitui o valor sem precisar apagar).
      setUnitCode("");
      refUnit.current?.focus();
      return false;
    }
    // vínculo por unidade: o envio cujo intervalo CONTÉM o número identifica o pedido de origem
    const n = Number(code);
    const envio = envios.find((env) => n >= Number(env.inicio) && n <= Number(env.fim)) ?? null;
    // A unidade entra na MESMA lista de conferência como caixa de 1 (start = end = código):
    // total, progresso por pedido e confirmação reutilizam a agregação existente sem fatia nova.
    setBoxes((current) => [
      ...current,
      { id: Date.now(), start: code, end: code, quantity: 1, envioId: envio?.id ?? null },
    ]);
    setUnitCode("");
    setError("");
    refUnit.current?.focus();
    return true;
  }

  // Simulação do modo unidade: o primeiro número ainda não lido do primeiro envio em trânsito —
  // cada clique lê o brinco seguinte e o progresso do pedido sobe ao vivo.
  function simularUnidade() {
    const alvo = envios[0];
    if (!alvo) {
      setError("Nenhum envio em trânsito para simular a leitura.");
      return;
    }
    for (let n = Number(alvo.inicio); n <= Number(alvo.fim); n++) {
      const jaLido = boxes.some((b) => n >= Number(b.start) && n <= Number(b.end));
      if (!jaLido) {
        const code = String(n);
        setUnitCode(code);
        addUnit(code);
        return;
      }
    }
    setError(
      `Todas as unidades do envio #${alvo.id} já foram lidas — confira ou leia de outro envio.`,
    );
  }

  // Troca de forma de receber: a conferência acumulada é PRESERVADA (mistura caixas × unidades
  // é legítima — ex.: caixas fechadas por faixa + restante fracionado brinco a brinco); só a
  // leitura em curso é descartada (erro e código pela metade não sobrevivem à troca).
  function trocarModo(modo: "faixa" | "unidade") {
    setModoLeitura(modo);
    setError("");
    setStartCode("");
    setEndCode("");
    setUnitCode("");
  }

  // Estado de bloqueio pela matriz (RN-033: lançamento ausente do acesso, não desabilitado) —
  // a SEAPI reabre editando a célula; o efeito é prospectivo, a tela muda na hora
  if (recebimentoBloqueado) {
    return (
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Recebimento indisponível para este perfil</h2>
            <p>A matriz de regras de fluxo (RN-012) bloqueou o recebimento deste perfil.</p>
          </div>
        </div>
        <div className="empty">
          <div>
            <Icon name="alert" size={27} />
          </div>
          <strong>Confirmação de custódia bloqueada</strong>
          <span>
            A célula de Recebimento (Abastecimento · Receber) do perfil{" "}
            <strong>{labelPerfil(perfil)}</strong> está em <Badge tone="red">Bloqueio</Badge> — o
            lançamento fica ausente do acesso (RN-033). A SEAPI pode reabrir editando a matriz em
            Perfis e regras de fluxo; o efeito é prospectivo.
          </span>
        </div>
      </section>
    );
  }

  return (
    <div className="receb-wrap">
        <section className="panel scanner-panel">
          <div className="scanner-title">
            <div className="scanner-icon">
              <Icon name="scan" size={26} />
            </div>
            <div>
              <h2>
                {modoLeitura === "faixa"
                  ? "Leia os dois códigos da caixa"
                  : "Leia o código do brinco — unidade a unidade"}
              </h2>
              <p>
                {modoLeitura === "faixa"
                  ? "O leitor de código de barras opera como teclado (HID): digita os 15 dígitos e confirma com Enter — o foco avança sozinho e a conferência fica pronta para a próxima caixa."
                  : "Mesmo leitor HID, um código por vez: cada brinco lido entra na conferência e o pedido de origem é identificado pela faixa do envio em trânsito. É a forma exigida quando a faixa está fracionada (RN-015/ADR-032 — ERR-057)."}
              </p>
            </div>
          </div>
          <div className="receb-modo-row">
            <span className="receb-modo-label">Forma de receber</span>
            <div className="segmented receb-modo-toggle">
              <button
                className={modoLeitura === "faixa" ? "selected" : ""}
                onClick={() => trocarModo("faixa")}
              >
                Por faixa
              </button>
              <button
                className={modoLeitura === "unidade" ? "selected" : ""}
                onClick={() => trocarModo("unidade")}
              >
                Por unidade
              </button>
            </div>
          </div>
          {leitorExigido &&
            ((modoLeitura === "faixa" && (startCode || endCode)) ||
              (modoLeitura === "unidade" && unitCode)) && (
              <div className="envio-status" style={{ margin: "10px 0 0" }}>
                <Badge tone="green">Leitura recebida</Badge>
              </div>
            )}
          {modoLeitura === "faixa" ? (
            <>
          <div className="box-rule-note">
            <div>
              <Icon name="box" size={18} />
              <strong>1 caixa</strong>
            </div>
            <span>equivale a</span>
            <div>
              <Icon name="hash" size={18} />
              <strong>1 faixa</strong>
            </div>
            <span>identificada por</span>
            <div>
              <Icon name="scan" size={18} />
              <strong>2 códigos de barras</strong>
            </div>
          </div>
          <div className="dual-barcode-reader">
            <label className={`scan-input ${error ? "has-error" : ""}`}>
              <span>1 · CÓDIGO INICIAL DA FAIXA</span>
              <div>
                <Icon name="scan" />
                <input
                  autoFocus
                  ref={refStart}
                  inputMode="numeric"
                  maxLength={15}
                  readOnly={leitorExigido}
                  value={startCode}
                  onChange={(event) => {
                    const digits = normalizeCode(event.target.value).slice(0, 15);
                    setStartCode(digits);
                    const esperado = DIGITOS_POR_PREFIXO[digits.slice(0, 3)];
                    if (esperado && digits.length === esperado) {
                      refEnd.current?.focus();
                    }
                  }}
                  onKeyDown={(event) => event.key === "Enter" && avancarInicio()}
                  placeholder="Código inicial (105 ou 076)"
                />
                <button onClick={simularInicio}>{leitorExigido ? "Simular leitura" : "Simular"}</button>
              </div>
            </label>
            <div className="barcode-connector">→</div>
            <label className={`scan-input ${error ? "has-error" : ""}`}>
              <span>2 · CÓDIGO FINAL DA FAIXA</span>
              <div>
                <Icon name="scan" />
                <input
                  ref={refEnd}
                  inputMode="numeric"
                  maxLength={15}
                  readOnly={leitorExigido}
                  value={endCode}
                  onChange={(event) => {
                    const digits = normalizeCode(event.target.value).slice(0, 15);
                    setEndCode(digits);
                    const esperado = DIGITOS_POR_PREFIXO[digits.slice(0, 3)];
                    if (esperado && digits.length === esperado) {
                      addBox(startCode, digits);
                    }
                  }}
                  onKeyDown={(event) => event.key === "Enter" && addBox()}
                  placeholder="Código final (105 ou 076)"
                />
                <button onClick={simularFim}>{leitorExigido ? "Simular leitura" : "Simular"}</button>
              </div>
            </label>
          </div>
            </>
          ) : (
            <>
              <div className="box-rule-note unit-rule-note">
                <div>
                  <Icon name="scan" size={18} />
                  <strong>1 leitura</strong>
                </div>
                <span>equivale a</span>
                <div>
                  <Icon name="hash" size={18} />
                  <strong>1 brinco</strong>
                </div>
                <span>vinculado pela</span>
                <div>
                  <Icon name="box" size={18} />
                  <strong>faixa do envio</strong>
                </div>
              </div>
              <div className="unit-barcode-reader">
                <label className={`scan-input ${error ? "has-error" : ""}`}>
                  <span>CÓDIGO DO BRINCO</span>
                  <div>
                    <Icon name="scan" />
                    <input
                      autoFocus
                      ref={refUnit}
                      inputMode="numeric"
                      maxLength={15}
                      readOnly={leitorExigido}
                      value={unitCode}
                      onChange={(event) => {
                        const digits = normalizeCode(event.target.value).slice(0, 15);
                        setUnitCode(digits);
                        const esperado = DIGITOS_POR_PREFIXO[digits.slice(0, 3)];
                        if (esperado && digits.length === esperado) {
                          addUnit(digits);
                        }
                      }}
                      onKeyDown={(event) => event.key === "Enter" && addUnit()}
                      placeholder="Código do brinco (105 ou 076)"
                    />
                    <button onClick={simularUnidade}>
                      {leitorExigido ? "Simular leitura" : "Simular"}
                    </button>
                  </div>
                </label>
              </div>
            </>
          )}
          {error && (
            <p className="dual-reader-error">
              <Icon name="alert" size={14} />
              {error}
            </p>
          )}
          <div className="add-box-action">
            <span>
              {modoLeitura === "faixa"
                ? "O foco avança sozinho: leia o código inicial, depois o final — a caixa entra na conferência e a leitura recomeça."
                : "Cada leitura adiciona um brinco à conferência e o progresso do pedido sobe na hora — ideal para o restante de caixa fracionada (leia brinco a brinco)."}
            </span>
            <button
              className="btn secondary"
              disabled={modoLeitura === "faixa" ? !startCode || !endCode : !unitCode}
              onClick={() => (modoLeitura === "faixa" ? addBox() : addUnit())}
            >
              <Icon name="plus" size={15} />{" "}
              {modoLeitura === "faixa"
                ? "Adicionar caixa à conferência"
                : "Adicionar brinco à conferência"}
            </button>
          </div>
        </section>
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>{unidadesNaConferencia > 0 ? "Leituras acumuladas" : "Caixas lidas"}</h2>
              <p>
                {boxes.length
                  ? [
                      caixasNaConferencia > 0
                        ? `${caixasNaConferencia} ${caixasNaConferencia === 1 ? "caixa" : "caixas"}`
                        : "",
                      unidadesNaConferencia > 0
                        ? `${unidadesNaConferencia} ${unidadesNaConferencia === 1 ? "brinco a unidade" : "brincos a unidade"}`
                        : "",
                      `${totalQuantity} brincos no total`,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : modoLeitura === "faixa"
                    ? "Aguardando a leitura dos dois códigos"
                    : "Aguardando a leitura do primeiro brinco"}
              </p>
            </div>
          </div>
          {pedidosEmConferencia.length > 0 && (
            <div className="receb-progress-list">
              {pedidosEmConferencia.map(({ env, recebidos, pct, faltam }) => (
                <div key={env.id} className={`receb-progress ${pct >= 100 ? "done" : ""}`}>
                  <div className="receb-progress-head">
                    <span className="receb-progress-id">
                      <Badge tone={env.tipo === "abastecimento" ? "yellow" : "blue"}>
                        {env.tipo === "abastecimento" ? "Abastecimento" : "Transferência"}
                      </Badge>
                      <span className="receb-chip">#{env.id}</span>
                      <strong>{env.origem}</strong>
                    </span>
                    <span className="receb-progress-nums">
                      <strong>{recebidos}</strong>/{env.quantidade} brincos
                    </span>
                  </div>
                  <div className="receb-track">
                    <span style={{ width: `${pct}%` }} />
                  </div>
                  <div className="receb-progress-foot">
                    <span className="receb-pct">{pct}%</span>
                    <span>
                      {pct >= 100
                        ? "Pedido completo — pronto para confirmar o recebimento"
                        : `Faltam ${faltam} brincos para 100% deste pedido`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
          {boxes.length === 0 ? (
            <div className="empty">
              <div>
                <Icon name="scan" size={27} />
              </div>
              <strong>
                {modoLeitura === "faixa" ? "Nenhuma caixa adicionada" : "Nenhum brinco adicionado"}
              </strong>
              <span>
                {modoLeitura === "faixa"
                  ? "Leia o código inicial e o código final da primeira caixa."
                  : "Leia o código do primeiro brinco — a unidade entra na conferência com o pedido vinculado."}
              </span>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Caixa</th>
                    <th>Código inicial</th>
                    <th>Código final</th>
                    <th>Quantidade</th>
                    <th>Envio identificado</th>
                    <th>Conferência</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {boxes.map((box, index) => {
                    const unidade = box.start === box.end;
                    return (
                    <tr key={box.id}>
                      <td>
                        {unidade ? (
                          <>
                            <strong>Brinco {String(index + 1).padStart(2, "0")}</strong>
                            <small className="two-code-label">leitura unitária · 1 brinco</small>
                          </>
                        ) : (
                          <>
                            <strong>Caixa {String(index + 1).padStart(2, "0")}</strong>
                            <small className="two-code-label">2 códigos · 1 faixa</small>
                          </>
                        )}
                      </td>
                      {unidade ? (
                        <td colSpan={2} className="tag-number">
                          {formatarCodigoRecebimento(box.start)}
                        </td>
                      ) : (
                        <>
                          <td className="tag-number">{formatarCodigoRecebimento(box.start)}</td>
                          <td className="tag-number">{formatarCodigoRecebimento(box.end)}</td>
                        </>
                      )}
                      <td>
                        <strong>{box.quantity}</strong>
                      </td>
                      <td>
                        {(() => {
                          const env = envios.find((e) => e.id === box.envioId);
                          return env ? (
                            <span>
                              <span className="receb-chip">#{env.id}</span>{" "}
                              <strong>{env.origem}</strong>
                              <small style={{ display: "block", color: "#84909e" }}>
                                {env.tipo === "abastecimento" ? "Abastecimento" : "Transferência"}
                              </small>
                            </span>
                          ) : (
                            <Badge tone="red">Sem vínculo</Badge>
                          );
                        })()}
                      </td>
                      <td>
                        {(() => {
                          const divs = divergenciasDaCaixa(box, unidade);
                          return (
                            <span
                              title={
                                divs.length > 0
                                  ? divs.join(" · ")
                                  : unidade
                                    ? "Bate com o envio — brinco dentro da faixa esperada."
                                    : "Bate com o envio — faixa e quantidade dentro do combinado."
                              }
                            >
                              <Badge tone={divs.length > 0 ? "red" : "green"}>
                                {divs.length > 0 ? "Divergente" : "Conforme"}
                              </Badge>
                            </span>
                          );
                        })()}
                      </td>
                      <td>
                        <button
                          className="icon-btn"
                          onClick={() =>
                            setBoxes((current) => current.filter((item) => item.id !== box.id))
                          }
                        >
                          <Icon name="trash" size={16} />
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="confirm-bar">
            <span>
              <Icon name="alert" />{" "}
              {unidadesNaConferencia > 0
                ? "Ao confirmar, os brincos das leituras acumuladas (caixas por faixa e brincos a unidade) serão creditados no seu estoque e os envios correspondentes serão concluídos — brincos sem vínculo ficam de fora do crédito."
                : "Ao confirmar, os brincos das caixas lidas serão creditados no seu estoque e os envios correspondentes serão concluídos."}
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className="btn danger"
                disabled={fabricaEmConferencia.length === 0}
                title={
                  fabricaEmConferencia.length > 0
                    ? "Recusar o envio da fábrica em conferência — motivo obrigatório; os brincos voltam ao estoque da fábrica (CR-041/D-6a)"
                    : "Disponível quando houver envio da fábrica em conferência"
                }
                onClick={() => {
                  setErroRecusa("");
                  setMotivoRecusa("");
                  setRecusaAberta(true);
                }}
              >
                <Icon name="alert" /> Recusar envio
              </button>
              <button
                className="btn primary"
                disabled={!boxes.length}
                onClick={() => {
                  const concluidos = [
                    ...new Set(boxes.map((b) => b.envioId).filter((id): id is number => id !== null)),
                  ];
                  // CR-041: lançamentos da FÁBRICA concluídos — fechar+abrir (a reserva na
                  // fábrica fecha e a custódia abre Disponível aqui); os envios comuns do
                  // seed seguem o comportamento de antes.
                  const fabricaConcluidos = concluidos.filter((id) =>
                    envios.find((e) => e.id === id)?.daFabrica,
                  );
                  onSuccess(
                    concluidos.length > 0
                      ? `Brincos recebidos — estoque creditado e ${concluidos.length} ${
                          concluidos.length === 1 ? "envio concluído" : "envios concluídos"
                        }.`
                      : "Brincos recebidos — estoque creditado.",
                    qtyCreditada,
                    { fabricaIds: fabricaConcluidos },
                  );
                  receberFabrica(fabricaConcluidos, role);
                  setEnvios((current) => current.filter((e) => !concluidos.includes(e.id)));
                  setBoxes([]);
                }}
              >
                <Icon name="check" /> Confirmar recebimento
              </button>
            </div>
          </div>
        </section>
        {recusaAberta && (
          <ModalShell
            title="Recusar envio"
            subtitle="O pedido volta RECUSADO para a fila da fábrica e os brincos retornam ao estoque da fábrica (CR-041/D-6a — ERR-064: motivo obrigatório)."
            onClose={() => {
              setRecusaAberta(false);
              setMotivoRecusa("");
              setErroRecusa("");
            }}
          >
            <div className="modal-body form-grid">
              <div className="allocation-note">
                <Icon name="box" />
                <div>
                  <span>ENVIO DA FÁBRICA EM CONFERÊNCIA</span>
                  <strong>
                    {fabricaEmConferencia.length === 1
                      ? `#${fabricaEmConferencia[0].id} — ${fabricaEmConferencia[0].origem}`
                      : `${fabricaEmConferencia.length} lançamentos da fábrica`}
                  </strong>
                  <small>
                    {fabricaEmConferencia
                      .map(
                        (e) =>
                          `${formatarCodigoRecebimento(e.inicio)} a ${formatarCodigoRecebimento(e.fim)} · ${e.quantidade} brincos`,
                      )
                      .join(" · ")}
                  </small>
                </div>
              </div>
              <label className="scan-input compact">
                <span>MOTIVO DA RECUSA *</span>
                <textarea
                  autoFocus
                  value={motivoRecusa}
                  maxLength={300}
                  placeholder="Descreva o motivo da recusa — registrado na trilha do pedido (ERR-064)"
                  onChange={(e) => setMotivoRecusa(e.target.value)}
                />
              </label>
              {erroRecusa && (
                <p className="dual-reader-error">
                  <Icon name="alert" size={14} /> {erroRecusa}
                </p>
              )}
            </div>
            <div className="modal-actions">
              <button
                className="btn secondary"
                onClick={() => {
                  setRecusaAberta(false);
                  setMotivoRecusa("");
                  setErroRecusa("");
                }}
              >
                Cancelar
              </button>
              <button
                className="btn danger"
                disabled={!motivoRecusa.trim()}
                title={!motivoRecusa.trim() ? "ERR-064 — informe o motivo da recusa" : undefined}
                onClick={confirmarRecusa}
              >
                Confirmar recusa
              </button>
            </div>
          </ModalShell>
        )}
    </div>
  );
}

// Índice de envios a caminho — COMPARTILHADO pela tab "Recebimentos" das telas de Pedidos
// (loja/prefeitura/cooperativa e SEAPI; 07/12/2026 — saiu da aba Pendências dos Lançamentos:
// o índice pertence à camada de demanda). NÃO decidível: a ação única é "Ir para o leitor" —
// a confirmação acontece pela leitura dos códigos na tela de Recebimento.
// Tab "Recebimentos" — componente compartilhado das telas de Pedidos (§5 solicitante PJ ×
// §13 SEAPI). CR-041 fase A (D-4): a FONTE mudou — a aba lê o LANÇAMENTO EM TRÂNSITO DA
// FÁBRICA (da marca de reserva dos brincos produzidos, filtrado para o titular logado via
// enviosFabricaDoTitular) em vez da fatia própria de envios a caminho — a cara fica, a
// fonte muda. Com `recusar`, a linha ganha a ação NOVA "Recusar envio" (D-6a — o
// destinatário recusa na chegada ou a SEAPI recusa em trânsito, motivo obrigatório ERR-064;
// só trânsito recusa — ERR-065; quem recusa segue o papel do logado — ERR-066).
function SecaoRecebimentosLeitura({
  role,
  envios,
  boxes,
  recusar,
  mostrarDestino = true,
}: {
  role: Role;
  envios: EnvioTransito[];
  boxes: CaixaConferencia[];
  recusar?: (envioId: number, motivo: string) => { ok: boolean; erro?: string };
  /** Visão do solicitante (loja): o destino é sempre o próprio ator — a coluna só existe
      na visão da SEAPI, que acompanha envios para vários destinatários. */
  mostrarDestino?: boolean;
}) {
  const [recusando, setRecusando] = useState<EnvioTransito | null>(null);
  const [motivoRecusa, setMotivoRecusa] = useState("");
  const [erroRecusa, setErroRecusa] = useState("");
  function confirmarRecusa() {
    if (!recusando || !motivoRecusa.trim()) return; // ERR-064 — motivo obrigatório
    const r = recusar?.(recusando.id, motivoRecusa.trim());
    if (r && !r.ok) {
      setErroRecusa(r.erro ?? "Não foi possível recusar o envio.");
      return;
    }
    setRecusando(null);
    setMotivoRecusa("");
    setErroRecusa("");
  }
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Lançamentos em trânsito da fábrica</h2>
          <p>
            Envios da fábrica a caminho da sua custódia (CR-041/D-4) — os brincos seguem
            RESERVADOS na custódia da fábrica até a leitura dos códigos confirmar a chegada e
            abrir a custódia no destino.
          </p>
        </div>
        <Badge tone="purple">{envios.length} em trânsito</Badge>
      </div>
      {envios.length === 0 ? (
        <div className="empty" style={{ padding: "10px 20px 22px" }}>
          <div>
            <Icon name="check" size={27} />
          </div>
          <strong>Nenhum lançamento em trânsito da fábrica</strong>
          <span>
            Quando a fábrica declarar um envio para você, ele aparece aqui — os brincos ficam
            reservados na custódia da fábrica e a leitura dos códigos confirma a chegada
            (CR-041/D-4).
          </span>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Lançamento</th>
                <th>Origem (fábrica)</th>
                {mostrarDestino && <th>Destino</th>}
                <th>Enviado em</th>
                <th>Quantidade</th>
                <th>Faixa esperada</th>
                <th>Situação</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {envios.map((env) => {
                const recebidos = boxes
                  .filter((b) => b.envioId === env.id)
                  .reduce((n, b) => n + b.quantity, 0);
                const emConferencia = recebidos > 0;
                return (
                  <tr key={env.id}>
                    <td>
                      <span className="receb-chip">#{env.id}</span>{" "}
                      <Badge tone="yellow">Abastecimento — fábrica</Badge>
                      {env.pedidoId != null && (
                        <small style={{ display: "block", color: "#84909e" }}>
                          pedido # {env.pedidoId}
                        </small>
                      )}
                    </td>
                    <td>
                      <strong>{env.origem}</strong>
                    </td>
                    {mostrarDestino && <td>{env.destino ?? "—"}</td>}
                    <td>{env.dataEnvio}</td>
                    <td>
                      <strong>{env.quantidade.toLocaleString("pt-BR")}</strong> brincos
                    </td>
                    <td className="tag-number">
                      {formatarCodigoRecebimento(env.inicio)}
                      <small style={{ color: "#84909e" }}> até </small>
                      {formatarCodigoRecebimento(env.fim)}
                    </td>
                    <td>
                      {emConferencia ? (
                        <Badge tone="blue">
                          Em conferência — {recebidos}/{env.quantidade} brincos (
                          {Math.min(100, Math.round((recebidos / env.quantidade) * 100))}%)
                        </Badge>
                      ) : (
                        <Badge tone="purple">Reservado — aguarda leitura</Badge>
                      )}
                    </td>
                    <td>
                      <div className="action-cell">
                        <Link className="text-btn" to={`/${role}/recebimento`}>
                          Ir para o leitor
                        </Link>
                        {recusar && (
                          <button
                            className="text-btn danger-link"
                            title="Recusar o envio em trânsito — motivo obrigatório; os brincos voltam ao estoque da fábrica (CR-041/D-6a)"
                            onClick={() => {
                              setErroRecusa("");
                              setMotivoRecusa("");
                              setRecusando(env);
                            }}
                          >
                            Recusar envio
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="panel-foot">
        <span>
          A confirmação acontece pela leitura dos códigos na tela de Recebimento — esta aba
          aponta e recusa (D-6a), mas não conclui.
        </span>
      </div>
      {recusando && (
        <ModalShell
          title="Recusar envio"
          subtitle={
            role === "seapi"
              ? "A SEAPI recusa o envio em trânsito — o pedido volta RECUSADO para a fila da fábrica e os brincos retornam ao estoque da fábrica (CR-041/D-6a)."
              : "O destinatário recusa o envio — o pedido volta RECUSADO para a fila da fábrica e os brincos retornam ao estoque da fábrica (CR-041/D-6a)."
          }
          onClose={() => {
            setRecusando(null);
            setMotivoRecusa("");
            setErroRecusa("");
          }}
        >
          <div className="modal-body form-grid">
            <div className="allocation-note wide">
              <Icon name="box" />
              <div>
                <span>LANÇAMENTO EM TRÂNSITO</span>
                <strong>
                  #{recusando.id} — {recusando.origem} → {recusando.destino ?? "—"}
                </strong>
                <small>
                  {formatarCodigoRecebimento(recusando.inicio)} a{" "}
                  {formatarCodigoRecebimento(recusando.fim)} · {recusando.quantidade} brincos
                </small>
              </div>
            </div>
            <label className="scan-input compact wide">
              <span>MOTIVO DA RECUSA *</span>
              <textarea
                autoFocus
                value={motivoRecusa}
                maxLength={300}
                placeholder="Descreva o motivo da recusa — registrado na trilha do pedido (ERR-064)"
                onChange={(e) => setMotivoRecusa(e.target.value)}
              />
            </label>
            {erroRecusa && (
              <p className="dual-reader-error">
                <Icon name="alert" size={14} /> {erroRecusa}
              </p>
            )}
          </div>
          <div className="modal-actions">
            <button
              className="btn secondary"
              onClick={() => {
                setRecusando(null);
                setMotivoRecusa("");
                setErroRecusa("");
              }}
            >
              Cancelar
            </button>
            <button
              className="btn danger"
              disabled={!motivoRecusa.trim()}
              title={!motivoRecusa.trim() ? "ERR-064 — informe o motivo da recusa" : undefined}
              onClick={confirmarRecusa}
            >
              Confirmar recusa
            </button>
          </div>
        </ModalShell>
      )}
    </section>
  );
}

function HistoryPage({
  role,
  moves,
  onModal,
  pendencias,
  setPendencias,
  notify,
  regras,
}: {
  role: Role;
  moves: typeof initialMoves;
  onModal: (m: Modal) => void;
  pendencias: Pendencia[];
  setPendencias: React.Dispatch<React.SetStateAction<Pendencia[]>>;
  notify: (m: string) => void;
  regras: Record<string, PerfilRegras>;
}) {
  const [buscaMov, setBuscaMov] = useState("");
  // Filtros dedicados de ORIGEM × DESTINO — UI state (nunca persiste: o snapshot proíbe
  // busca/filtro); independentes entre si e combináveis com tipo/período/busca geral
  const [filtroOrigemMov, setFiltroOrigemMov] = useState("");
  const [filtroDestinoMov, setFiltroDestinoMov] = useState("");
  const [tipoMov, setTipoMov] = useState("Todos os tipos");
  const [periodoDe, setPeriodoDe] = useState("");
  const [periodoAte, setPeriodoAte] = useState("");
  const [pickerAberto, setPickerAberto] = useState<"de" | "ate" | null>(null);
  const [anoPicker, setAnoPicker] = useState(2025);
  const anoPickerRef = useRef(2025);
  const [pickerPos, setPickerPos] = useState({ top: 0, left: 0 });
  const periodoRef = useRef<HTMLDivElement | null>(null);
  // Dropdown "Novo lançamento" (refinamento 03/12): gatilho com Envio × Recebimento —
  // mesmo padrão do month-picker (portal + clique externo), fechando também por Esc.
  const [novoLancAberto, setNovoLancAberto] = useState(false);
  const novoLancRef = useRef<HTMLDivElement | null>(null);
  const [novoLancPos, setNovoLancPos] = useState({ top: 0, left: 0 });
  const deRef = useRef<HTMLDivElement | null>(null);
  const ateRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const fechar = (e: MouseEvent) => {
      const alvo = e.target as HTMLElement;
      if (
        periodoRef.current &&
        !periodoRef.current.contains(alvo) &&
        !alvo.closest(".month-picker")
      ) {
        setPickerAberto(null);
      }
    };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, []);
  useEffect(() => {
    if (!novoLancAberto) return;
    const fecharFora = (e: MouseEvent) => {
      const alvo = e.target as HTMLElement;
      if (
        novoLancRef.current &&
        !novoLancRef.current.contains(alvo) &&
        !alvo.closest(".novo-lancamento-menu")
      ) {
        setNovoLancAberto(false);
      }
    };
    const fecharEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNovoLancAberto(false);
    };
    document.addEventListener("mousedown", fecharFora);
    document.addEventListener("keydown", fecharEsc);
    return () => {
      document.removeEventListener("mousedown", fecharFora);
      document.removeEventListener("keydown", fecharEsc);
    };
  }, [novoLancAberto]);
  function abrirPicker(qual: "de" | "ate") {
    const ref = qual === "de" ? deRef : ateRef;
    const rect = ref.current?.getBoundingClientRect();
    if (rect) setPickerPos({ top: rect.bottom + 6, left: rect.left });
    setPickerAberto((atual) => (atual === qual ? null : qual));
  }
  function abrirNovoLanc() {
    const rect = novoLancRef.current?.getBoundingClientRect();
    if (rect) setNovoLancPos({ top: rect.bottom + 6, left: rect.right - 220 });
    setNovoLancAberto((atual) => !atual);
  }
  const mesesCurto = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const tiposDistintos = [...new Set(moves.map((m) => m.type))];
  const mesAnoDe = (data: string) => {
    const [dd, mm, aa] = data.split("/").map(Number);
    return `${aa}-${String(mm).padStart(2, "0")}`;
  };
  const validaMesAno = (texto: string) => {
    const m = texto.match(/^(\d{2})\/(\d{4})$/);
    return m ? `${m[2]}-${m[1]}` : null;
  };
  const deValido = validaMesAno(periodoDe);
  const ateValido = validaMesAno(periodoAte);
  const titular = titularPorRole[role];
  // Abas da tela de Lançamentos — Movimentos × Pendências para todos; a SEAPI ganha a
  // terceira aba "Anomalias" (guarda de volume — exclusiva do papel, decisões de lançamento
  // ficam na Pendências)
  const [abaMov, setAbaMov] = useState<"movimentos" | "pendencias" | "anomalias">("movimentos");
  // Aba Pedidos (FÁBRICA) — a fila da FactoryPage lê as fatias pelo contexto do outlet
  // (mesmo props do antigo case "pedidos"), sem multiplicar props na HistoryPage
  const context = useOutletContext<PrototypeContext>();
  // Pendências POR PAPEL: a SEAPI decide LANÇAMENTOS (fila movimentacao — conteúdo que era
  // da tela Aprovações); os demais papéis decidem as pendências de aceite/aprovação próprias
  // (RN-023/030)
  const lancamentosPendentesSeapi = context.pedidosSda.filter(
    (p) => p.fila === "movimentacao" && p.situacao === "SOLICITADO",
  );
  const [configAnomalia, setConfigAnomalia] = useState(false);
  const [multTexto, setMultTexto] = useState(String(context.guardaVolume.multiplicador));
  const [multErro, setMultErro] = useState("");
  const [periodoAnomalia, setPeriodoAnomalia] = useState("");
  // Recusa de lançamento (aba Pendências da SEAPI) — motivo obrigatório, padrão da casa
  const [recusaLanc, setRecusaLanc] = useState<PedidoSda | null>(null);
  const [motivoLanc, setMotivoLanc] = useState("");
  function aprovarLancamentoSeapi(p: PedidoSda) {
    context.setPedidosSda((prev) =>
      prev.map((x) =>
        x.id === p.id
          ? { ...x, situacao: "CONCLUIDO", mov: `#LAN-2025-${1850 + x.id}` }
          : x,
      ),
    );
    notify("Transferência aprovada e executada — custódia movida para o destinatário.");
  }
  function confirmarRecusaLancamento() {
    if (!recusaLanc || !motivoLanc.trim()) return;
    context.setPedidosSda((prev) =>
      prev.map((x) =>
        x.id === recusaLanc.id
          ? { ...x, situacao: "RECUSADO", motivo: motivoLanc.trim() }
          : x,
      ),
    );
    notify("Lançamento recusado com motivo registrado na trilha de auditoria.");
    setRecusaLanc(null);
    setMotivoLanc("");
  }
  // Fila de anomalias (VIEW da guarda): SOMENTE os pedidos marcados como anômalos — a aba
  // é exclusivamente sobre anomalias, sem filtro de status; período (MM/yyyy) é recorte
  // temporal válido
  const pedidosAnomalos = context.pedidosSda.filter((p) => {
    if (p.fila !== "pedido") return false;
    const temAnomalia = context.anomaliasVolume.some(
      (a) => a.ator === p.ator && a.qty === p.qtd,
    );
    if (!temAnomalia) return false;
    const per = periodoAnomalia.trim();
    if (per && !p.data.includes(per)) return false;
    return true;
  });
  function situacaoBadgeAnomalia(p: PedidoSda) {
    if (p.situacao === "SOLICITADO") {
      return p.origem === "SEAPI" ? (
        <Badge tone="blue">Aguardando envio</Badge>
      ) : (
        <Badge tone="yellow">Solicitado</Badge>
      );
    }
    if (p.situacao === "ENVIADO") return <Badge tone="blue">Enviado</Badge>;
    if (p.situacao === "CONCLUIDO") return <Badge tone="green">Concluído</Badge>;
    return <Badge tone="red">Recusado</Badge>;
  }
  // RN-023/RN-030 — Central de Pendências por papel: o DECISOR vem da célula da matriz
  const atorLogado = atorPorRole[role];
  const souDecisor = (p: Pendencia) =>
    p.situacao === "ABERTA" &&
    ((p.aprovador === "DESTINO" && p.destinatario === atorLogado) ||
      (p.aprovador === "SEAPI" && role === "seapi"));
  const minhasPendencias = pendencias.filter(
    (p) =>
      p.solicitante === atorLogado ||
      p.destinatario === atorLogado ||
      (p.aprovador === "SEAPI" && role === "seapi"),
  );
  // Contagem da aba Pendências POR PAPEL
  const abaPendenciasCount =
    role === "seapi" ? lancamentosPendentesSeapi.length : minhasPendencias.length;
  const [recusaPend, setRecusaPend] = useState<Pendencia | null>(null);
  const [motivoRecusa, setMotivoRecusa] = useState("");
  function decidirPendencia(id: number, aprovar: boolean, motivo?: string) {
    setPendencias((current) =>
      current.map((p) =>
        p.id === id
          ? {
              ...p,
              situacao: (aprovar ? "APROVADA" : "RECUSADA") as Pendencia["situacao"],
              motivo: aprovar ? p.motivo : motivo ?? p.motivo,
            }
          : p,
      ),
    );
  }
  function cancelarPendencia(id: number) {
    setPendencias((current) =>
      current.map((p) =>
        p.id === id ? { ...p, situacao: "CANCELADA" as Pendencia["situacao"] } : p,
      ),
    );
    notify("Pendência cancelada — os brincos seguem com você.");
  }
  function situacaoPendenciaBadge(p: Pendencia) {
    if (p.situacao === "ABERTA") return <Badge tone="yellow">Aguardando decisão</Badge>;
    if (p.situacao === "APROVADA") return <Badge tone="green">Aprovada</Badge>;
    if (p.situacao === "RECUSADA") return <Badge tone="red">Recusada</Badge>;
    if (p.situacao === "TACITA") return <Badge tone="purple">Aceite automaticamente</Badge>;
    return <Badge tone="neutral">Cancelada</Badge>;
  }
  const rows = moves.filter((m) => {
    if (role !== "seapi" && m.from !== titular && m.to !== titular) return false;
    if (tipoMov !== "Todos os tipos" && m.type !== tipoMov) return false;
    if (deValido && mesAnoDe(m.date) < deValido) return false;
    if (ateValido && mesAnoDe(m.date) > ateValido) return false;
    // Filtros dedicados: Origem casa `from`, Destino casa `to` — independentes entre si e
    // combináveis com tipo/período; trim vazio = sem filtro
    const origemFiltro = filtroOrigemMov.trim().toLowerCase();
    const destinoFiltro = filtroDestinoMov.trim().toLowerCase();
    if (origemFiltro && !m.from.toLowerCase().includes(origemFiltro)) return false;
    if (destinoFiltro && !m.to.toLowerCase().includes(destinoFiltro)) return false;
    // Busca geral reduzida — casa só lançamento (tipo) e numeração; origem/destino têm
    // campos próprios acima
    const q = buscaMov.trim().toLowerCase();
    if (q && !`${m.type} ${m.items ?? ""}`.toLowerCase().includes(q)) return false;
    return true;
  });
  // Derivação por papel (RN-033) via dominio.ts — "Envio" só com podeEnviar; "Recebimento"
  // só para os papéis com a página válida (saiu da sidebar — refinamento 03/12). Uma única
  // opção = navegação direta no clique (sem dropdown de um item só).
  const podeEnviar = podeEnviarPapel(role, regras);
  const podeReceberNestePapel = temRecebimentoPapel(role);
  const opcoesNovoLancamento = [
    ...(podeEnviar ? [{ to: `/${role}/enviar`, label: "Envio", icone: "transfer" }] : []),
    ...(podeReceberNestePapel
      ? [{ to: `/${role}/recebimento`, label: "Recebimento", icone: "scan" }]
      : []),
  ];
  // Direção do lançamento na perspectiva de quem vê a lista (refinamento 03/12) — badge curto:
  // · Titular logado (papéis com titular único): sai da custódia do logado = "Envio" (azul);
  //   entra = "Recebimento" (verde). Casamento tolerante pelo mesmoTitular (formas curtas).
  // · Visão SEAPI (gestão — enxerga TODOS os lançamentos, sem titular único): a direção só é
  //   única quando a linha toca o estoque central SDA/SEAPI — saiu do estoque central = "Envio",
  //   entrou = "Recebimento"; linha entre dois titulares da rede não tem direção única —
  //   badge neutro "Entre titulares" (simples e honesto).
  const direcaoLancamento = (m: (typeof initialMoves)[number]): { label: string; tone: string } => {
    if (role === "seapi") {
      const tocaEstoqueCentral = (parte: string) =>
        parte === "Estoque central SDA" || mesmoTitular(parte, titular);
      if (tocaEstoqueCentral(m.from)) return { label: "Envio", tone: "blue" };
      if (tocaEstoqueCentral(m.to)) return { label: "Recebimento", tone: "green" };
      return { label: "Entre titulares", tone: "neutral" };
    }
    if (mesmoTitular(m.from, titular)) return { label: "Envio", tone: "blue" };
    if (mesmoTitular(m.to, titular)) return { label: "Recebimento", tone: "green" };
    return { label: "—", tone: "neutral" };
  };
  return (
    <div className="page-container">
      <section className="header">
        <h3>Lançamentos de Custódia de Brinco</h3>
        {opcoesNovoLancamento.length > 0 && (
          <div className="header-actions">
            {opcoesNovoLancamento.length === 1 ? (
              <Link to={opcoesNovoLancamento[0].to} className="btn primary">
                <Icon name="plus" /> Novo lançamento
              </Link>
            ) : (
              <div className="novo-lancamento-wrap" ref={novoLancRef}>
                <button
                  type="button"
                  className="btn primary"
                  aria-haspopup="menu"
                  aria-expanded={novoLancAberto}
                  onClick={abrirNovoLanc}
                >
                  <Icon name="plus" /> Novo lançamento
                  <span className="nlc-caret">
                    <Icon name="chevron" size={14} />
                  </span>
                </button>
                {novoLancAberto &&
                  createPortal(
                    <div
                      className="novo-lancamento-menu"
                      style={{ top: novoLancPos.top, left: novoLancPos.left }}
                      role="menu"
                    >
                      {opcoesNovoLancamento.map((op) => (
                        <Link
                          key={op.to}
                          to={op.to}
                          className="novo-lancamento-item"
                          role="menuitem"
                          onClick={() => setNovoLancAberto(false)}
                        >
                          <Icon name={op.icone} size={16} />
                          <span>{op.label}</span>
                        </Link>
                      ))}
                    </div>,
                    document.body,
                  )}
              </div>
            )}
          </div>
        )}
      </section>
      <div className="dash-tabs" style={{ marginBottom: 14 }}>
        <button
          className={`dash-tab ${abaMov === "movimentos" ? "active" : ""}`}
          onClick={() => setAbaMov("movimentos")}
        >
          Lançamentos
        </button>
        <button
          className={`dash-tab ${abaMov === "pendencias" ? "active" : ""}`}
          onClick={() => setAbaMov("pendencias")}
        >
          Pendências{abaPendenciasCount > 0 ? ` (${abaPendenciasCount})` : ""}
        </button>
        {role === "seapi" && (
          <button
            className={`dash-tab ${abaMov === "anomalias" ? "active" : ""}`}
            onClick={() => setAbaMov("anomalias")}
          >
            Anomalias{(context.anomaliasVolume.length + context.anomaliasNumeracao.length) > 0 ? ` (${context.anomaliasVolume.length + context.anomaliasNumeracao.length})` : ""}
          </button>
        )}
      </div>
      {abaMov === "pendencias" && (
        <>
        {role === "seapi" ? (
          <section className="panel dash-mt" style={{ borderColor: "#eba539" }}>
            <div className="panel-head">
              <div>
                <h2>Lançamentos pendentes de decisão</h2>
                <p>Transferências e lançamentos sob aprovação da SEAPI — aprovar executa a custódia; recusar registra o motivo.</p>
              </div>
              <Badge tone="yellow">{lancamentosPendentesSeapi.length} pendências</Badge>
            </div>
            {lancamentosPendentesSeapi.length === 0 && (
              <p className="aging-note" style={{ padding: "0 20px 14px" }}>
                Nenhum lançamento aguardando decisão da SEAPI.
              </p>
            )}
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Lançamento</th>
                    <th>Contraparte</th>
                    <th>Qtd</th>
                    <th>Data</th>
                    <th>Situação</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {lancamentosPendentesSeapi.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <strong>{p.tipo}</strong>
                      </td>
                      <td>
                        {p.atendente ? `Para: ${p.ator}` : `Para: ${p.ator}`}
                      </td>
                      <td>{p.qtd}</td>
                      <td>{p.data}</td>
                      <td>
                        <Badge tone="yellow">Você decide</Badge>
                      </td>
                      <td>
                        <div className="action-cell">
                          <button
                            className="text-btn"
                            onClick={() => aprovarLancamentoSeapi(p)}
                          >
                            Aprovar
                          </button>
                          <button className="text-btn danger-link" onClick={() => setRecusaLanc(p)}>
                            Recusar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="panel-foot">
              <span>
                Aprovar executa o lançamento e move a custódia para o destinatário; recusar
                exige motivo e fica registrado na trilha de auditoria.
              </span>
            </div>
          </section>
        ) : (
        <section className="panel dash-mt" style={{ borderColor: "#eba539" }}>
          <div className="panel-head">
            <div>
              <h2>Lançamentos pendentes de decisão</h2>
            </div>
            <Badge tone="yellow">{minhasPendencias.length} pendências</Badge>
          </div>
            {minhasPendencias.length === 0 && (
              <p className="aging-note" style={{ padding: "0 20px 14px" }}>
                Nenhuma pendência para o seu papel — declarações aguardando sua decisão (aceite,
                aprovação) aparecem aqui (RN-023/030).
              </p>
            )}
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Lançamento</th>
                  <th>Contraparte</th>
                  <th>Qtd</th>
                  <th>Data</th>
                  <th>Seu papel</th>
                  <th>Situação</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {minhasPendencias.map((p) => {
                  const decisor = souDecisor(p);
                  const souSolicitante = p.solicitante === atorLogado;
                  const contraparte = souSolicitante
                    ? `Para: ${p.destinatario}`
                    : `De: ${p.solicitante}`;
                  return (
                    <tr key={p.id}>
                      <td>
                        <strong>{p.movimento}</strong>
                      </td>
                      <td>{contraparte}</td>
                      <td>{p.qtd}</td>
                      <td>{p.data}</td>
                      <td>
                        <Badge tone={decisor ? "blue" : "neutral"}>
                          {decisor ? "Você decide" : souSolicitante ? "Você solicitou" : "Interessado"}
                        </Badge>
                      </td>
                      <td>{situacaoPendenciaBadge(p)}</td>
                      <td>
                        <div className="action-cell">
                          {decisor && p.situacao === "ABERTA" && (
                            <>
                              <button
                                className="text-btn"
                                onClick={() => {
                                  decidirPendencia(p.id, true);
                                  notify(
                                    p.aprovador === "DESTINO"
                                      ? "Aceite registrado — a custódia passou para o seu estoque."
                                      : "Lançamento aprovado — executado com a custódia movida.",
                                  );
                                }}
                              >
                                {p.aprovador === "DESTINO" ? "Aceitar" : "Aprovar"}
                              </button>
                              <button className="text-btn danger-link" onClick={() => setRecusaPend(p)}>
                                Recusar
                              </button>
                            </>
                          )}
                          {souSolicitante && p.situacao === "ABERTA" && (
                            <button className="text-btn danger-link" onClick={() => cancelarPendencia(p.id)}>
                              Cancelar
                            </button>
                          )}
                          {p.situacao !== "ABERTA" && <span className="aging-note">—</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="panel-foot">
            <span>
              Central de pendências por papel (RN-023/030) — o decisor vem da célula da matriz
              (aprovador SEAPI ou DESTINO); aceite tácito consolida pelo uso quando configurado.
            </span>
          </div>
        </section>
        )}
        {recusaLanc && (
          <ModalShell
            title={`Recusar lançamento de ${recusaLanc.ator}`}
            subtitle="O motivo é obrigatório e fica registrado na trilha de auditoria."
            onClose={() => setRecusaLanc(null)}
          >
            <div className="modal-body">
              <label className="scan-input">
                <span>MOTIVO DA RECUSA</span>
                <div className="textarea-box">
                  <textarea
                    value={motivoLanc}
                    onChange={(e) => setMotivoLanc(e.target.value)}
                    placeholder="Ex.: estoque central sem posição para o tipo solicitado"
                  />
                </div>
              </label>
            </div>
            <div className="modal-actions">
              <button className="btn secondary" onClick={() => setRecusaLanc(null)}>
                Cancelar
              </button>
              <button className="btn primary" disabled={!motivoLanc.trim()} onClick={confirmarRecusaLancamento}>
                Confirmar recusa
              </button>
            </div>
          </ModalShell>
        )}
        </>
      )}
      {role === "seapi" && abaMov === "anomalias" && (
        <>
        <section className="panel dash-mt">
          <div className="panel-head">
            <div>
              <h2>Guarda de volume</h2>
              <p>Configuração da guarda e fila de pedidos marcados como anômalos na declaração.</p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Badge
                tone={
                  context.guardaVolume.modo === "BLOQUEAR"
                    ? "red"
                    : context.guardaVolume.modo === "DESABILITAR"
                      ? "neutral"
                      : "blue"
                }
              >
                {context.guardaVolume.modo === "DESABILITAR"
                  ? "Anomalias: Desabilitada"
                  : `Anomalias: ${context.guardaVolume.modo === "BLOQUEAR" ? "Bloquear" : "Avisar"} · ×${context.guardaVolume.multiplicador}`}
              </Badge>
              <button className="btn secondary" onClick={() => setConfigAnomalia(true)}>
                <Icon name="alert" size={15} /> Parâmetros de anomalia
              </button>
            </div>
          </div>
          <form className="filters-card" onSubmit={(e) => e.preventDefault()}>
            <div className="filters-body">
              <div className="filter-row">
                <div className="filter-field">
                  <span className="period-label">Período</span>
                  <input
                    type="text"
                    maxLength={7}
                    placeholder="MM/yyyy"
                    aria-label="Filtrar anomalias por mês (MM/yyyy)"
                    value={periodoAnomalia}
                    onChange={(e) => setPeriodoAnomalia(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </form>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ator que está pedindo</th>
                  <th>Município</th>
                  <th>Quantidade</th>
                  <th>Anomalia</th>
                  <th>Situação do pedido</th>
                </tr>
              </thead>
              <tbody>
                {pedidosAnomalos.length === 0 && (
                  <tr>
                    <td colSpan={5}>
                      <div className="empty">
                        <div>
                          <Icon name="check" size={27} />
                        </div>
                        <strong>Nenhuma anomalia de volume no período</strong>
                        <span>
                          Pedidos que excederam a guarda de volume aparecem aqui com o badge
                          roxo{context.guardaVolume.modo === "DESABILITAR"
                            ? " — a guarda está desabilitada: nenhuma avaliação é feita enquanto ativa."
                            : "."}
                        </span>
                      </div>
                    </td>
                  </tr>
                )}
                {pedidosAnomalos.map((p) => {
                  const anom = context.anomaliasVolume.find(
                    (a) => a.ator === p.ator && a.qty === p.qtd,
                  );
                  return (
                    <tr key={p.id}>
                      <td className="ator-cell">
                        <strong>{p.ator}</strong>
                        <small>{p.tipo}</small>
                      </td>
                      <td>{p.municipio}</td>
                      <td>
                        <strong>{p.qtd.toLocaleString("pt-BR")}</strong>
                      </td>
                      <td>
                        {anom && (
                          <Badge tone="purple">
                            Volume anômalo ×{anom.vezes.toLocaleString("pt-BR")} a média
                          </Badge>
                        )}
                      </td>
                      <td>{situacaoBadgeAnomalia(p)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="panel-foot">
            <span>
              A guarda de volume avalia a declaração contra a média móvel de 90 dias do ator
              × multiplicador — o modo Bloquear recusa na hora e o modo Avisar marca a fila
              (modos configurados em Parâmetros de anomalia).
            </span>
          </div>
        </section>

        {/* CR-042 — colisões de numeração (S-A): anomalias de sobreposição, registro
            PRÓPRIO — não mexe no modelo das anomalias de volume (RN-031) exibidas acima. */}
        <section className="panel dash-mt">
          <div className="panel-head">
            <div>
              <h2>Colisões de numeração</h2>
              <p>
                Intervalos de faixa bloqueados por sobreposição (geração interna, automação do
                pool ou retorno do PNIB) — resolução manual com a Secretaria/PNIB (CR-042).
              </p>
            </div>
            <Badge tone={context.anomaliasNumeracao.length > 0 ? "red" : "neutral"}>
              {context.anomaliasNumeracao.length}{" "}
              {context.anomaliasNumeracao.length === 1 ? "registro" : "registros"}
            </Badge>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Origem</th>
                  <th>Intervalo proposto</th>
                  <th>Motivo</th>
                </tr>
              </thead>
              <tbody>
                {context.anomaliasNumeracao.length === 0 && (
                  <tr>
                    <td colSpan={4}>
                      <div className="empty">
                        <div>
                          <Icon name="check" size={27} />
                        </div>
                        <strong>Nenhuma colisão de numeração</strong>
                        <span>
                          Gerações internas, automações e retornos do PNIB sem sobreposição não
                          geram anomalia.
                        </span>
                      </div>
                    </td>
                  </tr>
                )}
                {context.anomaliasNumeracao.map((a, idx) => (
                  <tr key={`${a.quando}-${a.inicio}-${idx}`}>
                    <td>{a.quando}</td>
                    <td>
                      <Badge tone={a.origem === "RETORNO_PNIB" ? "blue" : "purple"}>
                        {a.origem === "GERACAO_INTERNA"
                          ? "Geração interna"
                          : a.origem === "AUTOMACAO"
                            ? "Automação"
                            : "Retorno do PNIB"}
                      </Badge>
                    </td>
                    <td className="range-cell">
                      {a.inicio && a.fim ? (
                        <>
                          <strong>
                            <TagNumeroBrinco tipo={a.tipo} valor={a.inicio} />
                          </strong>
                          <span>
                            até <TagNumeroBrinco tipo={a.tipo} valor={a.fim} />
                          </span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <span className="aging-note" style={{ whiteSpace: "normal" }}>
                        {a.motivo}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="panel-foot">
            <span>
              A barreira de sobreposição valida TODA criação de faixa contra todas as faixas do
              mesmo tipo (Interna × PNIB × legado em circulação) — colisão nunca entra na régua;
              no retorno do PNIB a solicitação vai a ERRO com o motivo.
            </span>
          </div>
        </section>

        {configAnomalia && (
          <ModalShell
            title="Parâmetros da guarda de volume"
            subtitle="O que configura um pedido anômalo e como a fila o trata."
            onClose={() => setConfigAnomalia(false)}
          >
            <div className="modal-body">
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <span className="filter-label" style={{ display: "block", marginBottom: 8 }}>
                    MODO DA GUARDA
                  </span>
                  <div className="chip-set">
                    {(["BLOQUEAR", "AVISAR", "DESABILITAR"] as const).map((m) => (
                      <button
                        key={m}
                        className={`chip ${context.guardaVolume.modo === m ? "active" : ""}`}
                        onClick={() =>
                          context.setGuardaVolume((g) => ({ ...g, modo: m }))
                        }
                      >
                        {m === "BLOQUEAR"
                          ? "Bloquear pedido anômalo"
                          : m === "AVISAR"
                            ? "Apenas avisar a SEAPI"
                            : "Desabilitar a guarda"}
                      </button>
                    ))}
                  </div>
                  {context.guardaVolume.modo === "DESABILITAR" && (
                    <p className="modal-copy" style={{ padding: "8px 0 0" }}>
                      Guarda desabilitada — nenhuma avaliação de volume é feita na declaração: nada
                      é marcado nem recusado. Anomalias já registradas permanecem como histórico.
                    </p>
                  )}
                </div>
                <div>
                  <span className="filter-label" style={{ display: "block", marginBottom: 8 }}>
                    MULTIPLICADOR DO LIMITE (× A MÉDIA DO ATOR)
                  </span>
                  <input
                    className="filter-field"
                    type="number"
                    min={1}
                    max={999}
                    step={1}
                    value={multTexto}
                    disabled={context.guardaVolume.modo === "DESABILITAR"}
                    style={{ maxWidth: 180 }}
                    onChange={(e) => {
                      const texto = e.target.value;
                      setMultTexto(texto);
                      if (!/^\d+$/.test(texto)) {
                        setMultErro("Informe um número inteiro — sem casas decimais e sem sinais.");
                        return;
                      }
                      const n = Number(texto);
                      if (n < 1 || n > 999) {
                        setMultErro("O multiplicador deve estar entre 1 e 999.");
                        return;
                      }
                      setMultErro("");
                      context.setGuardaVolume((g) => ({ ...g, multiplicador: n }));
                    }}
                  />
                  {multErro && (
                    <span className="field-error" style={{ display: "block", marginTop: 6 }}>
                      {multErro}
                    </span>
                  )}
                  {context.guardaVolume.modo === "DESABILITAR" && (
                    <p className="modal-copy" style={{ padding: "8px 0 0" }}>
                      Sem efeito com a guarda desabilitada — o valor fica guardado e volta a valer
                      quando a guarda for reativada.
                    </p>
                  )}
                </div>
              </div>
              <p className="modal-copy">
                Baseline: média móvel de 90 dias dos pedidos do próprio ator. No modo{" "}
                <strong>Bloquear</strong>, a declaração é recusada na hora — o pedido não entra na
                fila. No modo <strong>Avisar</strong>, o pedido entra normalmente com badge de
                volume anômalo e a SEAPI decide aprovar ou recusar como qualquer outro. No modo{" "}
                <strong>Desabilitar</strong>, nenhuma avaliação de volume é feita.
              </p>
            </div>
            <div className="modal-actions">
              <button className="btn primary" onClick={() => setConfigAnomalia(false)}>
                Concluído
              </button>
            </div>
          </ModalShell>
        )}
        </>
      )}
      {abaMov === "movimentos" && (
      <>
      <form className="filters-card" onSubmit={(e) => e.preventDefault()}>
        <div className="filters-body">
          <div className="filter-row filter-row--full">
            <div className="search-field filter-field">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input
                placeholder="Buscar por lançamento ou numeração..."
                value={buscaMov}
                onChange={(e) => setBuscaMov(e.target.value)}
              />
            </div>
          </div>
          <div className="filter-row">
            <div className="filter-field period-field">
              <span className="period-label">Origem</span>
              <input
                type="text"
                placeholder="Ex.: Estoque central SDA..."
                aria-label="Filtrar por origem do lançamento"
                value={filtroOrigemMov}
                onChange={(e) => setFiltroOrigemMov(e.target.value)}
              />
            </div>
            <div className="filter-field period-field">
              <span className="period-label">Destino</span>
              <input
                type="text"
                placeholder="Ex.: Prefeitura Municipal de Bagé..."
                aria-label="Filtrar por destino do lançamento"
                value={filtroDestinoMov}
                onChange={(e) => setFiltroDestinoMov(e.target.value)}
              />
            </div>
          </div>
          <div className="filter-row">
            <select className="filter-field" value={tipoMov} onChange={(e) => setTipoMov(e.target.value)}>
              <option>Todos os tipos</option>
              {tiposDistintos.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <div
              className="filter-field period-field"
              ref={periodoRef}
              title="Filtrar lançamentos deste período (formato MM/yyyy)"
            >
              <span className="period-label">Período</span>
              <div className="period-input-wrap" ref={deRef}>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  placeholder="MM/yyyy"
                  aria-label="Período — mês inicial (MM/yyyy)"
                  value={periodoDe}
                  onChange={(e) => setPeriodoDe(e.target.value)}
                />
                <button
                  type="button"
                  className="period-calendar"
                  aria-label="Selecionar mês inicial"
                  onClick={() => abrirPicker("de")}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                </button>
                {pickerAberto === "de" &&
                  createPortal(
                    <div
                      className="month-picker"
                      style={{ top: pickerPos.top, left: pickerPos.left }}
                    >
                      <div className="mp-years">
                        {[2024, 2025, 2026].map((aa) => (
                          <button
                            key={aa}
                            type="button"
                            className={`mp-year ${anoPicker === aa ? "selected" : ""}`}
                            onClick={() => { setAnoPicker(aa); anoPickerRef.current = aa; }}
                          >
                            {aa}
                          </button>
                        ))}
                      </div>
                      <div className="mp-months">
                        {mesesCurto.map((mes, idx) => {
                          const valor = `${String(idx + 1).padStart(2, "0")}/${anoPickerRef.current}`;
                          return (
                            <button
                              key={mes}
                              type="button"
                              className={`mp-month ${periodoDe === valor ? "selected" : ""}`}
                              onClick={() => {
                                setPeriodoDe(valor);
                                setPickerAberto(null);
                              }}
                            >
                              {mes}
                            </button>
                          );
                        })}
                      </div>
                    </div>,
                    document.body,
                  )}
              </div>
              <span className="period-sep">até</span>
              <div className="period-input-wrap" ref={ateRef}>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  placeholder="MM/yyyy"
                  aria-label="Período — mês final (MM/yyyy)"
                  value={periodoAte}
                  onChange={(e) => setPeriodoAte(e.target.value)}
                />
                <button
                  type="button"
                  className="period-calendar"
                  aria-label="Selecionar mês final"
                  onClick={() => abrirPicker("ate")}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                </button>
                {pickerAberto === "ate" &&
                  createPortal(
                    <div
                      className="month-picker"
                      style={{ top: pickerPos.top, left: pickerPos.left }}
                    >
                      <div className="mp-years">
                        {[2024, 2025, 2026].map((aa) => (
                          <button
                            key={aa}
                            type="button"
                            className={`mp-year ${anoPicker === aa ? "selected" : ""}`}
                            onClick={() => { setAnoPicker(aa); anoPickerRef.current = aa; }}
                          >
                            {aa}
                          </button>
                        ))}
                      </div>
                      <div className="mp-months">
                        {mesesCurto.map((mes, idx) => {
                          const valor = `${String(idx + 1).padStart(2, "0")}/${anoPickerRef.current}`;
                          return (
                            <button
                              key={mes}
                              type="button"
                              className={`mp-month ${periodoAte === valor ? "selected" : ""}`}
                              onClick={() => {
                                setPeriodoAte(valor);
                                setPickerAberto(null);
                              }}
                            >
                              {mes}
                            </button>
                          );
                        })}
                      </div>
                    </div>,
                    document.body,
                  )}
              </div>
            </div>
          </div>
        </div>
      </form>
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Tipo</th>
              <th>Direção</th>
              <th>Origem</th>
              <th>Destino</th>
              <th>Qtd.</th>
              <th>Situação</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={8}>
                  <span className="aging-note" style={{ display: "block", padding: "12px 16px" }}>
                    Nenhum lançamento para o recorte selecionado — ajuste os filtros ou limpe a busca.
                  </span>
                </td>
              </tr>
            )}
            {rows.map((m) => {
              const direcao = direcaoLancamento(m);
              return (
                <tr key={m.id}>
                  <td>
                    {m.date}
                    <small>{m.time}</small>
                  </td>
                  <td>
                    <Badge
                      tone={
                        m.type === "Perda"
                          ? "red"
                          : m.type === "Cancelado"
                            ? "red"
                            : m.type === "Devolução"
                              ? "purple"
                              : m.type === "Venda"
                                ? "blue"
                                : "neutral"
                      }
                    >
                      {m.type}
                    </Badge>
                  </td>
                  <td>
                    <Badge tone={direcao.tone}>{direcao.label}</Badge>
                  </td>
                  <td>
                    <strong>{m.from}</strong>
                  </td>
                  <td>{m.to}</td>
                  <td>
                    <strong>{m.qty}</strong>
                  </td>
                  <td>
                    <Badge tone="green">{m.state}</Badge>
                  </td>
                  <td>
                    <div className="action-cell">
                      {["Venda", "Transferência"].includes(m.type) && (
                        <button
                          className="text-btn"
                          disabled={m.used}
                          title={m.used ? "Brinco já aplicado — requer estorno da SEAPI" : "Devolver lançamento"}
                          onClick={() => onModal({ type: "devolver", id: m.id })}
                        >
                          Devolver
                        </button>
                      )}
                      {role === "seapi" && m.used && (
                        <button
                          className="text-btn danger-link"
                          onClick={() => onModal({ type: "estornar", id: m.id })}
                        >
                          Estornar
                        </button>
                      )}
                      <Link className="icon-btn" to={`/${role}/historico/${m.id}`} aria-label="Abrir detalhes do lançamento">
                        <Icon name="eye" size={16} />
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="panel-foot">
        <span>Exibindo {rows.length} de {moves.length} lançamentos</span>
        <div className="pagination">
          <button disabled>‹</button>
          <button className="current">1</button>
          <button>2</button>
          <button>›</button>
        </div>
      </div>
      </>
      )}
      {recusaPend && (
        <ModalShell
          title={`Recusar ${recusaPend.movimento.toLowerCase()}`}
          subtitle={`De: ${recusaPend.solicitante} · ${recusaPend.qtd} brincos — os brincos permanecem com o remetente.`}
          onClose={() => {
            setRecusaPend(null);
            setMotivoRecusa("");
          }}
        >
          <div className="modal-body">
            <label className="scan-input compact">
              <span>MOTIVO DA RECUSA</span>
              <div>
                <textarea
                  value={motivoRecusa}
                  onChange={(e) => setMotivoRecusa(e.target.value)}
                  placeholder="Informe o motivo — o registro é permanente e auditável."
                  rows={4}
                />
              </div>
            </label>
          </div>
          <div className="modal-actions">
            <button
              className="btn secondary"
              onClick={() => {
                setRecusaPend(null);
                setMotivoRecusa("");
              }}
            >
              Cancelar
            </button>
            <button
              className="btn danger"
              disabled={!motivoRecusa.trim()}
              onClick={() => {
                decidirPendencia(recusaPend.id, false, motivoRecusa.trim());
                notify("Transferência recusada — os brincos permanecem com o remetente.");
                setRecusaPend(null);
                setMotivoRecusa("");
              }}
            >
              Confirmar recusa
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}

type Estocador = {
  name: string;
  doc: string;
  city: string;
  type: "PJ" | "PF";
  active: boolean;
  canal: "NOVO" | "ANTIGO";
  perfil: string;
  origem: string;
  ligadoEm: string | null;
  atendentes: number;
};

// RN-001 (CR-003/ADR-012): habilitação constitutiva do cadastro; carga inicial de identidade traz os estocadores já habilitados.
// RN-013 emendada (CR-012/ADR-025): sem regimes — canal de operação (ligado no novo × Portal Antigo) sobre o estado único.
const estocadoresBase: Estocador[] = [
  {
    name: "Agropecuária Pampa Sul Ltda.",
    doc: "CNPJ 92.841.760/0001-08",
    city: "Bagé/RS",
    type: "PJ",
    active: true,
    canal: "NOVO",
    perfil: "LOJA_AGROPECUARIA",
    origem: "Habilitado pela SEAPI em 02/03/2025",
    ligadoEm: "02/03/2025",
    atendentes: 2,
  },
  {
    name: "Comercial Rural Tradição Ltda.",
    doc: "CNPJ 04.228.195/0001-62",
    city: "Cruz Alta/RS",
    type: "PJ",
    active: true,
    canal: "ANTIGO",
    perfil: "LOJA_AGROPECUARIA",
    origem: "Carga inicial de identidade — 01/05/2025",
    ligadoEm: null,
    atendentes: 0,
  },
  {
    name: "Prefeitura Municipal de Bagé",
    doc: "CNPJ 85.987.342/0001-31",
    city: "Bagé/RS",
    type: "PJ",
    active: true,
    canal: "ANTIGO",
    perfil: "PREFEITURA",
    origem: "Carga inicial de identidade — 01/05/2025",
    ligadoEm: null,
    atendentes: 0,
  },
  {
    name: "Cooperativa Agropecuária Vale do Verde",
    doc: "CNPJ 78.412.905/0001-44",
    city: "Ijuí/RS",
    type: "PJ",
    active: true,
    canal: "ANTIGO",
    perfil: "COOPERATIVA_LEITE",
    origem: "Carga inicial de identidade — 01/05/2025",
    ligadoEm: null,
    atendentes: 0,
  },
  {
    name: "Antônio Carlos Silveira",
    doc: "CPF 318.***.***-02",
    city: "Alegrete/RS",
    type: "PF",
    active: true,
    canal: "NOVO",
    perfil: "CREDENCIADO",
    origem: "Carga inicial de identidade — 01/05/2025",
    ligadoEm: "02/06/2025",
    atendentes: 0,
  },
  {
    name: "Paulo Renato Dornelles",
    doc: "CPF 701.***.***-44",
    city: "São Borja/RS",
    type: "PF",
    active: false,
    canal: "NOVO",
    perfil: "CREDENCIADO",
    origem: "Habilitado pela SEAPI em 18/06/2025",
    ligadoEm: "18/06/2025",
    atendentes: 0,
  },
];

// Auditoria por estocador — seed derivado do cadastro; eventos ao vivo entram quando a SEAPI age
const auditoriaEstocadoresSeed: Record<string, RegistroAuditoria[]> = {};
for (const est of estocadoresBase) {
  const eventos: RegistroAuditoria[] = [];
  if (!est.active) {
    eventos.unshift({
      quando: "—",
      usuario: "seapi.fiscal",
      evento: "Suspenso",
      detalhe: "situação atual do titular",
    });
  }
  if (est.name === "Agropecuária Pampa Sul Ltda.") {
    eventos.unshift({
      quando: "—",
      usuario: "seapi.fiscal",
      evento: "Atendente habilitado",
      detalhe: "Luiz Carlos Prestes — vínculo por CPF",
    });
    eventos.unshift({
      quando: "—",
      usuario: "seapi.fiscal",
      evento: "Atendente habilitado",
      detalhe: "Mariana Teixeira Oliveira — vínculo por CPF",
    });
  }
  if (est.canal === "NOVO") {
    eventos.unshift({
      quando: est.ligadoEm ?? "—",
      usuario: "seapi.fiscal",
      evento: "Ligado no novo",
      detalhe: "acesso no Portal Antigo bloqueado",
    });
  }
  eventos.unshift({
    quando: dataDe(est.origem),
    usuario: "seapi.fiscal",
    evento: "Habilitado no cadastro",
    detalhe: est.origem,
  });
  auditoriaEstocadoresSeed[est.name] = eventos;
}

const perfilOptions = ["LOJA_AGROPECUARIA", "CREDENCIADO", "PREFEITURA", "COOPERATIVA_LEITE", "INSPETORIA", "POSTO"];

// RN-001-2: atendentes habilitados por estocador PJ — vínculo por CPF com exclusão lógica
type Atendente = {
  cpf: string;
  nome: string;
  usuario: string;
  situacao: "ATIVO" | "DESATIVADO";
};

const atendentesSeed: Record<string, Atendente[]> = {
  "Agropecuária Pampa Sul Ltda.": [
    { cpf: "023.***.***-90", nome: "Mariana Teixeira Oliveira", usuario: "mariana.oliveira", situacao: "ATIVO" },
    { cpf: "591.***.***-17", nome: "Luiz Carlos Prestes", usuario: "luiz.prestes", situacao: "ATIVO" },
  ],
};

// CR-035 (fábrica é PJ com atendentes — mesma estrutura das agropecuárias): cadastro vivo das
// fábricas de brincos — promoted from FABRICAS_MOCK. RN-003: a fábrica é usuária do sistema
// (conta opcional no cadastro); razão social é obrigatória (ERR-002) e única no cadastro.
type Fabrica = {
  razaoSocial: string;
  cnpj: string;
  cidade: string;
  /** Usuária do sistema vinculada ao cadastro (opcional — RN-003) */
  usuario: string | null;
  active: boolean;
};

const fabricasSeed: Fabrica[] = [
  {
    razaoSocial: "Identifica Brasil S.A.",
    cnpj: "CNPJ 12.645.902/0001-30",
    cidade: "Porto Alegre/RS",
    usuario: "identifica.br",
    active: true,
  },
  {
    razaoSocial: "Brinco Sul Indústria",
    cnpj: "CNPJ 45.781.203/0001-57",
    cidade: "Caxias do Sul/RS",
    usuario: "brinco.sul",
    active: true,
  },
];

// Atendentes por fábrica — MESMO formato do Record de atendentes das agropecuárias (chave =
// razão social): o vínculo por CPF é por PJ, então um CPF pode ser atendente de uma loja E de
// uma fábrica sem colisão global (ERR-021 vale por PJ — loja × fábrica).
const atendentesFabricaSeed: Record<string, Atendente[]> = {
  "Identifica Brasil S.A.": [
    { cpf: "812.***.***-30", nome: "Helena Barreto Sampaio", usuario: "helena.sampaio", situacao: "ATIVO" },
    { cpf: "339.***.***-75", nome: "Tiago Menezes Coutinho", usuario: "tiago.coutinho", situacao: "ATIVO" },
  ],
};

// Base de usuárias do sistema para o search select opcional do cadastro (RN-003 — demo):
// contas PJ e pessoais de referência; a busca filtra por username ou nome.
const USUARIOS_SISTEMA = [
  { usuario: "identifica.br", nome: "Identifica Brasil S.A. — conta PJ" },
  { usuario: "brinco.sul", nome: "Brinco Sul Indústria — conta PJ" },
  { usuario: "caio.tavares", nome: "Caio Tavares" },
  { usuario: "lucia.pranzl", nome: "Lúcia Pranzl" },
  { usuario: "diego.alencar", nome: "Diego Alencar" },
];

// Base legado de pessoas físicas disponíveis para vínculo (mock — busca por nome ou CPF)
const PFS_BASE_LEGADO = [
  { cpf: "045.***.***-11", nome: "Fernanda Ribeiro Costa", usuario: "fernanda.costa", cidade: "Pelotas/RS" },
  { cpf: "312.***.***-44", nome: "Jorge Antunes Peixoto", usuario: "jorge.peixoto", cidade: "Cruz Alta/RS" },
  { cpf: "128.***.***-87", nome: "Cláudia Vasconcelos Lemos", usuario: "claudia.lemos", cidade: "Santa Maria/RS" },
  { cpf: "207.***.***-05", nome: "Rodrigo Fontes Almeida", usuario: "rodrigo.almeida", cidade: "São Borja/RS" },
];

const iniciaisNome = (nome: string) =>
  nome
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
// perfilLabel / labelPerfil / perfilMovimentos / RegraFluxo vivem em dominio.ts
// (fonte única — importados no topo deste arquivo).

// RN-013: contagem de custódias/itens do ator no estado único (mock — pedaços por titular)
function contagemEstoqueAtor(nome: string): { custodias: number; itens: number } {
  const primeiraPalavra = nome.split(" ")[0];
  const pecas = Object.values(faixaPieces)
    .flat()
    .filter((p) => p.titular.split(" ")[0] === primeiraPalavra);
  return { custodias: pecas.length, itens: pecas.reduce((n, p) => n + p.qty, 0) };
}
// perfilMovimentos / RegraFluxo vivem em dominio.ts (fonte única — importados).


// Atores autorizáveis no escopo de uma regra (RN-012) — seleção múltipla.
// Perfis = classes de estocadores habilitáveis; titulares fixos = atores de estado sempre existentes:
// produtores entram pela compra (RN-001/ADR-012), fábricas atendem produção (RN-003), estoque central
// SDA é a origem única dos pedidos (RN-014 — equivale ao estoque SEAPA do legado, PEND-MONO-560).
const escopoAtores: { id: string; label: string }[] = [
  { id: "CREDENCIADO", label: "Habilitado" },
  { id: "LOJA_AGROPECUARIA", label: "Lojas agropecuárias" },
  { id: "PREFEITURA", label: "Prefeituras" },
  { id: "COOPERATIVA_LEITE", label: "Cooperativas de leite" },
  { id: "INSPETORIA", label: "Inspetoria de Defesa Agropecuária (IDA)" },
  { id: "POSTO", label: "Escritório de Defesa Agropecuária (EDA)" },
  { id: "PRODUTOR", label: "Produtores rurais" },
  { id: "FABRICA", label: "Fábricas de brincos" },
  { id: "ESTOQUE_SDA", label: "SEAPI" },
];

// Postura padrão (RN-012): sem restrição registrada = fluxo livre com qualquer titular
function perfilRulesSeed(): Record<string, Record<string, { origem: RegraFluxo; destino: RegraFluxo }>> {
  const base: Record<string, Record<string, { origem: RegraFluxo; destino: RegraFluxo }>> = {};
  for (const code of [...perfilOptions, "SEAPI", "FABRICA", "PRODUTOR"]) {
    base[code] = {};
    for (const movement of perfilMovimentos) {
      base[code][movement] = { origem: { tipo: "LIVRE" }, destino: { tipo: "LIVRE" } };
    }
  }
  // ABASTECIMENTO (RN-003): a origem do abastecimento é a fábrica (sem perfil) — nenhum estocador abastece
  for (const code of [...perfilOptions, "SEAPI", "PRODUTOR"]) {
    base[code]["Abastecimento"].origem = { tipo: "BLOQUEIO" };
  }
  // PRODUTOR: não abastece nem recebe abastecimento direto — brincos chegam por venda (RN-006) ou transferência
  base["PRODUTOR"]["Abastecimento"] = { origem: { tipo: "BLOQUEIO" }, destino: { tipo: "BLOQUEIO" } };
  // VENDA é a venda ao produtor (RN-006, leitura individual obrigatória — RN-009/015): exclusiva
  // da Loja Agropecuária (CR-025 — o credenciado não vende, apenas recebe como comprador CR-026);
  // os órgãos (Prefeitura/Cooperativa/IDA/Posto/SEAPI) não vendem nem compram brincos
  for (const code of ["PREFEITURA", "COOPERATIVA_LEITE", "INSPETORIA", "POSTO", "SEAPI"]) {
    base[code]["Venda"] = { origem: { tipo: "BLOQUEIO" }, destino: { tipo: "BLOQUEIO" } };
  }
  base["CREDENCIADO"]["Venda"] = { origem: { tipo: "BLOQUEIO" }, destino: { tipo: "LIVRE" } };
  // PRODUTOR: recebe venda com crédito imediato (RN-006 — sem aprovação) e não vende
  base["PRODUTOR"]["Venda"] = { origem: { tipo: "BLOQUEIO" }, destino: { tipo: "LIVRE" } };
  // TRANSFERÊNCIA produtor → produtor (RN-030): o produtor pode enviar brincos para OUTRO PRODUTOR
  // (ESCOPO restrito a produtores — a SEAPI pode ampliar/restringir pela matriz); continua recebendo de qualquer titular
  base["PRODUTOR"]["Transferência"].origem = { tipo: "ESCOPO", alvos: ["PRODUTOR"] };
  // DEVOLUÇÃO/PERDA/CANCELADO/ANIMAL IDENTIFICADO: operações de estocador — o produtor não executa
  for (const movement of ["Devolução", "Perda", "Animal Identificado", "Cancelado"]) {
    base["PRODUTOR"][movement] = { origem: { tipo: "BLOQUEIO" }, destino: { tipo: "BLOQUEIO" } };
  }
  // Escopo do legado (CAND-MONO-601): prefeitura e cooperativa remetem só a credenciados
  base["PREFEITURA"]["Transferência"].destino = { tipo: "ESCOPO", alvos: ["CREDENCIADO"] };
  base["COOPERATIVA_LEITE"]["Transferência"].destino = { tipo: "ESCOPO", alvos: ["CREDENCIADO"] };
  // ESTORNO (RN-005): exclusivo da SEAPI
  for (const code of [...perfilOptions, "SEAPI", "FABRICA", "PRODUTOR"]) {
    base[code]["Estorno"] = { origem: { tipo: "BLOQUEIO" }, destino: { tipo: "BLOQUEIO" } };
  }
  base["SEAPI"]["Estorno"].destino = { tipo: "LIVRE" };
  // CANCELADO (CR-045 — perda definitiva): 8º lançamento da matriz. A declaração é da
  // PRÓPRIA custódia (sem destinatário — a célula destino é "Não aplicável", padrão
  // Perda/Animal Identificado), então a célula de quem declara é a ORIGEM. Seed padrão
  // estorno (CR-013/RN-005): BLOQUEIO para todos no V1 e LIVRE só na SEAPI — que MAY
  // delegar a outros perfis pela matriz (efeito prospectivo, RN-029).
  for (const code of [...perfilOptions, "SEAPI", "FABRICA", "PRODUTOR"]) {
    base[code]["Cancelado"] = { origem: { tipo: "BLOQUEIO" }, destino: { tipo: "BLOQUEIO" } };
  }
  base["SEAPI"]["Cancelado"].origem = { tipo: "LIVRE" };
  // FABRICA (RN-003): produz e declara o envio (a origem do abastecimento) — não movimenta brincos
  base["FABRICA"]["Abastecimento"] = { origem: { tipo: "LIVRE" }, destino: { tipo: "BLOQUEIO" } };
  for (const movement of ["Venda", "Transferência", "Devolução", "Perda", "Animal Identificado", "Estorno", "Cancelado"]) {
    base["FABRICA"][movement] = { origem: { tipo: "BLOQUEIO" }, destino: { tipo: "BLOQUEIO" } };
  }
  // Leitor exigido pela matriz (flag por célula — mesmo modelo do APROVACAO): o recebimento da
  // Loja Agropecuária exige a leitura do brinco eletrônico — a tela de Recebimento do papel Loja
  // opera em modo leitor (entrada manual bloqueada). Demais perfis (demo): fluxo manual de sempre.
  base["LOJA_AGROPECUARIA"]["Abastecimento"].destino = { tipo: "LIVRE", exigeLeitor: true };
  // Flag ORIGEM (lado Enviar — CR-033): o envio da Loja por Transferência exige leitura — a
  // declaração do envio opera em modo leitor (tela Enviar brincos, única superfície de
  // declaração desde 09/12 — as telas dedicadas de envio foram removidas). Cobertura demo
  // dos DOIS lados: a ORIGEM sinalizada aqui, a DESTINO no Abastecimento acima.
  base["LOJA_AGROPECUARIA"]["Transferência"].origem = { tipo: "LIVRE", exigeLeitor: true };
  return base;
}

// Semântica da matriz (RN-012): "Não aplicável" SÓ para impossibilidade conceitual — a natureza do
// lançamento não tem destinatário. Todo o resto é política de negócio: configurável pela SEAPI,
// com o seed restritivo como ponto de partida editável (governança da matriz).
function celulaNaoAplicavel(perfil: string, movement: string, side: "origem" | "destino"): string | null {
  // PERDA / ANIMAL IDENTIFICADO / CANCELADO (CR-045) não têm destinatário — é uma saída na
  // posse do titular; não existe "receber"
  if (
    (movement === "Perda" || movement === "Animal Identificado" || movement === "Cancelado") &&
    side === "destino"
  )
    return "Não tem destinatário — o lançamento é uma saída na posse do titular. Não existe \"receber\".";
  return null;
}

// Rótulo legível de uma restrição — usado no histórico de auditoria da matriz (RN-029).
// O lado desambigua o rastro da flag de leitor: "· exige leitor no envio" (ORIGEM) ×
// "· exige leitor no recebimento" (DESTINO).
function regraLabel(r: RegraFluxo, side?: "origem" | "destino"): string {
  if (r.tipo === "BLOQUEIO") return "Bloqueado";
  const base =
    r.tipo === "ESCOPO"
      ? `Escopo · ${r.alvos?.length ?? 0} ${r.alvos?.length === 1 ? "ator" : "atores"}`
      : "Livre";
  const comAprovacao = r.aprovacao
    ? `${base} · com aprovação (${r.aprovacao.aprovador === "SEAPI" ? "SEAPI" : "destinatário"})`
    : base;
  if (!r.exigeLeitor) return comAprovacao;
  const sufixoLeitor =
    side === "origem"
      ? "· exige leitor no envio"
      : side === "destino"
        ? "· exige leitor no recebimento"
        : "· exige leitor";
  return `${comAprovacao} ${sufixoLeitor}`;
}

function badgeRegraFluxo(regra: RegraFluxo, side?: "origem" | "destino") {
  if (regra.tipo === "BLOQUEIO") return <Badge tone="red">Bloqueio</Badge>;
  const partes: React.ReactNode[] = [];
  if (regra.tipo === "ESCOPO") {
    const n = regra.alvos?.length ?? 0;
    const labels = (regra.alvos ?? [])
      .map((a) => escopoAtores.find((x) => x.id === a)?.label ?? a)
      .join(" · ");
    partes.push(
      <span key="escopo" title={`Só com: ${labels}`}>
        <Badge tone="yellow">
          Escopo · {n} {n === 1 ? "ator" : "atores"}
        </Badge>
      </span>,
    );
  } else {
    partes.push(
      <Badge key="livre" tone="green">
        Livre
      </Badge>,
    );
  }
  if (regra.aprovacao) {
    const quem = regra.aprovacao.aprovador === "SEAPI" ? "a SEAPI" : "o próprio destinatário";
    partes.push(
      <span key="aprov" title={`Exige aprovação de ${quem} antes de executar`}>
        <Badge tone="blue">Com aprovação</Badge>
      </span>,
    );
  }
  if (regra.exigeLeitor) {
    partes.push(
      <span
        key="leitor"
        title={
          side === "origem"
            ? "O envio deste perfil exige leitura do brinco pelo leitor — entrada manual desabilitada na declaração do envio (tela Enviar brincos)"
            : "O recebimento deste perfil exige leitura do brinco pelo leitor — entrada manual desabilitada na tela de Recebimento"
        }
      >
        <Badge tone="purple">Exige leitor</Badge>
      </span>,
    );
  }
  return <span className="badge-combo">{partes}</span>;
}

// Definições de negócio dos lançamentos — exibidas no tooltip "i" da matriz de regras.
// Mapeamento código (enum TP_MOVIMENTACAO) → rótulo: RECEBIMENTO → "Abastecimento"; ANIMAL_IDENTIFICADO → "Animal Identificado" (renomeado); demais mantêm o nome.
const movimentoDesc: Record<string, string> = {
  Abastecimento:
    "Brincos novos entrando no estoque: a entrada que dá início à custódia de cada brinco no sistema. Quem recebe confirma com a leitura do código de barras — nenhum brinco entra no sistema por outro caminho.",
  Venda:
    "Lançamento comercial de brincos: quem compra assume a custódia no ato — a leitura do código de barras conclui a venda e o crédito é imediato, sem espera. A venda é definitiva: o comprador pode recusar ali mesmo e, depois, o brinco só volta por devolução.",
  Transferência:
    "O brinco muda de custódia entre dois estocadores, sem ser por venda: sai do estoque de quem envia e entra no de quem recebe. A leitura do código de barras na declaração acontece quando a regra do perfil na matriz exige — e a seleção do lote enviado pode ser por faixa ou por unidade.",
  Devolução:
    "O brinco volta para o estoque de onde saiu: desfaz uma venda ou transferência enquanto o brinco ainda não foi aplicado a um animal, e volta a ficar disponível no estoque de origem.",
  Perda:
    "O brinco se perdeu ou foi extraviado. A custódia NÃO fecha: a linha fica aberta na posse de quem declarou, marcada como Perdido — fora de venda, transferência e envio até ser encontrado ou cancelado. Quando o brinco é encontrado, o próprio titular confirma o achado e ele volta a Disponível, com o rastro na trilha.",
  "Animal Identificado":
    "O próprio titular consome o brinco — uso interno, amostra ou descarte administrativo. Sai do estoque sem destino a ninguém: não tem destinatário, apenas documentação obrigatória.",
  Estorno:
    "Correção de erro: desfaz um lançamento já executado (ex.: transferência registrada por engano) e devolve os brincos à custódia anterior. O rastro completo fica na trilha de auditoria.",
  Cancelado:
    "A perda definitiva: o brinco sai de circulação PARA SEMPRE — sem recebimento e sem volta, com justificativa obrigatória. Alcance de qualquer custódia Disponível e também de brincos em estado Perdido que não foram encontrados (perdi, procurei, não achei — cancele). Quem pode declarar segue a regra do seu perfil na matriz: na configuração inicial, só a SEAPI.",
};

function InfoTip({ texto }: { texto: string }) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const fechar = (e: MouseEvent) => {
      const alvo = e.target as HTMLElement;
      if (ref.current && !ref.current.contains(alvo) && !alvo.closest(".info-tip-pop")) {
        setAberto(false);
      }
    };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, []);
  function abrir() {
    const rect = ref.current?.getBoundingClientRect();
    if (rect) {
      const top = rect.bottom + 8;
      const left = Math.max(8, Math.min(rect.left - 12, window.innerWidth - 272));
      setPos({ top, left });
    }
    setAberto(true);
  }
  return (
    <span className="info-tip" ref={ref}>
      <button
        type="button"
        className="info-tip-btn"
        aria-label="Entender este lançamento"
        onClick={abrir}
      >
        i
      </button>
      {aberto &&
        createPortal(
          <span
            className="info-tip-pop"
            style={{ top: pos.top, left: pos.left }}
            onClick={(e) => e.stopPropagation()}
          >
            {texto}
          </span>,
          document.body
        )}
    </span>
  );
}

// Painel de atendentes da PJ — COMPARTILHADO por três consumidores: a ficha da Habilitação
// (SEAPI gerencia em nome da PJ), a ficha da fábrica (Cadastro de Fábricas) e a tela
// "Meus atendentes" da loja logada (ela mesma gerencia — RN-001). Visão dupla cards × tabela
// com o toggle segmentado das demais telas (08/12/2026 — viewMode "cards" | "lista", padrão
// da tela de Automações de geração do SEAPI; UI local — não persiste, F5 volta ao padrão
// cards) com AÇÕES IDÊNTICAS nas duas visões: badge de situação + desativação lógica com
// chips de confirmação + reativação DIRETA na própria linha/card (ação segura — sem diálogo;
// o desativar é que confirma). O vínculo fica por conta do chamador (página dedicada na
// Habilitação/fábrica; página dedicada /meus-atendentes/novo na loja).
// Rodada 08/12/2026 (tarde): (1) filters-card no padrão da Gestão de numeração — busca única
// por nome/CPF/usuário (live filtering) + situação, Limpar, badge de filtros ativos; aplica
// nas duas visões e vale para os 3 consumidores (na ficha entra dentro do card, abaixo do
// panel-head; na loja fica entre o toggle e a lista). (2) Visão cards migrada para o padrão
// canônico de cards da casa (.grid-cards > .grid-card, como a numeracao) — acento verde/neutro,
// badge + ações no header, info CPF/usuário com ícone. Estados vazios distintos: lista sem
// atendentes (texto do chamador) × busca sem resultado ("Nenhum atendente encontrado para a
// busca"). Filtros são UI local — F5 reseta.
// Na LOJA (ocultarCabecalho) o conteúdo renderiza FLAT, sem o card encapsulador — mesmo
// padrão visual da Gestão de numeração (NumberingPage): toggle, lista/tabela e rodapé
// "sentam" direto no page-container (wrapper neutro .atendentes-flat). Nas FICHAS o card
// permanece — faz sentido dentro da ficha (panel + cabeçalho + botão).
function PainelAtendentes({
  lista,
  desativando,
  setDesativando,
  onDesativar,
  onReativar,
  onHabilitar,
  idAncora = "painel-atendentes",
  textoVazio = "Nenhum atendente habilitado — habilite o primeiro vínculo por CPF.",
  ocultarCabecalho = false,
}: {
  lista: Atendente[];
  desativando: string | null;
  setDesativando: (cpf: string | null) => void;
  onDesativar: (cpf: string) => void;
  onReativar: (cpf: string) => void;
  onHabilitar: () => void;
  idAncora?: string;
  textoVazio?: string;
  // Esconde o cabeçalho do card (título/botão) — usado pela LOJA ("Meus atendentes"),
  // que já tem o botão verde no header da página; fichas de estocador e de fábrica
  // mantêm o cabeçalho (a entrada do fluxo inline é o botão do panel-head).
  ocultarCabecalho?: boolean;
}) {
  // Toggle segmentado cards × tabela — convenção copiada da tela de Automações de geração
  // (layout-toggle com os ícones lista/grade). Na loja (sem cabeçalho interno) o toggle
  // ganha uma barra própria; nas fichas fica no panel-head, ao lado do botão de habilitar.
  const [viewMode, setViewMode] = useState<"cards" | "lista">("cards");
  // Barra de filtros de pesquisa (08/12/2026 — mesmo padrão da Gestão de numeração):
  // busca ÚNICA por nome, CPF ou usuário (live filtering — filtra ao digitar, padrão do
  // estoque do titular; o botão Pesquisar é só o padrão visual) + filtro de situação.
  // UI local — não persiste (F5 reseta); Limpar reseta os dois campos; o badge conta
  // os filtros ativos. O filtro aplica nas DUAS visões (cards × tabela).
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtroSituacao, setFiltroSituacao] = useState("Todas as situações");
  const listaFiltrada = lista.filter((a) => {
    if (filtroSituacao === "Ativo" && a.situacao !== "ATIVO") return false;
    if (filtroSituacao === "Desativado" && a.situacao !== "DESATIVADO") return false;
    const q = busca.trim().toLowerCase();
    if (q && !`${a.nome} ${a.cpf} ${a.usuario}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const activeFilterCount = [
    filtroSituacao !== "Todas as situações",
    busca.trim() !== "",
  ].filter(Boolean).length;
  function limparFiltros() {
    setBusca("");
    setFiltroSituacao("Todas as situações");
  }
  const toggleVisao = (
    <div className="layout-toggle" role="group" aria-label="Formato de exibição do painel">
      <button
        className={`layout-btn ${viewMode === "lista" ? "active" : ""}`}
        onClick={() => setViewMode("lista")}
        title="Tabela"
        aria-label="Visualização em tabela"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
        </svg>
      </button>
      <button
        className={`layout-btn ${viewMode === "cards" ? "active" : ""}`}
        onClick={() => setViewMode("cards")}
        title="Cards"
        aria-label="Visualização em cards"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
        </svg>
      </button>
    </div>
  );
  // Na loja o wrapper é neutro (.atendentes-flat — sem borda/fundo de card): o conteúdo
  // senta direto no page-container, como a numeracao. Nas fichas segue o section.panel.
  // (Wrapper capitalizado para o JSX tratar como expressão, não como tag literal.)
  const Wrapper = ocultarCabecalho ? "div" : "section";
  const wrapperClass = ocultarCabecalho
    ? "atendentes-flat"
    : "panel tag-info-panel atendentes-painel";
  // O padding lateral de 20px era o respiho INTERNO do card; sem o card (loja), o conteúdo
  // alinha com o resto da página (0 lateral).
  const padLateral = ocultarCabecalho ? 0 : 20;
  return (
    <Wrapper className={wrapperClass} id={idAncora}>
      {!ocultarCabecalho && (
      <div className="panel-head">
        <div>
          <h2>Atendentes</h2>
          <span>Usuários autorizados a operar em nome da PJ</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {toggleVisao}
          <div className="stat-icon green">
            <Icon name="users" size={18} />
          </div>
          <button className="btn success" onClick={onHabilitar}>
            <Icon name="plus" /> Habilitar atendente
          </button>
        </div>
      </div>
      )}
      {ocultarCabecalho && lista.length > 0 && (
        <div className="panel-tools">{toggleVisao}</div>
      )}
      {/* Barra de filtros (padrão NumberingPage): na ficha entra DENTRO do card, abaixo do
          panel-head; na loja flat fica entre o toggle e a lista, como na numeracao. Só com
          lista populada — painel vazio não tem o que filtrar (o texto vazio orienta o
          Habilitar). Busca aplica nas duas visões; Pesquisar é só o padrão visual. */}
      {lista.length > 0 && (
        <form className="filters-card" onSubmit={(e) => e.preventDefault()}>
          <div className="filters-header">
            <button type="button" className="filters-toggle" onClick={() => setFiltersExpanded((v) => !v)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d={filtersExpanded ? "M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" : "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"}/>
              </svg>
              <span className="filters-title">Filtros</span>
              {activeFilterCount > 0 && <span className="filter-count-badge">{activeFilterCount}</span>}
            </button>
            <div className="filters-header-actions">
              <button type="button" className="btn-search" onClick={() => {}}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                Pesquisar
              </button>
              <button type="button" className="btn-clear" onClick={limparFiltros}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
                Limpar
              </button>
            </div>
          </div>
          {filtersExpanded && (
            <div className="filters-body">
              <div className="filter-row filter-row--full">
                <div className="search-field filter-field">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                  </svg>
                  <input
                    placeholder="Buscar por nome, CPF ou usuário..."
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                  />
                </div>
              </div>
              <div className="filter-row">
                <select className="filter-field" value={filtroSituacao} onChange={(e) => setFiltroSituacao(e.target.value)} aria-label="Filtrar por situação">
                  <option>Todas as situações</option>
                  <option>Ativo</option>
                  <option>Desativado</option>
                </select>
              </div>
            </div>
          )}
        </form>
      )}
      {lista.length === 0 ? (
        <p className="modal-copy" style={{ padding: `0 ${padLateral}px 14px` }}>
          {textoVazio}
        </p>
      ) : listaFiltrada.length === 0 ? (
        // Estado vazio HONESTO da busca — distinto do vazio de lista sem atendentes:
        // há vínculos no painel, mas nenhum casa com os filtros ativos.
        <p className="modal-copy" style={{ padding: `0 ${padLateral}px 14px` }}>
          Nenhum atendente encontrado para a busca
        </p>
      ) : viewMode === "lista" ? (
        <div className="atendentes-tabela">
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Atendente</th>
                  <th>CPF</th>
                  <th>Usuário</th>
                  <th>Situação</th>
                  <th className="th-actions">Ações</th>
                </tr>
              </thead>
              <tbody>
                {listaFiltrada.map((a) => (
                  <tr key={a.cpf} className={a.situacao === "ATIVO" ? "" : "row-inativa"}>
                    <td>
                      <div className="attendant-cell">
                        <div className="initials">{iniciaisNome(a.nome)}</div>
                        <strong>{a.nome}</strong>
                      </div>
                    </td>
                    <td>{a.cpf}</td>
                    <td>{a.usuario}</td>
                    <td>
                      <Badge tone={a.situacao === "ATIVO" ? "green" : "neutral"}>
                        {a.situacao === "ATIVO" ? "Ativo" : "Desativado"}
                      </Badge>
                    </td>
                    <td className="td-actions">
                      <div className="action-cell">
                        {a.situacao === "ATIVO" ? (
                          desativando === a.cpf ? (
                            <div className="chip-set">
                              <button className="chip active" onClick={() => onDesativar(a.cpf)}>
                                Confirmar
                              </button>
                              <button className="chip" onClick={() => setDesativando(null)}>
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button className="text-btn danger-link" onClick={() => setDesativando(a.cpf)}>
                              Desativar
                            </button>
                          )
                        ) : (
                          <button className="text-btn success-link" onClick={() => onReativar(a.cpf)}>
                            Reativar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        // Visão cards no padrão canônico de cards da casa (08/12/2026 — antes a lista de
        // linha simples .attendants): .grid-card com .grid-card-accent (verde da casa;
        // neutro quando desativado), badge de situação no header com as AÇÕES no canto
        // (mesma mecânica — chips de confirmação / reativação direta), .grid-card-title
        // com o nome e .grid-card-info com CPF/usuário ícone+label — mesma anatomia dos
        // cards da Gestão de numeração.
        <div className="grid-cards">
          {listaFiltrada.map((a) => (
            <div key={a.cpf} className="grid-card">
              <div
                className="grid-card-accent"
                style={{
                  background:
                    a.situacao === "ATIVO"
                      ? "linear-gradient(90deg, #23734c, #4ba044)"
                      : "linear-gradient(90deg, #9ca3af, #d1d5db)",
                }}
              />
              <div className="grid-card-body">
                <div className="grid-card-header">
                  <span
                    className="categoria-badge"
                    style={
                      a.situacao === "ATIVO"
                        ? { background: "#e8f5e9", color: "#2e7d32" }
                        : { background: "#f3f4f6", color: "#6b7280" }
                    }
                  >
                    {a.situacao === "ATIVO" ? "Ativo" : "Desativado"}
                  </span>
                  {a.situacao === "ATIVO" ? (
                    desativando === a.cpf ? (
                      <div className="chip-set">
                        <button className="chip active" onClick={() => onDesativar(a.cpf)}>
                          Confirmar
                        </button>
                        <button className="chip" onClick={() => setDesativando(null)}>
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button className="text-btn danger-link" onClick={() => setDesativando(a.cpf)}>
                        Desativar
                      </button>
                    )
                  ) : (
                    <button className="text-btn success-link" onClick={() => onReativar(a.cpf)}>
                      Reativar
                    </button>
                  )}
                </div>
                <div className="grid-card-title">{a.nome}</div>
                <div className="grid-card-divider" />
                <div className="grid-card-info">
                  <div className="grid-card-info-row">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="4" width="18" height="16" rx="2" ry="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="7" y1="15" x2="11" y2="15"/>
                    </svg>
                    <span>CPF: <strong>{a.cpf}</strong></span>
                  </div>
                  <div className="grid-card-info-row">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94"/>
                    </svg>
                    <span>Usuário: <strong>{a.usuario}</strong></span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="modal-copy" style={{ padding: `0 ${padLateral}px 18px` }}>
        A desativação é lógica — a pessoa permanece no cadastro; para voltar a operar, use
        Reativar na própria linha; para vincular, use Habilitar atendente.
      </p>
    </Wrapper>
  );
}

// Tela "Meus atendentes" da LOJA logada — a PJ gerencia os PRÓPRIOS atendentes por CPF
// (RN-001 — o titular é fixo pelo login: sem seleção de PJ e sem painel de terceiros).
// Mesma superfície da Habilitação: painel compartilhado (desativar com confirmação e
// reativar direto na linha) + alocação de novos vínculos em PÁGINA dedicada
// (/meus-atendentes/novo — o botão "Habilitar atendente" navega para lá). A loja é sempre
// PJ — o painel é direto, sem o oculto-para-PF da SEAPI.
function MeusAtendentesPage() {
  const context = useOutletContext<PrototypeContext>();
  const { role, notify, atendentes, setAtendentes } = context;
  const navigate = useNavigate();
  const atorLogado = atorPorRole[role];
  const lista = atendentes[atorLogado] ?? [];
  const [desativando, setDesativando] = useState<string | null>(null);
  function desativarAtendente(cpf: string) {
    setAtendentes((prev) => ({
      ...prev,
      [atorLogado]: (prev[atorLogado] ?? []).map((a) =>
        a.cpf === cpf ? { ...a, situacao: "DESATIVADO" } : a,
      ),
    }));
    const nome = (atendentes[atorLogado] ?? []).find((a) => a.cpf === cpf)?.nome ?? "";
    notify(`Atendente desativado — exclusão lógica; ${nome} permanece no cadastro.`);
    setDesativando(null);
  }
  function reativarAtendente(cpf: string) {
    setAtendentes((prev) => ({
      ...prev,
      [atorLogado]: (prev[atorLogado] ?? []).map((a) =>
        a.cpf === cpf ? { ...a, situacao: "ATIVO" } : a,
      ),
    }));
    notify(`Atendente reativado — volta a operar em nome de ${atorLogado}`);
  }
  return (
    <div className="page-container">
      <section className="header">
        <h3>Meus atendentes</h3>
        <div className="header-actions">
          <button
            className="btn success"
            onClick={() => navigate(`/${role}/meus-atendentes/novo`)}
          >
            <Icon name="plus" /> Habilitar atendente
          </button>
        </div>
      </section>
      <PainelAtendentes
        lista={lista}
        desativando={desativando}
        setDesativando={setDesativando}
        onDesativar={desativarAtendente}
        onReativar={reativarAtendente}
        onHabilitar={() => navigate(`/${role}/meus-atendentes/novo`)}
        textoVazio="Nenhum atendente habilitado — use o botão acima."
        ocultarCabecalho
      />
    </div>
  );
}

// Página dedicada de alocação de atendentes da PJ logada (/meus-atendentes/novo) — o
// "Habilitar atendente" da listagem navega para cá; o fluxo de busca (BaseBuscaAtendente)
// saiu do inline da MeusAtendentesPage. Trata os DOIS desfechos da busca: PF nova →
// vínculo novo; CPF já cadastrado NESTA PJ e desativado → reativação aqui mesmo. Cancelar
// e back-link voltam para a listagem. Guarda de papel: "meus-atendentes" só está no menu
// da loja — outro papel na URL cai no fallback da casca e o redirect canônico age.
// 09/12 — privacidade: a alocação aqui é SOMENTE POR CPF (somenteCpf) — a loja-PJ não
// navega nomes de PFs da base do portal que não têm relação com o estabelecimento. A busca
// por nome permanece EXCLUSIVA da SEAPI (ficha do estocador §2.5 e ficha da fábrica —
// autoridade da cadeia; as duas são fluxos da SEAPI gerindo em nome da PJ).
export function AlocarAtendentesPage() {
  const context = useOutletContext<PrototypeContext>();
  const { role, notify, atendentes, setAtendentes } = context;
  const navigate = useNavigate();
  const atorLogado = atorPorRole[role];
  const lista = atendentes[atorLogado] ?? [];
  function voltar() {
    navigate(`/${role}/meus-atendentes`);
  }
  function vincular(
    escolhido: { cpf: string; nome: string; usuario: string },
    reativando: boolean,
  ) {
    if (reativando) {
      setAtendentes((prev) => ({
        ...prev,
        [atorLogado]: (prev[atorLogado] ?? []).map((a) =>
          a.cpf === escolhido.cpf ? { ...a, situacao: "ATIVO" } : a,
        ),
      }));
      notify(`Atendente reativado — volta a operar em nome de ${atorLogado}`);
    } else {
      setAtendentes((prev) => ({
        ...prev,
        [atorLogado]: [
          ...(prev[atorLogado] ?? []),
          {
            cpf: escolhido.cpf,
            nome: escolhido.nome,
            usuario: escolhido.usuario,
            situacao: "ATIVO",
          },
        ],
      }));
      notify(`Atendente habilitado — opera em nome da ${atorLogado}`);
    }
    voltar();
  }
  return (
    <div className="page-container">
      <div className="tag-detail-actions tag-detail-hero">
        <Link
          className="tag-back-link"
          to={`/${role}/meus-atendentes`}
          aria-label="Voltar para Meus atendentes"
        >
          ←
        </Link>
        <div className="tag-detail-hero-copy">
          <div>
            <h1>Alocar atendente</h1>
          </div>
          <p>Vínculo por CPF — o atendente opera em nome da PJ logada</p>
        </div>
        <div className="header-actions" style={{ marginLeft: "auto" }}>
          <strong style={{ fontSize: 13, color: "#2f4259" }}>{atorLogado}</strong>
        </div>
      </div>
      <BaseBuscaAtendente
        existentes={lista}
        notify={notify}
        onVincular={vincular}
        onCancelar={voltar}
        somenteCpf
      />
    </div>
  );
}

// Ficha do estocador como PÁGINA dedicada (padrão RangeDetailPage) — rota
// habilitacao/estocador/:nome; deep link pós-habilitação (?secao=atendentes) rola ao painel
export function EstocadorDetalhePage() {
  const { nome } = useParams();
  const context = useOutletContext<PrototypeContext>();
  const { role, notify, estocadores, setEstocadores, atendentes, setAtendentes, registraEventoEstocador, registraEventoTransicao } = context;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const est = estocadores.find((e) => e.name === nome) ?? null;
  const [revertendo, setRevertendo] = useState(false);
  const [motivoReversao, setMotivoReversao] = useState("");
  const [desativando, setDesativando] = useState<string | null>(null);
  const listaAtendentes = est ? atendentes[est.name] ?? [] : [];
  useEffect(() => {
    if (searchParams.get("secao") === "atendentes") {
      document.getElementById("painel-atendentes")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [searchParams, listaAtendentes.length]);
  if (!est) {
    return (
      <section className="panel movement-not-found">
        <div className="empty">
          <div>
            <Icon name="alert" size={27} />
          </div>
          <strong>Estocador não encontrado</strong>
          <span>O estocador informado não está na listagem de habilitados.</span>
          <Link className="btn secondary" to={`/${context.role}/habilitacao`}>
            Voltar aos estocadores
          </Link>
        </div>
      </section>
    );
  }
  function toggleAtivo() {
    setEstocadores((prev) =>
      prev.map((x) => (x.name === est!.name ? { ...x, active: !x.active } : x)),
    );
    registraEventoEstocador(est!.name, est!.active ? "Suspenso" : "Reativado");
    notify(est!.active ? "Estocador suspenso com sucesso." : "Estocador reativado com sucesso.");
  }
  function reverterAtor() {
    if (!est || !motivoReversao.trim()) return;
    const hoje = new Date().toLocaleDateString("pt-BR");
    setEstocadores((prev) =>
      prev.map((x) => (x.name === est.name ? { ...x, canal: "ANTIGO", ligadoEm: null } : x)),
    );
    const contagem = contagemEstoqueAtor(est.name);
    registraEventoTransicao(
      est.name,
      "Reversão",
      `${contagem.custodias} custódias · ${contagem.itens} itens — nada migrou`,
      motivoReversao.trim(),
    );
    registraEventoEstocador(est.name, "Reversão de canal", motivoReversao.trim());
    notify("Estado nunca foi tocado — nenhuma custódia migrou; o ator volta a operar no Portal Antigo.");
    setRevertendo(false);
    setMotivoReversao("");
  }
  function desativarAtendente(cpf: string) {
    if (!est) return;
    setAtendentes((prev) => ({
      ...prev,
      [est.name]: (prev[est.name] ?? []).map((a) =>
        a.cpf === cpf ? { ...a, situacao: "DESATIVADO" } : a,
      ),
    }));
    const nome = (atendentes[est.name] ?? []).find((a) => a.cpf === cpf)?.nome ?? "";
    registraEventoEstocador(est.name, "Atendente desativado", `${nome} — exclusão lógica`);
    notify("Atendente desativado — exclusão lógica; a pessoa permanece no cadastro.");
    setDesativando(null);
  }
  function reativarAtendente(cpf: string) {
    if (!est) return;
    setAtendentes((prev) => ({
      ...prev,
      [est.name]: (prev[est.name] ?? []).map((a) =>
        a.cpf === cpf ? { ...a, situacao: "ATIVO" } : a,
      ),
    }));
    const nome = (atendentes[est.name] ?? []).find((a) => a.cpf === cpf)?.nome ?? "";
    registraEventoEstocador(est.name, "Atendente reativado", `${nome} — reativação na própria linha`);
    notify(`Atendente reativado — volta a operar em nome de ${est.name}`);
  }
  return (
    <>
      <div className="tag-detail-actions tag-detail-hero">
        <Link className="tag-back-link" to={`/${role}/habilitacao`} aria-label="Voltar aos estocadores">
          ←
        </Link>
        <div className="tag-detail-hero-copy">
          <div>
            <h1>Ficha do estocador — {est.name}</h1>
            <Badge tone={est.canal === "NOVO" ? "blue" : "yellow"}>
              {est.canal === "NOVO" ? "Ligado no novo" : "Portal Antigo"}
            </Badge>
          </div>
          <p>
            {est.doc} · {est.city} · {labelPerfil(est.perfil)}
          </p>
        </div>
        <div className="header-actions" style={{ marginLeft: "auto" }}>
          <Link
            className="btn secondary"
            to={`/${role}/habilitacao/estocador-auditoria?nome=${encodeURIComponent(est.name)}`}
          >
            <Icon name="history" size={15} /> Auditoria do estocador
          </Link>
          {est.canal === "NOVO" && (
            <button className="btn danger" onClick={() => setRevertendo(true)}>
              Reverter ligação
            </button>
          )}
          <button className="btn primary" onClick={toggleAtivo}>
            {est.active ? "Suspender estocador" : "Reativar estocador"}
          </button>
        </div>
      </div>

      <div className="tag-detail-grid">
        <section className="panel tag-info-panel custody-panel">
          <div className="panel-head">
            <div>
              <h2>Detalhes do cadastro</h2>
              <p>Identidade, canal de operação e proveniência do estocador</p>
            </div>
            <div className="stat-icon blue">
              <Icon name="users" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Perfil de estocador</dt>
                <dd>{labelPerfil(est.perfil)}</dd>
              </div>
              <div>
                <dt>Canal de operação</dt>
                <dd>
                  <Badge tone={est.canal === "NOVO" ? "blue" : "yellow"}>
                    {est.canal === "NOVO" ? "Ligado no novo" : "Portal Antigo"}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt>Operação no portal</dt>
                <dd>
                  <Badge tone={est.canal === "NOVO" ? "green" : "yellow"}>
                    {est.canal === "NOVO" ? "Operando pelo novo" : "Opera pelo Portal Antigo"}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt>Proveniência do cadastro</dt>
                <dd>{est.origem}</dd>
              </div>
              <div>
                <dt>Operação no novo desde</dt>
                <dd>{est.ligadoEm ?? "—"}</dd>
              </div>
              <div>
                <dt>Natureza</dt>
                <dd>{est.type === "PJ" ? "Pessoa jurídica" : "Pessoa física"}</dd>
              </div>
              <div>
                <dt>Atendentes habilitados</dt>
                <dd>
                  {est.type === "PJ"
                    ? listaAtendentes.filter((a) => a.situacao === "ATIVO").length
                    : "—"}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        {est.type === "PJ" && est.canal === "NOVO" && (
          <PainelAtendentes
            lista={listaAtendentes}
            desativando={desativando}
            setDesativando={setDesativando}
            onDesativar={desativarAtendente}
            onReativar={reativarAtendente}
            onHabilitar={() =>
              navigate(
                `/${role}/habilitacao/novo?modo=ATENDENTE&estocador=${encodeURIComponent(est.name)}`,
              )
            }
          />
        )}
      </div>

      {est.canal === "ANTIGO" && (
        <div className="dash-note">
          <span>
            Titular operando no Portal Antigo — para iniciar a adoção, use{" "}
            <strong>Ligar no novo</strong> na listagem de estocadores.
          </span>
        </div>
      )}

      {revertendo && (
        <ModalShell
          title={`Reverter ligação — ${est.name}`}
          subtitle="O ator volta a operar pelo Portal Antigo. O motivo é obrigatório e fica na trilha de transição."
          onClose={() => {
            setRevertendo(false);
            setMotivoReversao("");
          }}
        >
          <div className="modal-body">
            <div className="af-conflito" style={{ alignItems: "flex-start" }}>
              <Icon name="alert" size={18} />
              <span>
                A reversão devolve apenas o <strong>acesso ao Portal Antigo</strong> — a ligação não
                moveu nenhuma custódia, então não há nada a desfazer. Os lançamentos feitos no
                novo <strong>permanecem válidos</strong>: o estoque retomado é o estado de hoje,
                não o do dia da ligação.
              </span>
            </div>
            <label className="field">
              <span>MOTIVO DA REVERSAO</span>
              <textarea
                value={motivoReversao}
                onChange={(e) => setMotivoReversao(e.target.value)}
                placeholder="Ex.: instabilidade reportada pelo atendente na operação do novo"
                rows={4}
              />
            </label>
          </div>
          <div className="modal-actions">
            <button
              className="btn secondary"
              onClick={() => {
                setRevertendo(false);
                setMotivoReversao("");
              }}
            >
              Cancelar
            </button>
            <button className="btn primary" disabled={!motivoReversao.trim()} onClick={reverterAtor}>
              Confirmar reversão
            </button>
          </div>
        </ModalShell>
      )}
    </>
  );
}

function EstocadoresPage({
  notify,
  role,
  estocadores,
  setEstocadores,
  atendentes,
  setAtendentes,
  auditoriaEstocadores,
  registraEventoEstocador,
  registraEventoTransicao,
}: {
  notify: (m: string) => void;
  role: Role;
  estocadores: Estocador[];
  setEstocadores: React.Dispatch<React.SetStateAction<Estocador[]>>;
  atendentes: Record<string, Atendente[]>;
  setAtendentes: React.Dispatch<React.SetStateAction<Record<string, Atendente[]>>>;
  auditoriaEstocadores: Record<string, RegistroAuditoria[]>;
  registraEventoEstocador: (nome: string, evento: string, detalhe?: string) => void;
  registraEventoTransicao: (
    ator: string,
    evento: EventoTransicao["evento"],
    contagens: string,
    motivo?: string,
  ) => void;
}) {
  const navigate = useNavigate();
  const holderList = estocadores;
  const setHolderList = setEstocadores;
  const [searchH, setSearchH] = useState("");
  const [filterPerfilH, setFilterPerfilH] = useState("Todos os perfis");
  const [filterCanalH, setFilterCanalH] = useState("Todos os canais");
  const [filterSituacaoH, setFilterSituacaoH] = useState("Todas as situações");
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [ligar, setLigar] = useState<Estocador | null>(null);
  const [ligarPasso, setLigarPasso] = useState<1 | 2 | 3>(1);
  const [ligarModo, setLigarModo] = useState<"AGENDAR" | "AGORA">("AGENDAR");
  const [ligarJanela, setLigarJanela] = useState("");
  const [ligarPre, setLigarPre] = useState<{ custodias: number; itens: number } | null>(null);
  const rows = holderList.filter((h) => {
    if (filterPerfilH !== "Todos os perfis" && h.perfil !== filterPerfilH) return false;
    if (filterCanalH === "Ligado no novo" && h.canal !== "NOVO") return false;
    if (filterCanalH === "Portal Antigo" && h.canal !== "ANTIGO") return false;
    if (filterSituacaoH === "Ativos" && !h.active) return false;
    if (filterSituacaoH === "Suspensos" && h.active) return false;
    const q = searchH.trim().toLowerCase();
    if (q && !`${h.name} ${h.doc} ${h.city}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const activeFilterCount = [
    filterPerfilH !== "Todos os perfis",
    filterCanalH !== "Todos os canais",
    filterSituacaoH !== "Todas as situações",
    searchH.trim() !== "",
  ].filter(Boolean).length;
  function clearFilters() {
    setSearchH("");
    setFilterPerfilH("Todos os perfis");
    setFilterCanalH("Todos os canais");
    setFilterSituacaoH("Todas as situações");
  }
  function registraEventoLocal(nome: string, evento: string, detalhe?: string) {
    registraEventoEstocador(nome, evento, detalhe);
  }
  // RN-013/CR-023: ligação em dois caminhos — agendado (agendar → inventário pré → ligar,
  // com recontagem) ou direto (Ligar agora — inventário inline na mesma transação)
  function abrirLigacao(est: Estocador) {
    const sugerida = new Date();
    sugerida.setDate(sugerida.getDate() + 3);
    setLigar(est);
    setLigarPasso(1);
    setLigarModo("AGENDAR");
    setLigarJanela(sugerida.toISOString().slice(0, 10));
    setLigarPre(null);
  }
  function contagemAtor(est: Estocador) {
    return contagemEstoqueAtor(est.name);
  }
  function confirmarLigacao() {
    if (!ligar) return;
    const pre = ligarPre ?? contagemAtor(ligar);
    if (!ligarPre) {
      registraEventoTransicao(
        ligar.name,
        "Inventário pré",
        `inline na transação (caminho direto — CR-023) — ${pre.custodias} custódias · ${pre.itens} itens`,
      );
    }
    const pos = contagemAtor(ligar);
    const hoje = new Date().toLocaleDateString("pt-BR");
    if (pre.custodias === pos.custodias && pre.itens === pos.itens) {
      setHolderList((prev) =>
        prev.map((x) => (x.name === ligar.name ? { ...x, canal: "NOVO", ligadoEm: hoje } : x)),
      );
      registraEventoTransicao(ligar.name, "Ligação", `${pos.custodias} custódias · ${pos.itens} itens`);
      registraEventoTransicao(
        ligar.name,
        "Verificação",
        `${pos.custodias} custódias · ${pos.itens} itens — idêntica ao inventário`,
      );
      registraEventoLocal(ligar.name, "Ligado no novo", "acesso no Portal Antigo bloqueado");
      notify("Ligado ao novo — contagem conferida, nada migrou.");
    } else {
      registraEventoTransicao(
        ligar.name,
        "Verificação",
        `divergência: ${pre.custodias}/${pre.itens} no pré × ${pos.custodias}/${pos.itens} no pós — ligação revertida`,
      );
      notify("Divergência na recontagem — ligação revertida, o ator segue no Portal Antigo.");
    }
    setLigar(null);
    setLigarPre(null);
  }
  return (
    <div className="page-container">
      <section className="header">
        <h3>Estocadores habilitados</h3>
        <div className="header-actions">
          <Link className="text-btn muted-action chart-btn" to={`/${role}/habilitacao/dashboard`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/>
            </svg>
            Dashboard
          </Link>
          <Link className="text-btn muted-action chart-btn" to={`/${role}/habilitacao/regras`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
            Perfis e regras
          </Link>
          <div className="layout-toggle">
            <button className={`layout-btn ${viewMode === "list" ? "active" : ""}`} onClick={() => setViewMode("list")} aria-label="Visualização em lista">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
              </svg>
            </button>
            <button className={`layout-btn ${viewMode === "grid" ? "active" : ""}`} onClick={() => setViewMode("grid")} aria-label="Visualização em grade">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
              </svg>
            </button>
          </div>
          <Link className="btn primary" to={`/${role}/habilitacao/novo`}>
            <Icon name="plus" /> Habilitar estocador
          </Link>
        </div>
      </section>

      <form className="filters-card" onSubmit={(e) => e.preventDefault()}>
        <div className="filters-header">
          <button type="button" className="filters-toggle" onClick={() => setFiltersExpanded((v) => !v)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d={filtersExpanded ? "M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" : "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"}/>
            </svg>
            <span className="filters-title">Filtros</span>
            {activeFilterCount > 0 && <span className="filter-count-badge">{activeFilterCount}</span>}
          </button>
          <div className="filters-header-actions">
            <button type="button" className="btn-search">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              Pesquisar
            </button>
            <button type="button" className="btn-clear" onClick={clearFilters}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
              Limpar
            </button>
          </div>
        </div>
        {filtersExpanded && (
          <div className="filters-body">
            <div className="filter-row filter-row--full">
              <div className="search-field filter-field">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                <input
                  placeholder="Buscar por nome, documento ou município..."
                  value={searchH}
                  onChange={(e) => setSearchH(e.target.value)}
                />
              </div>
            </div>
            <div className="filter-row">
              <select className="filter-field" value={filterPerfilH} onChange={(e) => setFilterPerfilH(e.target.value)}>
                <option>Todos os perfis</option>
                {perfilOptions.map((p) => (
                  <option key={p} value={p}>{labelPerfil(p)}</option>
                ))}
              </select>
              <select className="filter-field" value={filterCanalH} onChange={(e) => setFilterCanalH(e.target.value)}>
                <option>Todos os canais</option>
                <option>Ligado no novo</option>
                <option>Portal Antigo</option>
              </select>
              <select className="filter-field" value={filterSituacaoH} onChange={(e) => setFilterSituacaoH(e.target.value)}>
                <option>Todas as situações</option>
                <option>Ativos</option>
                <option>Suspensos</option>
              </select>
            </div>
          </div>
        )}
      </form>

      {viewMode === "list" ? (
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Estocador</th>
              <th>Perfil</th>
              <th>Canal de operação</th>
              <th>Situação</th>
              <th>Proveniência do cadastro</th>
              <th>Município</th>
              <th className="th-actions">Ações</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((h) => (
              <tr key={h.name}>
                <td className="range-cell">
                  <strong>{h.name}</strong>
                  <span>{h.doc}</span>
                </td>
                <td>
                  <Badge tone="neutral">{labelPerfil(h.perfil)}</Badge>
                </td>
                <td>
                  <Badge tone={h.canal === "NOVO" ? "blue" : "yellow"}>
                    {h.canal === "NOVO" ? "Ligado no novo" : "Portal Antigo"}
                  </Badge>
                </td>
                <td>
                  <Badge tone={h.active ? "green" : "red"}>
                    {h.active ? "Ativo" : "Suspenso"}
                  </Badge>
                </td>
                <td>{h.origem}</td>
                <td>{h.city}</td>
                <td className="td-actions">
                  <div className="action-cell">
                    {h.canal === "ANTIGO" && (
                      <button className="text-btn" onClick={() => abrirLigacao(h)}>
                        Ligar no novo
                      </button>
                    )}
                    <button className="text-btn" onClick={() => navigate(`/${role}/habilitacao/estocador/${encodeURIComponent(h.name)}`)}>
                      Detalhes
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <div className="empty">
                    <div>
                      <Icon name="alert" size={27} />
                    </div>
                    <strong>Nenhum estocador neste filtro</strong>
                    <span>Ajuste os filtros ou habilite um novo titular.</span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      ) : (
        <div className="grid-cards">
          {rows.map((h) => (
            <div key={h.name} className="grid-card">
              <div className="grid-card-accent" style={{ background: h.canal === "NOVO" ? "linear-gradient(90deg, #2196f3, #64b5f6)" : "linear-gradient(90deg, #e65100, #ffb74d)" }}></div>
              <div className="grid-card-body">
                <div className="grid-card-header">
                  <span className="categoria-badge" style={{ background: "#e8f5e9", color: "#2e7d32" }}>
                    {labelPerfil(h.perfil)}
                  </span>
                </div>
                <div className="grid-card-title">{h.name}</div>
                <div className="grid-card-date">{h.doc} · {h.city}</div>
                <div className="grid-card-divider"></div>
                <div className="grid-card-info">
                  <div className="grid-card-info-row">
                    <span>Canal: <strong>{h.canal === "NOVO" ? "Ligado no novo" : "Portal Antigo"}</strong></span>
                  </div>
                  <div className="grid-card-info-row">
                    <span>Proveniência: <strong>{h.origem}</strong></span>
                  </div>
                </div>
                <div className="grid-card-footer">
                  <div className="grid-card-tag">
                    <span className="tag-label">Situação</span>
                    <span className="tag-value" style={h.active ? { color: "#2e7d32" } : { color: "#e65100" }}>{h.active ? "Ativo" : "Suspenso"}</span>
                  </div>
                  <div className="grid-card-tag grid-card-tag--num">
                    {h.canal === "ANTIGO" && (
                      <button className="text-btn" onClick={() => abrirLigacao(h)}>
                        Ligar no novo
                      </button>
                    )}
                    <button className="text-btn" onClick={() => navigate(`/${role}/habilitacao/estocador/${encodeURIComponent(h.name)}`)}>
                      Detalhes
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="panel-foot">
        <span>Exibindo {rows.length} de {holderList.length} estocadores</span>
      </div>

      {ligar && (
        <ModalShell
          title="Ligar titular no novo"
          subtitle={`${ligar.name} · ${ligar.doc}`}
          onClose={() => {
            setLigar(null);
            setLigarPre(null);
          }}
        >
          <div className="modal-body atend-modal">
            <div className="segmented atend-mode-toggle">
              <button
                className={ligarModo === "AGENDAR" ? "selected" : ""}
                onClick={() => {
                  setLigarModo("AGENDAR");
                  setLigarPasso(1);
                }}
              >
                Agendar janela
              </button>
              <button className={ligarModo === "AGORA" ? "selected" : ""} onClick={() => setLigarModo("AGORA")}>
                Ligar agora (direto)
              </button>
            </div>
            {ligarModo === "AGORA" && (
              <>
                <p className="modal-copy">
                  A ligação acontece <strong>agora, nesta sessão</strong> — sem janela agendada.
                  Use apenas com o ator ciente: ele para de operar no Portal Antigo no ato (o
                  bloqueio é imediato pela leitura do estado — ADR-038). Mesmos guardas do fluxo
                  agendado: pedidos em curso checados no ato, inventário + virada na{" "}
                  <strong>mesma transação</strong>, divergência aborta a tentativa (CR-023).
                </p>
                <div className="allocation-note">
                  <Icon name="box" />
                  <div>
                    <span>INVENTÁRIO INLINE — CONTAGEM ATUAL DO ESTADO ÚNICO</span>
                    <strong>
                      {contagemAtor(ligar).custodias} custódias abertas ·{" "}
                      {contagemAtor(ligar).itens.toLocaleString("pt-BR")} brincos
                    </strong>
                  </div>
                </div>
                {contagemAtor(ligar).custodias === 0 && (
                  <p className="modal-copy">
                    Nenhuma custódia aberta — ligação trivial, sem conferência de volume.
                  </p>
                )}
              </>
            )}
            {ligarModo === "AGENDAR" && (
            <>
            <div className="segmented atend-mode-toggle">
              <button className={ligarPasso === 1 ? "selected" : ""} onClick={() => setLigarPasso(1)}>
                1 · Agendar
              </button>
              <button className={ligarPasso === 2 ? "selected" : ""} onClick={() => setLigarPasso(2)}>
                2 · Inventário pré
              </button>
              <button className={ligarPasso === 3 ? "selected" : ""} onClick={() => setLigarPasso(3)}>
                3 · Ligar
              </button>
            </div>
            {ligarPasso === 1 && (
              <>
                <p className="modal-copy">
                  Agende a janela de ligação — na data marcada, o ator para de operar no Portal
                  Antigo para o inventário e a virada. O estoque é o{" "}
                  <strong>mesmo estado</strong>: nada é migrado ou duplicado.
                </p>
                <label className="scan-input">
                  <span>DATA DA JANELA</span>
                  <div>
                    <input
                      type="date"
                      value={ligarJanela}
                      onChange={(e) => setLigarJanela(e.target.value)}
                    />
                  </div>
                </label>
              </>
            )}
            {ligarPasso === 2 && (
              <>
                <p className="modal-copy">
                  Inventário prévio do estoque do ator no estado único — a contagem que será
                  conferida na ligação.
                </p>
                <div className="allocation-note">
                  <Icon name="box" />
                  <div>
                    <span>CONTAGEM DO ESTADO ÚNICO</span>
                    <strong>
                      {contagemAtor(ligar).custodias} custódias abertas ·{" "}
                      {contagemAtor(ligar).itens.toLocaleString("pt-BR")} brincos
                    </strong>
                  </div>
                </div>
                {contagemAtor(ligar).custodias === 0 && (
                  <p className="modal-copy">
                    Nenhuma custódia aberta — a ligação é direta, sem conferência de volume.
                  </p>
                )}
              </>
            )}
            {ligarPasso === 3 && (
              <>
                <p className="modal-copy">
                  A ligação opera o ator exclusivamente pelo novo e bloqueia o Portal Antigo (o
                  bloqueio é por leitura do estado do ator). A contagem é{" "}
                  <strong>recontada automaticamente</strong> no mesmo ato: idêntica ao
                  inventário pré, nada migrou; divergente, a ligação é revertida.
                </p>
                <div className="allocation-note">
                  <Icon name="check" />
                  <div>
                    <span>INVENTÁRIO PRÉ REGISTRADO</span>
                    <strong>
                      {ligarPre
                        ? `${ligarPre.custodias} custódias · ${ligarPre.itens.toLocaleString("pt-BR")} itens`
                        : "sem inventário registrado"}
                    </strong>
                  </div>
                </div>
              </>
            )}
            </>
            )}
          </div>
          <div className="modal-actions">
            {ligarModo === "AGENDAR" && ligarPasso > 1 && (
              <button className="btn secondary" onClick={() => setLigarPasso(ligarPasso === 3 ? 2 : 1)}>
                Voltar
              </button>
            )}
            <button className="btn secondary" onClick={() => { setLigar(null); setLigarPre(null); }}>
              Cancelar
            </button>
            {ligarModo === "AGORA" && (
              <button className="btn primary" onClick={confirmarLigacao}>
                Ligar agora
              </button>
            )}
            {ligarModo === "AGENDAR" && ligarPasso === 1 && (
              <button
                className="btn primary"
                disabled={!ligarJanela}
                onClick={() => {
                  registraEventoTransicao(
                    ligar.name,
                    "Agendamento",
                    `janela em ${ligarJanela.split("-").reverse().join("/")}`,
                  );
                  setLigarPasso(2);
                }}
              >
                Agendar janela
              </button>
            )}
            {ligarModo === "AGENDAR" && ligarPasso === 2 && (
              <button
                className="btn primary"
                onClick={() => {
                  const c = contagemAtor(ligar);
                  setLigarPre(c);
                  registraEventoTransicao(
                    ligar.name,
                    "Inventário pré",
                    `${c.custodias} custódias · ${c.itens.toLocaleString("pt-BR")} itens`,
                  );
                  setLigarPasso(3);
                }}
              >
                Conferir contagem
              </button>
            )}
            {ligarModo === "AGENDAR" && ligarPasso === 3 && (
              <button
                className="btn primary"
                disabled={!ligarPre}
                title={ligarPre ? undefined : "Confira a contagem antes de ligar"}
                onClick={confirmarLigacao}
              >
                Confirmar ligação
              </button>
            )}
          </div>
        </ModalShell>
      )}
      </div>
  );
}

// IMPACTO DA MUDANÇA — preview ao vivo no editor de célula (candidato (i) da análise
// support/MATRIZ-IMPLICACOES-CRUZADAS.md §8 — "aviso no editor", aqui ANTES de salvar).
// Helpers PURAMENTE DERIVADOS: o avaliador de verdade segue sendo avaliarCoerenciaMatriz
// (dominio.ts — reUSADO, intocado); a interseção abaixo só ESPELHA a mecânica de
// candidatosDestino (mesma regra RN-033) para listar os pares que nascem/morrem entre
// dois estados da matriz — sem fonte paralela de verdade.
// ─────────────────────────────────────────────────────────────────────────────

// Um par da interseção que morre/nasce/fica condicional com a mudança — apresentação
// CONCRETA do que a prosa antiga dizia: "Loja → Produtor (Venda): ✗ morre". A `nota`
// carrega o porquê mecânico (sai/reentra da interseção RN-033; condição do I2) para tooltip.
type ParImpacto = {
  remetente: string;
  destino: string;
  estado: "morre" | "nasce" | "condicional";
  nota: string;
};

// Pares do movimento editado agrupados para o bloco do preview — só movimento com
// par mudando gera bloco; pares inalterados ficam de fora (só a contagem discreta)
type ImpactoFluxos = {
  movimento: string;
  pares: ParImpacto[];
  inalterados: number;
};

// Superfície (tela/fluxo derivado) afetada — chip curto ("Venda: compradores saem")
// com o detalhe honesto (nuance ausente×desabilitado, referências RN/CR) no tooltip
type SuperficieImpacto = {
  tela: string;
  icone: string;
  acao: string;
  detalhe: string;
};

type ImpactoMudanca = {
  escopoVazio: boolean;
  rascunhoIgual: boolean;
  novas: ReturnType<typeof avaliarCoerenciaMatriz>;
  resolvidas: ReturnType<typeof avaliarCoerenciaMatriz>;
  superficies: SuperficieImpacto[];
  fluxos: ImpactoFluxos | null;
};

// Identidade estável de uma incoerência para o diff antes × depois — o motor é puro
// (mesmo estado, mesma lista), então classe + movimento + título determinam o achado
function chaveIncoerencia(inc: { classe: string; movimento: string; titulo: string }): string {
  return `${inc.classe}|${inc.movimento}|${inc.titulo}`;
}

// Pares vivos (interseção RN-033) de um movimento — mesma mecânica da candidatosDestino
// (dominio.ts): alvos do ESCOPO da origem × DESTINO de cada candidato (LIVRE aceita;
// BLOQUEIO nega; ESCOPO só com o remetente nos alvos). Fábrica nunca é contraparte (CR-013);
// o próprio perfil entra só quando o escopo o declara (titular↔titular — RN-030). Perda e
// Animal Identificado não passam aqui: sem contraparte por construção (mesmo recorte do
// motor — PERFIS §3.5/3.6).
function paresVivosDoMovimento(
  regras: Record<string, PerfilRegras>,
  movimento: string,
): string[] {
  const perfis = Object.keys(regras);
  const pares: string[] = [];
  for (const p of perfis) {
    const origem = regras[p]?.[movimento]?.origem;
    const tipo = origem?.tipo ?? "LIVRE";
    if (tipo === "BLOQUEIO") continue;
    const alvosEscopo = tipo === "ESCOPO" ? (origem?.alvos ?? []) : null;
    for (const c of perfis) {
      if (c === "FABRICA") continue;
      if (c === p) {
        if (!alvosEscopo || !alvosEscopo.includes(p)) continue;
      } else if (alvosEscopo && !alvosEscopo.includes(c)) continue;
      const destino = regras[c]?.[movimento]?.destino;
      const tipoDestino = destino?.tipo ?? "LIVRE";
      if (tipoDestino === "BLOQUEIO") continue;
      if (tipoDestino === "ESCOPO" && !(destino?.alvos ?? []).includes(p)) continue;
      pares.push(`${p}→${c}`);
    }
  }
  return pares;
}

// RN-013 (ADR-038): painel de acompanhamento da adoção — censo, progresso e trilha de transição
function ProfilesPanel({
  notify,
  perfis,
  setPerfis,
  regras,
  setRegras,
  registraAuditoria,
}: {
  notify: (m: string) => void;
  perfis: PerfilCatalogo[];
  setPerfis: React.Dispatch<React.SetStateAction<PerfilCatalogo[]>>;
  regras: Record<string, PerfilRegras>;
  setRegras: React.Dispatch<React.SetStateAction<Record<string, PerfilRegras>>>;
  registraAuditoria: (entry: AuditoriaMatrizRow) => void;
}) {
  const profiles = perfis;
  const rules = regras;
  const movements = perfilMovimentos;
  const [selected, setSelected] = useState("LOJA_AGROPECUARIA");
  const [editor, setEditor] = useState<{ movement: string; side: "origem" | "destino" } | null>(null);
  const [novoPerfilOpen, setNovoPerfilOpen] = useState(false);
  const [novoNome, setNovoNome] = useState("");
  const [novoDesc, setNovoDesc] = useState("");
  const [apagarAlvo, setApagarAlvo] = useState<{ code: string; label: string; holders: number } | null>(null);
  const [substituto, setSubstituto] = useState("");
  const labelDe = (code: string) => profiles.find((p) => p.code === code)?.label ?? labelPerfil(code);
  // Atores de estado (titulares fixos do sistema) não são apagáveis — só perfis configuráveis
  const atoresEstado = ["SEAPI", "FABRICA", "PRODUTOR"];
  function criarPerfil() {
    const nome = novoNome.trim();
    if (!nome) {
      notify("Informe o nome do novo perfil.");
      return;
    }
    const code = nome
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toUpperCase();
    if (!code) {
      notify("O nome precisa ter letras ou números.");
      return;
    }
    if (profiles.some((p) => p.code === code)) {
      notify("Já existe um perfil com esse nome — escolha outro.");
      return;
    }
    setPerfis((ps) => [
      ...ps,
      { code, desc: novoDesc.trim() || "Perfil criado pela SEAPI", holders: 0, label: nome },
    ]);
    const regrasNovas: Record<string, { origem: RegraFluxo; destino: RegraFluxo }> = {};
    for (const movement of perfilMovimentos)
      regrasNovas[movement] = { origem: { tipo: "LIVRE" }, destino: { tipo: "LIVRE" } };
    setRegras((current) => ({ ...current, [code]: regrasNovas }));
    setSelected(code);
    setNovoPerfilOpen(false);
    notify(`Perfil "${nome}" criado — postura padrão livre; ajuste as regras na matriz.`);
  }
  function confirmarApagar() {
    if (!apagarAlvo) return;
    const destino = substituto ? profiles.find((p) => p.code === substituto) : null;
    if (apagarAlvo.holders > 0 && !destino) {
      notify("Escolha o perfil substituto dos estocadores vinculados.");
      return;
    }
    setPerfis((ps) =>
      ps
        .filter((p) => p.code !== apagarAlvo.code)
        .map((p) =>
          destino && p.code === destino.code ? { ...p, holders: p.holders + apagarAlvo.holders } : p,
        ),
    );
    setRegras((current) => {
      const next = { ...current };
      delete next[apagarAlvo.code];
      return next;
    });
    if (selected === apagarAlvo.code) setSelected(destino ? destino.code : "LOJA_AGROPECUARIA");
    setApagarAlvo(null);
    notify(
      destino
        ? `Perfil "${apagarAlvo.label}" apagado — ${apagarAlvo.holders} ${
            apagarAlvo.holders === 1 ? "estocador transferido" : "estocadores transferidos"
          } para "${labelDe(destino.code)}".`
        : `Perfil "${apagarAlvo.label}" apagado.`,
    );
  }
  const [draft, setDraft] = useState<{
    alvosTipo: "LIVRE" | "BLOQUEIO" | "ESCOPO";
    alvos: string[];
    exigeAprovacao: boolean;
    aprovador: "SEAPI" | "DESTINO";
    exigeLeitor: boolean;
  }>({ alvosTipo: "LIVRE", alvos: [], exigeAprovacao: false, aprovador: "DESTINO", exigeLeitor: false });
  // Fluxo do editor em 2 PASSOS — 1 Restrição (apenas os CONTROLES) → Prosseguir →
  // 2 Confirmação (resumo do que será salvo + impacto derivado do draft vigente) →
  // Salvar restrição. O impacto é LIVE: recalcula do rascunho a cada render — Voltar,
  // ajustar e Prosseguir reflete o novo estado na conferência (sem snapshot/congelamento).
  const [editorPasso, setEditorPasso] = useState<1 | 2>(1);
  function abrirEditor(movement: string, side: "origem" | "destino") {
    const regra = rules[selected][movement][side];
    setDraft({
      alvosTipo: regra.tipo === "BLOQUEIO" ? "BLOQUEIO" : regra.tipo === "ESCOPO" ? "ESCOPO" : "LIVRE",
      alvos: regra.alvos ? [...regra.alvos] : [],
      exigeAprovacao: !!regra.aprovacao,
      aprovador: regra.aprovacao?.aprovador ?? "DESTINO",
      exigeLeitor: !!regra.exigeLeitor,
    });
    setEditor({ movement, side });
    setEditorPasso(1);
  }
  // A RegraFluxo que o rascunho atual produz — fonte única do Salvar E do preview de impacto
  // (o preview tem que calcular sobre EXATAMENTE o que o Salvar gravaria)
  function regraDoDraft(): RegraFluxo {
    const aprov = draft.exigeAprovacao ? { aprovador: draft.aprovador } : null;
    return draft.alvosTipo === "BLOQUEIO"
      ? { tipo: "BLOQUEIO" }
      : draft.alvosTipo === "ESCOPO"
        ? { tipo: "ESCOPO", alvos: [...draft.alvos], aprovacao: aprov, exigeLeitor: draft.exigeLeitor }
        : { tipo: "LIVRE", aprovacao: aprov, exigeLeitor: draft.exigeLeitor };
  }
  // Salvável = a MESMA condição do salvarEditor (ESCOPO exige ≥ 1 alvo): o Prosseguir
  // desabilita já no passo 1 e o title do botão explica o porquê. CR-040: no DESTINO,
  // aprovação × leitor é composição proibida (o recebimento tem um modo de conclusão —
  // decisão OU leitura); a UI impede marcar as duas — o flag aqui cobre o estado composto
  // legado (célula persistida antes da regra, carregada do IndexedDB).
  const destinoComposta = editor?.side === "destino" && draft.exigeAprovacao && draft.exigeLeitor;
  const rascunhoSalvavel =
    !(draft.alvosTipo === "ESCOPO" && draft.alvos.length === 0) && !destinoComposta;
  function salvarEditor() {
    if (!editor) return;
    if (draft.alvosTipo === "ESCOPO" && draft.alvos.length === 0) {
      notify("Selecione ao menos um ator para o escopo — ou use Livre/Bloqueado.");
      return;
    }
    // CR-040: célula DESTINO não admite aprovação × exigência de leitor compostas — o
    // recebimento tem UM modo de conclusão: decisão (aprovação), leitura ou aceite livre.
    // A UI já torna as flags excludentes no destino; o bloqueio aqui é a válvula final
    // (draft montado de célula legada composta). No lado ORIGEM a composição segue válida.
    if (editor.side === "destino" && draft.exigeAprovacao && draft.exigeLeitor) {
      notify(
        "No recebimento, aprovação e exigência de leitor são excludentes — o recebimento tem um modo de conclusão: decisão (aprovação) OU leitura. Desmarque uma das duas para salvar (CR-040).",
      );
      return;
    }
    const nova = regraDoDraft();
    const anterior = rules[selected][editor.movement][editor.side];
    if (JSON.stringify(anterior) !== JSON.stringify(nova)) {
      // RN-029: rastro imutável de toda alteração de restrição — usuário, quando, célula, anterior → nova
      registraAuditoria({
        data: new Date().toLocaleString("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        }),
        usuario: "seapi.fiscal",
        perfil: labelDe(selected),
        celula: `${editor.movement} · ${editor.side === "origem" ? "Enviar" : "Receber"}`,
        de: regraLabel(anterior, editor.side),
        para: regraLabel(nova, editor.side),
      });
    }
    setRegras((current) => ({
      ...current,
      [selected]: {
        ...current[selected],
        [editor.movement]: { ...current[selected][editor.movement], [editor.side]: nova },
      },
    }));
    setEditor(null);
    setEditorPasso(1);
    notify("Restrição atualizada — efeito prospectivo: lançamentos já registrados não são revalidados.");
  }
  // Fecha o editor zerando o fluxo de 2 passos (Escape, backdrop e Cancelar passam aqui)
  function fecharEditor() {
    setEditor(null);
    setEditorPasso(1);
  }
  // Prosseguir (passo 1 → 2): sem snapshot — o impacto do passo 2 é DERIVADO do draft
  // vigente no render; se o operador voltar, ajustar e prosseguir, o resumo reflete.
  function prosseguirEditor() {
    if (!editor || !rascunhoSalvavel) return;
    setEditorPasso(2);
  }
  // ── IMPACTO DA MUDANÇA — preview ao vivo (candidato (i) de MATRIZ-IMPLICACOES-CRUZADAS §8):
  // aplica o rascunho atual sobre a matriz VIGENTE sem salvar → diff do motor de coerência
  // (incoerências NOVAS × RESOLVIDAS) + superfícies derivadas das telas/fluxos (RN-033,
  // RN-014, RN-023). Recalcula a cada mudança no rascunho (o estado `draft` dispara o render);
  // o preview não salva nada e não gera rastro RN-029 — o rastro continua registrado só no
  // Salvar, para a célula efetivamente gravada.
  const impacto: ImpactoMudanca | null = (() => {
    if (!editor) return null;
    const regraAntes = rules[selected][editor.movement][editor.side];
    const regraNova = regraDoDraft();
    const rascunhoIgual = JSON.stringify(regraAntes) === JSON.stringify(regraNova);
    if (draft.alvosTipo === "ESCOPO" && draft.alvos.length === 0) {
      return { escopoVazio: true, rascunhoIgual, novas: [], resolvidas: [], superficies: [], fluxos: null };
    }
    const regrasDraft: Record<string, PerfilRegras> = {
      ...rules,
      [selected]: {
        ...rules[selected],
        [editor.movement]: { ...rules[selected][editor.movement], [editor.side]: regraNova },
      },
    };
    // Diff de coerência: motor rodado sobre a matriz atual × sobre o draft (mesma função
    // do painel "Coerência da matriz" — nada de segunda opinião)
    const antes = avaliarCoerenciaMatriz(rules);
    const depois = avaliarCoerenciaMatriz(regrasDraft);
    const chavesAntes = new Set(antes.map(chaveIncoerencia));
    const chavesDepois = new Set(depois.map(chaveIncoerencia));
    const novas = depois.filter((i) => !chavesAntes.has(chaveIncoerencia(i)));
    const resolvidas = antes.filter((i) => !chavesDepois.has(chaveIncoerencia(i)));
    // Superfícies derivadas — papéis vêm do catálogo (TIPOS_ATOR); perfis customizados sem
    // papel usam o rótulo do perfil e não geram superfícies de papel
    const papel = TIPOS_ATOR.find((t) => t.perfil === selected);
    const nomeSuperficie = papel ? papel.label : labelDe(selected);
    const sup: SuperficieImpacto[] = [];
    if (editor.side === "origem" && papel?.id !== "fabrica") {
      // Card na Enviar Brincos — mesmo recorte da tela (Animal Identificado não é declarado
      // nela); a fábrica não recebe a tela (ENVIO_FABRICA fora da matriz — CR-013).
      // RN-033: o movimento sai/volta do acesso por AUSÊNCIA do card — nuance preservada
      // no detalhe do chip, não na copy visível.
      const visiveis = (rs: Record<string, PerfilRegras>) =>
        movimentosEnvioDoPerfil(selected, rs).filter((m) => m !== "Animal Identificado");
      const antesVisivel = visiveis(rules).includes(editor.movement);
      const depoisVisivel = visiveis(regrasDraft).includes(editor.movement);
      if (antesVisivel && !depoisVisivel)
        sup.push({
          tela: "Enviar Brincos",
          icone: "transfer",
          acao: `card "${editor.movement}" sai`,
          detalhe: `Enviar Brincos · ${nomeSuperficie}: o card "${editor.movement}" sai da declaração de envio — o movimento sai do acesso (ausente, não desabilitado — RN-033).`,
        });
      if (!antesVisivel && depoisVisivel)
        sup.push({
          tela: "Enviar Brincos",
          icone: "transfer",
          acao: `card "${editor.movement}" volta`,
          detalhe: `Enviar Brincos · ${nomeSuperficie}: o card "${editor.movement}" volta a aparecer na declaração de envio (RN-033).`,
        });
    }
    if (papel) {
      // Opção "Envio" do "Novo lançamento" na tela de Lançamentos (Recebimento é guarda de
      // papel, não de célula — não muda com a edição)
      const antesEnvio = podeEnviarPapel(papel.id, rules);
      const depoisEnvio = podeEnviarPapel(papel.id, regrasDraft);
      if (antesEnvio && !depoisEnvio)
        sup.push({
          tela: "Lançamentos",
          icone: "plus",
          acao: `opção "Envio" sai`,
          detalhe: `Lançamentos · ${papel.label}: a opção "Envio" some do botão "Novo lançamento" — sem nenhum Enviar vivo, o papel perde a declaração (RN-033).`,
        });
      if (!antesEnvio && depoisEnvio)
        sup.push({
          tela: "Lançamentos",
          icone: "plus",
          acao: `opção "Envio" volta`,
          detalhe: `Lançamentos · ${papel.label}: a opção "Envio" volta ao botão "Novo lançamento" (RN-033).`,
        });
    }
    if (regraAntes.tipo !== "BLOQUEIO" && regraNova.tipo !== "BLOQUEIO") {
      // Fila de aprovações (RN-023) — pendência nasce/para de nascer/muda o decididor
      const aprovAntes = regraAntes.aprovacao ?? null;
      const aprovDepois = regraNova.aprovacao ?? null;
      const quemAprova = (a: { aprovador: "SEAPI" | "DESTINO" }) =>
        a.aprovador === "DESTINO" ? "o próprio destinatário do lançamento" : "a SEAPI";
      if (!aprovAntes && aprovDepois)
        sup.push({
          tela: "Pendências",
          icone: "history",
          acao: `fila de ${editor.movement} passa a nascer`,
          detalhe: `Pendências · ${nomeSuperficie}: os lançamentos de ${editor.movement} passam a nascer na fila de aprovações — decisão de ${quemAprova(aprovDepois)}, com brinco reservado até a decisão (RN-023).`,
        });
      if (aprovAntes && !aprovDepois)
        sup.push({
          tela: "Pendências",
          icone: "history",
          acao: `fila de ${editor.movement} para de nascer`,
          detalhe: `Pendências · ${nomeSuperficie}: a fila de aprovações para de nascer para ${editor.movement} — o lançamento volta a executar direto (RN-023).`,
        });
      if (aprovAntes && aprovDepois && aprovAntes.aprovador !== aprovDepois.aprovador)
        sup.push({
          tela: "Pendências",
          icone: "history",
          acao:
            aprovDepois.aprovador === "DESTINO"
              ? `decididor muda para o destinatário`
              : `decididor muda para a SEAPI`,
          detalhe: `Pendências · ${nomeSuperficie}: o decididor das pendências de ${editor.movement} muda para ${quemAprova(aprovDepois)} (RN-023).`,
        });
      // Flag de leitor — a tela afetada entra/sai em modo leitor (CR-033 envio · CR-031 recebimento)
      const leitorAntes = regraAntes.exigeLeitor ?? false;
      const leitorDepois = regraNova.exigeLeitor ?? false;
      if (leitorAntes !== leitorDepois) {
        const telaCurta =
          editor.side === "origem"
            ? `declaração de ${editor.movement}`
            : `recebimento de ${editor.movement}`;
        const rn = editor.side === "origem" ? "RN-012/CR-033" : "RN-012/CR-031";
        const redundante = editor.movement === "Venda" && editor.side === "origem";
        sup.push({
          tela: "Leitor",
          icone: "scan",
          acao: leitorDepois
            ? `${telaCurta} passa a exigir leitor`
            : `${telaCurta} deixa de exigir leitor`,
          detalhe: leitorDepois
            ? `Leitor · ${nomeSuperficie}: ${telaCurta} passa a exigir leitor — entrada manual desabilitada na tela (${
                redundante
                  ? "redundante — a venda já exige leitura individual, RN-009/RN-012"
                  : rn
              }).`
            : `Leitor · ${nomeSuperficie}: ${telaCurta} deixa de exigir leitor — a tela volta ao fluxo manual (${rn}).`,
        });
      }
    }
    if (editor.movement === "Venda") {
      // Compradores da venda — passo "Comprador" do Enviar brincos derivado da matriz
      // (mesma consulta — RN-033/CR-026; 09/12: a venda é inline, sem tela dedicada)
      const vendaAntes = consultaVendaDaLoja(rules, profiles);
      const vendaDepois = consultaVendaDaLoja(regrasDraft, profiles);
      if (vendaAntes.bloqueada !== vendaDepois.bloqueada)
        sup.push({
          tela: "Enviar brincos",
          icone: "sale",
          acao: vendaDepois.bloqueada ? `venda desabilitada` : `venda volta a habilitar`,
          detalhe: `Enviar brincos · papel Loja: a venda ${
            vendaDepois.bloqueada
              ? "fica desabilitada — nenhum comprador elegível pela interseção (RN-033)"
              : "volta a ficar habilitada (RN-033)"
          }.`,
        });
      const saem = vendaAntes.compradores.filter(
        (c) => !vendaDepois.compradores.some((d) => d.code === c.code),
      );
      const entram = vendaDepois.compradores.filter(
        (c) => !vendaAntes.compradores.some((d) => d.code === c.code),
      );
      if (saem.length > 0)
        sup.push({
          tela: "Enviar brincos",
          icone: "sale",
          acao: `compradores: ${saem.map((c) => c.label).join(", ")} ${saem.length === 1 ? "sai" : "saem"}`,
          detalhe: `Enviar brincos · papel Loja: ${saem.map((c) => c.label).join(", ")} ${saem.length === 1 ? "sai" : "saem"} do passo "Comprador" (RN-033/CR-026).`,
        });
      if (entram.length > 0)
        sup.push({
          tela: "Enviar brincos",
          icone: "sale",
          acao: `compradores: ${entram.map((c) => c.label).join(", ")} ${entram.length === 1 ? "entra" : "entram"}`,
          detalhe: `Enviar brincos · papel Loja: ${entram.map((c) => c.label).join(", ")} ${entram.length === 1 ? "entra" : "entram"} no passo "Comprador" (RN-033/CR-026).`,
        });
    }
    if (editor.movement === "Abastecimento" && editor.side === "destino") {
      // Pedidos ao estoque central (RN-014) — Receber · Abastecimento sustenta o término
      const bloqueadoAntes = regraAntes.tipo === "BLOQUEIO";
      const bloqueadoDepois = regraNova.tipo === "BLOQUEIO";
      if (bloqueadoDepois && !bloqueadoAntes) {
        sup.push({
          tela: "Pedidos",
          icone: "request",
          acao: `pedidos ficam sem término`,
          detalhe: `Pedidos · ${nomeSuperficie}: pedidos ao estoque central ficam sem término — presos em ENVIADO (RN-014); envio direto da fábrica sem confirmação (RN-017); adoção comprometida (RN-013/032).`,
        });
        sup.push({
          tela: "Recebimento",
          icone: "box",
          acao: `recebimento indisponível`,
          detalhe: `Recebimento · ${nomeSuperficie}: o recebimento fica indisponível — ausente do acesso, não desabilitado (RN-033/CR-031).`,
        });
      }
      if (!bloqueadoDepois && bloqueadoAntes) {
        sup.push({
          tela: "Recebimento",
          icone: "box",
          acao: `recebimento volta`,
          detalhe: `Recebimento · ${nomeSuperficie}: o recebimento volta a ficar disponível — pedidos RN-014 voltam a ter término e o envio direto (RN-017) volta a ser confirmável.`,
        });
      }
    }
    // Pares da interseção que nascem/morrem com a mudança (RN-033) — Perda, Animal
    // Identificado e Cancelado (CR-045) não passam (sem contraparte por construção —
    // mesmo recorte do motor). Mesma mecânica de sempre (paresVivosDoMovimento sobre
    // vigente × draft, diff por chave) — agora como DADOS estruturados para a tabela de
    // pares, sem prosa.
    let fluxos: ImpactoFluxos | null = null;
    if (
      editor.movement !== "Perda" &&
      editor.movement !== "Animal Identificado" &&
      editor.movement !== "Cancelado"
    ) {
      const paresAntes = paresVivosDoMovimento(rules, editor.movement);
      const paresDepois = paresVivosDoMovimento(regrasDraft, editor.movement);
      const pares: ParImpacto[] = [];
      for (const par of paresAntes) {
        if (!paresDepois.includes(par)) {
          const [remetente, destino] = par.split("→");
          pares.push({
            remetente,
            destino,
            estado: "morre",
            nota: `Sai da interseção dos dois lados — o par deixa de executar em ${editor.movement} (RN-033).`,
          });
        }
      }
      for (const par of paresDepois) {
        if (!paresAntes.includes(par)) {
          const [remetente, destino] = par.split("→");
          pares.push({
            remetente,
            destino,
            estado: "nasce",
            nota: `Reentra na interseção dos dois lados — o par volta a executar em ${editor.movement} (RN-033).`,
          });
        }
      }
      // Condicional (casos I2): par que o rascunho AUTORIZA pelo lado editado, mas o
      // contraparte ainda nega no próprio Receber — só vive se o contraparte ajustar.
      // Vem do achado I2 do próprio motor (novas) — sem segunda fonte de verdade.
      const vistas = new Set(pares.map((p) => `${p.remetente}→${p.destino}`));
      for (const inc of novas) {
        if (inc.classe !== "I2" || inc.movimento !== editor.movement) continue;
        const remetente = inc.celulas[0]?.perfil;
        const destino = inc.celulas[1]?.perfil;
        if (!remetente || !destino) continue;
        const chave = `${remetente}→${destino}`;
        if (vistas.has(chave)) continue;
        vistas.add(chave);
        pares.push({
          remetente,
          destino,
          estado: "condicional",
          nota: `Só executa se ${labelDe(destino)} passar a aceitar ${labelDe(remetente)} no Receber de ${editor.movement}.`,
        });
      }
      if (pares.length > 0) {
        fluxos = {
          movimento: editor.movement,
          pares,
          inalterados: paresAntes.filter((p) => paresDepois.includes(p)).length,
        };
      }
    }
    return { escopoVazio: false, rascunhoIgual, novas, resolvidas, superficies: sup, fluxos };
  })();
  // ── Bloco de IMPACTO do editor — render único, exibido SÓ no passo 2 (o passo 1 ficou
  // só com os CONTROLES — decisão do operador 04/12): o impacto é DERIVADO do draft
  // vigente (live) — recalcula a cada ajuste do rascunho, inclusive depois de
  // Voltar → ajustar → Prosseguir. Sem snapshot/congelamento: o diff (pares × novas ×
  // resolvidas × superfícies) vem sempre do impacto ao vivo.
  function blocoImpacto(im: ImpactoMudanca) {
    const pares = im.fluxos?.pares ?? [];
    const morrem = pares.filter((p) => p.estado === "morre").length;
    const nascem = pares.filter((p) => p.estado === "nasce").length;
    const condicionais = pares.filter((p) => p.estado === "condicional").length;
    const semEfeito =
      morrem + nascem + condicionais === 0 &&
      im.novas.length === 0 &&
      im.resolvidas.length === 0 &&
      im.superficies.length === 0;
    return (
      <div className="impacto">
        <div className="impacto-head">
          <Icon name="alert" size={16} />
          <strong>Impacto da mudança</strong>
          <span className="impacto-badge">
            resumo do impacto antes de salvar — Voltar para ajustar
          </span>
        </div>
        {im.escopoVazio ? (
          <div className="impacto-nota">
            <Icon name="alert" size={14} />
            <span>
              Selecione ao menos um ator no escopo — o preview calcula sobre o
              rascunho que será salvo, e a restrição só salva com o escopo
              preenchido.
            </span>
          </div>
        ) : semEfeito ? (
          <div className="impacto-nota">
            <Icon name="check" size={14} />
            <span>
              {im.rascunhoIgual
                ? "O rascunho está igual à célula atual — ajuste a restrição para ver o impacto ao vivo."
                : "Nenhum impacto cruzado além da célula editada — nenhuma interseção, fila ou superfície derivada muda."}
            </span>
          </div>
        ) : (
          <>
            {/* Sumário — a linha de impacto imediato, antes de qualquer lista */}
            <p className="impacto-resumo">
              Esta mudança{" "}
              {morrem === 0 && nascem === 0 && condicionais === 0 && (
                <b>não muda nenhum fluxo entre perfis</b>
              )}
              {morrem > 0 && (
                <b className="impacto-mata">
                  mata {morrem} {morrem === 1 ? "fluxo" : "fluxos"}
                </b>
              )}
              {morrem > 0 && (nascem > 0 || condicionais > 0) && " e "}
              {nascem > 0 && (
                <b className="impacto-nasce">
                  revive {nascem} {nascem === 1 ? "fluxo" : "fluxos"}
                </b>
              )}
              {nascem > 0 && condicionais > 0 && " e "}
              {condicionais > 0 && (
                <b className="impacto-condicional">
                  deixa {condicionais}{" "}
                  {condicionais === 1 ? "condicional" : "condicionais"}
                </b>
              )}
              {im.superficies.length > 0 && (
                <span className="impacto-telas">
                  {" "}· afeta {im.superficies.length}{" "}
                  {im.superficies.length === 1 ? "tela" : "telas"}
                </span>
              )}
            </p>

            {/* Pares concretos do movimento editado — quem morre, nasce, condiciona */}
            {im.fluxos && (
              <div className="impacto-bloco">
                <div className="impacto-bloco-head">
                  <strong>{im.fluxos.movimento}:</strong>
                  {morrem > 0 && (
                    <span className="impacto-mata">
                      {morrem} {morrem === 1 ? "fluxo morre" : "fluxos morrem"}
                    </span>
                  )}
                  {morrem > 0 && (nascem > 0 || condicionais > 0) && <span>·</span>}
                  {nascem > 0 && (
                    <span className="impacto-nasce">
                      {nascem} {nascem === 1 ? "nasce" : "nascem"}
                    </span>
                  )}
                  {nascem > 0 && condicionais > 0 && <span>·</span>}
                  {condicionais > 0 && (
                    <span className="impacto-condicional">
                      {condicionais}{" "}
                      {condicionais === 1 ? "condicional" : "condicionais"}
                    </span>
                  )}
                </div>
                <div className="impacto-pares">
                  {im.fluxos.pares.map((par, i) => (
                    <div
                      key={`par-${i}`}
                      className={`impacto-par ${par.estado}`}
                      title={par.nota}
                    >
                      <span className="impacto-par-marca">
                        {par.estado === "morre"
                          ? "✗"
                          : par.estado === "nasce"
                            ? "✓"
                            : "○"}
                      </span>
                      <span className="impacto-par-fluxo">
                        {labelDe(par.remetente)}
                        <span className="impacto-par-seta"> → </span>
                        {labelDe(par.destino)}
                      </span>
                      <span className="impacto-par-estado">
                        {par.estado === "morre"
                          ? "morre"
                          : par.estado === "nasce"
                            ? "nasce"
                            : "condicional"}
                      </span>
                      {par.estado === "condicional" && (
                        <span className="impacto-par-nota">{par.nota}</span>
                      )}
                    </div>
                  ))}
                </div>
                {im.fluxos.inalterados > 0 && (
                  <span className="impacto-inalterados">
                    {im.fluxos.inalterados}{" "}
                    {im.fluxos.inalterados === 1
                      ? "par inalterado"
                      : "pares inalterados"}
                  </span>
                )}
              </div>
            )}

            {/* Vereditos do motor — o que a mudança cria e o que conserta
                (a sigla I1/I2/I3 fica no tooltip — severidade fala pela cor) */}
            {im.novas.length > 0 && (
              <div className="impacto-bloco impacto-bloco-mata">
                <div className="impacto-bloco-head">
                  <span className="impacto-mata">
                    Cria {im.novas.length}{" "}
                    {im.novas.length === 1 ? "problema novo" : "problemas novos"}
                  </span>
                </div>
                {im.novas.map((inc, i) => (
                  <div
                    key={`nova-${i}`}
                    className="impacto-achado nova"
                    title={`Achado ${inc.classe} do motor de coerência — ${inc.motivo}`}
                  >
                    <span className="impacto-achado-titulo">{inc.titulo}.</span>
                    <span className="impacto-achado-motivo">{inc.motivo}</span>
                    <span className="impacto-achado-celulas">
                      {inc.celulas.map((c, j) => (
                        <span key={`nc-${i}-${j}`} className="impacto-celula-chip">
                          {labelDe(c.perfil)} · {c.lado === "origem" ? "Enviar" : "Receber"}
                        </span>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {im.resolvidas.length > 0 && (
              <div className="impacto-bloco impacto-bloco-nasce">
                <div className="impacto-bloco-head">
                  <span className="impacto-nasce">
                    Resolve {im.resolvidas.length}
                  </span>
                </div>
                {im.resolvidas.map((inc, i) => (
                  <div
                    key={`resolvida-${i}`}
                    className="impacto-achado resolvida"
                    title={`Achado ${inc.classe} do motor de coerência — ${inc.motivo}`}
                  >
                    <span className="impacto-achado-titulo">{inc.titulo}.</span>
                    <span className="impacto-achado-celulas">
                      {inc.celulas.map((c, j) => (
                        <span key={`rc-${i}-${j}`} className="impacto-celula-chip">
                          {labelDe(c.perfil)} · {c.lado === "origem" ? "Enviar" : "Receber"}
                        </span>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Telas e fluxos derivados — chips curtos; a nuance completa
                (ausente × desabilitado, quem decide) fica no tooltip */}
            {im.superficies.length > 0 && (
              <div className="impacto-bloco">
                <div className="impacto-bloco-head">
                  <span>Telas afetadas nos pares</span>
                </div>
                <div className="impacto-chips">
                  {im.superficies.map((s, i) => (
                    <span key={`sup-${i}`} className="impacto-chip" title={s.detalhe}>
                      <Icon name={s.icone} size={13} />
                      <b>{s.tela}:</b> {s.acao}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        <span className="impacto-rodape">
          Resumo derivado do rascunho vigente, antes de salvar — o Salvar grava exatamente
          esta restrição e registra o rastro RN-029 na auditoria.
        </span>
      </div>
    );
  }
  const selectedProfile = profiles.find((p) => p.code === selected)!;
  return (
    <div className="enable-layout">
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Perfis de estocador</h2>
            <p>Tipos extensíveis por configuração — sem restrição registrada, o perfil opera livre.</p>
          </div>
          <button
            className="btn primary pill"
            onClick={() => {
              setNovoNome("");
              setNovoDesc("");
              setNovoPerfilOpen(true);
            }}
          >
            <Icon name="plus" /> Novo perfil
          </button>
        </div>
        <div className="holder-list">
          {profiles.map((profile) => {
            const fixo = atoresEstado.includes(profile.code);
            return (
              <div
                key={profile.code}
                role="button"
                tabIndex={0}
                className={`holder-row ${selected === profile.code ? "selected" : ""}`}
                onClick={() => setSelected(profile.code)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setSelected(profile.code);
                }}
              >
                <div className="company-icon">{profile.code.slice(0, 2)}</div>
                <div>
                  <strong>{labelDe(profile.code)}</strong>
                  <span>{profile.desc}</span>
                </div>
                <span className="holder-count">
                  {profile.holders} {profile.holders === 1 ? "estocador" : "estocadores"}
                </span>
                <Icon name="chevron" size={15} />
                <button
                  className="del-btn"
                  title={
                    fixo
                      ? "Ator de estado do sistema — não pode ser apagado"
                      : "Apagar perfil"
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    if (fixo) {
                      notify(
                        `${labelDe(profile.code)} é um ator de estado do sistema e não pode ser apagado.`,
                      );
                      return;
                    }
                    setSubstituto(
                      profiles.find((p) => p.code !== profile.code)?.code ?? "",
                    );
                    setApagarAlvo({
                      code: profile.code,
                      label: labelDe(profile.code),
                      holders: profile.holders,
                    });
                  }}
                >
                  <Icon name="trash" size={14} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="audit-note">
          <Icon name="history" />
          <span>
            Perfil com estocadores vinculados não pode ser inativado — transfira-os para outro
            perfil antes. A configuração inicial vem como ponto de partida, e tudo aqui é editável
            pela SEAPI.
          </span>
        </div>
      </section>
      <aside className="panel attendant-panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">MATRIZ DE REGRAS DE FLUXO</span>
            <h2>{labelDe(selected)}</h2>
            <p>
              {selectedProfile.desc} · {selectedProfile.holders}{" "}
              {selectedProfile.holders === 1 ? "estocador vinculado" : "estocadores vinculados"}
            </p>
          </div>
          {/* CR-045: o botão "Salvar regras" saiu — era redundante (só exibia um aviso; nada
              era gravado aqui). As regras são gravadas AO SALVAR NO MODAL da célula (que
              valida, registra o rastro RN-029 e notifica o efeito prospectivo). */}
        </div>
        <div className="table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>Lançamento</th>
                <th>Receber</th>
                <th>Enviar</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((movement) => (
                <tr key={movement}>
                  <td>
                    <div className="movement-name">
                      <strong>{movement}</strong>
                      <InfoTip texto={movimentoDesc[movement] ?? ""} />
                    </div>
                  </td>
                  <td>
                    {celulaNaoAplicavel(selected, movement, "destino") ? (
                      <span
                        className="celula-na-aplicavel"
                        title={celulaNaoAplicavel(selected, movement, "destino") ?? undefined}
                      >
                        <Badge tone="neutral">Não aplicável</Badge>
                      </span>
                    ) : (
                      <button className="text-btn" onClick={() => abrirEditor(movement, "destino")}>
                        {badgeRegraFluxo(rules[selected][movement].destino, "destino")}
                      </button>
                    )}
                  </td>
                  <td>
                    {celulaNaoAplicavel(selected, movement, "origem") ? (
                      <span
                        className="celula-na-aplicavel"
                        title={celulaNaoAplicavel(selected, movement, "origem") ?? undefined}
                      >
                        <Badge tone="neutral">Não aplicável</Badge>
                      </span>
                    ) : (
                      <button className="text-btn" onClick={() => abrirEditor(movement, "origem")}>
                        {badgeRegraFluxo(rules[selected][movement].origem, "origem")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="audit-note">
          <Icon name="alert" />
          <span>
            Receber mostra de quem o perfil aceita receber brincos; Enviar, para quem pode enviar.
            Clique em qualquer célula para ajustar a regra — Livre, Bloqueado, Escopo a atores
            específicos ou com aprovação.
          </span>
        </div>
      </aside>
      {apagarAlvo && (
        <ModalShell
          title="Apagar perfil"
          subtitle={
            apagarAlvo.holders > 0
              ? `${apagarAlvo.label} · ${apagarAlvo.holders} ${
                  apagarAlvo.holders === 1 ? "estocador vinculado" : "estocadores vinculados"
                }`
              : `${apagarAlvo.label} · sem estocadores vinculados`
          }
          onClose={() => setApagarAlvo(null)}
        >
          <div className="modal-body pill-form">
            {apagarAlvo.holders > 0 ? (
              <>
                <p className="modal-copy">
                  Este perfil tem estocadores vinculados. Escolha para qual perfil de habilitação
                  eles passam a pertencer — nenhum estocador pode ficar sem perfil.
                </p>
                <label className="field">
                  <span>PERFIL SUBSTITUTO DOS ESTOCADORES</span>
                  <select value={substituto} onChange={(e) => setSubstituto(e.target.value)}>
                    <option value="">Selecione o perfil substituto...</option>
                    {profiles
                      .filter((p) => p.code !== apagarAlvo.code)
                      .map((p) => (
                        <option key={p.code} value={p.code}>
                          {labelDe(p.code)} ({p.holders}{" "}
                          {p.holders === 1 ? "estocador" : "estocadores"})
                        </option>
                      ))}
                  </select>
                </label>
              </>
            ) : (
              <p className="modal-copy">
                Este perfil não tem estocadores vinculados — pode ser apagado sem transferência.
                As regras de fluxo dele também serão removidas.
              </p>
            )}
          </div>
          <div className="modal-actions">
            <button className="btn secondary pill" onClick={() => setApagarAlvo(null)}>
              Cancelar
            </button>
            <button
              className="btn primary pill"
              disabled={apagarAlvo.holders > 0 && !substituto}
              onClick={confirmarApagar}
            >
              {apagarAlvo.holders > 0 ? "Apagar e transferir" : "Apagar perfil"}
            </button>
          </div>
        </ModalShell>
      )}
      {novoPerfilOpen && (
        <ModalShell
          title="Novo perfil de estocador"
          subtitle="O perfil nasce com postura padrão livre — sem restrição registrada, opera com qualquer titular. Ajuste as regras na matriz depois."
          onClose={() => setNovoPerfilOpen(false)}
        >
          <div className="modal-body pill-form">
            <label className="field">
              <span>NOME DO PERFIL</span>
              <input
                type="text"
                value={novoNome}
                placeholder="Ex.: Cooperativa de apicultores"
                onChange={(e) => setNovoNome(e.target.value)}
              />
            </label>
            <label className="field">
              <span>DESCRIÇÃO (OPCIONAL)</span>
              <input
                type="text"
                value={novoDesc}
                placeholder="Uma linha que explique o papel deste perfil na cadeia"
                onChange={(e) => setNovoDesc(e.target.value)}
              />
            </label>
            <p className="modal-copy">
              O perfil aparece na lista e fica disponível para habilitação de estocadores. As
              regras de fluxo dele começam livres — restrinja o que precisar na matriz de regras.
            </p>
          </div>
          <div className="modal-actions">
            <button className="btn secondary pill" onClick={() => setNovoPerfilOpen(false)}>
              Cancelar
            </button>
            <button className="btn primary pill" onClick={criarPerfil}>
              Criar perfil
            </button>
          </div>
        </ModalShell>
      )}
      {editor && (
        <ModalShell
          title="Editar restrição de fluxo"
          subtitle={`${labelDe(selected)} · ${editor.movement} · ${
            editor.side === "origem"
              ? "Envio — para quem este ator pode enviar"
              : "Recebimento — de quem este ator pode receber"
          }`}
          onClose={fecharEditor}
        >
          <div className="modal-body pill-form">
            {/* Stepper do editor — 2 passos (Restrição → Confirmação). Tradução do padrão
                stepper do protótipo (mesmas classes): concluído (✓, clicável para voltar),
                atual (destacado) e futuro (neutro). O clique no passo feito = Voltar. */}
            <div className="enviar-stepper editor-stepper">
              {[
                { id: 1 as const, label: "Restrição" },
                { id: 2 as const, label: "Confirmação" },
              ].map((p, i) => (
                <Fragment key={p.id}>
                  {i > 0 && (
                    <span className={"stepper-conector" + (editorPasso > p.id ? " feito" : "")} />
                  )}
                  <button
                    type="button"
                    className={
                      "enviar-step" +
                      (editorPasso === p.id ? " atual" : editorPasso > p.id ? " feito" : "")
                    }
                    disabled={editorPasso <= p.id}
                    onClick={() => editorPasso > p.id && setEditorPasso(p.id)}
                    title={editorPasso > p.id ? "Voltar a este passo" : undefined}
                  >
                    <span className="step-dot">
                      {editorPasso > p.id ? <Icon name="check" size={13} /> : p.id}
                    </span>
                    <span className="step-rotulo">{p.label}</span>
                  </button>
                </Fragment>
              ))}
            </div>
            {/* PASSO 1 — RESTRIÇÃO: apenas os CONTROLES da restrição (o impacto foi para o
                passo 2 — decisão do operador 04/12: com a conferência num passo dedicado,
                o passo 1 fica enxuto). Saída pelo Prosseguir em vez do Salvar direto. */}
            {editorPasso === 1 && (
              <>
            <div className="scope-options">
              <label className={`scope-option ${draft.alvosTipo === "LIVRE" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="alvos-tipo"
                  checked={draft.alvosTipo === "LIVRE"}
                  onChange={() => setDraft((d) => ({ ...d, alvosTipo: "LIVRE" }))}
                />
                <div>
                  <strong>Livre</strong>
                  <span>Sem restrição — o fluxo é permitido com qualquer titular (postura padrão do sistema).</span>
                </div>
              </label>
              <label className={`scope-option ${draft.alvosTipo === "BLOQUEIO" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="alvos-tipo"
                  checked={draft.alvosTipo === "BLOQUEIO"}
                  onChange={() =>
                    setDraft((d) => ({ ...d, alvosTipo: "BLOQUEIO", exigeAprovacao: false }))
                  }
                />
                <div>
                  <strong>Bloqueado</strong>
                  <span>Recusa o lançamento neste lado, independentemente do alvo.</span>
                </div>
              </label>
              <label className={`scope-option ${draft.alvosTipo === "ESCOPO" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="alvos-tipo"
                  checked={draft.alvosTipo === "ESCOPO"}
                  onChange={() => setDraft((d) => ({ ...d, alvosTipo: "ESCOPO", alvos: d.alvos }))}
                />
                <div>
                  <strong>Escopo — múltiplos atores</strong>
                  <span>
                    Permite o lançamento somente com os atores selecionados abaixo: perfis e
                    titulares fixos.
                  </span>
                </div>
              </label>
            </div>
            {draft.alvosTipo === "ESCOPO" && (
              <div className="scope-targets">
                <span className="scope-targets-title">Atores autorizados (seleção múltipla)</span>
                {escopoAtores.map((a) => (
                  <label key={a.id} className="scope-target">
                    <input
                      type="checkbox"
                      checked={draft.alvos.includes(a.id)}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          alvos: e.target.checked
                            ? [...d.alvos, a.id]
                            : d.alvos.filter((x) => x !== a.id),
                        }))
                      }
                    />
                    <span>{a.label}</span>
                  </label>
                ))}
              </div>
            )}
            {draft.alvosTipo !== "BLOQUEIO" && (
            <div className="approval-block">
              <label className={`scope-option ${draft.exigeAprovacao ? "selected" : ""}`}>
                <input
                  type="checkbox"
                  checked={draft.exigeAprovacao}
                  // CR-040: no DESTINO, aprovação × exigência de leitor são EXCLUDENTES —
                  // com a leitor marcada, o checkbox desabilita (e reabilita quando ela
                  // sai). ORIGEM intocado: leitor (modo de entrada) × aprovação
                  // (deferimento) são ortogonais e seguem combinando.
                  disabled={
                    editor.side === "destino" && !draft.exigeAprovacao && draft.exigeLeitor
                  }
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      exigeAprovacao: e.target.checked,
                      // Marcar a aprovação no destino limpa a leitor — modo único de conclusão
                      ...(editor.side === "destino" && e.target.checked
                        ? { exigeLeitor: false }
                        : {}),
                    }))
                  }
                />
                <div>
                  <strong>Exige aprovação antes de executar</strong>
                  <span>
                    {editor.side === "destino"
                      ? "O recebimento entra na fila de aprovações e o brinco fica reservado no estoque do remetente até a decisão. Excludente com a exigência de leitor — o recebimento tem um modo de conclusão: decisão (aprovação) ou leitura; com aprovação, a decisão substitui a conferência física (CR-040)."
                      : "O lançamento entra na fila de aprovações da SEAPI e o brinco fica reservado no estoque do remetente até a decisão. Complementar — combina com Livre ou Escopo."}
                  </span>
                </div>
              </label>
              {editor.side === "destino" && !draft.exigeAprovacao && draft.exigeLeitor && (
                <p className="modal-copy" style={{ margin: "2px 0 0" }}>
                  Excludente com a exigência de leitor no destino (CR-040): o recebimento tem um
                  modo de conclusão — decisão OU leitura. Desmarque a leitor para exigir a
                  aprovação.
                </p>
              )}
              {draft.exigeAprovacao && (
                <label className="scan-input compact">
                  <span>QUEM APROVA</span>
                  <select
                    value={draft.aprovador}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, aprovador: e.target.value as "SEAPI" | "DESTINO" }))
                    }
                  >
                    <option value="DESTINO">O próprio destinatário do lançamento</option>
                    <option value="SEAPI">A SEAPI (secretaria)</option>
                  </select>
                </label>
              )}
            </div>
            )}
            {draft.alvosTipo !== "BLOQUEIO" && (
              <div className="approval-block">
                <label className={`scope-option ${draft.exigeLeitor ? "selected" : ""}`}>
                  <input
                    type="checkbox"
                    checked={draft.exigeLeitor}
                    // CR-040: no DESTINO, com a aprovação marcada o checkbox desabilita —
                    // a decisão substitui a conferência física (D-2); ORIGEM intocado.
                    disabled={
                      editor.side === "destino" && !draft.exigeLeitor && draft.exigeAprovacao
                    }
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        exigeLeitor: e.target.checked,
                        // Marcar a leitor no destino limpa a aprovação — modo único de conclusão
                        ...(editor.side === "destino" && e.target.checked
                          ? { exigeAprovacao: false }
                          : {}),
                      }))
                    }
                  />
                  <div>
                    <strong>Exigir leitor</strong>
                    <span>
                      {editor.movement === "Venda" && editor.side === "origem"
                        ? "Redundante neste lançamento: a venda já exige a leitura individual de cada brinco (RN-009). O checkbox fica disponível por uniformidade da matriz (RN-012) — marcá-lo não muda a operação."
                        : editor.side === "origem"
                          ? "A declaração do envio deste perfil exige a leitura do brinco eletrônico — a entrada manual fica desabilitada na declaração (tela Enviar brincos) (RN-012)."
                          : "O recebimento deste perfil exige a leitura do brinco eletrônico pelo leitor de código de barras — a entrada manual fica desabilitada na tela de Recebimento do perfil (RN-012). Excludente com a aprovação no destino (CR-040): o recebimento tem um modo de conclusão — decisão OU leitura; com aprovação, a decisão substitui a conferência física."}
                    </span>
                  </div>
                </label>
                {editor.side === "destino" && !draft.exigeLeitor && draft.exigeAprovacao && (
                  <p className="modal-copy" style={{ margin: "2px 0 0" }}>
                    Excludente com a aprovação no destino (CR-040): com a aprovação marcada, a
                    decisão substitui a conferência física — não há leitura a exigir. Desmarque a
                    aprovação para exigir o leitor.
                  </p>
                )}
              </div>
            )}
            {editor.side === "destino" ? (
              <p className="modal-copy">
                No <strong>recebimento</strong>, aprovação e exigência de leitor são{" "}
                <strong>excludentes</strong> — o recebimento tem um modo de conclusão: decisão
                (aprovação), leitura ou aceite livre (Livre/Escopo sem nenhum dos dois); com
                aprovação no destino, a decisão substitui a conferência física (CR-040/D-2). O
                Bloqueado recusa sempre. O lançamento aprovado executa com efeito prospectivo:
                lançamentos já registrados não são revalidados.
              </p>
            ) : (
              <p className="modal-copy">
                A aprovação é <strong>complementar</strong> — combina com Livre ou com Escopo; a
                exceção é o Bloqueado, que recusa sempre. O lançamento aprovado executa com efeito
                prospectivo: lançamentos já registrados não são revalidados.
              </p>
            )}
              </>
            )}
            {/* PASSO 2 — CONFIRMAÇÃO: resumo de LEITURA do que será salvo (tudo derivado da
                MESMA regraDoDraft que o Salvar grava — sem leitura paralela do draft) + o
                impacto DERIVADO do draft vigente no render (sem snapshot): se o operador
                voltar, ajustar e prosseguir, o resumo reflete o novo estado — o que está
                na tela antes do Salvar é exatamente o que será gravado no rastro RN-029. */}
            {editorPasso === 2 && (() => {
              const regraSalva = regraDoDraft();
              return (
                <>
              <p className="modal-copy">
                Confira o resumo antes de salvar — <strong>Voltar</strong> ajusta a restrição;{" "}
                <strong>Salvar restrição</strong> grava com efeito prospectivo: lançamentos já
                registrados não são revalidados.
              </p>
              <div className="salvar-resumo">
                <div className="salvar-resumo-head">
                  <Icon name="check" size={15} />
                  <strong>Resumo do que será salvo</strong>
                </div>
                <div className="salvar-resumo-linha">
                  <span>Célula</span>
                  <strong>
                    {labelDe(selected)} · {editor.movement} ·{" "}
                    {editor.side === "origem" ? "Enviar" : "Receber"}
                  </strong>
                </div>
                <div className="salvar-resumo-linha">
                  <span>Restrição</span>
                  <strong>
                    {regraSalva.tipo === "LIVRE"
                      ? "Livre"
                      : regraSalva.tipo === "BLOQUEIO"
                        ? "Bloqueado"
                        : `Escopo · ${(regraSalva.alvos ?? []).length} ${
                            (regraSalva.alvos ?? []).length === 1 ? "ator" : "atores"
                          }`}
                  </strong>
                </div>
                {regraSalva.tipo === "ESCOPO" && (
                  <div className="salvar-resumo-linha">
                    <span>Alvos do escopo</span>
                    <strong>
                      {(regraSalva.alvos ?? [])
                        .map((a) => escopoAtores.find((x) => x.id === a)?.label ?? a)
                        .join(" · ")}
                    </strong>
                  </div>
                )}
                <div className="salvar-resumo-linha">
                  <span>Aprovação</span>
                  <strong>
                    {regraSalva.aprovacao
                      ? `Sim — decide ${
                          regraSalva.aprovacao.aprovador === "SEAPI"
                            ? "a SEAPI"
                            : "o próprio destinatário"
                        }`
                      : "Não"}
                  </strong>
                </div>
                <div className="salvar-resumo-linha">
                  <span>Leitor</span>
                  <strong>
                    {regraSalva.exigeLeitor
                      ? `Exigido ${
                          editor.side === "origem" ? "na declaração do envio" : "no recebimento"
                        }`
                      : "Não exigido"}
                  </strong>
                </div>
              </div>
              {impacto && blocoImpacto(impacto)}
                </>
              );
            })()}
          </div>
          <div className="modal-actions">
            {editorPasso === 2 && (
              <button className="btn secondary" onClick={() => setEditorPasso(1)}>
                Voltar
              </button>
            )}
            <button className="btn secondary" onClick={fecharEditor}>
              Cancelar
            </button>
            {editorPasso === 1 && (
              <button
                className="btn primary"
                disabled={!rascunhoSalvavel}
                title={
                  rascunhoSalvavel
                    ? undefined
                    : destinoComposta
                      ? "No recebimento, aprovação e leitor são excludentes — o recebimento tem um modo de conclusão: decisão OU leitura (CR-040). Desmarque uma das duas."
                      : "Selecione ao menos um ator no escopo — ou use Livre/Bloqueado."
                }
                onClick={prosseguirEditor}
              >
                Prosseguir
              </button>
            )}
            {editorPasso === 2 && (
              <button className="btn primary" onClick={salvarEditor}>
                Salvar restrição
              </button>
            )}
          </div>
        </ModalShell>
      )}
    </div>
  );
}

// Painel de coerência da matriz (candidato iii — support/MATRIZ-IMPLICACOES-CRUZADAS.md §8):
// executa o motor avaliarCoerenciaMatriz sobre a matriz VIGENTE a cada render — efeito
// prospectivo: editou uma célula, reavalia na hora. Somente leitura: reporta I1/I2/I3 e não
// toca em célula nenhuma (a correção segue manual, pela SEAPI). Não varre fluxos em curso
// (pedidos ENVIADO, pendências de aceite — classe I5 temporal da análise).
function PainelCoerenciaMatriz({
  regras,
  perfis,
}: {
  regras: Record<string, PerfilRegras>;
  perfis: PerfilCatalogo[];
}) {
  const labelDe = (code: string) => perfis.find((p) => p.code === code)?.label ?? labelPerfil(code);
  const incoerencias = avaliarCoerenciaMatriz(regras);
  const classeLabel: Record<string, string> = {
    I1: "I1 · Alcance",
    I2: "I2 · Necessidade",
    I3: "I3 · Dependência",
    I4: "I4 · Operabilidade",
  };
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <span className="eyebrow">SAÚDE DA CONFIGURAÇÃO</span>
          <h2>Coerência da matriz</h2>
          <p>
            Avaliação ao vivo dos pares Enviar × Receber (interseção RN-033) — reavalia a cada
            edição da matriz. Somente leitura: o painel não edita células; a correção segue
            manual, pela SEAPI.
          </p>
        </div>
        {incoerencias.length === 0 ? (
          <Badge tone="green">Matriz coerente</Badge>
        ) : (
          <Badge tone="red">
            {incoerencias.length} {incoerencias.length === 1 ? "incoerência" : "incoerências"}
          </Badge>
        )}
      </div>
      {incoerencias.length === 0 ? (
        <div className="audit-note">
          <Icon name="check" />
          <span>
            Nenhum par inalcançável, escopo sem contraparte ou fluxo sustentado ameaçado na
            configuração vigente. Flags de leitor assimétricas e assimetrias declarativas são
            configurações legítimas — não entram nesta lista.
          </span>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10, padding: "4px 15px 12px" }}>
          {incoerencias.map((inc, i) => (
            <div
              key={i}
              style={{
                border: `1px solid ${inc.severidade === "bloqueio" ? "#f2c4c4" : "#ecd9b0"}`,
                background: inc.severidade === "bloqueio" ? "#fdf4f4" : "#fdfaf0",
                borderRadius: 10,
                padding: "12px 14px",
                display: "grid",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Badge tone={inc.severidade === "bloqueio" ? "red" : "yellow"}>
                  {classeLabel[inc.classe]}
                </Badge>
                <strong>{inc.movimento}</strong>
                <span style={{ color: "#5a6b7b", fontSize: 12 }}>
                  {inc.celulas
                    .map(
                      (c) =>
                        `${labelDe(c.perfil)} · ${inc.movimento} · ${c.lado === "origem" ? "Enviar" : "Receber"}`,
                    )
                    .join("  ×  ")}
                </span>
              </div>
              <span style={{ fontSize: 13, lineHeight: 1.55 }}>
                <strong>{inc.titulo}.</strong> {inc.motivo}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="audit-note">
        <Icon name="alert" />
        <span>
          I1 — célula viva que nunca executa (par inalcançável) · I2 — escopo do Enviar que exige
          o Receber de cada alvo · I3 — célula que sustenta fluxos de terceiros · I4 — exige
          leitor no Receber de perfil sem tela de recebimento própria (fábrica e produtor recebem
          por aceite/pendência — CR-040/D-1). A leitura cobre a matriz vigente; fluxos em curso
          (pedidos ENVIADO, pendências de aceite) não são varridos.
        </span>
      </div>
    </section>
  );
}

function EstocadoresRegrasPage({
  notify,
  role,
  perfis,
  setPerfis,
  regras,
  setRegras,
  registraAuditoria,
}: {
  notify: (m: string) => void;
  role: Role;
  perfis: PerfilCatalogo[];
  setPerfis: React.Dispatch<React.SetStateAction<PerfilCatalogo[]>>;
  regras: Record<string, PerfilRegras>;
  setRegras: React.Dispatch<React.SetStateAction<Record<string, PerfilRegras>>>;
  registraAuditoria: (entry: AuditoriaMatrizRow) => void;
}) {
  return (
    <div className="page-container">
      <section className="header">
        <h3>Perfis e regras de fluxo</h3>
        <div className="header-actions">
          <Link className="btn secondary voltar-pill" to={`/${role}/habilitacao/auditoria`}>
            <Icon name="history" size={15} /> Auditoria das regras
          </Link>
          <Link className="btn secondary voltar-pill" to={`/${role}/habilitacao/saude`}>
            <Icon name="activity" size={15} /> Saúde da configuração
          </Link>
          <Link className="btn secondary voltar-pill" to={`/${role}/habilitacao`}>
            ← Voltar
          </Link>
        </div>
      </section>
      <ProfilesPanel
        notify={notify}
        perfis={perfis}
        setPerfis={setPerfis}
        regras={regras}
        setRegras={setRegras}
        registraAuditoria={registraAuditoria}
      />
    </div>
  );
}

// Página dedicada da saúde da configuração — o painel read-only de coerência da matriz sai
// da aba Perfis e vira tela própria (mesmo padrão da AuditoriaRegrasPage: header próprio +
// volta para a aba de regras). O painel segue read-only com avaliação ao vivo (efeito
// prospectivo); a correção continua manual, pela SEAPI.
function SaudeConfiguracaoPage({
  role,
  regras,
  perfis,
}: {
  role: Role;
  regras: Record<string, PerfilRegras>;
  perfis: PerfilCatalogo[];
}) {
  return (
    <div className="page-container">
      <section className="header">
        <h3>Saúde da configuração</h3>
        <div className="header-actions">
          <Link className="btn secondary voltar-pill" to={`/${role}/habilitacao/regras`}>
            ← Voltar às regras
          </Link>
        </div>
      </section>
      <PainelCoerenciaMatriz regras={regras} perfis={perfis} />
    </div>
  );
}

// Página dedicada de auditoria da matriz (RN-029) — filtros derivados dos próprios registros
function AuditoriaRegrasPage({
  role,
  auditoriaMatriz,
}: {
  role: Role;
  auditoriaMatriz: AuditoriaMatrizRow[];
}) {
  const [perfilFiltro, setPerfilFiltro] = useState("TODOS");
  const [movimentoFiltro, setMovimentoFiltro] = useState("TODOS");
  const [perfilAberto, setPerfilAberto] = useState(false);
  const perfilRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const fechar = (e: MouseEvent) => {
      if (perfilRef.current && !perfilRef.current.contains(e.target as Node)) {
        setPerfilAberto(false);
      }
    };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, []);

  const perfisDistintos = [...new Set(auditoriaMatriz.map((a) => a.perfil))];
  const movimentosDistintos = [
    ...new Set(auditoriaMatriz.map((a) => a.celula.split(" · ")[0] ?? "")),
  ].filter(Boolean);
  const filtrada = auditoriaMatriz.filter(
    (a) =>
      (perfilFiltro === "TODOS" || a.perfil === perfilFiltro) &&
      (movimentoFiltro === "TODOS" || (a.celula.split(" · ")[0] ?? "") === movimentoFiltro),
  );
  return (
    <div className="page-container">
      <section className="header">
        <h3>Auditoria das regras</h3>
        <div className="header-actions">
          <Link className="btn secondary voltar-pill" to={`/${role}/habilitacao/regras`}>
            ← Voltar às regras
          </Link>
        </div>
      </section>
      <div className="dash-note">
        <span>
          Cada edição de restrição da matriz registra um rastro imutável: quem alterou, quando,
          qual célula e o que mudou. O efeito é sempre prospectivo — lançamentos já registrados
          não são revalidados. Editar novamente cria um novo registro; nenhum é apagado.
        </span>
      </div>
      <div className="dash-filters">
        <div className="filter-group">
          <span className="filter-label">Lançamento</span>
          <div className="chip-set">
            <button
              className={`chip ${movimentoFiltro === "TODOS" ? "active" : ""}`}
              onClick={() => setMovimentoFiltro("TODOS")}
            >
              Todos
            </button>
            {movimentosDistintos.map((m) => (
              <button
                key={m}
                className={`chip ${movimentoFiltro === m ? "active" : ""}`}
                onClick={() => setMovimentoFiltro(m)}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group multiselect" ref={perfilRef}>
          <span className="filter-label">Perfil</span>
          <button
            type="button"
            className={`filter-select ${perfilFiltro === "TODOS" ? "" : "ativo"}`}
            onClick={() => setPerfilAberto(!perfilAberto)}
          >
            {perfilFiltro === "TODOS" ? "Todos os perfis" : perfilFiltro}
            <svg className="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
          </button>
          {perfilAberto && (
            <div className="multiselect-dropdown">
              {["TODOS", ...perfisDistintos].map((p) => (
                <label
                  className="ms-option"
                  key={p}
                  onClick={() => {
                    setPerfilFiltro(p);
                    setPerfilAberto(false);
                  }}
                >
                  <input type="checkbox" checked={perfilFiltro === p} readOnly />
                  <span>{p === "TODOS" ? "Todos os perfis" : p}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Histórico de edições da matriz</h2>
            <p>Do registro mais recente para o mais antigo</p>
          </div>
          <span className="head-badge">{filtrada.length} registros</span>
        </div>
        {filtrada.length === 0 ? (
          <p className="aging-note" style={{ padding: "0 20px 14px" }}>
            Nenhuma edição registrada para este recorte — ajuste os filtros de lançamento ou perfil.
          </p>
        ) : (
          <table className="history-table">
            <thead>
              <tr>
                <th>Quando</th>
                <th>Usuário</th>
                <th>Perfil</th>
                <th>Célula da matriz</th>
                <th>Mudança</th>
              </tr>
            </thead>
            <tbody>
              {filtrada.map((a, i) => (
                <tr key={`${a.data}-${i}`}>
                  <td>{a.data}</td>
                  <td>{a.usuario}</td>
                  <td>{a.perfil}</td>
                  <td>{a.celula}</td>
                  <td>
                    <span className="audit-change">
                      {a.de} <Icon name="chevron" size={12} /> {a.para}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

// Página dedicada de auditoria das automações — histórico consolidado, derivado dos registros
function AuditoriaAutomacoesPage({
  role,
  auditoriaAutomacoes,
}: {
  role: Role;
  auditoriaAutomacoes: Record<number, RegistroAuditoria[]>;
}) {
  const [alvoFiltro, setAlvoFiltro] = useState("TODOS");
  const [alvoAberto, setAlvoAberto] = useState(false);
  const alvoRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const fechar = (e: MouseEvent) => {
      if (alvoRef.current && !alvoRef.current.contains(e.target as Node)) {
        setAlvoAberto(false);
      }
    };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, []);

  const todos = Object.entries(auditoriaAutomacoes).flatMap(([, registros]) => registros);
  const alvosDistintos = [...new Set(todos.map((r) => r.alvo ?? ""))].filter(Boolean);
  const filtrada = alvoFiltro === "TODOS" ? todos : todos.filter((r) => r.alvo === alvoFiltro);
  return (
    <div className="page-container">
      <section className="header">
        <h3>Auditoria das automações</h3>
        <div className="header-actions">
          <Link className="btn secondary voltar-pill" to={`/${role}/automacoes`}>
            ← Voltar às automações
          </Link>
        </div>
      </section>
      <div className="dash-note">
        <span>
          Cada ação sobre as automações de geração — criação, edição, ativação, desativação e
          execução — registra um rastro imutável com autoria e resultado. Os registros não são
          apagados por edições posteriores.
        </span>
      </div>
      <div className="dash-filters">
        <div className="filter-group multiselect" ref={alvoRef}>
          <span className="filter-label">Automação</span>
          <button
            type="button"
            className={`filter-select ${alvoFiltro === "TODOS" ? "" : "ativo"}`}
            onClick={() => setAlvoAberto(!alvoAberto)}
          >
            {alvoFiltro === "TODOS" ? "Todas as automações" : alvoFiltro}
            <svg className="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
          </button>
          {alvoAberto && (
            <div className="multiselect-dropdown">
              {["TODOS", ...alvosDistintos].map((alvo) => (
                <label
                  className="ms-option"
                  key={alvo}
                  onClick={() => {
                    setAlvoFiltro(alvo);
                    setAlvoAberto(false);
                  }}
                >
                  <input type="checkbox" checked={alvoFiltro === alvo} readOnly />
                  <span>{alvo === "TODOS" ? "Todas as automações" : alvo}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Histórico consolidado</h2>
            <p>Do registro mais recente de cada automação para o mais antigo</p>
          </div>
          <span className="head-badge">{filtrada.length} registros</span>
        </div>
        {filtrada.length === 0 ? (
          <p className="aging-note" style={{ padding: "0 20px 14px" }}>
            Nenhum evento registrado para este recorte.
          </p>
        ) : (
          <table className="history-table">
            <thead>
              <tr>
                <th>Quando</th>
                <th>Usuário</th>
                <th>Automação</th>
                <th>Evento</th>
                <th>Detalhe</th>
              </tr>
            </thead>
            <tbody>
              {filtrada.map((r, i) => (
                <tr key={i}>
                  <td>{r.quando}</td>
                  <td>{r.usuario}</td>
                  <td>{r.alvo ?? "—"}</td>
                  <td>{r.evento}</td>
                  <td>{r.detalhe ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

// Página dedicada de auditoria do estocador — histórico real do titular (?nome=)
function AuditoriaEstocadorPage({
  role,
  auditoriaEstocadores,
}: {
  role: Role;
  auditoriaEstocadores: Record<string, RegistroAuditoria[]>;
}) {
  const [params] = useSearchParams();
  const nome = params.get("nome") ?? "";
  const registros = auditoriaEstocadores[nome] ?? [];
  return (
    <div className="page-container">
      <section className="header">
        <h3>Auditoria do estocador</h3>
        <div className="header-actions">
          <Link className="btn secondary voltar-pill" to={`/${role}/habilitacao`}>
            ← Voltar aos estocadores
          </Link>
        </div>
      </section>
      <div className="dash-note">
        <span>
          {nome
            ? `Histórico do titular ${nome} — habilitação, ligação de canal, atendentes e situação. Cada ação da SEAPI registra um rastro imutável; nenhuma edição apaga o anterior.`
            : "Titular não informado — volte à listagem e abra a ficha de um estocador."}
        </span>
      </div>
      <BlocoAuditoria
        registros={registros}
        titulo={nome || "Sem titular"}
        subtitulo="Do evento mais recente para o mais antigo"
      />
    </div>
  );
}

// Página dedicada de auditoria da faixa — rastro derivado do registro (?id= via rota)
export function AuditoriaFaixaPage() {
  const { rangeId } = useParams();
  const { role, faixas } = useOutletContext<PrototypeContext>();
  // Estado elevado (faixas do outlet) — reflete concessões/distribuições da sessão
  const range = faixas.find((r) => r.start === rangeId || r.end === rangeId);
  const pecasFaixa = range ? faixaPieces[range.start] ?? [] : [];
  const auditoriaFaixa: RegistroAuditoria[] = [];
  if (range) {
    if (range.situacao !== "Disponível" && range.destino) {
      auditoriaFaixa.push({
        quando: range.dataCadastro,
        usuario: "seapi.fiscal",
        evento: "Faixa distribuída",
        detalhe: `Destinatário: ${range.destino}`,
      });
    }
    if (pecasFaixa.length > 0) {
      auditoriaFaixa.push({
        quando: range.dataCadastro,
        usuario: "seapi.fiscal",
        evento: "Brincos vinculados a titulares",
        detalhe: `${pecasFaixa.reduce((n, p) => n + p.qty, 0).toLocaleString("pt-BR")} brincos em ${pecasFaixa.length} blocos`,
      });
    }
    auditoriaFaixa.push({
      quando: range.dataCadastro,
      usuario: String(range.criadoPor ?? "seapi.fiscal"),
      evento: "Faixa gerada",
      detalhe: `Modo: ${range.modoGeracao}`,
    });
  }
  return (
    <div className="page-container">
      <section className="header">
        <h3>Auditoria da faixa</h3>
        <div className="header-actions">
          <Link className="btn secondary voltar-pill" to={`/${role}/numeracao/${rangeId ?? ""}`}>
            ← Voltar à faixa
          </Link>
        </div>
      </section>
      <div className="dash-note">
        <span>
          {range
            ? `Faixa ${formatarNumeroBrinco(range.tipo, range.start)} a ${formatarNumeroBrinco(range.tipo, range.end)} — geração e alocação da numeração, com autoria e data. O rastro acompanha o ciclo de vida do registro.`
            : "Faixa não localizada — volte à gestão de numeração."}
        </span>
      </div>
      <BlocoAuditoria
        registros={auditoriaFaixa}
        titulo={range ? "Auditoria da faixa" : "Sem faixa"}
        subtitulo="Do evento mais recente para o mais antigo"
      />
    </div>
  );
}

// Página dedicada — numeração da fábrica: aprova as solicitações e concede as faixas
// (RN-017/RN-003) — gera faixa nova do pool ou destina uma faixa existente da SEAPI
// Conteúdo da tab "Numeração" da tela de Pedidos da SEAPI (07/12/2026 — a tela dedicada
// "Numeração da fábrica" saiu do menu: a solicitação de numeração da fábrica é DEMANDA
// (pedido de numeração) e a concessão é o atendimento, logo pertence à tela multi-ator de
// Pedidos). Mesmos fluxos e fatias do mundo (numSolicitacoes, faixas) — nada reescrito.
// As solicitações AO PNIB (CR-036) NÃO estão aqui: integração com sistema EXTERNO não é
// pedido entre atores — seguem na Gestão de numeração (NumberingPage), decisão do operador.
function NumeracaoFabricaPage() {
  const {
    notify,
    role,
    numSolicitacoes,
    setNumSolicitacoes,
    faixas,
    setFaixas,
  } = useOutletContext<PrototypeContext>();
  const [aprovando, setAprovando] = useState<NumSolicitacao | null>(null);
  const [modoFaixa, setModoFaixa] = useState<"nova" | "existente">("nova");
  const [faixaEscolhida, setFaixaEscolhida] = useState("");
  const [filtroOrigemFaixa, setFiltroOrigemFaixa] = useState<"Todos" | "PNIB" | "Interna">("Todos");
  const [origemBrinco, setOrigemBrinco] = useState<"PNIB" | "Interna">("Interna");
  const aguardando = numSolicitacoes.filter((s) => s.status === "AGUARDANDO");
  // Fonte única: estado elevado `faixas` (setFaixas — persistido e hidratado), não a const
  // do módulo — faixas geradas nesta sessão aparecem e faixas já distribuídas somem do select.
  const faixasDisponiveis = (tipo: string) =>
    faixas.filter(
      (r) =>
        r.situacao === "Disponível" &&
        (tipo === "SISBOV" ? r.tipo === "SISBOV" : r.tipo === "INTERNACIONAL"),
    );
  // Recorte do filtro de origem (RN-008/ADR-010) — a lista do select respeita a origem da faixa
  const faixasFiltradas = aprovando
    ? faixasDisponiveis(aprovando.tipo)
        .filter((r) => filtroOrigemFaixa === "Todos" || r.origem === filtroOrigemFaixa)
        // Mesma ordem da listagem — data de criação desc, independente do tipo; empate
        // no mesmo dia → a faixa criada por último vem primeiro (ordem na lista)
        .map((r, ordem) => ({ r, ordem }))
        .sort((a, b) => {
          const ka = chaveDataCadastro(a.r.dataCadastro);
          const kb = chaveDataCadastro(b.r.dataCadastro);
          if (ka !== kb) return kb < ka ? -1 : kb > ka ? 1 : 0;
          return b.ordem - a.ordem;
        })
        .map(({ r }) => r)
    : [];
  // Troca de filtro solta a faixa selecionada quando ela sai do recorte (evita conceder faixa invisível)
  function trocarFiltroOrigem(f: "Todos" | "PNIB" | "Interna") {
    setFiltroOrigemFaixa(f);
    if (aprovando && faixaEscolhida) {
      const aindaNoRecorte = faixasDisponiveis(aprovando.tipo).some(
        (r) => r.start === faixaEscolhida && (f === "Todos" || r.origem === f),
      );
      if (!aindaNoRecorte) setFaixaEscolhida("");
    }
  }
  function aprovarConcessao() {
    if (!aprovando) return;
    let inicio: string;
    let fim: string;
    let origem: "PNIB" | "Interna";
    let qtyConcedida: number;
    if (modoFaixa === "existente") {
      // Fonte única: o estado elevado `faixas` (não a const do módulo) — faixa escolhida
      // reflete as distribuições já feitas na sessão
      const existente = faixas.find((r) => r.start === faixaEscolhida);
      if (!existente) {
        notify("Selecione a faixa existente que será destinada à fábrica.");
        return;
      }
      inicio = existente.start;
      fim = existente.end;
      qtyConcedida = existente.qty;
      // Faixa existente já tem origem própria registrada (RN-008/ADR-010) — herdada, não perguntada
      origem = existente.origem === "PNIB" ? "PNIB" : "Interna";
    } else {
      const gerada = alocarFaixaConcedida(aprovando.tipo, aprovando.qty);
      inicio = gerada.inicio;
      fim = gerada.fim;
      qtyConcedida = aprovando.qty;
      origem = origemBrinco;
    }
    const hoje = new Date().toLocaleDateString("pt-BR");
    const fabrica = titularPorRole.fabrica;
    // Escrita única da concessão (ADR-030/RN-003 — CR-018): (1) ciclo de vida da faixa via
    // estado elevado setFaixas — a faixa vira "Distribuída" com destino à fábrica (saída do
    // estoque central — disponivelFaixa cai pela custódia); (2) entrada na custódia da
    // fábrica (faixaPieces, titular = fábrica). A faixa concedida É o crédito da produção
    // (produção por faixa, redesign 04/12/2026): a fábrica produz por SEGMENTO dela
    // (saldo restante = qty − Σ segmentos — saldoRestanteFaixa) — não há mais escalar de
    // numeração concedida a creditar aqui. O envio consome prontos (ADR-030/CR-018).
    if (modoFaixa === "existente") {
      setFaixas((prev) =>
        prev.map((x) =>
          x.start === inicio ? { ...x, situacao: "Distribuída", destino: fabrica } : x,
        ),
      );
    } else {
      setFaixas((prev) => [
        ...prev,
        {
          start: inicio,
          end: fim,
          qty: qtyConcedida,
          tipo: aprovando.tipo,
          origem,
          situacao: "Distribuída",
          destino: fabrica,
          dataCadastro: hoje,
          fonteInterna: origem === "Interna",
          criadoPor: `Concessão à fábrica — SEAPI (${aprovando.vinculada})`,
          modoGeracao: "Manual",
        },
      ]);
    }
    (faixaPieces[inicio] ??= []).push({
      titular: fabrica,
      s1: inicio,
      s2: fim,
      qty: qtyConcedida,
      note: `concedida em ${hoje} — SEAPI`,
    });
    setNumSolicitacoes((current) =>
      current.map((x) =>
        x.id === aprovando.id
          ? { ...x, status: "CONCEDIDA", inicio, fim, origem }
          : x,
      ),
    );
    notify(
      `Numeração concedida — origem do brinco: ${origem === "PNIB" ? "PNIB" : "Interna (pool interno)"}. ${aprovando.vinculada} recebe ${qtyConcedida.toLocaleString("pt-BR")} brincos no estoque de numeração concedida e pode produzir e imprimir.`,
    );
    setAprovando(null);
  }
  return (
    <div>
      <div className="dash-note">
        <span>
          As solicitações da fábrica aguardam a sua aprovação: ao aprovar, a fábrica recebe os
          intervalos automaticamente e pode produzir e imprimir as etiquetas de código de barras
          nas caixas. A concessão é ato da SEAPI — a fábrica acompanha e não pode conceder por
          conta própria.
        </span>
      </div>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Solicitações e concessões</h2>
            <p>
              A aprovação exige escolher a origem da numeração: gerar uma faixa nova do pool
              (definindo a origem do brinco — PNIB × interna) ou destinar uma faixa existente da
              SEAPI
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Link className="text-btn muted-action chart-btn" to={`/${role}/numeracao`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/>
              </svg>
              Gestão de numeração
            </Link>
            <Badge tone={aguardando.length > 0 ? "yellow" : "green"}>
              {aguardando.length} aguardando aprovação
            </Badge>
          </div>
        </div>
        {numSolicitacoes.length === 0 ? (
          <p className="aging-note" style={{ padding: "0 20px 14px" }}>
            Nenhuma solicitação de numeração da fábrica.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Solicitante</th>
                  <th>Tipo</th>
                  <th>Brincos</th>
                  <th>Solicitada em</th>
                  <th>Faixa concedida</th>
                  <th>Situação</th>
                  <th className="th-actions">Ações</th>
                </tr>
              </thead>
              <tbody>
                {numSolicitacoes.map((s) => {
                  const concedida = s.status === "CONCEDIDA";
                  return (
                    <tr key={s.id}>
                      <td>
                        {/* Solicitante puro — o nome do ator fábrica que solicitou. O
                            vínculo/composto antigo (ex.: "Pedido #47 — ...") segue acessível
                            no detalhe da aprovação (subtitle do modal) para os registros
                            históricos do seed. Fallback tolerante para registros criados sem
                            o campo (hidratação + render normalizam). */}
                        <strong>{s.solicitante ?? titularPorRole.fabrica}</strong>
                      </td>
                      <td>
                        <Badge tone={s.tipo === "SISBOV" ? "green" : "purple"}>
                          {s.tipo === "SISBOV" ? "Nacional · SISBOV" : "Internacional"}
                        </Badge>
                      </td>
                      <td>
                        <strong>{s.qty.toLocaleString("pt-BR")}</strong>
                      </td>
                      <td>{s.data}</td>
                      <td>
                        {concedida && s.inicio ? (
                          <span className="range-cell">
                            <strong>
                              <TagNumeroBrinco tipo={s.tipo} valor={s.inicio} />
                            </strong>
                            <span>
                              até <TagNumeroBrinco tipo={s.tipo} valor={s.fim ?? ""} />
                            </span>
                            {s.origem && (
                              <Badge tone={s.origem === "PNIB" ? "blue" : "purple"}>
                                {s.origem === "PNIB" ? "PNIB" : "Interna"}
                              </Badge>
                            )}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {s.status === "AGUARDANDO" ? (
                          <Badge tone="yellow">Aguardando aprovação</Badge>
                        ) : s.status === "CANCELADA" ? (
                          <Badge tone="neutral">Cancelada</Badge>
                        ) : (
                          <Badge tone="green">Concedida — disponível para produção</Badge>
                        )}
                      </td>
                      <td>
                        <div className="action-cell">
                          {s.status === "AGUARDANDO" && (
                            <button
                              className="text-btn"
                              onClick={() => {
                                setModoFaixa("nova");
                                setFaixaEscolhida("");
                                setOrigemBrinco("Interna");
                                setFiltroOrigemFaixa("Todos");
                                setAprovando(s);
                              }}
                            >
                              Aprovar e conceder numeração
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="panel-foot">
          <span>
            A fábrica recebe a numeração automaticamente — o ciclo pedido → numeração → produção
            → envio se fecha sem intervenção adicional. As solicitações AO PNIB (integração
            externa) são geridas na Gestão de numeração, ao lado da régua.
          </span>
        </div>
      </section>

      {aprovando && (
        <ModalShell
          title="Aprovar e conceder numeração"
          subtitle={`${aprovando.vinculada} · ${aprovando.qty.toLocaleString("pt-BR")} brincos · ${aprovando.tipo === "SISBOV" ? "Nacional · SISBOV" : "Internacional"}`}
          onClose={() => setAprovando(null)}
        >
          <div className="modal-body">
            <div className="scope-options">
              <label className={`scope-option ${modoFaixa === "nova" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="modo-faixa"
                  checked={modoFaixa === "nova"}
                  onChange={() => setModoFaixa("nova")}
                />
                <div>
                  <strong>Gerar nova faixa</strong>
                  <span>
                    Aloca o intervalo do pool interno do padrão — a numeração nasce agora para
                    esta fábrica.
                  </span>
                </div>
              </label>
              <label className={`scope-option ${modoFaixa === "existente" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="modo-faixa"
                  checked={modoFaixa === "existente"}
                  onChange={() => setModoFaixa("existente")}
                />
                <div>
                  <strong>Usar faixa existente</strong>
                  <span>
                    Destina uma faixa já disponível no estoque central da SEAPI — sem gerar
                    numeração nova.
                  </span>
                </div>
              </label>
            </div>
            {modoFaixa === "nova" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                <span className="filter-label" style={{ display: "block" }}>
                  ORIGEM DO BRINCO
                </span>
                <div className="chip-set">
                  <button
                    type="button"
                    className={`chip ${origemBrinco === "PNIB" ? "active" : ""}`}
                    onClick={() => setOrigemBrinco("PNIB")}
                  >
                    Brinco PNIB
                  </button>
                  <button
                    type="button"
                    className={`chip ${origemBrinco === "Interna" ? "active" : ""}`}
                    onClick={() => setOrigemBrinco("Interna")}
                  >
                    Brinco Interno
                  </button>
                </div>
                <small
                  className="aging-note"
                  style={{
                    display: "block",
                    ...(origemBrinco === "PNIB" && aprovando.tipo === "SISBOV"
                      ? { color: "#b91c1c", fontWeight: 600 }
                      : {}),
                  }}
                >
                  {origemBrinco === "PNIB"
                    ? aprovando.tipo === "SISBOV"
                      ? "Faixas PNIB são sempre do padrão Internacional (076) — para brincos SISBOV (105), use a origem Interna."
                      : "A faixa nasce autorizada pelo PNIB (programa nacional) — fonte externa de numeração."
                    : "A faixa nasce do pool interno da SEAPI (régua do programa) — fonte interna, sem integração externa."}
                </small>
              </div>
            )}
            {modoFaixa === "existente" && (
              <div className="faixas-existentes">
                <span className="scope-targets-title">
                  Faixas disponíveis no estoque central (do mesmo padrão)
                </span>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span className="filter-label" style={{ display: "block" }}>
                    ORIGEM DA FAIXA
                  </span>
                  <div className="chip-set">
                    <button
                      type="button"
                      className={`chip ${filtroOrigemFaixa === "Todos" ? "active" : ""}`}
                      onClick={() => trocarFiltroOrigem("Todos")}
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      className={`chip ${filtroOrigemFaixa === "PNIB" ? "active" : ""}`}
                      onClick={() => trocarFiltroOrigem("PNIB")}
                    >
                      PNIB
                    </button>
                    <button
                      type="button"
                      className={`chip ${filtroOrigemFaixa === "Interna" ? "active" : ""}`}
                      onClick={() => trocarFiltroOrigem("Interna")}
                    >
                      Interno
                    </button>
                  </div>
                  <small className="aging-note" style={{ display: "block" }}>
                    {faixasFiltradas.length === 1
                      ? "1 faixa disponível neste recorte."
                      : `${faixasFiltradas.length} faixas disponíveis neste recorte.`}
                  </small>
                </div>
                {faixasDisponiveis(aprovando.tipo).length === 0 ? (
                  <p className="modal-copy">
                    Nenhuma faixa disponível deste padrão — use a geração de faixa nova.
                  </p>
                ) : faixasFiltradas.length === 0 ? (
                  <p className="modal-copy">
                    Nenhuma faixa {filtroOrigemFaixa === "PNIB" ? "PNIB" : "interna"} disponível
                    deste padrão — gere uma nova ou ajuste o filtro.
                  </p>
                ) : (
                  <select
                    className="filter-field"
                    value={faixaEscolhida}
                    onChange={(e) => setFaixaEscolhida(e.target.value)}
                  >
                    <option value="">Selecione a faixa existente...</option>
                    {faixasFiltradas.map((r) => (
                      <option key={r.start} value={r.start}>
                        {formatarNumeroBrinco(aprovando.tipo, r.start)} a {formatarNumeroBrinco(aprovando.tipo, r.end)} · {r.qty.toLocaleString("pt-BR")} brincos · {r.origem}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
            <p className="modal-copy">
              A fábrica recebe os intervalos automaticamente e passa a produzir e imprimir as
              etiquetas de código de barras nas caixas.
            </p>
          </div>
          <div className="modal-actions">
            <button className="btn secondary" onClick={() => setAprovando(null)}>
              Cancelar
            </button>
            <button
              className="btn primary"
              disabled={
                (modoFaixa === "existente" && !faixaEscolhida) ||
                (modoFaixa === "nova" && origemBrinco === "PNIB" && aprovando.tipo === "SISBOV")
              }
              onClick={() => aprovarConcessao()}
            >
              Aprovar e conceder numeração
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}

const municipiosRS = [
  "Aceguá", "Alegrete", "Alvorada", "Arroio Grande", "Bagé", "Bento Gonçalves",
  "Cachoeira do Sul", "Camaquã", "Canela", "Capão da Canoa", "Carlos Barbosa",
  "Caxias do Sul", "Cerro Grande", "Chuí", "Cruz Alta", "Dom Pedrito", "Erechim",
  "Farroupilha", "Garibaldi", "Gramado", "Gravataí", "Guaíba", "Herval",
  "Hulha Negra", "Ijuí", "Mostardas", "Novo Hamburgo", "Passo Fundo",
  "Pedras Altas", "Pelotas", "Pinheiro Machado", "Piratini", "Porto Alegre",
  "Rio Grande", "Rosário do Sul", "Santa Cruz do Sul", "Santa Maria",
  "Santa Vitória do Palmar", "Santana do Livramento", "Santiago", "Santo Ângelo",
  "São Borja", "São Gabriel", "São Leopoldo", "Soledade", "Taquara", "Torres",
  "Tramandaí", "Vacaria", "Venâncio Aires",
];

// Vínculo de atendente — BUSCA COMPARTILHADA de pessoa física na base legado: a mesma
// superfície atende a ficha do estocador (Habilitação) e a ficha da fábrica (Cadastro de
// Fábricas — a fábrica é PJ com atendentes na mesma estrutura das lojas). Validações
// idênticas às das lojas: CPF obrigatório/válido na base (ERR-001) e CPF já vinculado à
// MESMA PJ (ERR-021 — vale por PJ: loja × fábrica). O chamador grava o estado, registra
// auditoria e notifica; só PJ habilita (ERR-011) — guard feito pela página chamadora.
// Máscara progressiva de CPF (000.000.000-00) — só dígitos entram, no máximo 11; usada no
// modo SOMENTE CPF do BaseBuscaAtendente (09/12 — privacidade da alocação da loja).
function mascararCpf(valor: string): string {
  const d = valor.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}
// Igualdade de CPF na base considerando o MOCK MASCARADO de PFS_BASE_LEGADO: os CPFs do
// seed têm o miolo oculto (045.***.***-11), então a consulta EXATA por CPF compara dígito
// a dígito nas posições visíveis — `*` casa com qualquer dígito. No produto real a base
// guarda o CPF completo e a comparação é de igualdade simples dos 11 dígitos.
function cpfCasa(cpfBase: string, cpfEntrada: string): boolean {
  if (cpfBase.length !== cpfEntrada.length) return false;
  for (let i = 0; i < cpfBase.length; i++) {
    const b = cpfBase[i];
    if (b === "*" || b === "." || b === "-") continue;
    if (b !== cpfEntrada[i]) return false;
  }
  return true;
}

// Busca de PF para o vínculo de atendente, com DOIS modos (prop `somenteCpf` — 09/12):
// • padrão (SEAPI — ficha do estocador §2.5 e ficha da fábrica): busca por NOME ou CPF com
//   lista navegável da base do portal — a SEAPI é a autoridade da cadeia e o modo fica como está;
// • somenteCpf (alocação da loja — AlocarAtendentesPage §21.1): campo único de CPF mascarado,
//   consulta EXATA só com os 11 dígitos completos e SEM lista de nomes — uma PJ não navega
//   PFs que não têm relação com o estabelecimento (decisão de privacidade do operador).
function BaseBuscaAtendente({
  existentes,
  notify,
  onVincular,
  onCancelar,
  rotuloAcao = "Habilitar atendente",
  somenteCpf = false,
}: {
  existentes: Atendente[];
  notify: (m: string) => void;
  onVincular: (
    escolhido: { cpf: string; nome: string; usuario: string },
    reativando: boolean,
  ) => void;
  onCancelar: () => void;
  rotuloAcao?: string;
  somenteCpf?: boolean;
}) {
  const [busca, setBusca] = useState("");
  const [selecionada, setSelecionada] = useState<{ cpf: string; nome: string; usuario: string; cidade: string } | null>(null);
  const [erro, setErro] = useState("");
  const [listaAberta, setListaAberta] = useState(false);
  const [idx, setIdx] = useState(-1);
  const digitos = busca.replace(/\D/g, "");
  const q = busca.trim().toLowerCase();
  const filtradas = somenteCpf
    ? []
    : PFS_BASE_LEGADO.filter(
        (p) =>
          (digitos.length > 0 && p.cpf.replace(/\D/g, "").includes(digitos)) ||
          (q.length > 0 && p.nome.toLowerCase().includes(q)),
      );
  // Modo somenteCpf: a consulta EXATA dispara só com o CPF completo (11 dígitos); enquanto
  // incompleto, sem consulta e sem resultado. A pessoa encontrada é derivada do estado do
  // campo (sem lista, sem seleção por clique) e o card da pessoa aparece sozinho.
  const encontradaPorCpf =
    somenteCpf && digitos.length === 11
      ? PFS_BASE_LEGADO.find((p) => cpfCasa(p.cpf, busca)) ?? null
      : null;
  const alvo = somenteCpf ? encontradaPorCpf : selecionada;
  const erroConsulta =
    somenteCpf && digitos.length === 11 && !encontradaPorCpf
      ? "CPF não encontrado na base do portal — verifique os dígitos ou procure a Secretaria."
      : "";
  function selecionar(p: { cpf: string; nome: string; usuario: string; cidade: string }) {
    setSelecionada(p);
    setBusca(p.cpf);
    setErro("");
    setListaAberta(false);
    setIdx(-1);
  }
  function confirmar() {
    const escolhido =
      somenteCpf
        ? encontradaPorCpf ?? undefined
        : selecionada ??
          (busca.trim()
            ? PFS_BASE_LEGADO.find(
                (p) =>
                  (digitos.length > 0 && p.cpf.replace(/\D/g, "").includes(digitos)) ||
                  p.nome.toLowerCase() === q,
              )
            : undefined);
    if (!escolhido) {
      setErro(
        digitos.length === 0
          ? "Informe o CPF do atendente."
          : digitos.length < 11
            ? "CPF incompleto — selecione uma pessoa da base do portal."
            : "Pessoa não encontrada na base do portal",
      );
      return;
    }
    const jaAtivo = existentes.find((a) => a.cpf === escolhido.cpf && a.situacao === "ATIVO");
    if (jaAtivo) {
      setErro("Atendente já vinculado a esta PJ");
      notify("Atendente já vinculado a esta PJ");
      return;
    }
    const reativando = existentes.some((a) => a.cpf === escolhido.cpf && a.situacao === "DESATIVADO");
    onVincular(escolhido, reativando);
  }
  return (
    <section
      className="panel tag-info-panel"
      style={{ maxWidth: 720, margin: "0 auto", minHeight: 420, display: "flex", flexDirection: "column" }}
    >
      <div className="panel-head">
        <div>
          <h2>Pessoa física para o vínculo</h2>
          <p>
            {somenteCpf
              ? "Informe o CPF completo da pessoa e confirme o vínculo"
              : "Busque na base do portal por nome ou CPF e confirme o vínculo"}
          </p>
        </div>
        <div className="stat-icon green">
          <Icon name="users" size={18} />
        </div>
      </div>
      <div className="modal-body form-grid" style={{ flex: 1, alignContent: "start" }}>
        {somenteCpf ? (
          <label className="wide">
            <span>CPF DA PESSOA *</span>
            <div className="autocomplete-box">
              <input
                value={busca}
                inputMode="numeric"
                autoComplete="off"
                placeholder="Digite o CPF completo da pessoa…"
                onChange={(e) => {
                  const d = e.target.value.replace(/\D/g, "").slice(0, 11);
                  setBusca(mascararCpf(d));
                  setSelecionada(null);
                  setErro("");
                  setListaAberta(false);
                  setIdx(-1);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && alvo) {
                    e.preventDefault();
                    confirmar();
                  }
                }}
              />
              {(erroConsulta || erro) && (
                <span className="field-error">{erroConsulta || erro}</span>
              )}
            </div>
          </label>
        ) : (
        <label className="wide">
          <span>BUSCAR PESSOA FÍSICA POR CPF OU NOME *</span>
          <div className="autocomplete-box">
            <input
              value={selecionada?.nome ?? busca}
              placeholder="Ex.: Fernanda, 045 ou 023.***.***-90"
              onChange={(e) => {
                setBusca(e.target.value);
                setSelecionada(null);
                setErro("");
                setListaAberta(true);
                setIdx(-1);
              }}
              onFocus={() => setListaAberta(true)}
              onBlur={() => {
                window.setTimeout(() => setListaAberta(false), 150);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && filtradas.length > 0) {
                  e.preventDefault();
                  setListaAberta(true);
                  setIdx((i) => (i + 1) % filtradas.length);
                } else if (e.key === "ArrowUp" && filtradas.length > 0) {
                  e.preventDefault();
                  setIdx((i) => (i - 1 + filtradas.length) % filtradas.length);
                } else if (e.key === "Enter" && idx >= 0 && filtradas[idx]) {
                  e.preventDefault();
                  selecionar(filtradas[idx]);
                }
              }}
            />
            {listaAberta && (
              <div className="autocomplete-menu">
                {filtradas.length === 0 ? (
                  <div className="autocomplete-empty">Nenhuma pessoa encontrada na base do portal</div>
                ) : (
                  filtradas.map((p, i) => (
                    <button
                      type="button"
                      key={p.cpf}
                      className={`atendente-item ${i === idx ? "ativo" : ""}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selecionar(p)}
                    >
                      <span className="initials">{iniciaisNome(p.nome)}</span>
                      <span className="atendente-info">
                        <strong>{p.nome}</strong>
                        <small>
                          CPF {p.cpf} · {p.usuario} · {p.cidade}
                        </small>
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
            {erro && <span className="field-error">{erro}</span>}
          </div>
        </label>
        )}
        {alvo && (
          <div className="allocation-note wide" style={{ alignItems: "flex-start" }}>
            <Icon name="users" />
            <div>
              <span>PESSOA SELECIONADA NA BASE DO PORTAL</span>
              <strong>{alvo.nome}</strong>
              <small>CPF {alvo.cpf}</small>
              {somenteCpf && <small>Usuário {alvo.usuario}</small>}
              <small>{alvo.cidade}</small>
            </div>
            <Badge tone="green">Encontrada na base do portal</Badge>
          </div>
        )}
      </div>
      <div className="modal-actions" style={{ justifyContent: "flex-end" }}>
        <button className="btn secondary" onClick={onCancelar}>
          Cancelar
        </button>
        <button
          className="btn primary"
          disabled={!alvo}
          title={alvo ? undefined : somenteCpf ? "Digite o CPF completo da pessoa" : "Selecione uma pessoa da base do portal"}
          onClick={confirmar}
        >
          {rotuloAcao}
        </button>
      </div>
    </section>
  );
}

// Página dedicada do vínculo de atendente do ESTOCADOR — acessada por deep link na ficha
// (/habilitacao/novo?modo=ATENDENTE&estocador=<nome>); grava no contexto global, registra a
// auditoria do estocador e volta para a ficha aberta na seção de atendentes.
function AtendenteVinculoPage({
  role,
  estocador,
  estocadores,
  atendentes,
  setAtendentes,
  registraEventoEstocador,
  notify,
}: {
  role: Role;
  estocador: string;
  estocadores: Estocador[];
  atendentes: Record<string, Atendente[]>;
  setAtendentes: React.Dispatch<React.SetStateAction<Record<string, Atendente[]>>>;
  registraEventoEstocador: (nome: string, evento: string, detalhe?: string) => void;
  notify: (m: string) => void;
}) {
  const navigate = useNavigate();
  const pj = estocadores.find((e) => e.name === estocador) ?? null;
  const existentes = pj ? atendentes[pj.name] ?? [] : [];
  function voltarFicha() {
    navigate(
      `/${role}/habilitacao/estocador/${encodeURIComponent(estocador)}?secao=atendentes`,
    );
  }
  function vincular(
    escolhido: { cpf: string; nome: string; usuario: string },
    reativando: boolean,
  ) {
    if (!pj) return;
    if (reativando) {
      setAtendentes((prev) => ({
        ...prev,
        [pj.name]: (prev[pj.name] ?? []).map((a) =>
          a.cpf === escolhido.cpf ? { ...a, situacao: "ATIVO" } : a,
        ),
      }));
      registraEventoEstocador(pj.name, "Atendente reativado", `${escolhido.nome} — vínculo por CPF`);
      notify(`Atendente reativado — opera em nome da ${pj.name}.`);
    } else {
      setAtendentes((prev) => ({
        ...prev,
        [pj.name]: [
          ...(prev[pj.name] ?? []),
          { cpf: escolhido.cpf, nome: escolhido.nome, usuario: escolhido.usuario, situacao: "ATIVO" },
        ],
      }));
      registraEventoEstocador(pj.name, "Atendente habilitado", `${escolhido.nome} — vínculo por CPF`);
      notify(`Atendente habilitado — opera em nome da ${pj.name}.`);
    }
    voltarFicha();
  }
  return (
    <div className="page-container">
      <div className="tag-detail-actions tag-detail-hero">
        <Link
          className="tag-back-link"
          to={`/${role}/habilitacao/estocador/${encodeURIComponent(estocador)}`}
          aria-label="Voltar ao detalhe do estocador"
        >
          ←
        </Link>
        <div className="tag-detail-hero-copy">
          <div>
            <h1>Habilitar atendente</h1>
          </div>
          <p>Vínculo por CPF — o atendente opera em nome da PJ</p>
        </div>
        <div className="header-actions" style={{ marginLeft: "auto", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
          <strong style={{ fontSize: 13, color: "#2f4259" }}>{pj?.name ?? estocador}</strong>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Badge tone="neutral">{labelPerfil(pj?.perfil ?? "")}</Badge>
            <Badge tone={pj?.canal === "NOVO" ? "blue" : "yellow"}>
              {pj?.canal === "NOVO" ? "Operando pelo novo" : "Opera pelo Portal Antigo"}
            </Badge>
            <Badge tone={pj?.active ? "green" : "red"}>{pj?.active ? "Ativo" : "Suspenso"}</Badge>
          </div>
        </div>
      </div>

      <BaseBuscaAtendente
        existentes={existentes}
        notify={notify}
        onVincular={vincular}
        onCancelar={voltarFicha}
      />
    </div>
  );
}

// CNPJ de demonstração para a agropecuária criada no ato (mock formatado no padrão dos
// seeds da Habilitação — "CNPJ 92.841.760/0001-08"); sem validade real de dígito
function gerarCnpjMock(): string {
  const d = () => String(Math.floor(Math.random() * 10));
  const bloco = (n: number) => Array.from({ length: n }, d).join("");
  return `CNPJ ${bloco(2)}.${bloco(3)}.${bloco(3)}/0001-${bloco(2)}`;
}

// ==== Cadastro de Fábricas (SEAPI) ====
// A fábrica é PJ com atendentes na MESMA estrutura das lojas agropecuárias: listagem +
// modal de cadastro (razão social obrigatória — ERR-002 — e usuária do sistema opcional) e
// ficha com painel de atendentes espelho da Habilitação. O cadastro vivo alimenta os demais
// fluxos: o destino da distribuição de faixas e a fila da fábrica leem a fatia `fabricas`.
function FabricasPage({
  notify,
  role,
  fabricas,
  setFabricas,
  atendentesFabrica,
  atendentes,
  estocadores,
  setEstocadores,
}: {
  notify: (m: string) => void;
  role: Role;
  fabricas: Fabrica[];
  setFabricas: React.Dispatch<React.SetStateAction<Fabrica[]>>;
  atendentesFabrica: Record<string, Atendente[]>;
  atendentes: Record<string, Atendente[]>;
  estocadores: Estocador[];
  setEstocadores: React.Dispatch<React.SetStateAction<Estocador[]>>;
}) {
  const navigate = useNavigate();
  const [busca, setBusca] = useState("");
  const [filtroSituacao, setFiltroSituacao] = useState("Todas as situações");
  // Filtro de TIPO (chips Todos × Fábricas × Agropecuárias) — a tabela lista as DUAS espécies
  // de PJ do subsistema (vocabulário do legado: menu "Agropecuária" geria a PJ + atendentes)
  const [filtroTipo, setFiltroTipo] = useState<"Todos" | "FABRICA" | "AGROPECUARIA">("Todos");
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const [cadastroAberto, setCadastroAberto] = useState(false);
  // Modal de criação com DESTINO: Fábrica (tabela desta tela) × Agropecuária (nasce como
  // estocador PJ habilitado — habilitação constitutiva no mesmo ato; aparece na Gestão de
  // estocadores, onde o painel de atendentes já funciona para qualquer PJ)
  const [tipoCadastro, setTipoCadastro] = useState<"FABRICA" | "AGROPECUARIA">("FABRICA");
  const [razaoSocial, setRazaoSocial] = useState("");
  const [usuarioBusca, setUsuarioBusca] = useState("");
  const [usuarioSel, setUsuarioSel] = useState<{ usuario: string; nome: string } | null>(null);
  const [usuarioListaAberta, setUsuarioListaAberta] = useState(false);
  const [erroCadastro, setErroCadastro] = useState("");
  // Tabela UNIFICADA das PJ do subsistema (semântica do legado: o menu "Agropecuária" geria
  // TODAS as agropecuárias-PJ, não só as recém-criadas — aqui entram as LOJA_AGROPECUARIA
  // do cadastro de estocadores (seeds + habilitadas) + as fábricas da fatia própria)
  const agropecuarias = estocadores.filter((e) => e.perfil === "LOJA_AGROPECUARIA");
  const linhas = [
    ...fabricas.map((f) => ({
      tipo: "FABRICA" as const,
      nome: f.razaoSocial,
      doc: f.cnpj || "CNPJ não informado",
      usuario: f.usuario ?? null,
      active: f.active,
      nAtendentes: (atendentesFabrica[f.razaoSocial] ?? []).filter((a) => a.situacao === "ATIVO")
        .length,
      dest: `/${role}/fabricas/${encodeURIComponent(f.razaoSocial)}`,
    })),
    ...agropecuarias.map((e) => ({
      tipo: "AGROPECUARIA" as const,
      nome: e.name,
      doc: e.doc,
      usuario: null,
      active: e.active,
      nAtendentes: (atendentes[e.name] ?? []).filter((a) => a.situacao === "ATIVO").length,
      dest: `/${role}/habilitacao/estocador/${encodeURIComponent(e.name)}`,
    })),
  ];
  const rows = linhas.filter((l) => {
    if (filtroTipo !== "Todos" && l.tipo !== filtroTipo) return false;
    if (filtroSituacao === "Ativas" && !l.active) return false;
    if (filtroSituacao === "Inativas" && l.active) return false;
    const q = busca.trim().toLowerCase();
    if (q && !`${l.nome} ${l.doc}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const activeFilterCount = [
    filtroTipo !== "Todos",
    filtroSituacao !== "Todas as situações",
    busca.trim() !== "",
  ].filter(Boolean).length;
  function clearFilters() {
    setBusca("");
    setFiltroTipo("Todos");
    setFiltroSituacao("Todas as situações");
  }
  function abrirCadastro() {
    setTipoCadastro("FABRICA");
    setRazaoSocial("");
    setUsuarioBusca("");
    setUsuarioSel(null);
    setUsuarioListaAberta(false);
    setErroCadastro("");
    setCadastroAberto(true);
  }
  function salvarCadastro() {
    const nome = razaoSocial.trim();
    // ERR-002 — razão social obrigatória (mensagem inline do catálogo)
    if (!nome) {
      setErroCadastro("Campo obrigatório: razão social.");
      return;
    }
    // Duplicata AMPLIADA (uma razão social não pode nascer nos dois papéis): checa contra
    // as fábricas DESTE cadastro E contra os estocadores da Habilitação (PJ × PF)
    const existenteFabrica = fabricas.some((f) => f.razaoSocial.toLowerCase() === nome.toLowerCase());
    const existenteEstocador = estocadores.some((e) => e.name.toLowerCase() === nome.toLowerCase());
    if (existenteFabrica) {
      setErroCadastro("Já existe uma fábrica cadastrada com esta razão social.");
      return;
    }
    if (existenteEstocador) {
      setErroCadastro("Já existe um estocador habilitado com esta razão social.");
      return;
    }
    if (tipoCadastro === "AGROPECUARIA") {
      // Habilitação constitutiva no mesmo ato (RN-001): a agropecuária é ator puro — nasce
      // direto como estocador PJ (perfil Loja agropecuária, ligado no novo) e NÃO entra na
      // fatia de fábricas; atendentes ficam a cargo do painel padrão da Habilitação
      const hoje = new Date().toLocaleDateString("pt-BR");
      setEstocadores((prev) => [
        {
          name: nome,
          doc: gerarCnpjMock(),
          city: "—",
          type: "PJ",
          active: true,
          canal: "NOVO",
          perfil: "LOJA_AGROPECUARIA",
          origem: `Habilitado pela SEAPI em ${hoje}`,
          ligadoEm: hoje,
          atendentes: 0,
        },
        ...prev,
      ]);
      notify(`Agropecuária habilitada — ${nome} aparece na Gestão de estocadores.`);
      setCadastroAberto(false);
      return;
    }
    setFabricas((prev) => [
      {
        razaoSocial: nome,
        cnpj: "",
        cidade: "",
        usuario: usuarioSel?.usuario ?? null,
        active: true,
      },
      ...prev,
    ]);
    notify(`Fábrica cadastrada — ${nome} já vale para distribuição de faixas e pedidos.`);
    setCadastroAberto(false);
  }
  const usuariosFiltrados = USUARIOS_SISTEMA.filter((u) =>
    `${u.usuario} ${u.nome}`.toLowerCase().includes(usuarioBusca.trim().toLowerCase()),
  );
  return (
    <div className="page-container">
      <section className="header">
        <h3>Agropecuárias e Fábricas</h3>
        <div className="header-actions">
          <button className="btn primary" onClick={abrirCadastro}>
            <Icon name="plus" /> Cadastrar PJ
          </button>
        </div>
      </section>

      <form className="filters-card" onSubmit={(e) => e.preventDefault()}>
        <div className="filters-header">
          <button type="button" className="filters-toggle" onClick={() => setFiltersExpanded((v) => !v)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d={filtersExpanded ? "M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" : "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"}/>
            </svg>
            <span className="filters-title">Filtros</span>
            {activeFilterCount > 0 && <span className="filter-count-badge">{activeFilterCount}</span>}
          </button>
          <div className="filters-header-actions">
            <button type="button" className="btn-search">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              Pesquisar
            </button>
            <button type="button" className="btn-clear" onClick={clearFilters}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
              Limpar
            </button>
          </div>
        </div>
        {filtersExpanded && (
          <div className="filters-body">
            <div className="filter-row filter-row--full">
              <div className="search-field filter-field">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                <input
                  placeholder="Buscar por razão social ou CNPJ..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                />
              </div>
            </div>
            <div className="filter-row">
              <div className="filter-field">
                <span className="period-label">Tipo de PJ</span>
                <div className="chip-set" style={{ flexWrap: "wrap" }}>
                  {(["Todos", "FABRICA", "AGROPECUARIA"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`chip ${filtroTipo === t ? "active" : ""}`}
                      onClick={() => setFiltroTipo(t)}
                    >
                      {t === "Todos" ? "Todos" : t === "FABRICA" ? "Fábricas" : "Agropecuárias"}
                    </button>
                  ))}
                </div>
              </div>
              <select className="filter-field" value={filtroSituacao} onChange={(e) => setFiltroSituacao(e.target.value)}>
                <option>Todas as situações</option>
                <option>Ativas</option>
                <option>Inativas</option>
              </select>
            </div>
          </div>
        )}
      </form>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Pessoa jurídica</th>
              <th>Tipo</th>
              <th>Usuária do sistema</th>
              <th>Situação</th>
              <th>Atendentes</th>
              <th className="th-actions">Ações</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <tr key={`${l.tipo}-${l.nome}`}>
                <td className="range-cell">
                  <strong>{l.nome}</strong>
                  <span>{l.doc}</span>
                </td>
                <td>
                  <Badge tone={l.tipo === "FABRICA" ? "blue" : "green"}>
                    {l.tipo === "FABRICA" ? "Fábrica" : "Agropecuária"}
                  </Badge>
                </td>
                <td>{l.usuario ?? "—"}</td>
                <td>
                  <Badge tone={l.active ? "green" : "neutral"}>{l.active ? "Ativa" : "Inativa"}</Badge>
                </td>
                <td>{l.nAtendentes}</td>
                <td className="td-actions">
                  <div className="action-cell">
                    <button className="text-btn" onClick={() => navigate(l.dest)}>
                      Detalhes
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <div className="empty">
                    <div>
                      <Icon name="factory" size={27} />
                    </div>
                    <strong>Nenhuma PJ neste filtro</strong>
                    <span>Ajuste os filtros ou cadastre a primeira fábrica/agropecuária.</span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="panel-foot">
        <span>Exibindo {rows.length} de {linhas.length} pessoas jurídicas</span>
      </div>

      {cadastroAberto && (
        <ModalShell
          title={tipoCadastro === "FABRICA" ? "Cadastrar fábrica" : "Habilitar agropecuária"}
          subtitle={
            tipoCadastro === "FABRICA"
              ? "A fábrica é pessoa jurídica e usuária do sistema — depois do cadastro, habilite os atendentes por CPF na ficha dela"
              : "A agropecuária nasce habilitada como estocador PJ (ligado no novo) — atendentes ficam a cargo do painel da Gestão de estocadores"
          }
          onClose={() => setCadastroAberto(false)}
        >
          <div className="modal-body form-grid">
            <div className="wide">
              <span className="filter-label" style={{ display: "block", marginBottom: 8 }}>
                TIPO DE PESSOA JURÍDICA
              </span>
              <div className="chip-set">
                {(["FABRICA", "AGROPECUARIA"] as const).map((t) => (
                  <button
                    key={t}
                    className={`chip ${tipoCadastro === t ? "active" : ""}`}
                    onClick={() => {
                      setTipoCadastro(t);
                      setErroCadastro("");
                    }}
                  >
                    {t === "FABRICA" ? "Fábrica" : "Agropecuária"}
                  </button>
                ))}
              </div>
              <p className="modal-copy" style={{ padding: "8px 0 0" }}>
                {tipoCadastro === "FABRICA"
                  ? "Entra na tabela desta tela e vale para a distribuição de faixas e os pedidos."
                  : "Não entra nesta tabela — nasce como estocador habilitado e aparece na Gestão de estocadores."}
              </p>
            </div>
            <label className="wide">
              <span>RAZÃO SOCIAL *</span>
              <input
                value={razaoSocial}
                placeholder={tipoCadastro === "FABRICA" ? "Razão social da pessoa jurídica..." : "Razão social da agropecuária..."}
                onChange={(e) => {
                  setRazaoSocial(e.target.value);
                  setErroCadastro("");
                }}
              />
              {erroCadastro && <span className="field-error">{erroCadastro}</span>}
            </label>
            <label className="wide">
              <span>USUÁRIA DO SISTEMA (OPCIONAL)</span>
              <div className="autocomplete-box">
                <input
                  value={usuarioSel?.usuario ?? usuarioBusca}
                  placeholder="Buscar usuária por username ou nome..."
                  onChange={(e) => {
                    setUsuarioBusca(e.target.value);
                    setUsuarioSel(null);
                    setUsuarioListaAberta(true);
                  }}
                  onFocus={() => setUsuarioListaAberta(true)}
                  onBlur={() => {
                    window.setTimeout(() => setUsuarioListaAberta(false), 150);
                  }}
                />
                {usuarioListaAberta && (
                  <div className="autocomplete-menu">
                    {usuariosFiltrados.length === 0 ? (
                      <div className="autocomplete-empty">Nenhuma usuária encontrada</div>
                    ) : (
                      usuariosFiltrados.map((u) => (
                        <button
                          type="button"
                          key={u.usuario}
                          className="autocomplete-item"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setUsuarioSel(u);
                            setUsuarioBusca(u.usuario);
                            setUsuarioListaAberta(false);
                          }}
                        >
                          <span>{u.usuario}</span>
                          <span className="autocomplete-rotulo">{u.nome}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </label>
            <p className="modal-copy wide">
              A usuária é opcional no cadastro — o acesso operacional da fábrica segue pelos
              atendentes habilitados por CPF.
            </p>
          </div>
          <div className="modal-actions">
            <button className="btn secondary" onClick={() => setCadastroAberto(false)}>
              Cancelar
            </button>
            <button className="btn primary" onClick={salvarCadastro}>
              {tipoCadastro === "FABRICA" ? "Cadastrar fábrica" : "Habilitar agropecuária"}
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}

// Ficha da fábrica — MESMO padrão da ficha do estocador: herói com ações + painel de
// atendentes espelho da Habilitação (a fábrica é sempre PJ — o painel é sempre visível;
// só PJ habilita atendentes e a fábrica nunca é PF, sem caso de ocultação aqui).
function FabricaDetalhePage() {
  const { nome } = useParams();
  const context = useOutletContext<PrototypeContext>();
  const { role, notify, fabricas, setFabricas, atendentesFabrica, setAtendentesFabrica } = context;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fab = fabricas.find((f) => f.razaoSocial === nome) ?? null;
  const [desativando, setDesativando] = useState<string | null>(null);
  const listaAtendentes = fab ? atendentesFabrica[fab.razaoSocial] ?? [] : [];
  useEffect(() => {
    if (searchParams.get("secao") === "atendentes") {
      document.getElementById("painel-atendentes")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [searchParams, listaAtendentes.length]);
  if (!fab) {
    return (
      <section className="panel movement-not-found">
        <div className="empty">
          <div>
            <Icon name="alert" size={27} />
          </div>
          <strong>Fábrica não encontrada</strong>
          <span>A fábrica informada não está na listagem do cadastro.</span>
          <Link className="btn secondary" to={`/${context.role}/fabricas`}>
            Voltar às fábricas
          </Link>
        </div>
      </section>
    );
  }
  function toggleAtiva() {
    setFabricas((prev) =>
      prev.map((x) => (x.razaoSocial === fab!.razaoSocial ? { ...x, active: !x.active } : x)),
    );
    notify(fab!.active ? "Fábrica inativada com sucesso." : "Fábrica reativada com sucesso.");
  }
  function desativarAtendente(cpf: string) {
    if (!fab) return;
    setAtendentesFabrica((prev) => ({
      ...prev,
      [fab.razaoSocial]: (prev[fab.razaoSocial] ?? []).map((a) =>
        a.cpf === cpf ? { ...a, situacao: "DESATIVADO" } : a,
      ),
    }));
    const nomeAtendente =
      (atendentesFabrica[fab.razaoSocial] ?? []).find((a) => a.cpf === cpf)?.nome ?? "";
    notify(`Atendente desativado — exclusão lógica; ${nomeAtendente} permanece no cadastro.`);
    setDesativando(null);
  }
  function reativarAtendente(cpf: string) {
    if (!fab) return;
    setAtendentesFabrica((prev) => ({
      ...prev,
      [fab.razaoSocial]: (prev[fab.razaoSocial] ?? []).map((a) =>
        a.cpf === cpf ? { ...a, situacao: "ATIVO" } : a,
      ),
    }));
    notify(`Atendente reativado — volta a operar em nome de ${fab.razaoSocial}`);
  }
  return (
    <>
      <div className="tag-detail-actions tag-detail-hero">
        <Link className="tag-back-link" to={`/${role}/fabricas`} aria-label="Voltar às fábricas">
          ←
        </Link>
        <div className="tag-detail-hero-copy">
          <div>
            <h1>Ficha da fábrica — {fab.razaoSocial}</h1>
            <Badge tone={fab.active ? "green" : "neutral"}>{fab.active ? "Ativa" : "Inativa"}</Badge>
          </div>
          <p>{fab.cnpj || "CNPJ não informado"} · {fab.cidade || "—"} · {labelPerfil("FABRICA")}</p>
        </div>
        <div className="header-actions" style={{ marginLeft: "auto" }}>
          <button className="btn primary" onClick={toggleAtiva}>
            {fab.active ? "Inativar fábrica" : "Reativar fábrica"}
          </button>
        </div>
      </div>

      <div className="tag-detail-grid">
        <section className="panel tag-info-panel custody-panel">
          <div className="panel-head">
            <div>
              <h2>Detalhes do cadastro</h2>
              <p>Identidade da pessoa jurídica e acesso ao sistema</p>
            </div>
            <div className="stat-icon blue">
              <Icon name="factory" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Natureza</dt>
                <dd>Pessoa jurídica</dd>
              </div>
              <div>
                <dt>CNPJ</dt>
                <dd>{fab.cnpj || "—"}</dd>
              </div>
              <div>
                <dt>Cidade</dt>
                <dd>{fab.cidade || "—"}</dd>
              </div>
              <div>
                <dt>Usuária do sistema</dt>
                <dd>{fab.usuario ?? "—"}</dd>
              </div>
              <div>
                <dt>Situação</dt>
                <dd>
                  <Badge tone={fab.active ? "green" : "neutral"}>{fab.active ? "Ativa" : "Inativa"}</Badge>
                </dd>
              </div>
              <div>
                <dt>Atendentes habilitados</dt>
                <dd>{listaAtendentes.filter((a) => a.situacao === "ATIVO").length}</dd>
              </div>
            </dl>
          </div>
        </section>

        <PainelAtendentes
          lista={listaAtendentes}
          desativando={desativando}
          setDesativando={setDesativando}
          onDesativar={desativarAtendente}
          onReativar={reativarAtendente}
          onHabilitar={() =>
            navigate(
              `/${role}/fabricas/vinculo?fabrica=${encodeURIComponent(fab.razaoSocial)}`,
            )
          }
          textoVazio="Nenhum atendente vinculado — habilite pelo botão acima."
        />
      </div>
    </>
  );
}

// Página dedicada do vínculo de atendente da FÁBRICA — deep link da ficha
// (/fabricas/vinculo?fabrica=<razão social>); a fábrica é sempre PJ, então o guard de
// natureza (só PJ habilita) nunca bloqueia aqui — a validação compartilhada cobre os dois
// chamadores (loja × fábrica). Grava na fatia de atendentes POR fábrica e volta à ficha.
function FabricaAtendenteVinculoPage() {
  const context = useOutletContext<PrototypeContext>();
  const { role, notify, fabricas, atendentesFabrica, setAtendentesFabrica } = context;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fabricaNome = searchParams.get("fabrica") ?? "";
  const fab = fabricas.find((f) => f.razaoSocial === fabricaNome) ?? null;
  const existentes = fab ? atendentesFabrica[fab.razaoSocial] ?? [] : [];
  function voltarFicha() {
    navigate(`/${role}/fabricas/${encodeURIComponent(fabricaNome)}?secao=atendentes`);
  }
  function vincular(
    escolhido: { cpf: string; nome: string; usuario: string },
    reativando: boolean,
  ) {
    if (!fab) return;
    if (reativando) {
      setAtendentesFabrica((prev) => ({
        ...prev,
        [fab.razaoSocial]: (prev[fab.razaoSocial] ?? []).map((a) =>
          a.cpf === escolhido.cpf ? { ...a, situacao: "ATIVO" } : a,
        ),
      }));
      notify(`Atendente reativado — opera em nome da ${fab.razaoSocial}`);
    } else {
      setAtendentesFabrica((prev) => ({
        ...prev,
        [fab.razaoSocial]: [
          ...(prev[fab.razaoSocial] ?? []),
          { cpf: escolhido.cpf, nome: escolhido.nome, usuario: escolhido.usuario, situacao: "ATIVO" },
        ],
      }));
      notify(`Atendente habilitado — opera em nome da ${fab.razaoSocial}`);
    }
    voltarFicha();
  }
  if (!fab) {
    return (
      <div className="request-layout">
        <section className="panel request-form">
          <div className="panel-head">
            <div>
              <h2>Habilitar atendente</h2>
              <p>
                Fábrica não encontrada para o vínculo — volte e abra a ficha de uma fábrica
                cadastrada.
              </p>
            </div>
          </div>
          <div style={{ padding: "0 24px 24px" }}>
            <Link className="btn secondary" to={`/${role}/fabricas`}>
              ← Voltar
            </Link>
          </div>
        </section>
      </div>
    );
  }
  return (
    <div className="page-container">
      <div className="tag-detail-actions tag-detail-hero">
        <Link
          className="tag-back-link"
          to={`/${role}/fabricas/${encodeURIComponent(fab.razaoSocial)}`}
          aria-label="Voltar ao detalhe da fábrica"
        >
          ←
        </Link>
        <div className="tag-detail-hero-copy">
          <div>
            <h1>Habilitar atendente</h1>
          </div>
          <p>Vínculo por CPF — o atendente opera em nome da PJ</p>
        </div>
        <div className="header-actions" style={{ marginLeft: "auto", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
          <strong style={{ fontSize: 13, color: "#2f4259" }}>{fab.razaoSocial}</strong>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Badge tone="neutral">{labelPerfil("FABRICA")}</Badge>
            <Badge tone={fab.active ? "green" : "neutral"}>{fab.active ? "Ativa" : "Inativa"}</Badge>
          </div>
        </div>
      </div>

      <BaseBuscaAtendente
        existentes={existentes}
        notify={notify}
        onVincular={vincular}
        onCancelar={voltarFicha}
      />
    </div>
  );
}

function HabilitacaoNovoPage({
  notify,
  role,
  perfis,
  regras,
  estocadores,
  atendentes,
  setAtendentes,
  registraEventoEstocador,
}: {
  notify: (m: string) => void;
  role: Role;
  perfis: PerfilCatalogo[];
  regras: Record<string, PerfilRegras>;
  estocadores: Estocador[];
  atendentes: Record<string, Atendente[]>;
  setAtendentes: React.Dispatch<React.SetStateAction<Record<string, Atendente[]>>>;
  registraEventoEstocador: (nome: string, evento: string, detalhe?: string) => void;
}) {
  // Deep link da ficha: /habilitacao/novo?modo=ATENDENTE&estocador=<nome> → vínculo de atendente.
  // Sem query, o formulário segue o fluxo normal de habilitar estocador.
  const [searchParams] = useSearchParams();
  const modoAtendente = searchParams.get("modo") === "ATENDENTE";
  const estocadorNome = searchParams.get("estocador");
  const baseBusca = [
    { nome: "Comercial Rural Tradição Ltda.", doc: "12.345.678/0001-90", natureza: "PJ", cidade: "Bagé/RS", tipos: ["LOJA_AGROPECUARIA"] },
    { nome: "Agropecuária Campo Bom Ltda.", doc: "98.765.432/0001-10", natureza: "PJ", cidade: "Campo Bom/RS", tipos: ["LOJA_AGROPECUARIA"] },
    { nome: "Prefeitura Municipal de Dom Pedrito", doc: "87.123.456/0001-81", natureza: "PJ", cidade: "Dom Pedrito/RS", tipos: ["PREFEITURA"] },
    { nome: "Cooperativa Agropecuária Vale do Verde", doc: "45.678.912/0001-33", natureza: "PJ", cidade: "Frederico Westphalen/RS", tipos: ["COOPERATIVA_LEITE"] },
    { nome: "Fábrica de Brincos Oficiais RS Ltda.", doc: "33.222.111/0001-44", natureza: "PJ", cidade: "Porto Alegre/RS", tipos: ["FABRICA"] },
    { nome: "Fazenda Boa Vista Agropecuária Ltda.", doc: "51.999.888/0001-77", natureza: "PJ", cidade: "Uruguaiana/RS", tipos: ["PRODUTOR"] },
    { nome: "Antônio Carlos Silveira", doc: "123.456.789-00", natureza: "PF", cidade: "Alegrete/RS", tipos: ["CREDENCIADO", "PRODUTOR"] },
    { nome: "Maria Inês Ferreira", doc: "987.654.321-00", natureza: "PF", cidade: "Bagé/RS", tipos: ["CREDENCIADO", "PRODUTOR"] },
  ];
  type Titular = (typeof baseBusca)[number];
  const [busca, setBusca] = useState("");
  const [titular, setTitular] = useState<Titular | null>(null);
  const [perfil, setPerfil] = useState("LOJA_AGROPECUARIA");
  const [cidade, setCidade] = useState("");
  const [usarMesmoEndereco, setUsarMesmoEndereco] = useState(true);
  const [municipioQuery, setMunicipioQuery] = useState("");
  const [municipioAberto, setMunicipioAberto] = useState(false);
  const [cep, setCep] = useState("");
  const [tipoLogradouro, setTipoLogradouro] = useState("");
  const [logradouro, setLogradouro] = useState("");
  const [numero, setNumero] = useState("");
  const [complemento, setComplemento] = useState("");
  const [bairro, setBairro] = useState("");
  const [verRegras, setVerRegras] = useState(false);
  const [agro, setAgro] = useState<Titular | null>(null);
  const [atendente, setAtendente] = useState<Titular | null>(null);
  const [buscaAtendente, setBuscaAtendente] = useState("");
  const perfilLoja = perfil === "LOJA_AGROPECUARIA";
  const navigate = useNavigate();
  // Modo ATENDENTE (deep link da ficha) — após os hooks do formulário normal
  const pj = modoAtendente ? estocadores.find((e) => e.name === estocadorNome) ?? null : null;
  if (modoAtendente) {
    if (!pj) {
      return (
        <div className="request-layout">
          <section className="panel request-form">
            <div className="panel-head">
              <div>
                <h2>Habilitar atendente</h2>
                <p>
                  Estocador não encontrado para o vínculo — volte e abra a ficha de um estocador
                  pessoa jurídica habilitado.
                </p>
              </div>
            </div>
            <div style={{ padding: "0 24px 24px" }}>
              <Link className="btn secondary" to={`/${role}/habilitacao`}>
                ← Voltar
              </Link>
            </div>
          </section>
        </div>
      );
    }
    return (
      <AtendenteVinculoPage
        role={role}
        estocador={pj.name}
        estocadores={estocadores}
        atendentes={atendentes}
        setAtendentes={setAtendentes}
        registraEventoEstocador={registraEventoEstocador}
        notify={notify}
      />
    );
  }
  // Catálogo completo (9 perfis + os criados pela SEAPI na sessão) com fallback: perfil sem
  // restrição registrada opera livre (postura padrão — RN-012)
  const regrasPerfil =
    regras[perfil] ??
    (Object.fromEntries(perfilMovimentos.map((m) => [m, { origem: { tipo: "LIVRE" }, destino: { tipo: "LIVRE" } }])) as PerfilRegras);
  const resultados = busca.trim()
    ? baseBusca.filter((p) => `${p.nome} ${p.doc}`.toLowerCase().includes(busca.trim().toLowerCase()))
    : [];
  // RN-001/RN-012: perfis de PJ (todos, exceto Credenciado e Produtor) exigem titular
  // pessoa jurídica; o Produtor vincula a pessoa que ele já é — PF ou PJ (RN-013).
  // A busca também filtra pelo TIPO do cadastro: com Produtor selecionado, só produtores
  // aparecem (não lojas/prefeituras/cooperativas — feedback do operador)
  const perfilExigePJ = perfil !== "CREDENCIADO" && perfil !== "PRODUTOR";
  const resultadosCompat = resultados.filter(
    (p) => (!perfilExigePJ || p.natureza === "PJ") && p.tipos.includes(perfil),
  );
  const resultadosPJ = perfilLoja
    ? resultados.filter((p) => p.natureza === "PJ" && p.tipos.includes("LOJA_AGROPECUARIA"))
    : [];
  const resultadosPF = perfilLoja && buscaAtendente.trim()
    ? baseBusca.filter(
        (p) =>
          p.natureza === "PF" &&
          `${p.nome} ${p.doc}`.toLowerCase().includes(buscaAtendente.trim().toLowerCase()),
      )
    : [];
  function escolherAgro(p: Titular) {
    setAgro(p);
    setAtendente(null);
    setBusca("");
    setBuscaAtendente("");
    setCidade(p.cidade);
    setMunicipioQuery(p.cidade);
  }
  function escolherAtendente(p: Titular) {
    setAtendente(p);
    setBuscaAtendente("");
  }
  function limparEndereco() {
    setUsarMesmoEndereco(true);
    setMunicipioQuery("");
    setMunicipioAberto(false);
    setCep("");
    setTipoLogradouro("");
    setLogradouro("");
    setNumero("");
    setComplemento("");
    setBairro("");
  }
  function escolherTitular(p: Titular) {
    setTitular(p);
    setBusca("");
    limparEndereco();
    const cidadeTitular = p.cidade.split("/")[0];
    setCidade(cidadeTitular);
    setMunicipioQuery(cidadeTitular);
  }
  function buscarCep() {
    const digitos = cep.replace(/\D/g, "");
    if (digitos.length < 8) {
      notify("Informe um CEP com 8 dígitos para buscar o endereço.");
      return;
    }
    setTipoLogradouro("Rua");
    setLogradouro("Doutor José de Alencar");
    setBairro("Centro");
    notify("Endereço encontrado pelo CEP (base de demonstração).");
  }
  return (
    <div className="page-container">
      <div className="tag-detail-actions tag-detail-hero">
        <Link className="tag-back-link" to={`/${role}/habilitacao`} aria-label="Voltar aos estocadores">
          ←
        </Link>
        <div className="tag-detail-hero-copy">
          <div>
            <h1>Habilitar estocador</h1>
          </div>
          <p>Habilite pessoas físicas e jurídicas como estocadores da cadeia de custódia de brincos.</p>
        </div>
      </div>
      <section className="panel novo-estocador-panel">
        <div className="panel-head">
          <div>
            <h2>{perfilLoja ? "Agropecuária e atendente" : "Dados do titular"}</h2>
            <p>
              {perfilLoja
                ? "A agropecuária (PJ) é criada no Portal Antigo — aqui você habilita o estocador e vincula a pessoa que opera o balcão."
                : "Habilitação constitutiva do cadastro — o titular nasce habilitado e ligado neste sistema."}
            </p>
          </div>
        </div>
        <div className="modal-body">
          <label className="scan-input compact">
            <span>PERFIL DE ESTOCADOR — PARA VER AS REGRAS, USE O "i"</span>
            <div className="perfil-regras-controles">
              <select
                value={perfil}
                onChange={(e) => {
                  setPerfil(e.target.value);
                  // troca de perfil limpa a seleção e o estado derivado — o titular
                  // escolhido pode não ser compatível com o novo perfil
                  setTitular(null);
                  setCidade("");
                  setAgro(null);
                  setAtendente(null);
                  setBusca("");
                  setBuscaAtendente("");
                  limparEndereco();
                }}
              >
                {perfis.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.label ?? labelPerfil(p.code)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="info-regras-btn"
                title="Ver as regras de fluxo deste perfil"
                onClick={() => setVerRegras(true)}
              >
                <span className="i-glyph">i</span> ver regras
              </button>
            </div>
          </label>
          {perfil === "PRODUTOR" && (
            <p className="modal-copy" style={{ margin: "-6px 0 0", fontSize: 12 }}>
              O perfil <strong>Produtor</strong> também nasce automaticamente na primeira venda ao
              produtor (RN-013) — o cadastro manual pela SEAPI antecipa o produtor que ainda não
              comprou (ex.: destino de uma transferência entre produtores — RN-030).
            </p>
          )}
          {perfilLoja ? (
            <>
              {!agro ? (
                <label className="scan-input compact">
                  <span>AGROPECUÁRIA — BUSCAR A PJ CRIADA NO PORTAL ANTIGO (NOME OU CNPJ)</span>
                  <div>
                    <Icon name="search" />
                    <input
                      placeholder="Digite para buscar a agropecuária..."
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                    />
                  </div>
                </label>
              ) : (
                <div className="titular-ficha">
                  <div className="company-icon">PJ</div>
                  <div>
                    <strong>{agro.nome}</strong>
                    <span>
                      {agro.doc} · {agro.cidade} · agropecuária criada no Portal Antigo
                    </span>
                  </div>
                  <button
                    className="text-btn"
                    onClick={() => {
                      setAgro(null);
                      setAtendente(null);
                      setBusca("");
                    }}
                  >
                    trocar agropecuária
                  </button>
                </div>
              )}
              {busca.trim() && !agro && (
                <div className="busca-resultados">
                  {resultadosPJ.length === 0 && (
                    <span className="busca-vazia">
                      Nenhuma agropecuária encontrada — a criação de agropecuárias continua no
                      Portal Antigo. Vincule o atendente aqui depois de criá-la lá.
                    </span>
                  )}
                  {resultadosPJ.map((p) => (
                    <button key={p.doc} className="resultado-item" onClick={() => escolherAgro(p)}>
                      <strong>{p.nome}</strong>
                      <span>
                        {p.doc} · {p.cidade} · Pessoa jurídica
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {agro && (
                <>
                  {!atendente ? (
                    <label className="scan-input compact">
                      <span>ATENDENTE — BUSCAR A PESSOA NA BASE DE CADASTRO (NOME OU CPF)</span>
                      <div>
                        <Icon name="search" />
                        <input
                          placeholder="Digite para buscar a pessoa..."
                          value={buscaAtendente}
                          onChange={(e) => setBuscaAtendente(e.target.value)}
                        />
                      </div>
                    </label>
                  ) : (
                    <div className="titular-ficha">
                      <div className="company-icon">PF</div>
                      <div>
                        <strong>{atendente.nome}</strong>
                        <span>
                          {atendente.doc} · {atendente.cidade} · atende o balcão da loja
                        </span>
                      </div>
                      <button
                        className="text-btn"
                        onClick={() => {
                          setAtendente(null);
                          setBuscaAtendente("");
                        }}
                      >
                        trocar atendente
                      </button>
                    </div>
                  )}
                  {buscaAtendente.trim() && !atendente && (
                    <div className="busca-resultados">
                      {resultadosPF.length === 0 && (
                        <span className="busca-vazia">
                          Nenhuma pessoa encontrada para "{buscaAtendente}".
                        </span>
                      )}
                      {resultadosPF.map((p) => (
                        <button
                          key={p.doc}
                          className="resultado-item"
                          onClick={() => escolherAtendente(p)}
                        >
                          <strong>{p.nome}</strong>
                          <span>
                            {p.doc} · {p.cidade} · Pessoa física
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            <>
          {!titular ? (
            <label className="scan-input compact">
              <span>BUSCAR NA BASE DE CADASTRO — NOME, CPF OU CNPJ</span>
              <div>
                <Icon name="search" />
                <input
                  placeholder="Digite para buscar o titular..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                />
              </div>
            </label>
          ) : (
            <div className="titular-ficha">
              <div className="company-icon">{titular.natureza}</div>
              <div>
                <strong>{titular.nome}</strong>
                <span>
                  {titular.doc} · {titular.natureza === "PJ" ? "Pessoa jurídica — com atendentes" : "Pessoa física — sem atendentes"}
                </span>
              </div>
              <button
                className="text-btn"
                onClick={() => {
                  setTitular(null);
                  setCidade("");
                  limparEndereco();
                }}
              >
                trocar titular
              </button>
            </div>
          )}
          {busca.trim() && !titular && (
            <div className="busca-resultados">
              {resultados.length === 0 && (
                <span className="busca-vazia">Nenhum cadastro encontrado para "{busca}".</span>
              )}
              {resultados.length > 0 && resultadosCompat.length === 0 && (
                <span className="busca-vazia">
                  Nenhum titular compatível com o perfil {labelPerfil(perfil)} na base de cadastro
                  para "{busca}".
                </span>
              )}
              {resultadosCompat.map((p) => (
                <button key={p.doc} className="resultado-item" onClick={() => escolherTitular(p)}>
                  <strong>{p.nome}</strong>
                  <span>
                    {p.doc} · {p.cidade} · {p.natureza === "PJ" ? "Pessoa jurídica" : "Pessoa física"}
                  </span>
                </button>
              ))}
            </div>
          )}
            </>
          )}
          {(perfilLoja ? agro && atendente : titular) && (
            <div className="endereco-entrega">
              <span className="endereco-titulo">ENDEREÇO DE ENTREGA DOS BRINCOS</span>
              <label className="check-linha">
                <input
                  type="checkbox"
                  checked={usarMesmoEndereco}
                  onChange={(e) => setUsarMesmoEndereco(e.target.checked)}
                />
                <span>
                  {perfilLoja
                    ? `Usar o mesmo endereço da agropecuária (${agro?.cidade}).`
                    : `Usar o mesmo endereço do titular (${titular?.cidade}).`}
                </span>
              </label>
              {!usarMesmoEndereco && (
                <div className="endereco-grade">
                  <label className="scan-input compact select-pesquisa">
                    <span>MUNICÍPIO/UF</span>
                    <div>
                      <input
                        placeholder="Pesquisar município..."
                        value={municipioQuery}
                        onFocus={() => setMunicipioAberto(true)}
                        onBlur={() => setMunicipioAberto(false)}
                        onChange={(e) => {
                          setMunicipioQuery(e.target.value);
                          setMunicipioAberto(true);
                        }}
                      />
                    </div>
                    {municipioAberto && (
                      <div className="lista-municipios" onMouseDown={(e) => e.preventDefault()}>
                        {(() => {
                          const filtrados = municipiosRS.filter((m) =>
                            m.toLowerCase().includes(municipioQuery.trim().toLowerCase()),
                          );
                          if (filtrados.length === 0)
                            return (
                              <span className="lista-vazia">
                                Nenhum município encontrado para "{municipioQuery}".
                              </span>
                            );
                          return filtrados.map((m) => (
                            <button
                              key={m}
                              type="button"
                              className={`item-municipio ${m === cidade ? "selecionado" : ""}`}
                              onClick={() => {
                                setCidade(m);
                                setMunicipioQuery(m);
                                setMunicipioAberto(false);
                              }}
                            >
                              {m}
                            </button>
                          ));
                        })()}
                      </div>
                    )}
                  </label>
                  <div className="cep-bloco">
                    <label className="scan-input compact">
                      <span>CEP</span>
                      <div>
                        <input
                          placeholder="00000-000..."
                          value={cep}
                          onChange={(e) => setCep(e.target.value)}
                        />
                      </div>
                    </label>
                    <button type="button" className="text-btn" onClick={buscarCep}>
                      Buscar endereço
                    </button>
                  </div>
                  <label className="scan-input compact">
                    <span>TIPO DE LOGRADOURO</span>
                    <div>
                      <select
                        value={tipoLogradouro}
                        onChange={(e) => setTipoLogradouro(e.target.value)}
                      >
                        <option value="">Selecione...</option>
                        <option>Rua</option>
                        <option>Avenida</option>
                        <option>Travessa</option>
                        <option>Rodovia</option>
                        <option>Distrito</option>
                      </select>
                    </div>
                  </label>
                  <label className="scan-input compact">
                    <span>LOGRADOURO</span>
                    <div>
                      <input
                        placeholder="Ex.: Doutor José de Alencar..."
                        value={logradouro}
                        onChange={(e) => setLogradouro(e.target.value)}
                      />
                    </div>
                  </label>
                  <label className="scan-input compact">
                    <span>NÚMERO</span>
                    <div>
                      <input
                        placeholder="Ex.: 1234..."
                        value={numero}
                        onChange={(e) => setNumero(e.target.value)}
                      />
                    </div>
                  </label>
                  <label className="scan-input compact">
                    <span>COMPLEMENTO (OPCIONAL)</span>
                    <div>
                      <input
                        placeholder="Ex.: Sala 2..."
                        value={complemento}
                        onChange={(e) => setComplemento(e.target.value)}
                      />
                    </div>
                  </label>
                  <label className="scan-input compact">
                    <span>BAIRRO</span>
                    <div>
                      <input
                        placeholder="Ex.: Centro..."
                        value={bairro}
                        onChange={(e) => setBairro(e.target.value)}
                      />
                    </div>
                  </label>
                </div>
              )}
            </div>
          )}
          <p className="modal-copy">
            {perfilLoja ? (
              <>
                A criação da agropecuária continua no <strong>Portal Antigo</strong> — aqui você
                apenas habilita o estocador e <strong>vincula o atendente</strong> que opera o
                balcão. O estoque fica em custódia da agropecuária; a venda ao produtor é
                registrada pelo atendente, com leitura do código de barras.
              </>
            ) : (
              <>
                O titular nasce <strong>habilitado e ligado neste sistema</strong> — não há regime
                intermediário. As regras de fluxo do perfil selecionado passam a valer a partir do
                primeiro lançamento.
              </>
            )}
          </p>
        </div>
        <div className="modal-actions">
          <button className="btn secondary pill" onClick={() => navigate(`/${role}/habilitacao`)}>
            Cancelar
          </button>
          <button
            className="btn primary pill"
            disabled={perfilLoja ? !agro || !atendente : !titular}
            onClick={() => {
              if (!usarMesmoEndereco && (!cep.trim() || !logradouro.trim())) {
                notify(
                  "Preencha o endereço de entrega dos brincos — ou volte a usar o endereço de referência.",
                );
                return;
              }
              if (perfilLoja && agro && atendente) {
                notify(
                  `${atendente.nome} vinculada como atendente de ${agro.nome} — estocador habilitado e ligado no novo.`,
                );
                navigate(`/${role}/habilitacao`);
                return;
              }
              if (!titular) return;
              notify(
                `Estocador habilitado e ligado no novo — ${titular.nome}, perfil ${labelPerfil(
                  perfil,
                )}${usarMesmoEndereco ? "" : ", entrega em endereço próprio declarado"}.`,
              );
              navigate(`/${role}/habilitacao`);
            }}
          >
            {perfilLoja ? "Vincular atendente" : "Habilitar estocador"}
          </button>
        </div>
      </section>
      {verRegras && (
        <ModalShell
          title="Regras de fluxo do perfil"
          subtitle={`${labelPerfil(perfil)} — em vigor a partir do primeiro lançamento`}
          onClose={() => setVerRegras(false)}
        >
          <div className="modal-body">
            <div className="table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Lançamento</th>
                    <th>Receber</th>
                    <th>Enviar</th>
                  </tr>
                </thead>
                <tbody>
                  {perfilMovimentos.map((movement) => (
                    <tr key={movement}>
                      <td>
                        <div className="movement-name">
                          <strong>{movement}</strong>
                          <InfoTip texto={movimentoDesc[movement] ?? ""} />
                        </div>
                      </td>
                      <td>
                        {celulaNaoAplicavel(perfil, movement, "destino") ? (
                          <span
                            className="celula-na-aplicavel"
                            title={celulaNaoAplicavel(perfil, movement, "destino") ?? undefined}
                          >
                            <Badge tone="neutral">Não aplicável</Badge>
                          </span>
                        ) : (
                          badgeRegraFluxo(regrasPerfil[movement].destino, "destino")
                        )}
                      </td>
                      <td>
                        {celulaNaoAplicavel(perfil, movement, "origem") ? (
                          <span
                            className="celula-na-aplicavel"
                            title={celulaNaoAplicavel(perfil, movement, "origem") ?? undefined}
                          >
                            <Badge tone="neutral">Não aplicável</Badge>
                          </span>
                        ) : (
                          badgeRegraFluxo(regrasPerfil[movement].origem, "origem")
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="modal-copy">
              Configuração inicial do perfil — ajustável pela SEAPI em Perfis e regras de fluxo.
            </p>
          </div>
          <div className="modal-actions">
            <button className="btn primary pill" onClick={() => setVerRegras(false)}>
              Entendi
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}

// Dados demonstrativos dos painéis de acompanhamento (RN-024..RN-029) — layout apenas.
const estocadoresDashDemo = {
  filaIdade: [
    { label: "Até 2 dias", value: 9, color: "#4BA044" },
    { label: "3 a 7 dias", value: 4, color: "#d99a3b" },
    { label: "8 dias ou mais", value: 2, color: "#d64545" },
  ],
  tempoAprovador: [
    { label: "SEAPI", value: "1,4 dia", hint: "média das decisões na fila do estoque central" },
    { label: "Destinatário", value: "3,2 dias", hint: "aceite remoto (produtor e destino de transferência)" },
  ],
  throughput: [
    { label: "Semana 1", aprovadas: 14, recusadas: 3 },
    { label: "Semana 2", aprovadas: 11, recusadas: 2 },
    { label: "Semana 3", aprovadas: 16, recusadas: 4 },
    { label: "Semana 4", aprovadas: 9, recusadas: 1 },
  ],
  motivosRecusa: [
    { label: "Brinco já aplicado a animal", value: 13 },
    { label: "Destinatário fora do escopo do perfil", value: 9 },
    { label: "Quantidade divergente do pedido", value: 5 },
    { label: "Brinco reservado em outra pendência", value: 3 },
  ],
  concentracao: [
    { label: "Comercial Rural Tradição", value: 78400 },
    { label: "Coop. Lacteária Santa Fé", value: 56300 },
    { label: "Agropecuária Campos Novos", value: 39800 },
    { label: "Prefeitura de Gravataí", value: 24600 },
    { label: "Inspetoria de Porto Alegre", value: 20400 },
  ],
  envelhecimento: [
    { label: "0 a 30 dias", value: 342000, color: "#4BA044" },
    { label: "31 a 90 dias", value: 85000, color: "#d99a3b" },
    { label: "Mais de 90 dias", value: 21000, color: "#d64545" },
  ],
  perdasPerfil: [
    { label: "Habilitado", value: 170, taxa: "0,9% do lançamento" },
    { label: "Loja Agropecuária", value: 140, taxa: "1,6% do lançamento" },
    { label: "Prefeitura", value: 45, taxa: "1,4% do lançamento" },
    { label: "Cooperativa de Leite", value: 30, taxa: "1,1% do lançamento" },
  ],
  devolucoesLoja: [
    { label: "Agropecuária Vale Verde", value: 34 },
    { label: "Loja Agro Campo Bom", value: 19 },
    { label: "Ruralpe Comercial", value: 11 },
  ],
  estornosAtor: [
    { label: "Prefeitura de Gravataí", value: 7 },
    { label: "Agropecuária Campos Novos", value: 5 },
    { label: "Coop. Lacteária Santa Fé", value: 3 },
    { label: "Outros titulares", value: 2 },
  ],
  recusasMatriz: [
    { label: "Cooperativa de Leite · Transferência fora do escopo", value: 12 },
    { label: "Produtor · envio de venda bloqueado", value: 8 },
    { label: "Prefeitura · Transferência fora do escopo", value: 5 },
    { label: "Loja · envio de abastecimento bloqueado", value: 3 },
  ],
  fluxoPosicao: [
    { label: "Aplicados a animal", value: 18000, color: "#4BA044" },
    { label: "Em estoque na rede", value: 14500, color: "#1565c0" },
    { label: "Em fila ou trânsito", value: 2500, color: "#d99a3b" },
  ],
  leadTime: [
    { label: "Fábrica → leitura no estoque", value: 6, display: "6 dias", color: "#1565c0" },
    { label: "Estoque → produtor (venda)", value: 14, display: "14 dias", color: "#e5a33d" },
    { label: "Crédito → aplicação no animal", value: 26, display: "26 dias", color: "#4BA044" },
  ],
  consumoPerfil: [
    { label: "Habilitado", value: 6400, display: "6.400 brincos/mês" },
    { label: "Loja Agropecuária", value: 2900, display: "2.900 brincos/mês" },
    { label: "Prefeitura", value: 1100, display: "1.100 brincos/mês" },
    { label: "Cooperativa de Leite", value: 950, display: "950 brincos/mês" },
    { label: "IDA e EDA", value: 400, display: "400 brincos/mês" },
  ],
  posicao: [
    { label: "SEAPI — estoque central", value: 120000 },
    { label: "Fábrica — envio declarado (aguarda leitura)", value: 85000 },
    { label: "Rede de estocadores", value: 448000 },
  ],
  rupturas: [
    {
      ator: "Agropecuária Vale Verde",
      detalhe: "estoque de 1.800 brincos e consumo próprio de ~2.400/mês — esgota em ~3 semanas",
    },
    {
      ator: "Prefeitura de Cachoeira do Sul",
      detalhe: "estoque de 3.200 brincos e consumo de ~1.100/mês — esgota em ~3 meses",
    },
  ],
};

// Recortes de filtro do dashboard (padrão do dashboard de numeração: presets de período + chips)
const PERIODOS_ESTOQUES = [
  { id: 30, label: "Últimos 30 dias", nome: "30 dias", f: 1 / 3 },
  { id: 90, label: "Últimos 90 dias", nome: "90 dias", f: 1 },
  { id: 180, label: "Últimos 6 meses", nome: "6 meses", f: 2 },
  { id: 365, label: "Últimos 12 meses", nome: "12 meses", f: 4 },
];
const SHARE_PERFIL: Record<string, number> = {
  TODOS: 1,
  CREDENCIADO: 0.45,
  LOJA_AGROPECUARIA: 0.18,
  PREFEITURA: 0.12,
  COOPERATIVA_LEITE: 0.1,
  INSPETORIA: 0.07,
  POSTO: 0.03,
  SEAPI: 0.03,
  FABRICA: 0.02,
  PRODUTOR: 0.01,
};
const PREFIXO_PERFIL: Record<string, string> = {
  CREDENCIADO: "Habilitado",
  LOJA_AGROPECUARIA: "Loja Agropecuária",
  PREFEITURA: "Prefeitura",
  COOPERATIVA_LEITE: "Cooperativa de Leite",
  INSPETORIA: "IDA e EDA",
  POSTO: "IDA e EDA",
  SEAPI: "SEAPI",
  FABRICA: "Fábrica de brincos",
  PRODUTOR: "Produtor",
};
const REGIMES_FILTRO = [
  { id: "TODOS", label: "Todos os regimes" },
  { id: "NOVO", label: "Ligado no novo" },
  { id: "ANTIGO", label: "Portal Antigo" },
] as const;

function MiniBars({
  rows,
  unit,
}: {
  rows: { label: string; value: number; display?: string; color?: string }[];
  unit?: string;
}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="hbar-list">
      {rows.map((r) => (
        <div className="hbar-row creator" key={r.label}>
          <span className="hbar-name" title={r.label}>{r.label}</span>
          <div className="hbar-track">
            <span
              className="hbar-fill"
              style={{ width: `${Math.max(8, Math.round((r.value / max) * 100))}%`, background: r.color ?? "#4BA044" }}
            />
          </div>
          <span className="hbar-value">{r.display ?? `${fmtBR(r.value)}${unit ? ` ${unit}` : ""}`}</span>
        </div>
      ))}
    </div>
  );
}

function EstocadoresDashboard({
  role,
  perfis,
  auditoriaMatriz,
}: {
  role: Role;
  perfis: PerfilCatalogo[];
  auditoriaMatriz: AuditoriaMatrizRow[];
}) {
  const carga = 387;
  const ligados = 41;
  const noPortal = carga - ligados;
  const pct = Math.max(1, Math.round((ligados / carga) * 100));
  const porPerfil = [
    { nome: "CREDENCIADO", value: 299, color: "#4BA044" },
    { nome: "INSPETORIA", value: 79, color: "#1565c0" },
    { nome: "PREFEITURA", value: 5, color: "#9c27b0" },
    { nome: "COOPERATIVA_LEITE", value: 2, color: "#e5a33d" },
    { nome: "SEAPI", value: 1, color: "#e65100" },
    { nome: "LOJA_AGROPECUARIA", value: 1, color: "#46a2d5" },
  ];
  const D = estocadoresDashDemo;
  const [dashTab, setDashTab] = useState<
    "aprovacoes" | "rede" | "anomalias" | "fluxo" | "demanda" | "auditoria"
  >("aprovacoes");
  const [periodoId, setPeriodoId] = useState(90);
  const [perfilFiltro, setPerfilFiltro] = useState("TODOS");
  const [regimeFiltro, setRegimeFiltro] = useState<"TODOS" | "NOVO" | "ANTIGO">("TODOS");
  const [perfilAberto, setPerfilAberto] = useState(false);
  const perfilRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const fechar = (e: MouseEvent) => {
      if (perfilRef.current && !perfilRef.current.contains(e.target as Node)) {
        setPerfilAberto(false);
      }
    };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, []);

  // Recálculo dos painéis para o recorte selecionado (dados demonstrativos)
  // Recorte atual derivado do catálogo real de perfis (inclui os criados pela SEAPI)
  const labelDeFiltro = (code: string) => perfis.find((p) => p.code === code)?.label ?? labelPerfil(code);
  const opcoesPerfil = ["TODOS", ...perfis.map((p) => p.code)];
  const periodoSel = PERIODOS_ESTOQUES.find((p) => p.id === periodoId)!;
  const fP = periodoSel.f;
  const fR = regimeFiltro === "NOVO" ? 0.11 : regimeFiltro === "ANTIGO" ? 0.89 : 1;
  const fS = SHARE_PERFIL[perfilFiltro] ?? 0.02;
  const escSnap = (n: number) => (n > 0 ? Math.max(1, Math.round(n * fR * fS)) : 0);
  const escPeriodo = (n: number) => (n > 0 ? Math.max(1, Math.round(n * fP * fR * fS)) : 0);
  const prefixoPerfil =
    perfilFiltro === "TODOS" ? null : PREFIXO_PERFIL[perfilFiltro] ?? labelDeFiltro(perfilFiltro);
  const filtraPerfil = <T extends { label: string }>(rows: T[]) =>
    prefixoPerfil ? rows.filter((r) => r.label.startsWith(prefixoPerfil)) : rows;
  const barras = (
    rows: { label: string; value: number; display?: string; color?: string }[],
    unit?: string,
  ) =>
    rows.length === 0 ? (
      <p className="aging-note">Sem registros no recorte selecionado.</p>
    ) : (
      <MiniBars rows={rows} unit={unit} />
    );
  const perfilNome = perfilFiltro === "TODOS" ? "todos os perfis" : labelDeFiltro(perfilFiltro);
  const regimeNome = REGIMES_FILTRO.find((r) => r.id === regimeFiltro)?.label.toLowerCase() ?? "";
  const auditoriaFiltrada = prefixoPerfil
    ? auditoriaMatriz.filter((a) => a.perfil.startsWith(prefixoPerfil))
    : auditoriaMatriz;
  const tabs: { id: typeof dashTab; label: string }[] = [
    { id: "aprovacoes", label: "Aprovações" },
    { id: "rede", label: "Rede de estocadores" },
    { id: "anomalias", label: "Anomalias" },
    { id: "fluxo", label: "Fluxo da cadeia" },
    { id: "demanda", label: "Demanda e abastecimento" },
    { id: "auditoria", label: "Auditoria das regras" },
  ];
  return (
    <div className="page-container">
      <section className="header">
        <h3>Dashboard de estocadores</h3>
        <div className="header-actions">
          <Link className="btn secondary voltar-pill" to={`/${role}/habilitacao`}>
            ← Voltar
          </Link>
        </div>
      </section>
      <div className="dash-note">
        <span>
          Dados demonstrativos para validação de layout — não refletem números de produção. Os
          painéis acompanham a rede de estocadores, a fila de aprovações e a cadeia de custódia;
          os indicadores derivam dos registros do sistema (incluindo a visão dos titulares no
          Portal Antigo). Recorte atual: <strong>{periodoSel.nome}</strong> · <strong>{perfilNome}</strong> ·{" "}
          <strong>{regimeNome}</strong>.
        </span>
      </div>
      <div className="dash-filters">
        <div className="filter-group">
          <span className="filter-label">Período</span>
          <div className="chip-set">
            {PERIODOS_ESTOQUES.map((p) => (
              <button
                key={p.id}
                className={`chip ${periodoId === p.id ? "active" : ""}`}
                onClick={() => setPeriodoId(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <span className="filter-label">Regime</span>
          <div className="chip-set">
            {REGIMES_FILTRO.map((r) => (
              <button
                key={r.id}
                className={`chip ${regimeFiltro === r.id ? "active" : ""}`}
                onClick={() => setRegimeFiltro(r.id)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group multiselect" ref={perfilRef}>
          <span className="filter-label">Perfil</span>
          <button
            type="button"
            className={`filter-select ${perfilFiltro === "TODOS" ? "" : "ativo"}`}
            onClick={() => setPerfilAberto(!perfilAberto)}
          >
            {perfilFiltro === "TODOS" ? "Todos os perfis" : labelPerfil(perfilFiltro)}
            <svg className="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
          </button>
          {perfilAberto && (
            <div className="multiselect-dropdown">
              {opcoesPerfil.map((code) => (
                <label
                  className="ms-option"
                  key={code}
                  onClick={() => {
                    setPerfilFiltro(code);
                    setPerfilAberto(false);
                  }}
                >
                  <input type="checkbox" checked={perfilFiltro === code} readOnly />
                  <span>{code === "TODOS" ? "Todos os perfis" : labelDeFiltro(code)}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="dash-grid">
        <article className="proj-card">
          <div className="proj-head">
            <h2>Progresso da adoção</h2>
            <span className="proj-pill">{pct}% ligados</span>
          </div>
          <div className="proj-value">
            {ligados} <small>de {carga}</small>
          </div>
          <div className="proj-sub">
            estocadores ligados no novo — adoção gradual por ligação de ator: o
            estoque é o mesmo estado, nada é migrado.
          </div>
          <div className="proj-track">
            <span className="proj-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="proj-meta">
            Carga inicial de identidade em 01/05/2025 · fase F2 do plano de migração
          </div>
        </article>
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Estocadores por regime</h2>
              <p>Ligados no novo × operando no Portal Antigo (visão unificada)</p>
            </div>
          </div>
          <SituacaoDonut
            centerLabel="estocadores"
            items={[
              { label: "Ligado no novo", value: ligados, color: "#1565c0" },
              { label: "Portal Antigo", value: noPortal, color: "#d99a3b" },
            ]}
          />
        </section>
      </div>
      <section className="panel dash-mt">
        <div className="panel-head">
          <div>
            <h2>Estocadores por perfil</h2>
            <p>Catálogo da carga inicial — 6 papéis + Loja Agropecuária</p>
          </div>
          <span className="head-badge">{carga} estocadores</span>
        </div>
        <div className="hbar-list">
          {porPerfil.map((p) => (
            <div className="hbar-row creator" key={p.nome}>
              <span className="hbar-name" title={p.nome}>{labelPerfil(p.nome)}</span>
              <div className="hbar-track">
                <span
                  className="hbar-fill"
                  style={{ width: `${Math.round((p.value / porPerfil[0].value) * 100)}%`, background: p.color }}
                />
              </div>
              <span className="hbar-value">
                {p.value} · {Math.round((p.value / carga) * 100)}%
              </span>
            </div>
          ))}
          <p className="aging-note">
            299 estocadores habilitados e 79 inspetorias dominam a carga inicial — perfis semeados
            do V1 com as restrições praticadas no sistema anterior.
          </p>
        </div>
      </section>
      <div className="dash-tabs dash-mt">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={`dash-tab ${dashTab === t.id ? "active" : ""}`}
            onClick={() => setDashTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {dashTab === "aprovacoes" && (
        <div className="dash-mt">
          <div className="kpi-grid">
            {D.filaIdade.map((f) => (
              <div className={`kpi-card ${f.label.includes("8 dias") ? "bad" : f.label.includes("3 a 7") ? "warn" : ""}`} key={f.label}>
                <div className="kpi-value">{fmtBR(escSnap(f.value))}</div>
                <div className="kpi-label">{f.label}</div>
              </div>
            ))}
            {D.tempoAprovador.map((t) => (
              <div className="kpi-card" key={t.label}>
                <div className="kpi-value">{t.value}</div>
                <div className="kpi-label">{t.label}</div>
                <div className="proj-sub">{t.hint}</div>
              </div>
            ))}
          </div>
          <div className="dash-grid dash-mt">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Atividade da fila (4 semanas)</h2>
                  <p>Decisões concluídas por semana</p>
                </div>
              </div>
              <MiniBars
                rows={D.throughput.map((w) => ({
                  label: w.label,
                  value: escSnap(w.aprovadas),
                  display: `${fmtBR(escSnap(w.aprovadas))} aprovadas · ${fmtBR(escSnap(w.recusadas))} recusadas`,
                  color: "#4BA044",
                }))}
              />
            </section>
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Motivos de recusa ({periodoSel.nome})</h2>
                  <p>Recusas com motivo registrado na fila</p>
                </div>
              </div>
              {barras(D.motivosRecusa.map((r) => ({ ...r, value: escPeriodo(r.value) })), "recusas")}
            </section>
          </div>
        </div>
      )}
      {dashTab === "rede" && (
        <div className="dash-mt">
          <div className="kpi-grid">
            <div className="kpi-card warn">
              <div className="kpi-value">{fmtBR(escSnap(17))}</div>
              <div className="kpi-label">Estocadores adormecidos — sem lançamento há 60+ dias</div>
            </div>
            <div className="kpi-card bad">
              <div className="kpi-value">{fmtBR(escSnap(3))}</div>
              <div className="kpi-label">Estocadores suspensos</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-value">49%</div>
              <div className="kpi-label">Do estoque da rede nos 5 maiores titulares</div>
            </div>
          </div>
          <div className="dash-grid dash-mt">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Concentração — maiores titulares</h2>
                  <p>Brincos em estoque na rede, por titular</p>
                </div>
              </div>
              <MiniBars rows={D.concentracao.map((r) => ({ ...r, value: escSnap(r.value) }))} unit="brincos" />
              <p className="aging-note">
                Os 5 maiores titulares concentram 49% do estoque da rede — acompanhar risco
                operacional e de dependência por região.
              </p>
            </section>
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Envelhecimento do estoque</h2>
                  <p>Brincos por tempo sem lançamento</p>
                </div>
              </div>
              <SituacaoDonut
                centerLabel="brincos em estoque"
                items={D.envelhecimento.map((r) => ({ ...r, value: escSnap(r.value) }))}
              />
            </section>
          </div>
        </div>
      )}
      {dashTab === "anomalias" && (
        <div className="dash-mt">
          <div className="dash-grid">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Perdas por perfil ({periodoSel.nome})</h2>
                  <p>Brincos declarados perdidos e taxa sobre o lançamento</p>
                </div>
              </div>
              {barras(
                filtraPerfil(D.perdasPerfil).map((r) => ({
                  label: r.label,
                  value: escPeriodo(r.value),
                  display: `${fmtBR(escPeriodo(r.value))} · ${r.taxa}`,
                  color: "#d64545",
                })),
              )}
            </section>
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Devoluções por loja ({periodoSel.nome})</h2>
                  <p>Devolução alta pode indicar venda mal orientada</p>
                </div>
              </div>
              {perfilFiltro !== "TODOS" && perfilFiltro !== "LOJA_AGROPECUARIA" ? (
                <p className="aging-note">
                  Devoluções se aplicam ao varejo (Loja Agropecuária) — sem registros no perfil
                  selecionado.
                </p>
              ) : (
                barras(D.devolucoesLoja.map((r) => ({ ...r, value: escPeriodo(r.value) })), "devoluções")
              )}
            </section>
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Estornos por titular afetado ({periodoSel.nome})</h2>
                  <p>Correções de erro executadas pela SEAPI</p>
                </div>
              </div>
              {barras(D.estornosAtor.map((r) => ({ ...r, value: escPeriodo(r.value) })), "estornos")}
            </section>
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Tentativas recusadas pela matriz ({periodoSel.nome})</h2>
                  <p>Muitas recusas na mesma regra indicam regra a recalibrar — ou burla</p>
                </div>
              </div>
              {barras(
                filtraPerfil(D.recusasMatriz).map((r) => ({ ...r, value: escPeriodo(r.value) })),
                "tentativas",
              )}
            </section>
          </div>
        </div>
      )}
      {dashTab === "fluxo" && (
        <div className="dash-mt">
          <div className="dash-grid">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Onde estão os brincos recentes</h2>
                  <p>Emissões dos últimos 90 dias — o objetivo é o brinco aplicado ao animal</p>
                </div>
              </div>
              <SituacaoDonut
                centerLabel="brincos"
                items={D.fluxoPosicao.map((r) => ({ ...r, value: escSnap(r.value) }))}
              />
            </section>
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Lead time por etapa</h2>
                  <p>Tempo médio entre os marcos da cadeia</p>
                </div>
              </div>
              <MiniBars rows={D.leadTime} />
              <p className="aging-note">
                Do crédito da venda à aplicação no animal passam, em média, 26 dias — brincos
                nesse intervalo já têm dono, mas ainda não identificam animal.
              </p>
            </section>
          </div>
        </div>
      )}
      {dashTab === "demanda" && (
        <div className="dash-mt">
          <div className="kpi-grid">
            {D.posicao.map((p) => (
              <div className="kpi-card" key={p.label}>
                <div className="kpi-value">{fmtBR(escSnap(p.value))}</div>
                <div className="kpi-label">
                  {p.label} — brincos
                </div>
              </div>
            ))}
          </div>
          <div className="dash-grid dash-mt">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Consumo médio por perfil</h2>
                  <p>Brincos por mês — média dos últimos 6 meses</p>
                </div>
              </div>
              {barras(filtraPerfil(D.consumoPerfil))}
            </section>
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Alertas de ruptura projetada</h2>
                  <p>Onde o estoque não cobre o consumo previsto</p>
                </div>
                <span className="head-badge">{D.rupturas.length} alertas</span>
              </div>
              <div className="warn-list">
                {D.rupturas.map((r) => (
                  <div className="warn-row" key={r.ator}>
                    <Icon name="alert" />
                    <span>
                      <strong>{r.ator}</strong> — {r.detalhe}.
                    </span>
                  </div>
                ))}
              </div>
              <p className="aging-note">
                O estoque central cobre ~10 meses da demanda média da rede (11.750 brincos/mês) —
                janela para solicitar faixas ou pedir produção à fábrica antes da ruptura.
              </p>
            </section>
          </div>
        </div>
      )}
      {dashTab === "auditoria" && (
        <section className="panel dash-mt">
          <div className="panel-head">
            <div>
              <h2>Histórico de edições da matriz</h2>
              <p>Cada mudança de regra com autoria, data e o que mudou — o efeito é sempre prospectivo</p>
            </div>
            <span className="head-badge">{auditoriaFiltrada.length} registros</span>
          </div>
          {auditoriaFiltrada.length === 0 ? (
            <p className="aging-note" style={{ padding: "0 20px 14px" }}>
              Sem edições no recorte selecionado — ajuste o perfil para ver o histórico.
            </p>
          ) : (
            <table className="history-table">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Usuário</th>
                  <th>Perfil</th>
                  <th>Célula da matriz</th>
                  <th>Mudança</th>
                </tr>
              </thead>
              <tbody>
                {auditoriaFiltrada.map((a, i) => (
                  <tr key={`${a.data}-${i}`}>
                    <td>{a.data}</td>
                    <td>{a.usuario}</td>
                    <td>{a.perfil}</td>
                    <td>{a.celula}</td>
                    <td>
                      <span className="audit-change">
                        {a.de} <Icon name="chevron" size={12} /> {a.para}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="aging-note">
            O rastro é imutável: editar a regra novamente cria um novo registro — nunca apaga o
            anterior. Edição tem efeito prospectivo: lançamentos já registrados não são revalidados.
          </p>
        </section>
      )}
    </div>
  );
}

function NumberingPage({
  notify,
  role,
  ranges,
  setRanges,
  fabricas,
  solicitacoesPnib,
  setSolicitacoesPnib,
  // CR-042 — barreira de sobreposição (S-A) e anomalias de numeração
  registraAnomaliaNumeracao,
  // CR-043 — outbox PNIB (sincronização com o programa)
  outboxPnib,
  setOutboxPnib,
}: {
  notify: (m: string) => void;
  role: Role;
  ranges: typeof numberingRanges;
  setRanges: React.Dispatch<React.SetStateAction<typeof numberingRanges>>;
  fabricas: Fabrica[];
  solicitacoesPnib: SolicitacaoPnib[];
  setSolicitacoesPnib: React.Dispatch<React.SetStateAction<SolicitacaoPnib[]>>;
  registraAnomaliaNumeracao: (entry: AnomaliaNumeracao) => void;
  outboxPnib: OutboxPnibItem[];
  setOutboxPnib: React.Dispatch<React.SetStateAction<OutboxPnibItem[]>>;
}) {
  const [dialog, setDialog] = useState<"pnib" | "interna" | "distribute" | null>(null);
  const [internaErro, setInternaErro] = useState("");
  // Solicitação ao PNIB (CR-036): quantidade informada → registro PENDENTE com lote
  // auto-gerado (a faixa só nasce no retorno da integração — simulado pela ação
  // "Processar retorno do PNIB" na listagem).
  // 07/12/2026 — voltou para cá por decisão do operador: integração com sistema EXTERNO
  // (não é pedido entre atores) pertence à gestão da fonte de numeração, ao lado da régua.
  // 08/12/2026 — o lote é AUTO-GERADO pelo sistema (o modal pede só a quantidade).
  const [pnibQtd, setPnibQtd] = useState("");
  const [pnibErro, setPnibErro] = useState("");
  const [distribuir, setDistribuir] = useState<(typeof numberingRanges)[number] | null>(null);
  const [distQty, setDistQty] = useState("");
  const [distErro, setDistErro] = useState("");
  // RN-008: o destino da distribuição sempre é uma fábrica (ADR-035) — escolha por autocomplete
  // sobre o CADASTRO VIVO de fábricas (tela de Cadastro de Fábricas), ativas apenas
  const [distBusca, setDistBusca] = useState("");
  const [distFabrica, setDistFabrica] = useState<string | null>(null);
  const [distListaAberta, setDistListaAberta] = useState(false);
  const fabricasFiltradas = fabricas
    .filter(
      (f) =>
        f.active && f.razaoSocial.toLowerCase().includes(distBusca.trim().toLowerCase()),
    )
    .map((f) => f.razaoSocial);
  const [distDestino, setDistDestino] = useState("Identifica Brasil S.A. — Fábrica");
  const [internaTipo, setInternaTipo] = useState<string>("SISBOV");
  const [internaQtd, setInternaQtd] = useState(1000);
  // CR-042 — override opcional do início da faixa interna: vazio = o pool aloca o próximo
  // intervalo livre; preenchido = a SEAPI propõe o intervalo (a barreira de sobreposição
  // valida do mesmo jeito) — é o que permite forçar uma colisão na demo
  const [internaInicio, setInternaInicio] = useState("");
  // CR-042 — retorno do PNIB HONESTO: dialog com o intervalo devolvido pelo programa
  // (default = próximo livre da régua; editável para a demo poder forçar uma colisão)
  const [retornoPnib, setRetornoPnib] = useState<SolicitacaoPnib | null>(null);
  const [retornoInicio, setRetornoInicio] = useState("");
  const [retornoErro, setRetornoErro] = useState("");
  const [searchNum, setSearchNum] = useState("");
  const [filterOrigem, setFilterOrigem] = useState("Todas as origens");
  const [filterTipo, setFilterTipo] = useState("Todos os tipos");
  const [filterSituacao, setFilterSituacao] = useState("Todas as situações");
  const [filterFonte, setFilterFonte] = useState("Todas as proveniências");
  const [filterDataDe, setFilterDataDe] = useState("");
  const [filterDataAte, setFilterDataAte] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  // Abas da tela (07/12/2026): Faixas (régua — listagem, filtros, geração interna, distribuição)
  // × Solicitações ao PNIB (integração externa CR-036) × Outbox PNIB (CR-043 — sincronização
  // de saída com o programa). UI state — não persiste (padrão do projeto).
  const [abaGestao, setAbaGestao] = useState<"faixas" | "pnib" | "outbox">("faixas");
  const pendentesPnib = solicitacoesPnib.filter((s) => s.status === "PENDENTE").length;
  // CR-043 — contadores do outbox + estado de sincronização por solicitação (badge da linha)
  const outboxPendentes = outboxPnib.filter((o) => o.status === "PENDENTE").length;
  const outboxEnviados = outboxPnib.filter((o) => o.status === "ENVIADO").length;
  const outboxFalhas = outboxPnib.filter((o) => o.status === "FALHA").length;
  const estadoSyncSolicitacao = (s: SolicitacaoPnib): "SINCRONIZADA" | "PENDENTE" | null => {
    const avisos = outboxPnib.filter(
      (o) => o.tipo === "AVISO_INICIAL" && o.payload.solicitacaoId === s.id,
    );
    if (avisos.length === 0) return null;
    return avisos.every((o) => o.status === "ENVIADO") ? "SINCRONIZADA" : "PENDENTE";
  };
  // CR-043 — ações do outbox (envio SIMULADO localmente — a integração real não existe no
  // protótipo): Enviar marca ENVIADO; Falhar simula falha de integração com motivo honesto;
  // Reenviar re-tenta um item em falha.
  function enviarOutbox(id: string) {
    const alvo = outboxPnib.find((o) => o.id === id);
    if (!alvo || alvo.status !== "PENDENTE") return;
    setOutboxPnib((current) =>
      current.map((o) =>
        o.id === id
          ? {
              ...o,
              status: "ENVIADO",
              enviadoEm: `${hojeCurto()} ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`,
              tentativas: o.tentativas + 1,
            }
          : o,
      ),
    );
    notify("Mensagem enviada ao PNIB (simulação local).");
  }
  function reenviarOutbox(id: string) {
    const alvo = outboxPnib.find((o) => o.id === id);
    if (!alvo || alvo.status !== "FALHA") return;
    setOutboxPnib((current) =>
      current.map((o) =>
        o.id === id
          ? {
              ...o,
              status: "ENVIADO",
              enviadoEm: `${hojeCurto()} ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`,
              tentativas: o.tentativas + 1,
              motivoFalha: undefined,
            }
          : o,
      ),
    );
    notify("Reenvio concluído — a mensagem voltou como enviada.");
  }
  function falharOutbox(id: string) {
    const alvo = outboxPnib.find((o) => o.id === id);
    if (!alvo || alvo.status !== "PENDENTE") return;
    setOutboxPnib((current) =>
      current.map((o) =>
        o.id === id
          ? {
              ...o,
              status: "FALHA",
              tentativas: o.tentativas + 1,
              motivoFalha: "Simulação de falha — o PNIB não respondeu no momento do envio.",
            }
          : o,
      ),
    );
    notify("Falha simulada — a mensagem ficou pendente de reenvio.");
  }

  const activeFilterCount = [
    filterOrigem !== "Todas as origens",
    filterTipo !== "Todos os tipos",
    filterSituacao !== "Todas as situações",
    filterFonte !== "Todas as proveniências",
    filterDataDe !== "" || filterDataAte !== "",
    searchNum.trim() !== "",
  ].filter(Boolean).length;

  function clearFilters() {
    setSearchNum("");
    setFilterOrigem("Todas as origens");
    setFilterTipo("Todos os tipos");
    setFilterSituacao("Todas as situações");
    setFilterFonte("Todas as proveniências");
    setFilterDataDe("");
    setFilterDataAte("");
  }

  function disponivelFaixa(r: { start: string; qty: number }) {
    const distribuidos = (faixaPieces[r.start] ?? []).reduce((n, p) => n + p.qty, 0);
    return r.qty - distribuidos;
  }

  function gerarFaixaInterna() {
    // CR-030: o tipo do brinco vem do catálogo fixo (sem dicionário de estilos)
    if (!TIPOS_BRINCO.some((e) => e.codigo === internaTipo)) {
      setInternaErro("Selecione um tipo de brinco válido.");
      return;
    }
    const hoje = new Date().toLocaleDateString("pt-BR");
    let inicio: string;
    let fim: string;
    if (internaInicio.trim() !== "") {
      // CR-042 — início proposto pela SEAPI (override do pool): mesma barreira de
      // sobreposição do caminho automático
      const faixa = faixaDeInicio(internaTipo, internaInicio, internaQtd);
      if ("erro" in faixa) {
        setInternaErro(faixa.erro);
        return;
      }
      inicio = faixa.inicio;
      fim = faixa.fim;
    } else {
      // Alocação PURA no módulo (régua do tipo + guarda de teto — PEND-003); o erro volta
      // pronto para exibição inline
      const alocacao = alocarProximaFaixaDoTipo(internaTipo, internaQtd, ranges);
      if ("erro" in alocacao) {
        setInternaErro(alocacao.erro);
        notify("A faixa excede o teto do tipo escolhido — reduza a quantidade.");
        return;
      }
      inicio = alocacao.inicio;
      fim = alocacao.fim;
    }
    // CR-042/S-A — barreira de sobreposição contra TODAS as faixas do tipo (PNIB, INTERNA
    // e legado em circulação); colisão → bloqueio honesto + anomalia SEAPI
    const colisao = colisaoFaixaNoTipo(internaTipo, inicio, fim, ranges);
    if (colisao) {
      const motivo = `A faixa se sobrepõe à faixa existente ${formatarNumeroBrinco(internaTipo, colisao.start)} → ${formatarNumeroBrinco(internaTipo, colisao.end)} (origem ${colisao.origem}) — resolva com a Secretaria.`;
      setInternaErro(motivo);
      registraAnomaliaNumeracao({
        quando: hoje,
        origem: "GERACAO_INTERNA",
        tipo: internaTipo,
        inicio,
        fim,
        motivo,
      });
      notify("Geração bloqueada — sobreposição com faixa existente (anomalia registrada na SEAPI).");
      return;
    }
    const nova: FaixaNumeracao = {
      start: inicio,
      end: fim,
      qty: internaQtd,
      tipo: internaTipo as FaixaNumeracao["tipo"],
      origem: "Interna",
      situacao: "Disponível",
      destino: null,
      dataCadastro: hoje,
      fonteInterna: true,
      criadoPor: "Usuário SEAPI logado",
      modoGeracao: "Manual",
    };
    setRanges((prev) => [...prev, nova]);
    notify(
      `Faixa INTERNA gerada automaticamente pelo pool — ${internaQtd.toLocaleString("pt-BR")} brincos ${labelTipoBrinco(internaTipo)} (${formatarNumeroBrinco(internaTipo, nova.start)} a ${formatarNumeroBrinco(internaTipo, nova.end)}).`,
    );
    setDialog(null);
    setInternaErro("");
    setInternaInicio("");
  }

  // CR-036 — declaração da solicitação ao PNIB: registra PENDENTE (a criação NUNCA
  // gera faixas — a integração é assíncrona; o retorno é que credita os números).
  // CR-038 (08/12/2026): sem lote da compra — o operador informa SÓ a quantidade; o
  // identificador do registro é o id interno (sequence da fatia) e a referência visual
  // na lista é a data da solicitação.
  function solicitarPnib() {
    const qtd = Number(pnibQtd);
    if (!Number.isFinite(qtd) || qtd <= 0 || !Number.isInteger(qtd)) {
      setPnibErro("Informe a quantidade de brincos (número inteiro maior que zero).");
      return;
    }
    const novoId = Math.max(0, ...solicitacoesPnib.map((s) => s.id)) + 1;
    setSolicitacoesPnib((current) => [
      {
        id: novoId,
        qty: qtd,
        status: "PENDENTE",
        dataSolicitacao: new Date().toLocaleDateString("pt-BR"),
      },
      ...current,
    ]);
    setDialog(null);
    setPnibQtd("");
    notify(
      "Solicitação ao PNIB registrada — pendente de retorno; as faixas entram quando o PNIB atender.",
    );
  }

  // CR-042/S-A — retorno do PNIB HONESTO com o risco: o programa federal NÃO obedece à
  // régua local — o dialog de retorno permite informar/simular o intervalo devolvido
  // (default = o próximo livre da régua; editável para a demo poder forçar uma colisão).
  // Sem colisão → faixa criada com origem PNIB (fluxo atual); com colisão → solicitação
  // vai a ERRO com o motivo da colisão + anomalia SEAPI.
  function abrirRetornoPnib(s: SolicitacaoPnib) {
    if (s.status !== "PENDENTE") return;
    const alocacao = alocarProximaFaixaDoTipo("INTERNACIONAL", s.qty, ranges);
    setRetornoPnib(s);
    setRetornoInicio("erro" in alocacao ? "" : alocacao.inicio);
    setRetornoErro("");
  }

  function confirmarRetornoPnib() {
    const s = retornoPnib;
    if (!s) return;
    // Dedup/idempotência: reprocessar a mesma solicitação não recria faixas — se já
    // atendida, fecha o dialog com o estado coerente (a faixa já existe na régua)
    if (s.status !== "PENDENTE") {
      setRetornoPnib(null);
      return;
    }
    const faixa = faixaDeInicio("INTERNACIONAL", retornoInicio, s.qty);
    if ("erro" in faixa) {
      setRetornoErro(faixa.erro);
      return;
    }
    const hoje = new Date().toLocaleDateString("pt-BR");
    // CR-043 — colisão com DESFECHO ESTRUTURADO (evolui o ERRO terminal do CR-042): os
    // brincos NOSSOS permanecem (nada é barrado); (a) o trecho colidente vira dupla origem
    // declarada na faixa existente (marca sincronizadaPnib); (b) aviso inicial entra no
    // outbox; (c) a parte não-colidente entra normal como faixa PNIB e a LACUNA (qty
    // solicitada − qty entregue de fato) é gerada pelo pool interno com as barreiras do
    // CR-042; (d) a solicitação vai a ATENDIDA_PARCIAL com motivo e os dois trechos.
    const colisoes = colisoesFaixaNoTipo("INTERNACIONAL", faixa.inicio, faixa.fim, ranges);
    if (colisoes.length > 0) {
      const qtyColidente = colisoes.reduce((n, c) => n + tamanhoTrecho(c.inicio, c.fim), 0);
      const lacuna = qtyColidente; // qty solicitada − qty não-colidente entregue de fato
      const trechoColidenteTxt = `${formatarNumeroBrinco("INTERNACIONAL", colisoes[0].inicio)} a ${formatarNumeroBrinco("INTERNACIONAL", colisoes[colisoes.length - 1].fim)}`;
      // Copy de negócio curta (sem IDs técnicos): o fato é que o programa devolveu números
      // que já existem no RS — eles permanecem nossos e entram na sincronização com o PNIB.
      const motivoColisao = `O programa devolveu o intervalo ${formatarNumeroBrinco("INTERNACIONAL", faixa.inicio)} → ${formatarNumeroBrinco("INTERNACIONAL", faixa.fim)} e ${qtyColidente.toLocaleString("pt-BR")} brincos dele já existem no RS (${trechoColidenteTxt}, faixa de origem ${colisoes[0].origem}).`;

      // (a) marca de sincronização nos trechos colidentes (fatia aditiva na faixa existente)
      setRanges((prev) =>
        prev.map((fx) => {
          const c = colisoes.find((k) => k.faixaStart === fx.start);
          if (!c) return fx;
          const anterior = fx.sincronizadaPnibTrecho;
          const trecho = anterior
            ? {
                inicio: anterior.inicio < c.inicio ? anterior.inicio : c.inicio,
                fim: anterior.fim > c.fim ? anterior.fim : c.fim,
              }
            : { inicio: c.inicio, fim: c.fim };
          return {
            ...fx,
            sincronizadaPnib: true,
            sincronizadaPnibDesde: fx.sincronizadaPnibDesde ?? hoje,
            sincronizadaPnibTrecho: trecho,
          };
        }),
      );
      // (b) outbox: AVISO_INICIAL por trecho colidente (idempotente por reprocessamento —
      // o dedup da solicitação acima impede nova corrida do mesmo retorno)
      setOutboxPnib((current) => {
        let seq = maiorSeqOutbox(current);
        const novos: OutboxPnibItem[] = colisoes.map((c) => {
          seq += 1;
          return {
            id: `OB-${String(seq).padStart(4, "0")}`,
            tipo: "AVISO_INICIAL",
            status: "PENDENTE",
            payload: {
              intervaloInicio: c.inicio,
              intervaloFim: c.fim,
              solicitacaoId: s.id,
              faixaStart: c.faixaStart,
              motivo: `Estes números já existem e estão em uso no RS (faixa de origem ${c.origem}) — aviso inicial ao programa.`,
            },
            criadoEm: hoje,
            criadoHora: new Date().toLocaleTimeString("pt-BR", {
              hour: "2-digit",
              minute: "2-digit",
            }),
            tentativas: 0,
          };
        });
        return [...novos, ...current];
      });
      // anomalia SEAPI registrada na MESMA criação (histórico/gestão — o desfecho agora é
      // estruturado, mas o evento de colisão federativa segue auditável na aba Anomalias)
      registraAnomaliaNumeracao({
        quando: hoje,
        origem: "RETORNO_PNIB",
        tipo: "INTERNACIONAL",
        inicio: faixa.inicio,
        fim: faixa.fim,
        motivo: `${motivoColisao} Os brincos permanecem nossos — a sincronização com o PNIB foi aberta e a diferença será gerada pelo pool interno.`,
      });
      // (c) parte não-colidente → faixa PNIB normal + lacuna pelo pool interno (barreiras CR-042)
      const livres = trechosLivresDoIntervalo(faixa.inicio, faixa.fim, colisoes);
      const novasFaixas: FaixaNumeracao[] = livres.map((l) => ({
        start: l.inicio,
        end: l.fim,
        qty: tamanhoTrecho(l.inicio, l.fim),
        tipo: "INTERNACIONAL",
        origem: "PNIB",
        situacao: "Disponível",
        destino: null,
        dataCadastro: hoje,
        fonteInterna: false,
        criadoPor: "Autorização PNIB — retorno da solicitação",
        modoGeracao: "Manual",
      }));
      let trechoInterno: { inicio: string; fim: string } | null = null;
      let lacunaErro: string | null = null;
      if (lacuna > 0) {
        const alocacao = alocarProximaFaixaDoTipo("INTERNACIONAL", lacuna, ranges);
        if ("erro" in alocacao) {
          lacunaErro = alocacao.erro;
        } else {
          // Guarda defensiva da barreira S-A: o pool aloca após o máximo do tipo — colisão
          // aqui seria anormal; se ocorrer, pendência honesta em vez de faixa sobreposta
          const colisaoInterno = colisaoFaixaNoTipo(
            "INTERNACIONAL",
            alocacao.inicio,
            alocacao.fim,
            ranges,
          );
          if (colisaoInterno) {
            lacunaErro = `A faixa da diferença se sobrepõe à faixa existente ${formatarNumeroBrinco("INTERNACIONAL", colisaoInterno.start)} → ${formatarNumeroBrinco("INTERNACIONAL", colisaoInterno.end)} (origem ${colisaoInterno.origem}) — resolva com a Secretaria.`;
          } else {
            trechoInterno = { inicio: alocacao.inicio, fim: alocacao.fim };
            novasFaixas.push({
              start: alocacao.inicio,
              end: alocacao.fim,
              qty: lacuna,
              tipo: "INTERNACIONAL",
              origem: "Interna",
              situacao: "Disponível",
              destino: null,
              dataCadastro: hoje,
              fonteInterna: true,
              criadoPor: "Diferença do retorno do PNIB — pool interno",
              modoGeracao: "Manual",
            });
          }
        }
      }
      if (novasFaixas.length > 0) setRanges((prev) => [...prev, ...novasFaixas]);
      if (lacunaErro) {
        registraAnomaliaNumeracao({
          quando: hoje,
          origem: "RETORNO_PNIB",
          tipo: "INTERNACIONAL",
          inicio: "",
          fim: "",
          motivo: `A geração da diferença do retorno do PNIB (${lacuna.toLocaleString("pt-BR")} brincos) foi bloqueada — ${lacunaErro}`,
        });
      }
      // (d) solicitação → ATENDIDA_PARCIAL com motivo de negócio curto e os dois trechos
      const motivoParcial = lacunaErro
        ? `${motivoColisao} A geração da diferença foi bloqueada — pendência registrada para a Secretaria.`
        : `${motivoColisao} A diferença (${lacuna.toLocaleString("pt-BR")} brincos) foi gerada pelo pool interno (${formatarNumeroBrinco("INTERNACIONAL", trechoInterno?.inicio ?? "")} a ${formatarNumeroBrinco("INTERNACIONAL", trechoInterno?.fim ?? "")}).`;
      setSolicitacoesPnib((current) =>
        current.map((x) =>
          x.id === s.id
            ? {
                ...x,
                status: "ATENDIDA_PARCIAL",
                dataAtendimento: hoje,
                faixaInicio: faixa.inicio,
                faixaFim: faixa.fim,
                trechoSincronizadoInicio: colisoes[0].inicio,
                trechoSincronizadoFim:
                  colisoes[colisoes.length - 1].fim,
                trechoInternoInicio: trechoInterno?.inicio,
                trechoInternoFim: trechoInterno?.fim,
                lacunaPendente: !!lacunaErro,
                motivoParcial,
              }
            : x,
        ),
      );
      setRetornoPnib(null);
      notify(
        lacunaErro
          ? "Retorno processado — os números que já existiam no RS permanecem nossos e entram na sincronização com o PNIB; a geração da diferença ficou pendente."
          : `Retorno processado — os números que já existiam no RS permanecem nossos e entram na sincronização com o PNIB; a diferença de ${lacuna.toLocaleString("pt-BR")} brincos foi gerada pelo pool interno.`,
      );
      return;
    }
    // Dedup: faixa do retorno já registrada na régua (reprocessamento do mesmo retorno)
    // → marca ATENDIDA sem recriar faixa
    const jaRegistrada = ranges.some(
      (r) => r.tipo === "INTERNACIONAL" && r.origem === "PNIB" && r.start === faixa.inicio,
    );
    if (!jaRegistrada) {
      setRanges((prev) => [
        ...prev,
        {
          start: faixa.inicio,
          end: faixa.fim,
          qty: s.qty,
          tipo: "INTERNACIONAL",
          origem: "PNIB",
          situacao: "Disponível",
          destino: null,
          dataCadastro: hoje,
          fonteInterna: false,
          criadoPor: "Autorização PNIB — retorno da solicitação",
          modoGeracao: "Manual",
        },
      ]);
    }
    setSolicitacoesPnib((current) =>
      current.map((x) =>
        x.id === s.id
          ? {
              ...x,
              status: "ATENDIDA",
              dataAtendimento: hoje,
              faixaInicio: faixa.inicio,
              faixaFim: faixa.fim,
            }
          : x,
      ),
    );
    setRetornoPnib(null);
    notify(
      `Retorno do PNIB processado — ${s.qty.toLocaleString("pt-BR")} brincos Internacionais entraram no estoque central (${formatarNumeroBrinco("INTERNACIONAL", faixa.inicio)} a ${formatarNumeroBrinco("INTERNACIONAL", faixa.fim)}).`,
    );
  }

  // Ordenação estrita por data de criação desc, independente do tipo (SISBOV ×
  // Internacional não influencia): chave normalizada + desempate no mesmo dia pela
  // ordem de criação (a faixa gerada por último vem primeiro).
  const rows = ranges
    .map((r, ordem) => ({ r, ordem }))
    .filter(({ r }) => {
      if (filterOrigem !== "Todas as origens" && r.origem !== filterOrigem) return false;
      if (filterTipo !== "Todos os tipos") {
        const filterVal = filterTipo === "Nacional · SISBOV" ? "SISBOV" : "INTERNACIONAL";
        if (r.tipo !== filterVal) return false;
      }
      if (filterSituacao !== "Todas as situações" && r.situacao !== filterSituacao) return false;
      if (filterFonte === "Antigas" && r.modoGeracao !== "Antigo") return false;
      if (filterFonte === "Geradas no novo" && r.modoGeracao === "Antigo") return false;
      if (filterDataDe !== "" || filterDataAte !== "") {
        const criacao = chaveDataCadastro(r.dataCadastro);
        if (filterDataDe !== "" && criacao < filterDataDe.split("-").join("")) return false;
        if (filterDataAte !== "" && criacao > filterDataAte.split("-").join("")) return false;
      }
      if (searchNum.trim() !== "") {
        const q = searchNum.replace(/\D/g, "");
        if (q.length > 0) {
          if (!r.start.includes(q) && !r.end.includes(q)) return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      const ka = chaveDataCadastro(a.r.dataCadastro);
      const kb = chaveDataCadastro(b.r.dataCadastro);
      if (ka !== kb) return kb < ka ? -1 : kb > ka ? 1 : 0;
      return b.ordem - a.ordem;
    })
    .map(({ r }) => r);
  return (
    <div className="page-container">
      <section className="header">
        <h3>Faixas de numeração</h3>
        <div className="header-actions">
          <Link className="text-btn muted-action chart-btn" to={`/${role}/numeracao/dashboard`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/>
            </svg>
            Dashboard
          </Link>
          <Link className="text-btn muted-action chart-btn" to={`/${role}/automacoes`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
            </svg>
            Automações
          </Link>
          {abaGestao === "faixas" && (
          <>
          <button className="btn primary" onClick={() => setDialog("pnib")}>
            <Icon name="request" /> Solicitar ao PNIB
          </button>
          <button className="btn primary" onClick={() => { setDialog("interna"); }}>
            <Icon name="hash" /> Gerar faixa interna
          </button>
          <div className="layout-toggle">
            <button className={`layout-btn ${viewMode === "list" ? "active" : ""}`} onClick={() => setViewMode("list")}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
              </svg>
            </button>
            <button className={`layout-btn ${viewMode === "grid" ? "active" : ""}`} onClick={() => setViewMode("grid")}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
              </svg>
            </button>
          </div>
          </>
          )}
        </div>
      </section>
      <div className="dash-tabs" style={{ marginBottom: 14 }}>
        <button
          className={`dash-tab ${abaGestao === "faixas" ? "active" : ""}`}
          onClick={() => setAbaGestao("faixas")}
        >
          Faixas
        </button>
        <button
          className={`dash-tab ${abaGestao === "pnib" ? "active" : ""}`}
          onClick={() => setAbaGestao("pnib")}
        >
          Solicitações ao PNIB{pendentesPnib > 0 ? ` (${pendentesPnib})` : ""}
        </button>
        <button
          className={`dash-tab ${abaGestao === "outbox" ? "active" : ""}`}
          onClick={() => setAbaGestao("outbox")}
        >
          Sincronização PNIB{outboxPendentes + outboxFalhas > 0 ? ` (${outboxPendentes + outboxFalhas})` : ""}
        </button>
      </div>

      {abaGestao === "faixas" && (
      <>
      <form className="filters-card" onSubmit={(e) => e.preventDefault()}>
        <div className="filters-header">
          <button type="button" className="filters-toggle" onClick={() => setFiltersExpanded((v) => !v)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d={filtersExpanded ? "M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" : "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"}/>
            </svg>
            <span className="filters-title">Filtros</span>
            {activeFilterCount > 0 && <span className="filter-count-badge">{activeFilterCount}</span>}
          </button>
          <div className="filters-header-actions">
            <button type="button" className="btn-search" onClick={() => {}}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              Pesquisar
            </button>
            <button type="button" className="btn-clear" onClick={clearFilters}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
              Limpar
            </button>
          </div>
        </div>
        {filtersExpanded && (
          <div className="filters-body">
            <div className="filter-row filter-row--full">
              <div className="search-field filter-field">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                <input placeholder="Buscar por código de barras (15 dígitos)..." value={searchNum} onChange={(e) => setSearchNum(e.target.value)} />
              </div>
            </div>
            <div className="filter-row filter-row--numeracao">
              <select className="filter-field" value={filterOrigem} onChange={(e) => setFilterOrigem(e.target.value)}>
                <option>Todas as origens</option>
                <option>PNIB</option>
                <option>Interna</option>
              </select>
              <select className="filter-field" value={filterTipo} onChange={(e) => setFilterTipo(e.target.value)}>
                <option>Todos os tipos</option>
                <option>Nacional · SISBOV</option>
                <option>Internacional</option>
              </select>
              <select className="filter-field" value={filterSituacao} onChange={(e) => setFilterSituacao(e.target.value)}>
                <option>Todas as situações</option>
                <option>Disponível</option>
                <option>Em distribuição</option>
                <option>Distribuída</option>
              </select>
              <select className="filter-field" value={filterFonte} onChange={(e) => setFilterFonte(e.target.value)}>
                <option>Todas as proveniências</option>
                <option>Antigas</option>
                <option>Geradas no novo</option>
              </select>
              <div
                className="filter-field period-field"
                title="Filtrar faixas criadas dentro deste período"
              >
                <span className="period-label">Criação</span>
                <input
                  type="date"
                  aria-label="Data de criação — início do período"
                  value={filterDataDe}
                  onChange={(e) => setFilterDataDe(e.target.value)}
                />
                <span className="period-sep">até</span>
                <input
                  type="date"
                  aria-label="Data de criação — fim do período"
                  value={filterDataAte}
                  onChange={(e) => setFilterDataAte(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}
      </form>

      {viewMode === "list" ? (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Intervalo</th>
                <th>Quantidade</th>
                <th>Tipo</th>
                <th>Origem</th>
                <th>Situação</th>
                <th>Destinação</th>
                <th>Data de criação</th>
                <th className="th-actions">Ações</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.start}>
                  <td className="range-cell">
                    <strong>
                      <TagNumeroBrinco tipo={r.tipo} valor={r.start} />
                    </strong>
                    <span>
                      até <TagNumeroBrinco tipo={r.tipo} valor={r.end} />
                    </span>
                  </td>
                  <td>{r.qty.toLocaleString("pt-BR")}</td>
                  <td>
                    <Badge tone={r.tipo === "SISBOV" ? "green" : "purple"}>
                      {labelTipoBrinco(r.tipo)}
                    </Badge>
                  </td>
                  <td>
                    <Badge tone={r.origem === "PNIB" ? "blue" : "purple"}>{r.origem}</Badge>
                    {r.modoGeracao === "Antigo" && (
                      <span className="proveniencia-tag">Antigo</span>
                    )}
                  </td>
                  <td>
                    <Badge tone={r.situacao === "Disponível" ? "green" : "yellow"}>{r.situacao}</Badge>
                  </td>
                  <td>{r.destino ?? "—"}</td>
                  <td>{r.dataCadastro}</td>
                  <td className="td-actions">
                    <div className="action-cell">
                      {disponivelFaixa(r) > 0 ? (
                        <button className="text-btn" onClick={() => setDistribuir(r)}>
                          Distribuir
                        </button>
                      ) : null}
                      <Link className="text-btn" to={`/${role}/numeracao/${r.start}`}>
                        Detalhes
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid-cards">
          {rows.map((r) => (
            <div key={r.start} className="grid-card">
              <div className="grid-card-accent" style={{ background: r.origem === "PNIB" ? "linear-gradient(90deg, #2196f3, #64b5f6)" : "linear-gradient(90deg, #9c27b0, #ce93d8)" }}></div>
              <div className="grid-card-body">
                <div className="grid-card-header">
                  <span className="categoria-badge" style={{ background: r.tipo === "SISBOV" ? "#e8f5e9" : "#f3e5f5", color: r.tipo === "SISBOV" ? "#2e7d32" : "#7b1fa2" }}>
                    {labelTipoBrinco(r.tipo).toUpperCase()}
                  </span>
                  <Link className="grid-card-btn" to={`/${role}/numeracao/${r.start}`}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
                    </svg>
                  </Link>
                </div>
                <div className="grid-card-title">
                  <TagNumeroBrinco tipo={r.tipo} valor={r.start} />
                </div>
                <div className="grid-card-date">
                  até <TagNumeroBrinco tipo={r.tipo} valor={r.end} /> · {r.qty.toLocaleString("pt-BR")} brincos
                </div>
                <div className="grid-card-divider"></div>
                <div className="grid-card-info">
                  <div className="grid-card-info-row">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
                    </svg>
                    <span>Origem: <strong>{r.origem}</strong></span>
                    {r.modoGeracao === "Antigo" && <span className="proveniencia-tag">Antigo</span>}
                  </div>
                  <div className="grid-card-info-row">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                    </svg>
                    <span>Cadastro: <strong>{r.dataCadastro}</strong></span>
                  </div>
                  <div className="grid-card-info-row">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
                    </svg>
                    <span>Destino: <strong>{r.destino ?? "—"}</strong></span>
                  </div>
                </div>
                <div className="grid-card-footer">
                  <div className="grid-card-tag">
                    <span className="tag-label">Situação</span>
                    <span className="tag-value" style={r.situacao === "Disponível" ? { color: "#2e7d32" } : { color: "#e65100" }}>{r.situacao}</span>
                  </div>
                  {disponivelFaixa(r) > 0 ? (
                    <div className="grid-card-tag grid-card-tag--num">
                      <button className="text-btn" onClick={() => setDistribuir(r)}>
                        Distribuir
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {/* CR-042 — auditoria do legado (S-D) removida por decisão do operador: a
          retrocompatibilidade é inerente ao desenho — o pool interno parte sempre
          DEPOIS das faixas já em circulação pela régua antiga. */}
      <p className="aging-note" style={{ margin: "12px 4px 0" }}>
        Faixas legado em circulação permanecem válidas — o pool interno parte sempre depois
        delas (retrocompatível por desenho).
      </p>
      </>
      )}
      {/* Solicitações ao PNIB (CR-036) — integração assíncrona: a solicitação nasce PENDENTE
          e a faixa só é creditada no retorno do PNIB (simulado pela ação de demo na linha).
          07/12/2026 — tab própria na Gestão por decisão do operador: integração com sistema
          EXTERNO não é pedido entre atores — pertence à gestão da fonte de numeração. */}
      {abaGestao === "pnib" && (
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Solicitações ao PNIB</h2>
            <p>Lotes solicitados à integração — a faixa só nasce quando o PNIB atende</p>
          </div>
          <Badge
            tone={solicitacoesPnib.some((s) => s.status === "PENDENTE") ? "yellow" : "green"}
          >
            {pendentesPnib}{" "}
            {pendentesPnib === 1
              ? "pendente"
              : "pendentes"}
          </Badge>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Faixa criada</th>
                <th>Quantidade</th>
                <th>Situação</th>
                <th>Solicitada em</th>
                <th>Atendida em</th>
                <th className="th-actions">Ações</th>
              </tr>
            </thead>
            <tbody>
              {solicitacoesPnib.map((s) => {
                const estadoSync = estadoSyncSolicitacao(s);
                return (
                <tr key={s.id}>
                  <td className="range-cell">
                    {s.faixaInicio && s.faixaFim ? (
                      <>
                        <strong>
                          <TagNumeroBrinco tipo="INTERNACIONAL" valor={s.faixaInicio} />
                        </strong>
                        <span>
                          até <TagNumeroBrinco tipo="INTERNACIONAL" valor={s.faixaFim} />
                        </span>
                        {/* CR-043 — atendimento parcial: os dois trechos visíveis na linha */}
                        {s.status === "ATENDIDA_PARCIAL" && (
                          <>
                            {s.trechoSincronizadoInicio && (
                              <span className="aging-note">
                                Já existiam no RS (sincronizados com o PNIB):{" "}
                                <TagNumeroBrinco tipo="INTERNACIONAL" valor={s.trechoSincronizadoInicio} />{" "}
                                a <TagNumeroBrinco tipo="INTERNACIONAL" valor={s.trechoSincronizadoFim ?? ""} />
                              </span>
                            )}
                            {s.trechoInternoInicio ? (
                              <span className="aging-note">
                                Gerados pelo pool interno:{" "}
                                <TagNumeroBrinco tipo="INTERNACIONAL" valor={s.trechoInternoInicio} />{" "}
                                a <TagNumeroBrinco tipo="INTERNACIONAL" valor={s.trechoInternoFim ?? ""} />
                              </span>
                            ) : s.lacunaPendente ? (
                              <span className="aging-note">
                                Geração da diferença pendente — veja as anomalias
                              </span>
                            ) : null}
                          </>
                        )}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>{s.qty.toLocaleString("pt-BR")}</td>
                  <td>
                    {s.status === "PENDENTE" ? (
                      <Badge tone="yellow">Pendente</Badge>
                    ) : s.status === "ERRO" ? (
                      // CR-042 — colisão de numeração no retorno: ERRO com o motivo visível
                      // (legado pré-CR-043 — nenhuma linha nova chega a ERRO: a colisão tem
                      // desfecho estruturado de atendimento parcial)
                      <span style={{ display: "grid", gap: 4 }}>
                        <Badge tone="red">Erro</Badge>
                        {s.motivoErro && (
                          <span className="aging-note" style={{ maxWidth: 320, whiteSpace: "normal" }}>
                            {s.motivoErro}
                          </span>
                        )}
                      </span>
                    ) : s.status === "ATENDIDA_PARCIAL" ? (
                      // CR-043 — atendimento parcial sincronizado: motivo visível + estado da
                      // sincronização com o PNIB (badge da linha apontando pendente/enviada)
                      <span style={{ display: "grid", gap: 4 }}>
                        <Badge tone="blue">Atendida parcial</Badge>
                        {estadoSync === "SINCRONIZADA" && (
                          <Badge tone="green">Sincronizada com o PNIB</Badge>
                        )}
                        {estadoSync === "PENDENTE" && (
                          <Badge tone="yellow">Sincronização com o PNIB pendente</Badge>
                        )}
                        {s.motivoParcial && (
                          <span className="aging-note" style={{ maxWidth: 320, whiteSpace: "normal" }}>
                            {s.motivoParcial}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span style={{ display: "grid", gap: 4 }}>
                        <Badge tone="green">Atendida</Badge>
                        {estadoSync && <Badge tone="green">Sincronizada com o PNIB</Badge>}
                      </span>
                    )}
                  </td>
                  <td>{s.dataSolicitacao}</td>
                  <td>{s.dataAtendimento ?? "—"}</td>
                  <td className="td-actions">
                    <div className="action-cell">
                      {s.status === "PENDENTE" && (
                        <button className="text-btn" onClick={() => abrirRetornoPnib(s)}>
                          Processar retorno do PNIB
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
              {solicitacoesPnib.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <div className="empty">
                      <div>
                        <Icon name="request" size={27} />
                      </div>
                      <strong>Nenhuma solicitação ao PNIB</strong>
                      <span>Solicite faixas ao PNIB — o retorno cria as faixas na régua.</span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="aging-note">
          Integração assíncrona: a solicitação fica pendente até o retorno do PNIB — nenhuma
          faixa é criada no registro. Nesta demonstração o retorno é simulado pela ação da linha
          e o intervalo devolvido é EDITÁVEL (default = o próximo livre da régua) — o programa
          federal não obedece à régua local. Retorno sem sobreposição: a faixa PNIB é creditada
          normalmente. Retorno com sobreposição: os brincos que já existiam aqui permanecem
          nossos e passam a ser avisados ao PNIB, e a diferença é gerada pelo pool interno. No
          sistema real o intervalo chega pela integração.
        </p>
      </section>
      )}
      {/* CR-043 — aba de sincronização com o PNIB (o nome interno do mecanismo é o outbox):
          fila de sincronização de SAÍDA com o programa (avisos iniciais + movimentações de
          custódia dos brincos de dupla origem). O envio é simulado localmente — honesto:
          a integração real não existe no protótipo. Nomes visíveis: "Sincronização PNIB"
          (nunca "outbox" na tela). */}
      {abaGestao === "outbox" && (
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Sincronização PNIB</h2>
            <p>Mensagens enviadas ao programa sobre os brincos que o RS e o PNIB compartilham</p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Badge tone={outboxPendentes > 0 ? "yellow" : "neutral"}>
              {outboxPendentes} pendente{outboxPendentes === 1 ? "" : "s"}
            </Badge>
            <Badge tone="green">{outboxEnviados} enviado{outboxEnviados === 1 ? "" : "s"}</Badge>
            <Badge tone={outboxFalhas > 0 ? "red" : "neutral"}>
              {outboxFalhas} falha{outboxFalhas === 1 ? "" : "s"}
            </Badge>
          </div>
        </div>
        {outboxPnib.length === 0 ? (
          <div className="empty" style={{ padding: "28px 20px" }}>
            <div>
              <Icon name="history" size={27} />
            </div>
            <strong>Nada a sincronizar</strong>
            <span>
              A sincronização com o PNIB começa quando o programa devolve números que já
              existem no RS — a partir daí cada movimentação desses brincos é avisada ao
              programa.
            </span>
          </div>
        ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tipo</th>
                <th>Conteúdo</th>
                <th>Status</th>
                <th>Criado em</th>
                <th>Enviado em</th>
                <th>Tentativas</th>
                <th className="th-actions">Ações</th>
              </tr>
            </thead>
            <tbody>
              {outboxPnib.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Badge tone={o.tipo === "AVISO_INICIAL" ? "blue" : "purple"}>
                      {o.tipo === "AVISO_INICIAL" ? "Aviso inicial" : "Movimentação"}
                    </Badge>
                  </td>
                  <td style={{ maxWidth: 420 }}>
                    <strong>
                      {o.payload.intervaloInicio && o.payload.intervaloFim && (
                        <>
                          <TagNumeroBrinco tipo="INTERNACIONAL" valor={o.payload.intervaloInicio} /> a{" "}
                          <TagNumeroBrinco tipo="INTERNACIONAL" valor={o.payload.intervaloFim} />
                          {" · "}
                        </>
                      )}
                      {o.tipo === "MOVIMENTACAO" && (
                        <span>
                          {o.payload.movTipo} — de {o.payload.de} para {o.payload.para}
                          {o.payload.data ? ` em ${o.payload.data}` : ""}
                        </span>
                      )}
                    </strong>
                    {o.payload.motivo && (
                      <span className="aging-note" style={{ display: "block", whiteSpace: "normal" }}>
                        {o.payload.motivo}
                      </span>
                    )}
                  </td>
                  <td>
                    <span style={{ display: "grid", gap: 4 }}>
                      {o.status === "PENDENTE" && <Badge tone="yellow">Pendente</Badge>}
                      {o.status === "ENVIADO" && <Badge tone="green">Enviado</Badge>}
                      {o.status === "FALHA" && (
                        <>
                          <Badge tone="red">Falha</Badge>
                          {o.motivoFalha && (
                            <span className="aging-note" style={{ maxWidth: 260, whiteSpace: "normal" }}>
                              {o.motivoFalha}
                            </span>
                          )}
                        </>
                      )}
                    </span>
                  </td>
                  <td>{o.criadoEm}{o.criadoHora ? ` ${o.criadoHora}` : ""}</td>
                  <td>{o.enviadoEm ?? "—"}</td>
                  <td>{o.tentativas}</td>
                  <td className="td-actions">
                    <div className="action-cell">
                      {o.status === "PENDENTE" && (
                        <>
                          <button className="text-btn" onClick={() => enviarOutbox(o.id)}>
                            Enviar
                          </button>
                          <button className="text-btn danger-text" onClick={() => falharOutbox(o.id)}>
                            Simular falha
                          </button>
                        </>
                      )}
                      {o.status === "FALHA" && (
                        <button className="text-btn" onClick={() => reenviarOutbox(o.id)}>
                          Reenviar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
        <p className="aging-note">
          Envio simulado nesta demonstração: "Enviar" marca a mensagem como enviada ao PNIB e
          "Simular falha" reproduz uma falha de integração para exercitar o reenvio. No sistema
          real, o envio é automático.
        </p>
      </section>
      )}
      {dialog === "pnib" && (
        <ModalShell
          title="Solicitar faixas ao PNIB"
          subtitle="A solicitação nasce pendente, com lote gerado pelo sistema — as faixas só entram no estoque central quando o PNIB retorna com a autorização."
          onClose={() => {
            setDialog(null);
            setPnibErro("");
          }}
        >
          <div className="modal-body form-grid">
            <label>
              <span>QUANTIDADE *</span>
              <input
                type="number"
                min={1}
                value={pnibQtd}
                placeholder="Quantidade de brincos..."
                onChange={(e) => {
                  setPnibQtd(e.target.value);
                  setPnibErro("");
                }}
              />
            </label>
            {pnibErro && <span className="field-error wide">{pnibErro}</span>}
          </div>
          <div className="modal-actions">
            <button
              className="btn secondary"
              onClick={() => {
                setDialog(null);
                setPnibErro("");
              }}
            >
              Cancelar
            </button>
            <button className="btn primary" onClick={solicitarPnib}>
              Registrar solicitação
            </button>
          </div>
        </ModalShell>
      )}
      {/* CR-042 — dialog do retorno do PNIB HONESTO: o intervalo devolvido pelo programa é
          informado (default = próximo livre da régua) e editável — a demo pode forçar uma
          colisão; a validação roda igual ao retorno real da integração. */}
      {retornoPnib && (
        <ModalShell
          title="Processar retorno do PNIB"
          subtitle="Informe o intervalo que o programa devolveu — no sistema real ele chega pela integração; aqui é editável para simular qualquer devolução (inclusive colisão)."
          onClose={() => {
            setRetornoPnib(null);
            setRetornoErro("");
          }}
        >
          <div className="modal-body form-grid">
            <div className="wide disponivel-box">
              <div className="disponivel-row">
                <span>Quantidade solicitada</span>
                <strong>{retornoPnib.qty.toLocaleString("pt-BR")} brincos</strong>
              </div>
              <div className="disponivel-row">
                <span>Solicitada em</span>
                <strong>{retornoPnib.dataSolicitacao}</strong>
              </div>
            </div>
            <label className="wide">
              <span>INÍCIO DO INTERVALO DEVOLVIDO PELO PNIB *</span>
              <input
                inputMode="numeric"
                value={retornoInicio}
                placeholder="Ex.: 076210077236001..."
                onChange={(e) => {
                  setRetornoInicio(e.target.value.replace(/[^\d]/g, "").slice(0, 15));
                  setRetornoErro("");
                }}
              />
            </label>
            {retornoInicio.length === 15 && (
              <p className="modal-copy" style={{ margin: 0 }}>
                Intervalo proposto: {formatarNumeroBrinco("INTERNACIONAL", retornoInicio)} a{" "}
                {formatarNumeroBrinco("INTERNACIONAL", somarSeqBrinco(retornoInicio, retornoPnib.qty - 1))}
                {" "}({retornoPnib.qty.toLocaleString("pt-BR")} brincos) — validado contra todas as
                faixas do tipo. Se sobrepor números que já existem no RS, eles permanecem nossos
                e passam a ser avisados ao PNIB; a diferença é gerada pelo pool interno.
              </p>
            )}
            {retornoErro && <span className="field-error wide">{retornoErro}</span>}
          </div>
          <div className="modal-actions">
            <button
              className="btn secondary"
              onClick={() => {
                setRetornoPnib(null);
                setRetornoErro("");
              }}
            >
              Cancelar
            </button>
            <button className="btn primary" onClick={confirmarRetornoPnib}>
              Processar retorno
            </button>
          </div>
        </ModalShell>
      )}
      {dialog === "interna" && (
        <ModalShell
          title="Gerar faixa interna"
          subtitle="O sistema aloca o próximo intervalo livre do pool sequencial — um início pode ser informado para simular proposta específica (a validação de sobreposição vale igual)."
          onClose={() => {
            setDialog(null);
            setInternaErro("");
            setInternaInicio("");
          }}
        >
          <div className="modal-body form-grid">
            <label>
              <span>TIPO DO BRINCO</span>
              <select
                value={internaTipo}
                onChange={(e) => {
                  setInternaTipo(e.target.value);
                  setInternaErro("");
                }}
              >
                {TIPOS_BRINCO
                  .map((e) => (
                    <option key={e.codigo} value={e.codigo}>
                      {e.descricao}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              <span>QUANTIDADE</span>
              <input
                type="number"
                min={1}
                max={50000}
                value={internaQtd}
                onChange={(e) => {
                  setInternaQtd(Number(e.target.value));
                  setInternaErro("");
                }}
              />
            </label>
            <label className="wide">
              <span>INÍCIO DA FAIXA (OPCIONAL — override do pool)</span>
              <input
                inputMode="numeric"
                value={internaInicio}
                placeholder="Vazio = o pool aloca o próximo intervalo livre..."
                onChange={(e) => {
                  setInternaInicio(e.target.value.replace(/[^\d]/g, "").slice(0, 15));
                  setInternaErro("");
                }}
              />
            </label>
            {internaErro && <span className="field-error wide">{internaErro}</span>}
          </div>
          <div className="modal-actions">
            <button className="btn secondary" onClick={() => { setDialog(null); setInternaErro(""); setInternaInicio(""); }}>
              Cancelar
            </button>
            <button className="btn primary" onClick={gerarFaixaInterna}>
              Gerar faixa do pool
            </button>
          </div>
        </ModalShell>
      )}
      {distribuir && (
        <ModalShell
          title="Distribuir faixa"
          subtitle={`${formatarNumeroBrinco(distribuir.tipo, distribuir.start)} a ${formatarNumeroBrinco(distribuir.tipo, distribuir.end)} — trilha registrada na auditoria.`}
          onClose={() => {
            setDistribuir(null);
            setDistErro("");
            setDistBusca("");
            setDistFabrica(null);
            setDistListaAberta(false);
          }}
        >
          <div className="modal-body form-grid">
            <div className="wide disponivel-box">
              <div className="disponivel-row">
                <span>Total da faixa</span>
                <strong>{distribuir.qty.toLocaleString("pt-BR")} brincos</strong>
              </div>
              <div className="disponivel-row">
                <span>Já distribuídos</span>
                <strong>
                  {(distribuir.qty - disponivelFaixa(distribuir)).toLocaleString("pt-BR")} brincos
                </strong>
              </div>
              <div className="disponivel-row disponivel-destaque">
                <span>Disponível agora</span>
                <strong>{disponivelFaixa(distribuir).toLocaleString("pt-BR")} brincos</strong>
              </div>
            </div>
            <label className="wide">
              <span>Quantidade a distribuir *</span>
              <input
                type="number"
                min={1}
                value={distQty}
                placeholder="Quantidade de brincos..."
                onChange={(e) => {
                  setDistQty(e.target.value);
                  setDistErro("");
                }}
              />
              {distErro && <span className="field-error">{distErro}</span>}
            </label>
            <label className="wide">
              <span>FÁBRICA *</span>
              <div className="autocomplete-box">
                <input
                  value={distFabrica ?? distBusca}
                  placeholder="Buscar fábrica pelo nome..."
                  onChange={(e) => {
                    setDistBusca(e.target.value);
                    setDistFabrica(null);
                    setDistListaAberta(true);
                  }}
                  onFocus={() => setDistListaAberta(true)}
                  onBlur={() => {
                    // Atraso curto para o clique no item do menu vencer o blur do input
                    window.setTimeout(() => setDistListaAberta(false), 150);
                  }}
                />
                {distListaAberta && (
                  <div className="autocomplete-menu">
                    {fabricasFiltradas.length === 0 ? (
                      <div className="autocomplete-empty">Nenhuma fábrica encontrada</div>
                    ) : (
                      fabricasFiltradas.map((f) => (
                        <button
                          type="button"
                          key={f}
                          className="autocomplete-item"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setDistFabrica(f);
                            setDistBusca(f);
                            setDistListaAberta(false);
                          }}
                        >
                          <span>{f}</span>
                          <span className="autocomplete-rotulo">Fábrica</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </label>
            <label className="wide">
              <span>Observação</span>
              <textarea placeholder="Informação complementar (opcional)" />
            </label>
          </div>
          <div className="modal-actions">
            <button
              className="btn secondary"
              onClick={() => {
                setDistribuir(null);
                setDistErro("");
                setDistBusca("");
                setDistFabrica(null);
                setDistListaAberta(false);
              }}
            >
              Cancelar
            </button>
            <button
              className="btn primary"
              onClick={() => {
                const q = Number(distQty);
                const disp = disponivelFaixa(distribuir);
                if (!q || q < 1) {
                  setDistErro("Informe a quantidade (mínimo 1 brinco).");
                  return;
                }
                if (q > disp) {
                  setDistErro(
                    `Quantidade excede o disponível — restam ${disp.toLocaleString("pt-BR")} brincos nesta faixa.`,
                  );
                  return;
                }
                // Pedaço contíguo após o último distribuído (demo — distribuição sequencial)
                if (!distFabrica) {
                  setDistErro("Selecione a fábrica de destino.");
                  return;
                }
                const pieces = faixaPieces[distribuir.start] ?? [];
                const maxEnd = pieces.length
                  ? Math.max(...pieces.map((p) => parseInt(p.s2.slice(-6), 10)))
                  : parseInt(distribuir.start.slice(-6), 10) - 1;
                const prefixo = distribuir.start.slice(0, 9);
                const s1 = prefixo + String(maxEnd + 1).padStart(6, "0");
                const s2 = prefixo + String(maxEnd + q).padStart(6, "0");
                const titular = distFabrica;
                (faixaPieces[distribuir.start] ??= []).push({
                  titular,
                  s1,
                  s2,
                  qty: q,
                  note: `distribuída em ${new Date().toLocaleDateString("pt-BR")}`,
                });
                const completa = disp - q <= 0;
                setRanges((prev) =>
                  prev.map((x) =>
                    x.start === distribuir.start
                      ? { ...x, situacao: completa ? "Distribuída" : "Em distribuição" }
                      : x,
                  ),
                );
                setDistribuir(null);
                setDistBusca("");
                setDistFabrica(null);
                setDistListaAberta(false);
                notify(
                  `Faixa distribuída: ${q.toLocaleString("pt-BR")} brincos (${formatarNumeroBrinco(distribuir.tipo, s1)} a ${formatarNumeroBrinco(distribuir.tipo, s2)}) → ${titular}.`,
                );
              }}
              disabled={!distFabrica}
              title={distFabrica ? undefined : "Selecione a fábrica de destino"}
            >
              Confirmar distribuição
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}

// ==== Dashboard de numeração — derivação dos DADOS REAIS (faixas + custódia persistidas) ====
// Fonte única: o estado vivo do mundo — fatia `faixas` do contexto do outlet + `faixaPieces`
// do módulo. Nada de séries fixas: cada painel nasce de dataCadastro/origem/tipo/qty/criadoPor
// e da custódia real por faixa. Métrica sem base datada real → estado vazio explicativo
// (nunca série inventada).
const fmtBR = (n: number) => n.toLocaleString("pt-BR");

const AGING_LABELS = ["0–30 dias", "31–60 dias", "60+ dias"];
const AGING_COLORS = ["#4BA044", "#d99a3b", "#d64545"];

const TIPOS_FILTRO = [
  { id: "TODOS", label: "Todos" },
  { id: "INTERNACIONAL", label: "Internacional" },
  { id: "SISBOV", label: "Nacional · SISBOV" },
];
const ORIGENS_FILTRO = [
  { id: "TODAS", label: "Todas" },
  { id: "PNIB", label: "PNIB" },
  { id: "interna", label: "Interna SDA" },
];
const PERIODOS_FILTRO = [
  { id: "tudo", label: "Todo período" },
  { id: "3m", label: "Últimos 3 meses" },
  { id: "2m", label: "Últimos 2 meses" },
  { id: "custom", label: "Personalizado" },
];
const TIPO_LABELS: Record<"INTERNACIONAL" | "SISBOV", string> = {
  INTERNACIONAL: "Internacional",
  SISBOV: "Nacional · SISBOV",
};
const PALETA_CRIADOR = [
  "#0e8a6d", "#1565c0", "#96d18a", "#4BA044", "#6fbc5e", "#d99a3b", "#8465d6", "#d64545",
];

// Teto da janela mensal — spans longos (seed 2024 + faixas criadas hoje) viram séries ilegíveis
const JANELA_MAX_MESES = 12;

// dd/MM/yyyy → Date — null quando o campo não está no formato esperado (dado ausente é honesto)
const dataDeCadastro = (texto: string): Date | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((texto ?? "").trim());
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return Number.isNaN(d.getTime()) ? null : d;
};

const chaveMes = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const rotuloMes = (chave: string) => `${chave.slice(5, 7)}/${chave.slice(0, 4)}`; // "03/2025" (select)
const rotuloMesCurto = (chave: string) => `${chave.slice(5, 7)}/${chave.slice(2, 4)}`; // "03/25" (eixo)

// Janela mensal CONTÍGUA derivada das datas de cadastro reais do recorte (teto de 12 meses
// mais recentes — séries mensais e "Total autorizado no período" respeitam esta janela;
// os snapshots de estoque — saldo, distribuído, aging, criadores, destinatários — não).
function mesesDaJanela(lista: typeof numberingRanges): string[] {
  const chaves: string[] = [];
  for (const f of lista) {
    const d = dataDeCadastro(f.dataCadastro);
    if (!d) continue;
    const c = chaveMes(d);
    if (!chaves.includes(c)) chaves.push(c);
  }
  if (chaves.length === 0) return [];
  chaves.sort();
  const primeira = chaves[0];
  const ultima = chaves[chaves.length - 1];
  let y = Number(primeira.slice(0, 4));
  let m = Number(primeira.slice(5, 7));
  const uy = Number(ultima.slice(0, 4));
  const um = Number(ultima.slice(5, 7));
  const span: string[] = [];
  while (y < uy || (y === uy && m <= um)) {
    span.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return span.slice(-JANELA_MAX_MESES);
}

function SaldoLineChart({ data, months }: { data: number[]; months: string[] }) {
  const W = 720, H = 260;
  const P = { t: 18, r: 16, b: 34, l: 48 };
  const yMax = 20000, step = 5000;
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const x = (i: number) => P.l + (iw * i) / (data.length - 1);
  const y = (v: number) => P.t + ih - (ih * v) / yMax;
  const pts = data.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const area = `${P.l},${y(0)} ${pts} ${x(data.length - 1)},${y(0)}`;
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Evolução do saldo disponível">
        {[0, step, step * 2, step * 3, step * 4].map((v) => (
          <Fragment key={v}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="#eef2ee" strokeWidth={1} />
            <text x={P.l - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#9ca3af">
              {v === 0 ? "0" : `${v / 1000} mil`}
            </text>
          </Fragment>
        ))}
        <polygon points={area} fill="rgba(75, 160, 68, 0.12)" />
        <polyline points={pts} fill="none" stroke="#4BA044" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {data.map((v, i) => (
          <Fragment key={i}>
            <circle cx={x(i)} cy={y(v)} r={4} fill="#4BA044" stroke="#fff" strokeWidth={1.5} />
            <text x={x(i)} y={y(v) - 10} textAnchor="middle" fontSize={11} fontWeight={600} fill="#4b5563">
              {fmtBR(v)}
            </text>
            <text x={x(i)} y={H - 12} textAnchor="middle" fontSize={11} fill="#9ca3af">
              {months[i]}
            </text>
          </Fragment>
        ))}
      </svg>
    </div>
  );
}

function ConsumoBarChart({ data, months }: { data: number[]; months: string[] }) {
  const W = 460, H = 230;
  const P = { t: 20, r: 12, b: 30, l: 44 };
  const yMax = 4000, step = 1000;
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const y = (v: number) => P.t + ih - (ih * v) / yMax;
  const slot = iw / data.length;
  const barW = slot * 0.52;
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Numerações distribuídas por mês">
        {[0, step, step * 2, step * 3, step * 4].map((v) => (
          <Fragment key={v}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="#eef2ee" strokeWidth={1} />
            <text x={P.l - 8} y={y(v) + 4} textAnchor="end" fontSize={10.5} fill="#9ca3af">
              {v === 0 ? "0" : `${v / 1000} mil`}
            </text>
          </Fragment>
        ))}
        {data.map((v, i) => {
          const bx = P.l + slot * i + (slot - barW) / 2;
          return (
            <Fragment key={i}>
              <rect x={bx} y={y(v)} width={barW} height={y(0) - y(v)} rx={4} fill="#d99a3b" />
              <text x={bx + barW / 2} y={y(v) - 6} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#4b5563">
                {fmtBR(v)}
              </text>
              <text x={P.l + slot * i + slot / 2} y={H - 10} textAnchor="middle" fontSize={10.5} fill="#9ca3af">
                {months[i]}
              </text>
            </Fragment>
          );
        })}
      </svg>
    </div>
  );
}

function OrigemStackedChart({ pnib, interna, months }: { pnib: number[]; interna: number[]; months: string[] }) {
  const W = 460, H = 230;
  const P = { t: 20, r: 12, b: 30, l: 44 };
  const yMax = 12000;
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const y0 = P.t + ih;
  const h = (v: number) => (ih * v) / yMax;
  const slot = iw / months.length;
  const barW = slot * 0.52;
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Novas faixas por origem e mês">
        <line x1={P.l} x2={W - P.r} y1={y0} y2={y0} stroke="#e2e8e3" strokeWidth={1} />
        {months.map((m, i) => {
          const ph = h(pnib[i]), nh = h(interna[i]);
          const bx = P.l + slot * i + (slot - barW) / 2;
          const total = pnib[i] + interna[i];
          return (
            <Fragment key={i}>
              {pnib[i] > 0 && <rect x={bx} y={y0 - ph} width={barW} height={ph} rx={2} fill="#1565c0" />}
              {interna[i] > 0 && <rect x={bx} y={y0 - ph - nh} width={barW} height={nh} rx={2} fill="#e65100" />}
              {total === 0 && <rect x={bx} y={y0 - 2} width={barW} height={2} rx={1} fill="#e5e7eb" />}
              {total > 0 && (
                <text x={bx + barW / 2} y={y0 - ph - nh - 6} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#4b5563">
                  {fmtBR(total)}
                </text>
              )}
              <text x={P.l + slot * i + slot / 2} y={H - 10} textAnchor="middle" fontSize={10.5} fill="#9ca3af">
                {m}
              </text>
            </Fragment>
          );
        })}
      </svg>
    </div>
  );
}

function SituacaoDonut({
  items,
  centerLabel = "numerações",
}: {
  items: { label: string; value: number; color: string }[];
  centerLabel?: string;
}) {
  const total = items.reduce((a, b) => a + b.value, 0);
  const R = 80, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="donut-flex">
      <svg viewBox="0 0 200 200" role="img" aria-label="Distribuição por situação">
        <circle cx={100} cy={100} r={R} fill="none" stroke="#eef2ee" strokeWidth={26} />
        {total > 0 &&
          items.map((it) => {
            const len = (C * it.value) / total;
            const seg = (
              <circle
                key={it.label}
                cx={100} cy={100} r={R} fill="none"
                stroke={it.color} strokeWidth={26}
                strokeDasharray={`${len} ${C - len}`}
                strokeDashoffset={-acc}
                transform="rotate(-90 100 100)"
              />
            );
            acc += len;
            return seg;
          })}
        <text x={100} y={97} textAnchor="middle" fontSize={24} fontWeight={700} fill="#314138">
          {fmtBR(total)}
        </text>
        <text x={100} y={116} textAnchor="middle" fontSize={11} fill="#9ca3af">
          {centerLabel}
        </text>
      </svg>
      <div className="donut-legend">
        {items.map((it) => (
          <div className="donut-legend-item" key={it.label}>
            <span className="dot" style={{ background: it.color }} />
            <span className="donut-label">{it.label}</span>
            <b>{fmtBR(it.value)}</b>
            <small>{total > 0 ? Math.round((it.value / total) * 100) : 0}%</small>
          </div>
        ))}
      </div>
    </div>
  );
}

function LeadTimeChart({ items }: { items: { id: string; autorizacao: number; entrega: number }[] }) {
  const maxTotal = Math.max(...items.map((it) => it.autorizacao + it.entrega));
  return (
    <div className="hbar-list">
      {items.map((it) => {
        const total = it.autorizacao + it.entrega;
        return (
          <div className="lt-row" key={it.id}>
            <div className="lt-head">
              <span className="lt-id">{it.id}</span>
              <b className="lt-total">{total} dias</b>
            </div>
            <div className="lt-track">
              <span className="lt-seg auth" style={{ width: `${(it.autorizacao / maxTotal) * 100}%` }} />
              <span className="lt-seg deliv" style={{ width: `${(it.entrega / maxTotal) * 100}%` }} />
            </div>
            <div className="lt-meta">
              autorização {it.autorizacao} d · fabricação + entrega {it.entrega} d
            </div>
          </div>
        );
      })}
      <div className="chart-legend" style={{ padding: 0 }}>
        <span><span className="dot" style={{ background: "#1565c0" }} />Autorização PNIB</span>
        <span><span className="dot" style={{ background: "#4BA044" }} />Fabricação + entrega</span>
      </div>
    </div>
  );
}

function TipoProjection({ items }: { items: { tipo: string; saldo: number; media: number }[] }) {
  return (
    <div className="tipo-grid">
      {items.map((it) => {
        const dias = it.media > 0 ? Math.round((it.saldo / it.media) * 30) : null;
        const status =
          dias === null ? "neutral" : dias > 90 ? "ok" : dias >= 45 ? "warn" : "danger";
        const label =
          dias === null
            ? "Sem consumo no período"
            : status === "ok"
              ? "Saudável"
              : status === "warn"
                ? "Atenção"
                : "Crítico";
        const pct = dias === null ? 0 : Math.min(100, Math.round((dias / 180) * 100));
        return (
          <div className={`tipo-card ${status}`} key={it.tipo}>
            <div className="tipo-name">{it.tipo}</div>
            <div className="tipo-days">
              {dias === null ? "—" : dias} <small>{dias === null ? "" : "dias"}</small>
            </div>
            <div className="tipo-meta">
              saldo {fmtBR(it.saldo)} · consumo {fmtBR(it.media)}/mês
            </div>
            <div className="proj-track">
              <span className="proj-fill" style={{ width: `${pct}%` }} />
            </div>
            <span className="tipo-pill">{label}</span>
          </div>
        );
      })}
    </div>
  );
}

function AgingChart({ buckets }: { buckets: { label: string; value: number; color: string }[] }) {
  const total = buckets.reduce((a, b) => a + b.value, 0);
  const max = Math.max(...buckets.map((b) => b.value));
  return (
    <div className="hbar-list">
      {buckets.map((b) => (
        <div className="hbar-row wide-val" key={b.label}>
          <span className="hbar-name">{b.label}</span>
          <div className="hbar-track">
            <span
              className="hbar-fill"
              style={{ width: `${max > 0 ? Math.round((b.value / max) * 100) : 0}%`, background: b.color }}
            />
          </div>
          <span className="hbar-value">
            {fmtBR(b.value)} · {total > 0 ? Math.round((b.value / total) * 100) : 0}%
          </span>
        </div>
      ))}
      <p className="aging-note">
        Faixas com saldo ainda disponível, por tempo desde o cadastro — calculado sobre a data
        de hoje com os dados reais. Barra 60+ crescendo indica superautorização.
      </p>
    </div>
  );
}

function NumberingDashboard({ role, fabricas }: { role: Role; fabricas: Fabrica[] }) {
  const { faixas } = useOutletContext<PrototypeContext>();
  const [periodo, setPeriodo] = useState<"tudo" | "3m" | "2m" | "custom">("3m");
  const [customRange, setCustomRange] = useState({ from: 0, to: 0 });
  const [customAberto, setCustomAberto] = useState(false);
  const [tipo, setTipo] = useState<"TODOS" | "INTERNACIONAL" | "SISBOV">("TODOS");
  const [origem, setOrigem] = useState<"TODAS" | "PNIB" | "interna">("TODAS");
  const [criadoresSel, setCriadoresSel] = useState<string[]>([]);
  const [multiAberto, setMultiAberto] = useState(false);
  const multiselectRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const fechar = (e: MouseEvent) => {
      if (multiselectRef.current && !multiselectRef.current.contains(e.target as Node)) {
        setMultiAberto(false);
      }
    };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, []);

  // Recorte por tipo/origem/criador — deriva do estado a cada render (reatividade natural:
  // seeds → hidratação IndexedDB → edições na gestão; nenhum dado de dashboard é cacheado)
  const origemDoFiltro = origem === "interna" ? "Interna" : origem;
  const faixasRecorte = faixas.filter(
    (r) =>
      (tipo === "TODOS" || r.tipo === tipo) &&
      (origem === "TODAS" || r.origem === origemDoFiltro) &&
      (criadoresSel.length === 0 || criadoresSel.includes(r.criadoPor)),
  );

  // Custódia real — brincos que saíram da SEAPI em cada faixa (faixaPieces, estado único)
  const distribuidosDe = (r: { start: string }) =>
    (faixaPieces[r.start] ?? []).reduce((n, p) => n + p.qty, 0);

  // ---- Snapshot do estoque (estado ATUAL real — independe da janela mensal) ----
  const saldoAtual = faixasRecorte.reduce((a, r) => a + r.qty - distribuidosDe(r), 0);
  const totalDistribuido = faixasRecorte.reduce((a, r) => a + distribuidosDe(r), 0);

  // ---- Janela mensal derivada das datas de cadastro reais do recorte ----
  const meses = mesesDaJanela(faixasRecorte);
  const janela = (() => {
    if (meses.length === 0) return { from: 0, to: -1 };
    if (periodo === "tudo") return { from: 0, to: meses.length - 1 };
    if (periodo === "3m") return { from: Math.max(0, meses.length - 3), to: meses.length - 1 };
    if (periodo === "2m") return { from: Math.max(0, meses.length - 2), to: meses.length - 1 };
    return {
      from: Math.min(customRange.from, meses.length - 1),
      to: Math.min(Math.max(customRange.from, customRange.to), meses.length - 1),
    };
  })();
  const monthsV = meses.slice(janela.from, janela.to + 1).map(rotuloMesCurto);

  // Entradas por mês (autorizações/cadastros) — REAL: origem + dataCadastro de cada faixa
  const entradas = (() => {
    const pnib = monthsV.map(() => 0);
    const interna = monthsV.map(() => 0);
    const idx = new Map(meses.map((c, i) => [c, i]));
    for (const r of faixasRecorte) {
      const d = dataDeCadastro(r.dataCadastro);
      if (!d) continue;
      const i = idx.get(chaveMes(d));
      if (i === undefined || i < janela.from || i > janela.to) continue;
      if (r.origem === "PNIB") pnib[i - janela.from] += r.qty;
      else interna[i - janela.from] += r.qty;
    }
    return { pnib, interna };
  })();
  const totalAutorizado =
    entradas.pnib.reduce((a, b) => a + b, 0) + entradas.interna.reduce((a, b) => a + b, 0);
  const pnibV = entradas.pnib;
  const internaV = entradas.interna;

  // Consumo mensal (distribuições) — HONESTAMENTE indisponível: as distribuições registradas
  // (faixaPieces) não possuem data estruturada (nota em texto livre, seeds sem ano). O parse
  // da nota não é defensável (formato variável, ano ausente) — as séries mensais de
  // consumo/saldo e a projeção ficam em estado vazio explicativo até existirem eventos de
  // distribuição datados no estado.

  // Aging real — faixas com saldo ainda disponível, por tempo desde o cadastro (base: hoje)
  const hoje = new Date();
  const agingBuckets = AGING_LABELS.map((label, i) => ({
    label,
    value: 0,
    color: AGING_COLORS[i],
  }));
  for (const r of faixasRecorte) {
    const disp = r.qty - distribuidosDe(r);
    if (disp <= 0) continue;
    const d = dataDeCadastro(r.dataCadastro);
    if (!d) continue;
    const dias = Math.max(0, Math.floor((hoje.getTime() - d.getTime()) / 86400000));
    agingBuckets[dias <= 30 ? 0 : dias <= 60 ? 1 : 2].value += disp;
  }

  // Criadores reais — agregação por criadoPor das faixas do recorte (modo dominante define
  // a ordem: Automática → Manual → Antigo; cor da paleta por posição)
  const criadores = (() => {
    const ordem = (modo: string) => (modo === "Automática" ? 0 : modo === "Manual" ? 1 : 2);
    const mapa = new Map<
      string,
      { nome: string; modo: string; origem: string; value: number; porModo: Record<string, number> }
    >();
    for (const r of faixasRecorte) {
      const nome = (r.criadoPor ?? "").trim() || "Não registrado";
      let c = mapa.get(nome);
      if (!c) {
        c = {
          nome,
          modo: r.modoGeracao || "Manual",
          origem: r.origem === "PNIB" ? "PNIB" : "interna",
          value: 0,
          porModo: {},
        };
        mapa.set(nome, c);
      }
      c.value += r.qty;
      const mg = r.modoGeracao || "Manual";
      c.porModo[mg] = (c.porModo[mg] ?? 0) + r.qty;
    }
    return [...mapa.values()]
      .map((c) => {
        const dominante = Object.entries(c.porModo).sort((a, b) => b[1] - a[1])[0]?.[0];
        return { ...c, modo: dominante ?? c.modo };
      })
      .sort((a, b) =>
        a.modo !== b.modo ? ordem(a.modo) - ordem(b.modo) : a.nome.localeCompare(b.nome, "pt-BR"),
      )
      .map((c, i) => ({ ...c, color: PALETA_CRIADOR[i % PALETA_CRIADOR.length] }));
  })();
  const criadorSelecionado = criadoresSel.length > 0 && criadoresSel.length < criadores.length;
  const criadorVisiveis = criadorSelecionado
    ? criadores.filter((c) => criadoresSel.includes(c.nome))
    : [];
  const criadorCompativel = !criadorSelecionado || criadorVisiveis.length > 0;

  const totalCriado = faixasRecorte.reduce((a, r) => a + r.qty, 0);
  const criadoPnib = faixasRecorte
    .filter((r) => r.origem === "PNIB")
    .reduce((a, r) => a + r.qty, 0);
  const criadoInterna = totalCriado - criadoPnib;
  const autoTotal = faixasRecorte
    .filter((r) => r.modoGeracao === "Automática")
    .reduce((a, r) => a + r.qty, 0);
  const autoPnib = faixasRecorte
    .filter((r) => r.modoGeracao === "Automática" && r.origem === "PNIB")
    .reduce((a, r) => a + r.qty, 0);
  const autoInterna = autoTotal - autoPnib;
  const manualTotal = faixasRecorte
    .filter((r) => r.modoGeracao === "Manual")
    .reduce((a, r) => a + r.qty, 0);
  const antigoTotal = totalCriado - autoTotal - manualTotal;
  const maxCriador = criadores.length ? Math.max(...criadores.map((c) => c.value)) : 0;
  const notaPartes: string[] = [];
  if (autoTotal > 0) {
    const detalheAuto =
      autoPnib > 0 && autoInterna > 0
        ? `PNIB ${fmtBR(autoPnib)} · interna ${fmtBR(autoInterna)}`
        : autoPnib > 0
          ? "faixas PNIB"
          : "faixas internas";
    notaPartes.push(
      `${fmtBR(autoTotal)} por geração automática (${detalheAuto}, conforme config SEAPI)`,
    );
  }
  if (manualTotal > 0) {
    notaPartes.push(`${fmtBR(manualTotal)} manualmente por analistas da SEAPI`);
  }
  if (antigoTotal > 0) {
    notaPartes.push(
      `${fmtBR(antigoTotal)} pela régua antiga do programa (faixas anteriores ao novo sistema)`,
    );
  }

  // Destinatários reais — destino da faixa quando registrado; sem destino, o titular-fábrica
  // encontrado na custódia; sem nenhum dos dois → "Destino não registrado" (honesto)
  const nomesFabricas = new Set(fabricas.map((f) => f.razaoSocial));
  const destFiltrados = (() => {
    const mapa = new Map<string, number>();
    for (const r of faixasRecorte) {
      const dist = distribuidosDe(r);
      if (dist <= 0) continue;
      const pieceFabrica = (faixaPieces[r.start] ?? []).find((p) => nomesFabricas.has(p.titular));
      const nome = r.destino ?? pieceFabrica?.titular ?? "Destino não registrado";
      mapa.set(nome, (mapa.get(nome) ?? 0) + dist);
    }
    return [...mapa.entries()]
      .map(([nome, value]) => ({ nome, value }))
      .sort((a, b) => b.value - a.value);
  })();
  const maxDest = destFiltrados.length ? Math.max(...destFiltrados.map((d) => d.value)) : 0;

  const mostraLead =
    origem !== "interna" &&
    tipo !== "SISBOV" &&
    (!criadorSelecionado || criadorVisiveis.every((c) => c.origem === "PNIB"));

  // Projeção por tipo — saldo REAL do estoque; o consumo médio real depende de distribuições
  // datadas (indisponíveis hoje — ver saidasV) → media 0 → card honesto "Sem consumo no período"
  const tipoCards = (["INTERNACIONAL", "SISBOV"] as const)
    .filter((t) => tipo === "TODOS" || tipo === t)
    .map((t) => ({
      tipo: TIPO_LABELS[t],
      saldo: faixasRecorte
        .filter((r) => r.tipo === t)
        .reduce((a, r) => a + r.qty - distribuidosDe(r), 0),
      media: 0,
    }));

  const tipoSuffix = tipo === "TODOS" ? "" : ` · ${TIPO_LABELS[tipo]}`;
  const situacao = [
    { label: "Disponível", value: saldoAtual, color: "#4BA044" },
    { label: "Distribuída", value: totalDistribuido, color: "#d99a3b" },
  ];

  return (
    <div className="page-container">
      <section className="header">
        <h3>Dashboard de numeração</h3>
        <div className="header-actions">
          <Link className="btn secondary" to={`/${role}/numeracao`}>
            ← Voltar
          </Link>
        </div>
      </section>

      <div className="dash-note">
        Dados reais da gestão de numeração — derivados do estado persistido (faixas + custódia
        em IndexedDB), sem séries fixas. Janela mensal: últimos {meses.length}{" "}
        {meses.length === 1 ? "mês" : "meses"} com faixas no recorte (teto de 12); as séries
        mensais usam a data de cadastro de cada faixa. Distribuições sem data estruturada no
        estado → saldo/consumo mensal e projeção ficam em estado vazio explicativo.
      </div>

      <div className="dash-filters">
        <div className="filter-group">
          <span className="filter-label">Período</span>
          <div className="chip-set">
            {PERIODOS_FILTRO.map((p) => (
              <button
                key={p.id}
                className={`chip ${periodo === p.id ? "active" : ""}`}
                onClick={() => {
                  setPeriodo(p.id as typeof periodo);
                  setCustomAberto(p.id === "custom");
                }}
              >
                {p.label}
              </button>
            ))}
            {customAberto && (
              <div className="custom-range">
                <label>
                  De
                  <select
                    value={customRange.from}
                    onChange={(e) => {
                      const f = Number(e.target.value);
                      setCustomRange({ from: f, to: Math.max(f, customRange.to) });
                    }}
                  >
                    {meses.map((c, i) => (
                      <option key={c} value={i}>{rotuloMes(c)}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Até
                  <select
                    value={customRange.to}
                    onChange={(e) => {
                      const t = Number(e.target.value);
                      setCustomRange({ from: Math.min(customRange.from, t), to: t });
                    }}
                  >
                    {meses.map((c, i) => (
                      <option key={c} value={i}>{rotuloMes(c)}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>
        </div>
        <div className="filter-group">
          <span className="filter-label">Tipo</span>
          <div className="chip-set">
            {TIPOS_FILTRO.map((t) => (
              <button
                key={t.id}
                className={`chip ${tipo === t.id ? "active" : ""}`}
                onClick={() => setTipo(t.id as typeof tipo)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <span className="filter-label">Origem</span>
          <div className="chip-set">
            {ORIGENS_FILTRO.map((o) => (
              <button
                key={o.id}
                className={`chip ${origem === o.id ? "active" : ""}`}
                onClick={() => setOrigem(o.id as typeof origem)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group multiselect" ref={multiselectRef}>
          <span className="filter-label">Criador</span>
          <button
            type="button"
            className={`filter-select ${criadorSelecionado ? "ativo" : ""}`}
            onClick={() => setMultiAberto(!multiAberto)}
          >
            {!criadorSelecionado
              ? "Todos os criadores"
              : criadorVisiveis.length === 1
                ? criadorVisiveis[0].nome
                : `${criadorVisiveis.length} criadores selecionados`}
            <svg className="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
          </button>
          {multiAberto && (
            <div className="multiselect-dropdown">
              <div className="ms-actions">
                <button
                  type="button"
                  className="ms-action"
                  onClick={() => setCriadoresSel(criadores.map((c) => c.nome))}
                >
                  Marcar todos
                </button>
                <button type="button" className="ms-action" onClick={() => setCriadoresSel([])}>
                  Limpar
                </button>
              </div>
              {criadores.map((c) => (
                <label className="ms-option" key={c.nome}>
                  <input
                    type="checkbox"
                    checked={criadoresSel.includes(c.nome)}
                    onChange={() =>
                      setCriadoresSel(
                        criadoresSel.includes(c.nome)
                          ? criadoresSel.filter((n) => n !== c.nome)
                          : [...criadoresSel, c.nome]
                      )
                    }
                  />
                  {c.nome}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="stats-grid numbering-stats">
        <article className="stat">
          <div className="stat-icon blue">
            <Icon name="hash" />
          </div>
          <div>
            <span>Total autorizado</span>
            <strong>{fmtBR(totalAutorizado)}</strong>
            <small>no período</small>
          </div>
        </article>
        <article className="stat">
          <div className="stat-icon green">
            <Icon name="check" />
          </div>
          <div>
            <span>Disponíveis</span>
            <strong>{fmtBR(saldoAtual)}</strong>
            <small>numerações</small>
          </div>
        </article>
        <article className="stat">
          <div className="stat-icon yellow">
            <Icon name="factory" />
          </div>
          <div>
            <span>Distribuídas</span>
            <strong>{fmtBR(totalDistribuido)}</strong>
            <small>até hoje (estado atual)</small>
          </div>
        </article>
      </div>

      <div className="dash-grid">
        <article className="proj-card">
          <div className="proj-head">
            <h2>Projeção de esgotamento</h2>
            <span className="proj-pill">Projeção indisponível</span>
          </div>
          <div className="proj-value">—</div>
          <div className="proj-sub">
            As distribuições registradas não possuem data estruturada no estado — sem ritmo de
            consumo real (numerações/mês), a projeção não é calculada de forma honesta.
          </div>
          <div className="proj-track">
            <span className="proj-fill" style={{ width: "0%" }} />
          </div>
          <div className="proj-meta">
            Distribuído até hoje (estado real): {fmtBR(totalDistribuido)} numerações · a projeção
            retorna quando existirem eventos de distribuição datados.
          </div>
        </article>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Distribuição por situação</h2>
              <p>Disponível vs distribuída no estoque atual (estado vivo)</p>
            </div>
          </div>
          <SituacaoDonut items={situacao} />
        </section>
      </div>

      <section className="panel dash-mt">
        <div className="panel-head">
          <div>
            <h2>Evolução do saldo disponível</h2>
            <p>Saldo de numerações não distribuídas por mês{tipoSuffix}</p>
          </div>
        </div>
        <p className="aging-note">
          Indisponível com honestidade: as distribuições não possuem data estruturada no estado
          (a custódia guarda titular e intervalo, sem evento datado) — o saldo mês a mês não é
          derivável sem inventar datas. Saldo disponível hoje no recorte:{" "}
          <b>{fmtBR(saldoAtual)}</b> numerações (estado atual).
        </p>
      </section>

      <div className="dash-grid dash-mt">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Consumo por período</h2>
              <p>Numerações distribuídas por mês{tipoSuffix}</p>
            </div>
          </div>
          <p className="aging-note">
            Indisponível com honestidade: sem datas de distribuição no estado não há série
            mensal de consumo. Total distribuído até hoje no recorte:{" "}
            <b>{fmtBR(totalDistribuido)}</b> numerações (donut e cards mostram o estado atual).
          </p>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>{criadorSelecionado ? "Criações por mês" : "Origem por mês"}</h2>
              <p>
                {criadorSelecionado
                  ? criadorCompativel
                    ? criadorVisiveis.length === 1
                      ? `Criações de ${criadorVisiveis[0].nome}`
                      : `Criações de ${criadorVisiveis.length} criadores selecionados`
                    : "Sem criações na origem filtrada"
                  : `Novas faixas: PNIB vs interna${tipoSuffix}`}
              </p>
            </div>
          </div>
          <OrigemStackedChart pnib={pnibV} interna={internaV} months={monthsV} />
          <div className="chart-legend">
            {pnibV.some((v) => v > 0) && (
              <span><span className="dot" style={{ background: "#1565c0" }} />{criadorSelecionado ? "Criações" : "PNIB"}</span>
            )}
            {internaV.some((v) => v > 0) && (
              <span><span className="dot" style={{ background: "#e65100" }} />{criadorSelecionado ? "Criações" : "Interna SDA"}</span>
            )}
          </div>
        </section>
      </div>

      <section className="panel dash-mt">
        <div className="panel-head">
          <div>
            <h2>Numerações criadas — por criador</h2>
            <p>Faixas criadas por geração automática (PNIB ou interna, conforme config SEAPI) ou manualmente por analistas</p>
          </div>
          <span className="head-badge">{fmtBR(totalCriado)} numerações</span>
        </div>
        <div className="hbar-list">
          {totalCriado > 0 ? (
            <>
              {!criadorSelecionado && (
                <>
                  <div className="comp-bar">
                    {criadoPnib > 0 && (
                      <span
                        className="comp-seg"
                        style={{ width: `${(criadoPnib / totalCriado) * 100}%`, background: "#1565c0" }}
                        title={`PNIB: ${fmtBR(criadoPnib)} numerações`}
                      />
                    )}
                    {criadoInterna > 0 && (
                      <span
                        className="comp-seg"
                        style={{ width: `${(criadoInterna / totalCriado) * 100}%`, background: "#4BA044" }}
                        title={`Interna SDA: ${fmtBR(criadoInterna)} numerações`}
                      />
                    )}
                  </div>
                  <div className="comp-legend">
                    {criadoPnib > 0 && (
                      <span><span className="dot" style={{ background: "#1565c0" }} />PNIB {Math.round((criadoPnib / totalCriado) * 100)}%</span>
                    )}
                    {criadoInterna > 0 && (
                      <span><span className="dot" style={{ background: "#4BA044" }} />Interna SDA {Math.round((criadoInterna / totalCriado) * 100)}%</span>
                    )}
                  </div>
                </>
              )}
              {criadores.map((c) => (
                <div className="hbar-row creator" key={c.nome}>
                  <span className="hbar-name" title={c.nome}>{c.nome}</span>
                  <div className="hbar-track">
                    <span className="hbar-fill" style={{ width: `${Math.round((c.value / maxCriador) * 100)}%`, background: c.color }} />
                  </div>
                  <span className="hbar-value">
                    {fmtBR(c.value)} · {Math.round((c.value / totalCriado) * 100)}%
                  </span>
                </div>
              ))}
              <p className="aging-note">
                {criadorSelecionado
                  ? `${fmtBR(totalCriado)} numerações criadas pelos criadores filtrados — ${notaPartes.join(" e ")}.`
                  : `${fmtBR(totalCriado)} numerações criadas — ${notaPartes.join(" e ")}.`}
              </p>
            </>
          ) : (
            <p className="aging-note">
              {criadorSelecionado && !criadorCompativel
                ? "Os criadores selecionados não possuem criações na origem filtrada."
                : "Nenhuma criação para o filtro selecionado."}
            </p>
          )}
        </div>
      </section>

      <div className="dash-grid dash-mt">
        {mostraLead && (
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Lead time de reposição — PNIB</h2>
                <p>Solicitação → autorização → fabricação/entrega</p>
              </div>
            </div>
            <p className="aging-note">
              Sem base real modelada: as solicitações/concessões do estado não registram datas
              separadas de autorização e de entrega — o lead time por solicitação não é
              derivável sem inventar números. O painel volta quando o estado tiver os dois
              eventos datados.
            </p>
          </section>
        )}

        <section className={`panel ${mostraLead ? "" : "span-2"}`}>
          <div className="panel-head">
            <div>
              <h2>Projeção por tipo</h2>
              <p>Dias restantes por categoria · saldo real do estoque</p>
            </div>
          </div>
          <TipoProjection items={tipoCards} />
        </section>
      </div>

      <div className="dash-grid dash-mt">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Top destinatários</h2>
              <p>Fábricas com maior volume de faixas recebidas</p>
            </div>
          </div>
          <div className="hbar-list">
            {destFiltrados.length > 0 ? (
              destFiltrados.map((d) => (
                <div className="hbar-row" key={d.nome}>
                  <span className="hbar-name" title={d.nome}>{d.nome}</span>
                  <div className="hbar-track">
                    <span className="hbar-fill" style={{ width: `${Math.round((d.value / maxDest) * 100)}%` }} />
                  </div>
                  <span className="hbar-value">{fmtBR(d.value)}</span>
                </div>
              ))
            ) : (
              <p className="aging-note">Nenhum destinatário para o filtro selecionado.</p>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Aging do estoque disponível</h2>
              <p>Tempo de cadastro das faixas ainda não distribuídas{tipoSuffix}</p>
            </div>
          </div>
          <AgingChart buckets={agingBuckets} />
        </section>
      </div>
    </div>
  );
}

type Automacao = {
  id: number;
  padrao?: boolean;
  ativa: boolean;
  origem: "PNIB" | "Interna";
  tipo: string;
  alvoModo: "especifico" | "tipo";
  atores: string[];
  tiposAtores: string[];
  gatilho: "estoque" | "pedido" | "agendamento";
  quantidadeModo: "lote" | "pedido";
  lote: number;
  frequencia: "mensal" | "semanal";
  diaMes: number;
  diaSemana: number;
  qtdMin: number | null;
  qtdMax: number | null;
  ultimaGeracao: string;
  ultimaQtd: number | null;
};

const diasSemanaNomes = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

const limitesTexto = (a: Pick<Automacao, "qtdMin" | "qtdMax">) => {
  const partes: string[] = [];
  if (a.qtdMin != null) partes.push(`mín. ${fmtBR(a.qtdMin)}`);
  if (a.qtdMax != null) partes.push(`máx. ${fmtBR(a.qtdMax)}`);
  return partes.length ? ` (${partes.join(" · ")})` : "";
};

const qtdTexto = (a: Automacao) =>
  a.quantidadeModo === "pedido"
    ? `conforme o pedido do ator${limitesTexto(a)}`
    : `lote fixo de ${fmtBR(a.lote)}${limitesTexto(a)}`;

const agendamentoTexto = (a: Automacao) =>
  a.frequencia === "mensal"
    ? `todo dia ${a.diaMes} do mês`
    : `${a.diaSemana === 0 || a.diaSemana === 6 ? "todo" : "toda"} ${diasSemanaNomes[a.diaSemana]}`;

const gatilhoBadge = (a: Automacao) =>
  a.gatilho === "estoque"
    ? "Estoque mínimo"
    : a.gatilho === "pedido"
      ? "Pedido recebido"
      : a.frequencia === "mensal"
        ? "Agendamento mensal"
        : "Agendamento semanal";

const gatilhoCurto = (
  a: Pick<Automacao, "gatilho" | "frequencia" | "diaMes" | "diaSemana">,
) =>
  a.gatilho === "estoque"
    ? "estoque mínimo"
    : a.gatilho === "pedido"
      ? "pedido recebido"
      : a.frequencia === "mensal"
        ? `agendamento dia ${a.diaMes}`
        : `agendamento ${diasSemanaNomes[a.diaSemana].toLowerCase()}`;

// Nome derivado da configuração — não é campo livre, é sempre recalculado.
// Pick (não Automacao): campos de resultado (ultimaGeracao/ultimaQtd) não participam
// do nome — permite passar a Automacao completa quanto form + id ao criar/editar.
const nomeAutomacao = (
  a: Pick<
    Automacao,
    | "origem"
    | "tipo"
    | "alvoModo"
    | "atores"
    | "tiposAtores"
    | "gatilho"
    | "frequencia"
    | "diaMes"
    | "diaSemana"
  >,
) => {
  const alvo =
    a.alvoModo === "tipo"
      ? a.tiposAtores.join(" + ") || "sem alvo"
      : a.atores.join(" + ") || "sem alvo";
  return `${alvo} · ${a.origem} ${a.tipo} · ${gatilhoCurto(a)}`;
};

// Duas automações concorrem quando atendem o mesmo ator com a mesma
// origem e o mesmo tipo de brinco (uma sobrescreveria a outra)
const escopoSobrepoe = (
  a: Pick<Automacao, "origem" | "tipo" | "alvoModo" | "atores" | "tiposAtores">,
  b: Pick<Automacao, "origem" | "tipo" | "alvoModo" | "atores" | "tiposAtores">
) => {
  if (a.origem !== b.origem || a.tipo !== b.tipo) return false;
  const atoresDe = (x: typeof a) =>
    x.alvoModo === "tipo"
      ? atoresPendentes.filter((at) => x.tiposAtores.includes(at.perfil)).map((at) => at.nome)
      : x.atores;
  const intersecao = atoresDe(a).filter((n) => atoresDe(b).includes(n));
  return intersecao.length > 0;
};

const regraTexto = (a: Automacao) =>
  a.gatilho === "estoque"
    ? `Dispara quando o estoque do ator fica baixo · ${qtdTexto(a)}`
    : a.gatilho === "pedido"
      ? `Dispara ao receber pedido do ator · ${qtdTexto(a)}`
      : `Agendamento: ${agendamentoTexto(a)} · ${qtdTexto(a)}`;

const automacoesIniciais: Automacao[] = [
  {
    id: 1,
    ativa: true,
    origem: "Interna",
    tipo: "SISBOV",
    alvoModo: "especifico",
    atores: ["Brinco Sul Indústria"],
    tiposAtores: [],
    gatilho: "estoque",
    quantidadeModo: "lote",
    lote: 3000,
    frequencia: "mensal",
    diaMes: 1,
    diaSemana: 1,
    qtdMin: 500,
    qtdMax: 5000,
    ultimaGeracao: "05/06/2025",
    ultimaQtd: 3000,
  },
  {
    id: 2,
    ativa: true,
    origem: "PNIB",
    tipo: "INTERNACIONAL",
    alvoModo: "especifico",
    atores: ["Identifica Brasil S.A."],
    tiposAtores: [],
    gatilho: "agendamento",
    quantidadeModo: "lote",
    lote: 6000,
    frequencia: "mensal",
    diaMes: 1,
    diaSemana: 1,
    qtdMin: null,
    qtdMax: null,
    ultimaGeracao: "01/06/2025",
    ultimaQtd: 6000,
  },
  {
    id: 3,
    ativa: false,
    origem: "Interna",
    tipo: "INTERNACIONAL",
    alvoModo: "tipo",
    atores: [],
    tiposAtores: ["Fabricante de brincos"],
    gatilho: "pedido",
    quantidadeModo: "pedido",
    lote: 2000,
    frequencia: "mensal",
    diaMes: 1,
    diaSemana: 1,
    qtdMin: 500,
    qtdMax: 3000,
    ultimaGeracao: "—",
    ultimaQtd: null,
  },
  {
    id: 4,
    ativa: true,
    origem: "Interna",
    tipo: "SISBOV",
    alvoModo: "especifico",
    atores: ["Prefeitura Municipal de Bagé"],
    tiposAtores: [],
    gatilho: "agendamento",
    quantidadeModo: "lote",
    lote: 2000,
    frequencia: "semanal",
    diaMes: 5,
    diaSemana: 1,
    qtdMin: 200,
    qtdMax: 4000,
    ultimaGeracao: "16/06/2025",
    ultimaQtd: 2000,
  },
  {
    id: 5,
    ativa: true,
    origem: "Interna",
    tipo: "SISBOV",
    alvoModo: "especifico",
    atores: ["Agropecuária Pampa Sul"],
    tiposAtores: [],
    gatilho: "estoque",
    quantidadeModo: "pedido",
    lote: 1500,
    frequencia: "mensal",
    diaMes: 1,
    diaSemana: 1,
    qtdMin: 200,
    qtdMax: 2000,
    ultimaGeracao: "10/06/2025",
    ultimaQtd: 1500,
  },
  {
    id: 6,
    padrao: true,
    ativa: true,
    origem: "Interna",
    tipo: "INTERNACIONAL",
    alvoModo: "tipo",
    atores: [],
    tiposAtores: ["Agropecuárias"],
    gatilho: "pedido",
    quantidadeModo: "pedido",
    lote: 1000,
    frequencia: "mensal",
    diaMes: 1,
    diaSemana: 1,
    qtdMin: 100,
    qtdMax: 3000,
    ultimaGeracao: "—",
    ultimaQtd: null,
  },
];

// Auditoria por automação — seed derivado do cadastro; eventos ao vivo entram quando a SEAPI age
const auditoriaAutomacoesSeed: Record<number, RegistroAuditoria[]> = {};
for (const a of automacoesIniciais) {
  const eventos: RegistroAuditoria[] = [];
  if (!a.ativa) {
    eventos.unshift({
      quando: "—",
      usuario: "seapi.fiscal",
      evento: "Desativada",
      alvo: nomeAutomacao(a),
    });
  }
  if (a.ultimaGeracao !== "—") {
    eventos.unshift({
      quando: a.ultimaGeracao,
      usuario: "sistema (gatilho da automação)",
      evento: "Execução automática — faixas geradas",
      detalhe: `${fmtBR(a.ultimaQtd ?? 0)} numerações`,
      alvo: nomeAutomacao(a),
    });
  }
  eventos.unshift({
    quando: "—",
    usuario: "seapi.fiscal",
    evento: a.padrao ? "Automação padrão do sistema semeada" : "Automação criada",
    detalhe: `${a.origem} · ${a.tipo === "SISBOV" ? "Nacional · SISBOV" : "Internacional"}`,
    alvo: nomeAutomacao(a),
  });
  auditoriaAutomacoesSeed[a.id] = eventos;
}

const atoresPendentes = [
  { nome: "Brinco Sul Indústria", pendente: 480, perfil: "Fabricante de brincos" },
  { nome: "Identifica Brasil S.A.", pendente: 1200, perfil: "Fabricante de brincos" },
  { nome: "Pecúnia Etiquetas Ltda.", pendente: 350, perfil: "Fabricante de brincos" },
  { nome: "Prefeitura Municipal de Bagé", pendente: 960, perfil: "Prefeitura" },
  { nome: "Agropecuária Pampa Sul", pendente: 120, perfil: "Agropecuárias" },
  { nome: "Agropecuária Vale Verde Ltda.", pendente: 300, perfil: "Agropecuárias" },
  { nome: "Antônio C. Silveira", pendente: 240, perfil: "Habilitado" },
  { nome: "Comercial Rural Tradição Ltda.", pendente: 600, perfil: "Habilitado" },
  { nome: "Inspetoria Veterinária Zonal — Bagé", pendente: 300, perfil: "IDA" },
  { nome: "Posto de Brincos — Camaquã", pendente: 150, perfil: "EDA" },
  { nome: "João Pedro Fagundes", pendente: 60, perfil: "Produtor rural" },
];

// Fonte: dropdown "Tipo Estocador" da tela Pesquisar Estocador (DFDS legado)
// + os atores novos do módulo (fabricante e produtor com estoque próprio)
const tiposAtoresDisponiveis = [
  "Habilitado",
  "Prefeitura",
  "IDA",
  "EDA",
  "SEAPI",
  "Cooperativa de Leite PNCEBT",
  "Agropecuárias",
  "Fabricante de brincos",
  "Produtor rural",
];

type FormAutomacao = {
  id?: number;
  origem: "PNIB" | "Interna";
  tipo: string;
  alvoModo: "especifico" | "tipo";
  tiposAtores: string[];
  atores: string[];
  gatilho: Automacao["gatilho"];
  quantidadeModo: Automacao["quantidadeModo"];
  lote: number;
  frequencia: Automacao["frequencia"];
  diaMes: number;
  diaSemana: number;
  qtdMin: number | null;
  qtdMax: number | null;
  ativa: boolean;
};

const formNova: FormAutomacao = {
  origem: "Interna",
  tipo: "SISBOV",
  alvoModo: "especifico",
  tiposAtores: [],
  atores: [],
  gatilho: "estoque",
  quantidadeModo: "lote",
  lote: 3000,
  frequencia: "mensal",
  diaMes: 1,
  diaSemana: 1,
  qtdMin: null,
  qtdMax: null,
  ativa: true,
};

function AutomacoesPage({
  notify,
  role,
  auditoriaAutomacoes,
  registraEventoAutomacao,
  automacoes,
  setAutomacoes,
  // CR-043 — a automação DISTRIBUI por origem: Interna gera do pool (barreiras CR-042);
  // PNIB atende com faixas PNIB Disponíveis em estoque. Atua sobre as solicitações de
  // faixa pendentes das fábricas (NumSolicitacao — AGUARDANDO). A fábrica não conhece a
  // origem (transparência — os números importam).
  faixas,
  setFaixas,
  registraAnomaliaNumeracao,
  numSolicitacoes,
  setNumSolicitacoes,
}: {
  notify: (m: string) => void;
  role: Role;
  auditoriaAutomacoes: Record<number, RegistroAuditoria[]>;
  registraEventoAutomacao: (id: number, alvo: string, evento: string, detalhe?: string) => void;
  automacoes: Automacao[];
  setAutomacoes: React.Dispatch<React.SetStateAction<Automacao[]>>;
  faixas: typeof numberingRanges;
  setFaixas: React.Dispatch<React.SetStateAction<typeof numberingRanges>>;
  registraAnomaliaNumeracao: (entry: AnomaliaNumeracao) => void;
  numSolicitacoes: NumSolicitacao[];
  setNumSolicitacoes: React.Dispatch<React.SetStateAction<NumSolicitacao[]>>;
}) {
  const [form, setForm] = useState<FormAutomacao | null>(null);
  const [buscaAtor, setBuscaAtor] = useState("");
  const [viewMode, setViewMode] = useState<"cards" | "lista">("cards");

  const abrirEdicao = (a: Automacao) =>
    setForm({
      id: a.id,
      origem: a.origem,
      tipo: a.tipo,
      alvoModo: a.alvoModo,
      atores: a.atores,
      tiposAtores: a.tiposAtores,
      gatilho: a.gatilho,
      quantidadeModo: a.quantidadeModo,
      lote: a.lote,
      frequencia: a.frequencia,
      diaMes: a.diaMes,
      diaSemana: a.diaSemana,
      qtdMin: a.qtdMin,
      qtdMax: a.qtdMax,
      ativa: a.ativa,
    });

  const alvoVazio =
    !!form &&
    (form.alvoModo === "especifico" ? form.atores.length === 0 : form.tiposAtores.length === 0);
  const conflitos = form
    ? automacoes.filter((a) => a.id !== form.id && a.ativa && escopoSobrepoe(a, form))
    : [];

  const toggleAtiva = (id: number) => {
    const alvo = automacoes.find((a) => a.id === id);
    if (!alvo) return;
    if (!alvo.ativa) {
      const conflitos = automacoes.filter(
        (a) => a.id !== id && a.ativa && escopoSobrepoe(a, alvo)
      );
      if (conflitos.length > 0) {
        notify(
          `Não é possível ativar: o escopo sobrepõe a automação ativa "${nomeAutomacao(conflitos[0])}".`
        );
        return;
      }
    }
    setAutomacoes((prev) =>
      prev.map((a) => (a.id === id ? { ...a, ativa: !a.ativa } : a))
    );
    registraEventoAutomacao(id, nomeAutomacao(alvo), alvo.ativa ? "Desativada" : "Ativada");
    notify(`Automação "${nomeAutomacao(alvo)}" ${alvo.ativa ? "desativada" : "ativada"}.`);
  };

  const gerarAgora = (id: number) => {
    const alvo = automacoes.find((a) => a.id === id);
    if (!alvo) return;
    const hoje = new Date().toLocaleDateString("pt-BR");
    // CR-043 — a automação DISTRIBUI por origem sobre as solicitações de faixa pendentes
    // das fábricas (NumSolicitacao AGUARDANDO do tipo configurado — a mais antiga primeiro).
    // A quantidade atendida é a DA SOLICITAÇÃO (não o lote da configuração — a configuração
    // de quantidade permanece para o gatilho de estoque/agendamento no sistema real).
    const pendente = numSolicitacoes
      .filter((s) => s.status === "AGUARDANDO" && s.tipo === alvo.tipo)
      .sort((a, b) => {
        const ka = chaveDataCadastro(a.data);
        const kb = chaveDataCadastro(b.data);
        if (ka !== kb) return ka < kb ? -1 : ka > kb ? 1 : 0;
        return a.id - b.id;
      })[0];
    if (!pendente) {
      registraEventoAutomacao(
        id,
        nomeAutomacao(alvo),
        "Execução manual — nada a distribuir",
        "Nenhuma solicitação de faixa pendente das fábricas para o tipo configurado",
      );
      notify("Nenhuma solicitação pendente — nada a distribuir.");
      return;
    }
    const fabrica = titularPorRole.fabrica;
    if (alvo.origem === "Interna") {
      // Origem INTERNA — gera do pool a faixa que atende a solicitação (barreiras CR-042)
      const qtd = pendente.qty;
      const alocacao = alocarProximaFaixaDoTipo(alvo.tipo, qtd, faixas);
      if ("erro" in alocacao) {
        // Bloqueio pré-alocação (régua esgotada/teto teórico do tipo) — sem intervalo
        // concreto para apontar; anomalia registra o motivo com intervalo vazio (exibe "—")
        registraAnomaliaNumeracao({
          quando: hoje,
          origem: "AUTOMACAO",
          tipo: alvo.tipo,
          inicio: "",
          fim: "",
          motivo: `A distribuição automática da solicitação pendente foi bloqueada — ${alocacao.erro}`,
        });
        registraEventoAutomacao(id, nomeAutomacao(alvo), "Execução manual — bloqueada", alocacao.erro);
        notify(`Execução bloqueada — ${alocacao.erro}`);
        return;
      }
      const colisao = colisaoFaixaNoTipo(alvo.tipo, alocacao.inicio, alocacao.fim, faixas);
      if (colisao) {
        const motivo = `A faixa se sobrepõe à faixa existente ${formatarNumeroBrinco(alvo.tipo, colisao.start)} → ${formatarNumeroBrinco(alvo.tipo, colisao.end)} (origem ${colisao.origem}) — resolva com a Secretaria.`;
        registraAnomaliaNumeracao({
          quando: hoje,
          origem: "AUTOMACAO",
          tipo: alvo.tipo,
          inicio: alocacao.inicio,
          fim: alocacao.fim,
          motivo: `A distribuição automática da solicitação pendente foi bloqueada — ${motivo}`,
        });
        registraEventoAutomacao(id, nomeAutomacao(alvo), "Execução manual — bloqueada", motivo);
        notify("Execução bloqueada — sobreposição com faixa existente (anomalia registrada na SEAPI).");
        return;
      }
      // Distribuição = geração + CONCESSÃO direta à fábrica (faixa Distribuída + custódia
      // aberta nela + solicitação CONCEDIDA) — a fábrica não conhece a origem
      setFaixas((prev) => [
        ...prev,
        {
          start: alocacao.inicio,
          end: alocacao.fim,
          qty: qtd,
          tipo: alvo.tipo as FaixaNumeracao["tipo"],
          origem: "Interna",
          situacao: "Distribuída",
          destino: fabrica,
          dataCadastro: hoje,
          fonteInterna: true,
          criadoPor: `Distribuição automática (${nomeAutomacao(alvo)}) — solicitação de numeração`,
          modoGeracao: "Automática",
        },
      ]);
      (faixaPieces[alocacao.inicio] ??= []).push({
        titular: fabrica,
        s1: alocacao.inicio,
        s2: alocacao.fim,
        qty: qtd,
        note: `concedida em ${hoje} — distribuição automática (solicitação de numeração)`,
      });
      setNumSolicitacoes((current) =>
        current.map((x) =>
          x.id === pendente.id
            ? {
                ...x,
                status: "CONCEDIDA",
                inicio: alocacao.inicio,
                fim: alocacao.fim,
                origem: "Interna",
              }
            : x,
        ),
      );
      setAutomacoes((prev) =>
        prev.map((a) => (a.id === id ? { ...a, ultimaGeracao: hoje, ultimaQtd: qtd } : a)),
      );
      registraEventoAutomacao(id, nomeAutomacao(alvo), "Execução manual — distribuição Interna", `${fmtBR(qtd)} brincos gerados do pool para atender a solicitação pendente (${formatarNumeroBrinco(alvo.tipo, alocacao.inicio)} a ${formatarNumeroBrinco(alvo.tipo, alocacao.fim)}) — concedidos à fábrica`);
      notify(`Distribuição executada — faixa gerada do pool e concedida à fábrica para atender a solicitação pendente (${formatarNumeroBrinco(alvo.tipo, alocacao.inicio)} a ${formatarNumeroBrinco(alvo.tipo, alocacao.fim)}).`);
      return;
    }
    // Origem PNIB — atende com faixas PNIB DISPONÍVEIS EM ESTOQUE (já devolvidas pelo
    // programa); SEM colisão de intervalos com o interno (é estoque já registrado). O PNIB
    // fornece somente o padrão Internacional — guarda honesta para o tipo.
    if (alvo.tipo !== "INTERNACIONAL") {
      registraEventoAutomacao(id, nomeAutomacao(alvo), "Execução manual — sem estoque PNIB", "Origem PNIB fornece somente o padrão Internacional (076) — nada a distribuir para o tipo configurado");
      notify("Origem PNIB fornece somente brincos Internacionais (076) — nada a distribuir para o tipo configurado.");
      return;
    }
    const estoquePnib = faixas
      .filter(
        (r) =>
          r.tipo === "INTERNACIONAL" &&
          r.origem === "PNIB" &&
          r.situacao === "Disponível" &&
          r.qty >= pendente.qty,
      )
      .sort((a, b) => {
        const ka = chaveDataCadastro(a.dataCadastro);
        const kb = chaveDataCadastro(b.dataCadastro);
        if (ka !== kb) return ka < kb ? -1 : ka > kb ? 1 : 0;
        return 0;
      });
    if (estoquePnib.length === 0) {
      registraEventoAutomacao(id, nomeAutomacao(alvo), "Execução manual — sem estoque PNIB", `Sem faixa PNIB disponível em estoque para os ${fmtBR(pendente.qty)} brincos da solicitação pendente — aguarda o retorno do programa`);
      notify("Sem estoque PNIB disponível — a solicitação aguarda o retorno do programa.");
      return;
    }
    const faixaPnib = estoquePnib[0];
    setFaixas((prev) =>
      prev.map((x) =>
        x.start === faixaPnib.start ? { ...x, situacao: "Distribuída", destino: fabrica } : x,
      ),
    );
    (faixaPieces[faixaPnib.start] ??= []).push({
      titular: fabrica,
      s1: faixaPnib.start,
      s2: faixaPnib.end,
      qty: faixaPnib.qty,
      note: `concedida em ${hoje} — distribuição automática (estoque PNIB, solicitação de numeração)`,
    });
    setNumSolicitacoes((current) =>
      current.map((x) =>
        x.id === pendente.id
          ? {
              ...x,
              status: "CONCEDIDA",
              inicio: faixaPnib.start,
              fim: faixaPnib.end,
              origem: "PNIB",
            }
          : x,
      ),
    );
    setAutomacoes((prev) =>
      prev.map((a) => (a.id === id ? { ...a, ultimaGeracao: hoje, ultimaQtd: pendente.qty } : a)),
    );
    registraEventoAutomacao(id, nomeAutomacao(alvo), "Execução manual — distribuição PNIB (estoque do programa)", `Solicitação pendente atendida com a faixa PNIB disponível (${formatarNumeroBrinco("INTERNACIONAL", faixaPnib.start)} a ${formatarNumeroBrinco("INTERNACIONAL", faixaPnib.end)}) — concedida à fábrica`);
    notify(`Distribuição executada — a solicitação pendente foi atendida com a faixa PNIB disponível em estoque (${formatarNumeroBrinco("INTERNACIONAL", faixaPnib.start)} a ${formatarNumeroBrinco("INTERNACIONAL", faixaPnib.end)}).`);
  };

  const excluir = (id: number) => {
    setAutomacoes((prev) => prev.filter((a) => a.id !== id));
    notify("Automação excluída.");
  };

  const salvar = () => {
    if (!form) return;
    if (form.id) {
      setAutomacoes((prev) =>
        prev.map((a) => (a.id === form.id ? { ...a, ...form } : a))
      );
      registraEventoAutomacao(form.id, nomeAutomacao(form), "Automação editada", "configuração vale para as próximas gerações");
      notify("Automação atualizada — vale para as próximas gerações.");
    } else {
      const novoId = Date.now();
      setAutomacoes((prev) => [
        ...prev,
        { ...form, id: novoId, ultimaGeracao: "—", ultimaQtd: null },
      ]);
      registraEventoAutomacao(novoId, nomeAutomacao(form), "Automação criada", "a geração seguirá a configuração definida");
      notify("Automação criada — a geração seguirá a configuração definida.");
    }
    setForm(null);
  };

  const ativas = automacoes.filter((a) => a.ativa).length;

  return (
    <div className="page-container">
      <section className="header">
        <h3>Automações de distribuição</h3>
        <div className="header-actions">
          <Link className="btn secondary voltar-pill" to={`/${role}/automacoes/auditoria`}>
            <Icon name="history" size={15} /> Auditoria
          </Link>
          <button
            className="btn primary"
            onClick={() => setForm({ ...formNova })}
          >
            <Icon name="hash" /> Nova automação
          </button>
        </div>
      </section>

      <div className="dash-note">
        As automações <strong>distribuem</strong> faixas de numeração às solicitações pendentes
        das fábricas: cada automação é configurada com a <strong>origem que distribui</strong> —
        a origem Interna gera do pool interno para atender; a origem PNIB atende com o estoque
        já devolvido pelo programa. A fábrica não conhece a origem — os números importam, a
        origem não.
      </div>

      <section className="panel dash-mt">
        <div className="panel-head">
          <div>
            <h2>Automações configuradas</h2>
            <p>{ativas} ativa{ativas === 1 ? "" : "s"} de {automacoes.length}</p>
          </div>
          <div className="layout-toggle">
            <button
              className={`layout-btn ${viewMode === "lista" ? "active" : ""}`}
              onClick={() => setViewMode("lista")}
              title="Lista"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
              </svg>
            </button>
            <button
              className={`layout-btn ${viewMode === "cards" ? "active" : ""}`}
              onClick={() => setViewMode("cards")}
              title="Cards"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
              </svg>
            </button>
          </div>
        </div>
        {viewMode === "lista" ? (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Automação</th>
                  <th>Origem</th>
                  <th>Tipo</th>
                  <th>Alvos</th>
                  <th>Gatilho</th>
                  <th>Quantidade</th>
                  <th>Situação</th>
                  <th className="th-actions">Ações</th>
                </tr>
              </thead>
              <tbody>
                {automacoes.map((a) => (
                  <tr key={a.id} className={a.ativa ? "" : "row-inativa"}>
                    <td className="range-cell">
                      <strong>{nomeAutomacao(a)}</strong>
                      {a.padrao && (
                        <div>
                          <Badge tone="purple">Padrão do sistema</Badge>
                        </div>
                      )}
                    </td>
                    <td>
                      <Badge tone={a.origem === "PNIB" ? "blue" : "green"}>
                        {a.origem === "PNIB" ? "PNIB" : "Interna"}
                      </Badge>
                    </td>
                    <td>
                      <Badge tone={a.tipo === "SISBOV" ? "green" : "purple"}>
                        {labelTipoBrinco(a.tipo)}
                      </Badge>
                    </td>
                    <td className="alvos-cell">
                      {a.alvoModo === "tipo"
                        ? `Tipo: ${a.tiposAtores.join(", ")}`
                        : a.atores.join(", ")}
                    </td>
                    <td>{gatilhoBadge(a)}</td>
                    <td>
                      {a.quantidadeModo === "pedido"
                        ? "Conforme pedido"
                        : `Lote de ${fmtBR(a.lote)}`}
                    </td>
                    <td>
                      <Badge tone={a.ativa ? "green" : "yellow"}>
                        {a.ativa ? "Ativa" : "Inativa"}
                      </Badge>
                    </td>
                    <td className="td-actions">
                      <div className="action-cell">
                        <button className="text-btn" onClick={() => gerarAgora(a.id)}>
                          Gerar agora
                        </button>
                        <button className="text-btn" onClick={() => abrirEdicao(a)}>
                          Editar
                        </button>
                        {!a.padrao && (
                          <button className="text-btn danger-text" onClick={() => excluir(a.id)}>
                            Excluir
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="automacoes-list">
            {automacoes.map((a) => (
              <article
                key={a.id}
                className={`automacao-card ${a.ativa ? "" : "inativa"}`}
              >
                <div className="auto-head">
                  <strong>{nomeAutomacao(a)}</strong>
                  <button
                    type="button"
                    className={`switch ${a.ativa ? "on" : ""}`}
                    onClick={() => toggleAtiva(a.id)}
                    aria-label={a.ativa ? "Desativar automação" : "Ativar automação"}
                  >
                    <span className="knob" />
                  </button>
                </div>
                <div className="auto-badges">
                  {a.padrao && <span className="auto-badge padrao">Padrão do sistema</span>}
                  <span className={`auto-badge ${a.origem === "PNIB" ? "pnib" : "interna"}`}>
                    {a.origem === "PNIB" ? "PNIB" : "Interna"}
                  </span>
                  <span className={`auto-badge ${a.tipo === "SISBOV" ? "sisbov" : "internacional"}`}>
                    {labelTipoBrinco(a.tipo)}
                  </span>
                  <span className="auto-badge gatilho">{gatilhoBadge(a)}</span>
                  {!a.ativa && <span className="auto-badge off">Inativa</span>}
                </div>
                <div className="auto-meta">
                  <b>Atores:</b>{" "}
                  {a.alvoModo === "tipo"
                    ? `Todos do tipo: ${a.tiposAtores.join(", ") || "—"}`
                    : a.atores.join(", ") || "—"}
                </div>
                <div className="auto-meta">
                  <b>Regra:</b> {regraTexto(a)}
                </div>
                <div className="auto-footer">
                  <span className="auto-ultima">
                    Última geração: {a.ultimaGeracao}
                    {a.ultimaQtd ? ` · ${fmtBR(a.ultimaQtd)} numerações` : ""}
                  </span>
                  <div className="auto-acoes">
                    <button onClick={() => gerarAgora(a.id)}>Gerar agora</button>
                    <button onClick={() => abrirEdicao(a)}>Editar</button>
                    {!a.padrao && (
                      <button className="danger" onClick={() => excluir(a.id)}>
                        Excluir
                      </button>
                    )}
                  </div>
                </div>
                {(auditoriaAutomacoes[a.id] ?? []).length > 0 && (
                  <div className="auto-auditoria">
                    {(auditoriaAutomacoes[a.id] ?? []).slice(0, 3).map((r, i) => (
                      <small key={i}>
                        <b>{r.quando}</b> · {r.evento}
                        {r.detalhe ? ` — ${r.detalhe}` : ""}
                      </small>
                    ))}
                    {(auditoriaAutomacoes[a.id] ?? []).length > 3 && (
                      <small>… {(auditoriaAutomacoes[a.id] ?? []).length - 3} eventos anteriores</small>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {form && (
        <ModalShell
          title={form.id ? "Editar automação" : "Nova automação"}
          subtitle="A configuração vale para as próximas gerações automáticas."
          onClose={() => setForm(null)}
        >
          <div className="modal-body form-grid af-form">
            {conflitos.length > 0 && (
              <div className="af-conflito">
                <b>Sobreposição de escopo</b>
                <p>
                  Esta configuração atende atores já cobertos pela automação ativa{" "}
                  <b>"{nomeAutomacao(conflitos[0])}"</b>
                  {conflitos.length > 1 ? ` e mais ${conflitos.length - 1} outra(s)` : ""}. Duas
                  automações concorrentes gerariam faixas duplicadas — desative a automação
                  existente ou ajuste o escopo antes de salvar.
                </p>
              </div>
            )}
            <div className="af-grid2">
              <label>
                <span>Origem que distribui</span>
                <div className="radio-pills">
                  {(["PNIB", "Interna"] as const).map((o) => (
                    <button
                      key={o}
                      type="button"
                      className={form.origem === o ? "active" : ""}
                      onClick={() =>
                        setForm({
                          ...form,
                          origem: o,
                          tipo: o === "PNIB" ? "INTERNACIONAL" : form.tipo,
                        })
                      }
                    >
                      {o === "PNIB" ? "Brinco PNIB" : "Brinco Interno"}
                    </button>
                  ))}
                </div>
                <p className="form-hint">
                  Esta automação atende as solicitações pendentes das fábricas com brincos{" "}
                  {form.origem === "PNIB" ? "do estoque devolvido pelo programa" : "gerados pelo pool interno"}.
                </p>
              </label>
              <label>
                <span>Tipo de brinco</span>
                <div className="radio-pills">
                  {TIPOS_BRINCO
                    .map((e) => (
                      <button
                        key={e.codigo}
                        type="button"
                        className={
                          (form.origem === "PNIB" ? e.codigo === "INTERNACIONAL" : true) &&
                          form.tipo === e.codigo
                            ? "active"
                            : ""
                        }
                        disabled={form.origem === "PNIB" && e.codigo !== "INTERNACIONAL"}
                        onClick={() => setForm({ ...form, tipo: e.codigo })}
                      >
                        {e.descricao}
                      </button>
                    ))}
                </div>
                {form.origem === "PNIB" && (
                  <p className="form-hint">
                    Faixas PNIB são sempre do padrão Internacional (076).
                  </p>
                )}
              </label>
              <label className="af-full">
                <span>Gatilho da geração</span>
                <select
                  value={form.gatilho}
                  onChange={(e) => {
                    const gatilho = e.target.value as Automacao["gatilho"];
                    setForm({
                      ...form,
                      gatilho,
                      quantidadeModo: gatilho === "pedido" ? "pedido" : "lote",
                    });
                  }}
                >
                  <option value="estoque">Estoque mínimo do ator</option>
                  <option value="pedido">Pedido recebido do ator</option>
                  <option value="agendamento">Agendamento</option>
                </select>
              </label>
            </div>

            <div className="af-section">
              <span className="af-section-title">Quantidade gerada</span>
              <div className="af-col">
                <p className="form-hint" style={{ margin: 0 }}>
                  A quantidade atendida é a da solicitação pendente da fábrica.
                </p>
                <div className="radio-pills">
                  <button
                    type="button"
                    className={form.quantidadeModo === "lote" ? "active" : ""}
                    disabled={form.gatilho === "pedido"}
                    onClick={() => setForm({ ...form, quantidadeModo: "lote" })}
                  >
                    Lote fixo
                  </button>
                  <button
                    type="button"
                    className={form.quantidadeModo === "pedido" ? "active" : ""}
                    disabled={form.gatilho !== "pedido"}
                    onClick={() => setForm({ ...form, quantidadeModo: "pedido" })}
                  >
                    Conforme pedido do ator
                  </button>
                </div>
                {form.gatilho === "pedido" ? (
                  <p className="form-hint">
                    Gatilho "pedido recebido" gera sempre conforme a quantidade
                    solicitada pelo ator.
                  </p>
                ) : (
                  <label className="af-stack">
                    <span>Lote de geração (numerações)</span>
                    <input
                      type="number"
                      value={form.lote}
                      onChange={(e) => setForm({ ...form, lote: Number(e.target.value) })}
                    />
                  </label>
                )}
              </div>
            </div>

            <div className="af-section">
              <span className="af-section-title">Bloqueios de quantidade</span>
              <div className="af-grid2">
                <label>
                  <span>Mínimo por geração</span>
                  <input
                    type="number"
                    value={form.qtdMin ?? ""}
                    placeholder="sem mínimo"
                    onChange={(e) =>
                      setForm({
                        ...form,
                        qtdMin: e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  <span>Máximo por geração</span>
                  <input
                    type="number"
                    value={form.qtdMax ?? ""}
                    placeholder="sem máximo"
                    onChange={(e) =>
                      setForm({
                        ...form,
                        qtdMax: e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
              </div>
              <p className="form-hint">
                Gerações fora da faixa são ajustadas automaticamente para esses limites.
              </p>
            </div>

            {form.gatilho === "agendamento" && (
              <div className="af-section">
                <span className="af-section-title">Agendamento</span>
                <div className="af-col">
                  <div className="radio-pills">
                    {([
                      ["mensal", "Mensal"],
                      ["semanal", "Semanal"],
                    ] as const).map(([v, l]) => (
                      <button
                        key={v}
                        type="button"
                        className={form.frequencia === v ? "active" : ""}
                        onClick={() => setForm({ ...form, frequencia: v })}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                  {form.frequencia === "mensal" ? (
                    <label className="af-stack">
                      <span>Dia do mês</span>
                      <select
                        value={form.diaMes}
                        onChange={(e) => setForm({ ...form, diaMes: Number(e.target.value) })}
                      >
                        {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                          <option key={d} value={d}>{d === 1 ? "1º do mês" : `Dia ${d}`}</option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <label className="af-stack">
                      <span>Dia da semana</span>
                      <select
                        value={form.diaSemana}
                        onChange={(e) => setForm({ ...form, diaSemana: Number(e.target.value) })}
                      >
                        {diasSemanaNomes.map((d, i) => (
                          <option key={d} value={i}>{d}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>
            )}

            <div className="af-section">
              <span className="af-section-title">Atores atendidos</span>
              <div className="radio-pills">
                {([
                  ["especifico", "Atores específicos"],
                  ["tipo", "Por tipo de ator"],
                ] as const).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    className={form.alvoModo === v ? "active" : ""}
                    onClick={() => setForm({ ...form, alvoModo: v })}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {form.alvoModo === "especifico" ? (
                <>
                  <input
                    className="af-busca-ator"
                    placeholder="Pesquisar ator por nome..."
                    value={buscaAtor}
                    onChange={(e) => setBuscaAtor(e.target.value)}
                  />
                  <div className="atores-check">
                    {atoresPendentes
                      .filter((a) =>
                        a.nome.toLowerCase().includes(buscaAtor.trim().toLowerCase())
                      )
                      .map((a) => (
                        <label key={a.nome}>
                          <input
                            type="checkbox"
                            checked={form.atores.includes(a.nome)}
                            onChange={() =>
                              setForm({
                                ...form,
                                atores: form.atores.includes(a.nome)
                                  ? form.atores.filter((n) => n !== a.nome)
                                  : [...form.atores, a.nome],
                              })
                            }
                          />
                          {a.nome}
                        </label>
                      ))}
                  </div>
                  {atoresPendentes.filter((a) =>
                    a.nome.toLowerCase().includes(buscaAtor.trim().toLowerCase())
                  ).length === 0 && (
                    <p className="form-hint">
                      Nenhum ator encontrado{buscaAtor.trim() ? ` para "${buscaAtor.trim()}"` : ""}.
                    </p>
                  )}
                  {form.atores.length === 0 && (
                    <p className="form-hint erro">Selecione ao menos um ator para salvar.</p>
                  )}
                  <p className="form-hint">
                    Somente os atores selecionados serão atendidos.
                  </p>
                </>
              ) : (
                <>
                  <div className="atores-check">
                    {tiposAtoresDisponiveis.map((t) => (
                      <label key={t}>
                        <input
                          type="checkbox"
                          checked={form.tiposAtores.includes(t)}
                          onChange={() =>
                            setForm({
                              ...form,
                              tiposAtores: form.tiposAtores.includes(t)
                                ? form.tiposAtores.filter((n) => n !== t)
                                : [...form.tiposAtores, t],
                            })
                          }
                        />
                        {t}
                      </label>
                    ))}
                  </div>
                  {form.tiposAtores.length === 0 && (
                    <p className="form-hint erro">
                      Selecione ao menos um tipo de ator para salvar.
                    </p>
                  )}
                  <p className="form-hint">
                    Todos os atores dos tipos selecionados serão atendidos —
                    incluindo novos atores habilitados no futuro.
                  </p>
                </>
              )}
            </div>
          </div>
          <div className="modal-actions">
            <button className="btn secondary" onClick={() => setForm(null)}>
              Cancelar
            </button>
            <button
              className="btn primary"
              disabled={alvoVazio || conflitos.length > 0}
              onClick={salvar}
            >
              Salvar automação
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}

function PedidosSdaPage({
  notify,
  pedidos,
  setPedidos,
  pedidosFabrica,
  setPedidosFabrica,
  fabricas,
  anomaliasVolume,
}: {
  notify: (m: string) => void;
  pedidos: PedidoSda[];
  setPedidos: React.Dispatch<React.SetStateAction<PedidoSda[]>>;
  pedidosFabrica: PedidoFabrica[];
  setPedidosFabrica: React.Dispatch<React.SetStateAction<PedidoFabrica[]>>;
  fabricas: Fabrica[];
  anomaliasVolume: { quando: string; ator: string; qty: number; media: number; vezes: number; modo: "BLOQUEAR" | "AVISAR" }[];
}) {
  const [buscaPedido, setBuscaPedido] = useState("");
  const [situacaoFiltro, setSituacaoFiltro] = useState("Todas as situações");
  const [municipioFiltro, setMunicipioFiltro] = useState("Todos os municípios");
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  // Abas da tela de Pedidos da SEAPI — Brincos × Numeração × Recebimentos (07/12/2026: a
  // tela "Numeração da fábrica" saiu do menu — a solicitação de numeração é DEMANDA e a
  // concessão é o atendimento, logo vive aqui; Recebimentos é o índice de envios em trânsito).
  // Deep link legado /seapi/numeracao-fabrica redireciona com ?aba=numeracao (routes.tsx).
  const context = useOutletContext<PrototypeContext>();
  const [abaPedidos, setAbaPedidos] = useState<"brincos" | "numeracao" | "recebimentos">(() =>
    new URLSearchParams(window.location.search).get("aba") === "numeracao"
      ? "numeracao"
      : "brincos",
  );

  const municipiosDistintos = [...new Set(pedidos.map((p) => p.municipio))];
  // Lente DEMANDA: só a fila de pedidos (lançamentos sob aprovação moram na Aprovações)
  const rows = pedidos.filter((p) => {
    if (p.fila !== "pedido") return false;
    if (situacaoFiltro === "Solicitado" && p.situacao !== "SOLICITADO") return false;
    if (situacaoFiltro === "Enviado" && p.situacao !== "ENVIADO") return false;
    if (situacaoFiltro === "Concluído" && p.situacao !== "CONCLUIDO") return false;
    if (situacaoFiltro === "Recusado" && p.situacao !== "RECUSADO") return false;
    if (municipioFiltro !== "Todos os municípios" && p.municipio !== municipioFiltro) return false;
    const q = buscaPedido.trim().toLowerCase();
    if (q && !`${p.ator} ${p.municipio} ${p.tipo}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const activeFilterCount = [
    situacaoFiltro !== "Todas as situações",
    municipioFiltro !== "Todos os municípios",
    buscaPedido.trim() !== "",
  ].filter(Boolean).length;
  function clearFilters() {
    setBuscaPedido("");
    setSituacaoFiltro("Todas as situações");
    setMunicipioFiltro("Todos os municípios");
  }
  const [atending, setAtending] = useState<PedidoSda | null>(null);
  const [atendMode, setAtendMode] = useState<"estoque" | "fabricar">("estoque");
  const [atendBrincoTipo, setAtendBrincoTipo] = useState<string>("INTERNACIONAL");
  const [atendOrigem, setAtendOrigem] = useState<"Interna" | "PNIB">("Interna");
  const [atendPnib, setAtendPnib] = useState<"existente" | "nova">("existente");
  const [atendDestino, setAtendDestino] = useState<"sede" | "direto">("direto");
  const [atendFabrica, setAtendFabrica] = useState("Identifica Brasil S.A. — Porto Alegre/RS");
  // Recusa do pedido na casa da DEMANDA (decisão do operador): atender OU recusar aqui,
  // sem depender de outra tela — motivo obrigatório, padrão atual dos estados
  const [recusing, setRecusing] = useState<PedidoSda | null>(null);
  const [reason, setReason] = useState("");
  // Demo do fluxo assíncrono PNIB (ADR-019): nenhum estoque de faixa PNIB disponível agora —
  // "usar faixa existente" bloqueia; "solicitar faixa nova" segue como PENDENTE_PNIB.
  const pnibFaixasDisponiveis = 0;
  function situacaoBadge(p: PedidoSda) {
    if (p.situacao === "SOLICITADO") {
      // RN-023: pedido registrado pela SEAPI dispensa aprovação — só aguarda envio
      return p.origem === "SEAPI" ? (
        <Badge tone="blue">Aguardando envio</Badge>
      ) : (
        <Badge tone="yellow">Solicitado</Badge>
      );
    }
    if (p.situacao === "ENVIADO") return <Badge tone="blue">Enviado</Badge>;
    if (p.situacao === "CONCLUIDO") return <Badge tone="green">Concluído</Badge>;
    return <Badge tone="red">Recusado</Badge>;
  }
  function abrirAtendimento(p: PedidoSda) {
    setAtending(p);
    // a origem escolhida no registro pré-configura o atendimento (RN-017/CR-011)
    setAtendMode(p.origemBrincos === "FABRICA" ? "fabricar" : "estoque");
    setAtendDestino(p.origemBrincos === "FABRICA" && p.destinoFabricacao === "SEDE" ? "sede" : "direto");
    setAtendOrigem("Interna");
    setAtendPnib("existente");
    // Default: a fábrica-âncora do seed, com fallback para a primeira do cadastro vivo
    const padrao =
      fabricas.find((f) => f.razaoSocial === "Identifica Brasil S.A.") ?? fabricas[0];
    setAtendFabrica(
      padrao ? `${padrao.razaoSocial}${padrao.cidade ? ` — ${padrao.cidade}` : ""}` : "",
    );
  }
  function confirmarAtendimento() {
    if (!atending) return;
    setPedidos((current) =>
      current.map((item) =>
        item.id === atending.id
          ? { ...item, situacao: "ENVIADO", mov: `#LAN-2025-18${50 + item.id}` }
          : item,
      ),
    );
    if (atendMode === "estoque") {
      notify(
        `Pedido aprovado — transferência ESTOQUE SDA → ${atending.ator} registrada e vinculada. O destino confirma pela leitura do código de barras.`,
      );
    } else {
      // RN-017: rota B repassa o pedido à fila da fábrica escolhida com origem SEAPI (§6)
      const novoIdFabrica = Math.max(0, ...pedidosFabrica.map((p) => p.id)) + 1;
      setPedidosFabrica((current) => [
        {
          id: novoIdFabrica,
          store: atending.ator,
          city: `${atending.municipio}/RS`,
          origem: "SEAPI",
          tipo: atendBrincoTipo,
          qty: atending.qtd,
          date: new Date().toLocaleDateString("pt-BR"),
          situacao: "PENDENTE",
          destinoSede: atendDestino === "sede",
        },
        ...current,
      ]);
      const origem =
        atendOrigem === "Interna"
          ? "faixa INTERNA gerada automaticamente pelo pool"
          : atendPnib === "existente"
            ? "faixa PNIB já disponível vinculada ao pedido"
            : "solicitação de faixa nova registrada ao PNIB (aguardando integração)";
      const destino =
        atendDestino === "sede"
          ? "os brincos fabricados entram no estoque central e o pedido segue o ciclo padrão"
          : `a fábrica envia os brincos direto a ${atending.ator}`;
      notify(
        `Pedido aprovado — fabricação nova via ${atendFabrica.split(" —")[0]} (${labelTipoBrinco(atendBrincoTipo)}, ${origem}). O pedido entrou na fila da fábrica com origem SEAPI — ${destino}.`,
      );
    }
    setAtending(null);
  }
  function confirmarRecusa() {
    if (!recusing || !reason.trim()) return;
    setPedidos((current) =>
      current.map((item) =>
        item.id === recusing.id
          ? { ...item, situacao: "RECUSADO", motivo: reason.trim() }
          : item,
      ),
    );
    notify("Pedido recusado com motivo registrado na trilha de auditoria.");
    setRecusing(null);
    setReason("");
  }
  return (
    <div className="page-container">
      <section className="header">
        <h3>Pedidos</h3>
        {abaPedidos === "brincos" && (
          <div className="header-actions">
            <Link to="novo" className="btn primary">
              <Icon name="plus" /> Novo pedido
            </Link>
          </div>
        )}
      </section>
      <div className="dash-tabs" style={{ marginBottom: 14 }}>
        <button
          className={`dash-tab ${abaPedidos === "brincos" ? "active" : ""}`}
          onClick={() => setAbaPedidos("brincos")}
        >
          Brincos
        </button>
        <button
          className={`dash-tab ${abaPedidos === "numeracao" ? "active" : ""}`}
          onClick={() => setAbaPedidos("numeracao")}
        >
          Numeração
        </button>
        <button
          className={`dash-tab ${abaPedidos === "recebimentos" ? "active" : ""}`}
          onClick={() => setAbaPedidos("recebimentos")}
        >
          Recebimentos
        </button>
      </div>
      {abaPedidos === "brincos" && (
      <>
      <form className="filters-card" onSubmit={(e) => e.preventDefault()}>
          <div className="filters-header">
            <button type="button" className="filters-toggle" onClick={() => setFiltersExpanded((v) => !v)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d={filtersExpanded ? "M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" : "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"}/>
              </svg>
              <span className="filters-title">Filtros</span>
              {activeFilterCount > 0 && <span className="filter-count-badge">{activeFilterCount}</span>}
            </button>
            <div className="filters-header-actions">
              <button type="button" className="btn-search">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                Pesquisar
              </button>
              <button type="button" className="btn-clear" onClick={clearFilters}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
                Limpar
              </button>
            </div>
          </div>
          {filtersExpanded && (
            <div className="filters-body">
              <div className="filter-row filter-row--full">
                <div className="search-field filter-field">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                  </svg>
                  <input
                    placeholder="Buscar por ator, município ou tipo..."
                    value={buscaPedido}
                    onChange={(e) => setBuscaPedido(e.target.value)}
                  />
                </div>
              </div>
              <div className="filter-row">
                <select className="filter-field" value={situacaoFiltro} onChange={(e) => setSituacaoFiltro(e.target.value)}>
                  <option>Todas as situações</option>
                  <option>Solicitado</option>
                  <option>Enviado</option>
                  <option>Concluído</option>
                  <option>Recusado</option>
                </select>
                <select className="filter-field" value={municipioFiltro} onChange={(e) => setMunicipioFiltro(e.target.value)}>
                  <option>Todos os municípios</option>
                  {municipiosDistintos.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </form>

      <div className="table-container">
        <table className="data-table">
          <thead>
              <tr>
                <th>Ator que está pedindo</th>
                <th>Município</th>
                <th>Quantidade</th>
                <th>Situação</th>
                <th>Data</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <span className="aging-note" style={{ display: "block", padding: "12px 16px" }}>
                      Nenhum registro para o recorte selecionado — ajuste os filtros ou limpe a busca.
                    </span>
                  </td>
                </tr>
              )}
              {rows.map((p) => {
                const anom = anomaliasVolume.find((a) => a.ator === p.ator && a.qty === p.qtd);
                return (
                <tr key={p.id}>
                  <td className="ator-cell">
                    <strong>{p.ator}</strong>
                    <small>{p.tipo}</small>
                    {p.atendente && (
                      <small className="atendente-linha">Solicitado pelo atendente: {p.atendente}</small>
                    )}
                    {anom && (
                      <Badge tone="purple">
                        Volume anômalo ×{anom.vezes.toLocaleString("pt-BR")} a média
                      </Badge>
                    )}
                  </td>
                  <td>{p.municipio}</td>
                  <td>
                    <strong>{p.qtd}</strong>
                  </td>
                  <td>{situacaoBadge(p)}</td>
                  <td>{p.data}</td>
                  <td>
                    <div className="action-cell">
                      {p.situacao === "SOLICITADO" && (
                        <>
                          <button className="text-btn" onClick={() => abrirAtendimento(p)}>
                            {p.origem === "SEAPI" ? "Enviar pedido" : "Atender pedido"}
                          </button>
                          <button
                            className="text-btn danger-link"
                            onClick={() => setRecusing(p)}
                          >
                            Recusar
                          </button>
                        </>
                      )}
                      <Link className="icon-btn" to={`${p.id}`} title="Ver detalhes">
                        <Icon name="eye" size={16} />
                      </Link>
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
      </div>
      <div className="panel-foot">
        <span>Exibindo {rows.length} de {pedidos.length} pedidos.</span>
      </div>

      {recusing && (
        <ModalShell
          title={`Recusar pedido de ${recusing.ator}`}
          subtitle="O motivo é obrigatório e fica registrado na trilha de auditoria."
          onClose={() => setRecusing(null)}
        >
          <div className="modal-body">
            <label className="scan-input">
              <span>MOTIVO DA RECUSA</span>
              <div className="textarea-box">
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ex.: estoque central sem posição para o tipo solicitado"
                />
              </div>
            </label>
          </div>
          <div className="modal-actions">
            <button className="btn secondary" onClick={() => setRecusing(null)}>
              Cancelar
            </button>
            <button className="btn primary" disabled={!reason.trim()} onClick={confirmarRecusa}>
              Confirmar recusa
            </button>
          </div>
        </ModalShell>
      )}

      {atending && (
        <ModalShell
          title={`Atender pedido de ${atending.ator}`}
          subtitle={`${atending.qtd} brincos — escolha a rota de atendimento.`}
          onClose={() => setAtending(null)}
        >
          <div className="modal-body atend-modal">
            <div className="segmented atend-mode-toggle">
              <button
                className={atendMode === "estoque" ? "selected" : ""}
                onClick={() => setAtendMode("estoque")}
              >
                Atender do estoque central
              </button>
              <button
                className={atendMode === "fabricar" ? "selected" : ""}
                onClick={() => setAtendMode("fabricar")}
              >
                Fabricar novo via fábrica
              </button>
            </div>
            {atendMode === "estoque" ? (
              <p className="modal-copy">
                A transferência <strong>ESTOQUE SDA → {atending.ator}</strong> será registrada
                e vinculada ao pedido — o destino confirma pela leitura do código de barras.
              </p>
            ) : (
              <>
                <label className="scan-input">
                  <span>ORIGEM DA FAIXA DEDICADA</span>
                  <div>
                    <select
                      value={atendOrigem}
                      onChange={(e) => {
                        const value = e.target.value as "Interna" | "PNIB";
                        setAtendOrigem(value);
                        if (value === "PNIB") setAtendBrincoTipo("INTERNACIONAL");
                      }}
                    >
                      <option value="Interna">
                        Interna — pool sequencial gera automaticamente
                      </option>
                      <option value="PNIB">PNIB — faixa existente ou solicitar nova</option>
                    </select>
                  </div>
                </label>
                {atendOrigem === "PNIB" && (
                  <>
                    <div className="segmented atend-mode-toggle">
                      <button
                        className={atendPnib === "existente" ? "selected" : ""}
                        onClick={() => setAtendPnib("existente")}
                      >
                        Usar faixa PNIB já disponível
                      </button>
                      <button
                        className={atendPnib === "nova" ? "selected" : ""}
                        onClick={() => setAtendPnib("nova")}
                      >
                        Solicitar faixa nova ao PNIB
                      </button>
                    </div>
                    {atendPnib === "existente" && pnibFaixasDisponiveis === 0 && (
                      <div className="atend-warn">
                        <Icon name="alert" size={14} />
                        <span>
                          Nenhuma faixa PNIB disponível no momento —{" "}
                          <strong>solicite uma faixa nova</strong>: o atendimento fica registrado
                          e aguarda o retorno da integração antes de seguir para a fábrica.
                        </span>
                      </div>
                    )}
                    <p className="modal-copy">
                      O PNIB fornece somente o padrão Internacional (076) — o tipo fica
                      fixo.
                      {atendPnib === "nova" &&
                        " O pedido aguarda a resposta da integração antes de prosseguir para a fábrica."}
                    </p>
                  </>
                )}
                <label className="scan-input">
                  <span>TIPO DO BRINCO</span>
                  <div>
                    <select
                      value={atendBrincoTipo}
                      disabled={atendOrigem === "PNIB"}
                      onChange={(e) => setAtendBrincoTipo(e.target.value)}
                    >
                      {TIPOS_BRINCO
                        .filter((e) => atendOrigem !== "PNIB" || e.codigo === "INTERNACIONAL")
                        .map((e) => (
                          <option key={e.codigo} value={e.codigo}>
                            {e.descricao}
                          </option>
                        ))}
                    </select>
                  </div>
                </label>
                <label className="scan-input">
                  <span>FÁBRICA</span>
                  <div>
                    <select
                      value={atendFabrica}
                      onChange={(e) => setAtendFabrica(e.target.value)}
                    >
                      {/* Fábricas do cadastro vivo (Cadastro de Fábricas) — novas fábricas
                          entram aqui e a fila delas é alimentada pelo atendimento */}
                      {fabricas.map((f) => (
                        <option key={f.razaoSocial}>
                          {`${f.razaoSocial}${f.cidade ? ` — ${f.cidade}` : ""}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </label>
                <div>
                  <span className="field-label">DESTINO DA FABRICAÇÃO</span>
                  <div className="segmented atend-mode-toggle">
                    <button
                      className={atendDestino === "sede" ? "selected" : ""}
                      onClick={() => setAtendDestino("sede")}
                    >
                      Sede SEAPI (estoque central)
                    </button>
                    <button
                      className={atendDestino === "direto" ? "selected" : ""}
                      onClick={() => setAtendDestino("direto")}
                    >
                      Direto ao solicitante
                    </button>
                  </div>
                </div>
                <p className="modal-copy">
                  A faixa dedicada ao pedido nasce{" "}
                  {atendOrigem === "Interna"
                    ? "automaticamente do pool interno, do tipo escolhido"
                    : "da faixa PNIB vinculada ao pedido (076)"}
                  .{" "}
                  {atendDestino === "sede"
                    ? "Os brincos fabricados entram no estoque central e o pedido segue o ciclo padrão."
                    : `A fábrica envia os brincos direto a ${atending.ator} — o estoque central não entra no caminho.`}
                </p>
              </>
            )}
          </div>
          <div className="modal-actions">
            <button className="btn secondary" onClick={() => setAtending(null)}>
              Cancelar
            </button>
            <button
              className="btn primary"
              disabled={atendOrigem === "PNIB" && atendPnib === "existente"}
              title={
                atendOrigem === "PNIB" && atendPnib === "existente"
                  ? "Sem faixa PNIB disponível — solicite uma faixa nova"
                  : undefined
              }
              onClick={confirmarAtendimento}
            >
              {atendMode === "estoque" ? "Aprovar e enviar" : "Aprovar e encaminhar à fábrica"}
            </button>
          </div>
        </ModalShell>
      )}
      </>
      )}
      {abaPedidos === "numeracao" && <NumeracaoFabricaPage />}
      {abaPedidos === "recebimentos" && (
        <SecaoRecebimentosLeitura
          role={context.role}
          // CR-041/D-4 — fonte NOVA: o lançamento em trânsito da FÁBRICA destinado à SEAPI
          // (antes: fatia própria de envios a caminho). A SEAPI recusa em trânsito (D-6a).
          envios={enviosFabricaDoTitular(context.enviosTransito, context.role)}
          boxes={context.conferenciaRecebimento}
          recusar={(envioId, motivo) =>
            context.recusarEnviosFabrica([envioId], motivo, "SEAPI")
          }
        />
      )}
    </div>
  );
}
// Criação de solicitação de numeração à SEAPI — MESMO caminho/estado compartilhado pela
// página "Solicitar faixa de numeração" (Nova solicitação) e pelo atalho inline da
// insuficiência no modal de envio da fábrica (CR-018): nasce AGUARDANDO — a concessão é
// ato da SEAPI; id derivado do máximo atual + vínculo informado pelo chamador.
function novaNumSolicitacao(
  current: NumSolicitacao[],
  dados: { qty: number; tipo: "INTERNACIONAL" | "SISBOV"; vinculada: string; solicitante?: string },
): NumSolicitacao {
  return {
    id: Math.max(0, ...current.map((s) => s.id)) + 1,
    qty: dados.qty,
    tipo: dados.tipo,
    status: "AGUARDANDO",
    data: "19/06/2025",
    vinculada: dados.vinculada,
    solicitante: dados.solicitante,
  };
}

function NumeracoesSolicitadasPage({
  notify,
  numSolicitacoes,
  setNumSolicitacoes,
  segmentosProduzidos,
}: {
  notify: (m: string) => void;
  numSolicitacoes: NumSolicitacao[];
  setNumSolicitacoes: React.Dispatch<React.SetStateAction<NumSolicitacao[]>>;
  segmentosProduzidos: SegmentoProduzido[];
}) {
  function cancelarSolicitacao(id: number) {
    const solicitacao = numSolicitacoes.find((s) => s.id === id);
    if (!solicitacao || solicitacao.status !== "AGUARDANDO") return;
    setNumSolicitacoes((current) =>
      current.map((s) => (s.id === id ? { ...s, status: "CANCELADA" } : s)),
    );
    notify("Solicitação de numeração cancelada.");
  }
  const [novaAberta, setNovaAberta] = useState(false);
  const [novaTipo, setNovaTipo] = useState<"INTERNACIONAL" | "SISBOV">("INTERNACIONAL");
  const [novaQtd, setNovaQtd] = useState("");
  function criarSolicitacao() {
    const qtd = Number(novaQtd);
    if (!Number.isFinite(qtd) || qtd <= 0) {
      notify("Informe a quantidade de brincos (maior que zero).");
      return;
    }
    if (!Number.isInteger(qtd)) {
      notify("A quantidade deve ser um número inteiro.");
      return;
    }
    setNumSolicitacoes((current) => [
      novaNumSolicitacao(current, {
        qty: qtd,
        tipo: novaTipo,
        // Solicitante do fluxo — sempre a fábrica (coluna "Solicitante" da SEAPI)
        solicitante: titularPorRole.fabrica,
        // Sem vínculo: toda solicitação nasce como produção para estoque próprio — o
        // vínculo opcional com pedido foi removido (o atendimento ao pedido acontece
        // pelo estoque, no envio). "—" preserva a coluna histórica para o seed.
        vinculada: "—",
      }),
      ...current,
    ]);
    notify(
      `Solicitação enviada à SEAPI — a faixa para produzir ${qtd.toLocaleString("pt-BR")} brincos será concedida pela integração.`,
    );
    setNovaAberta(false);
  }
  return (
    <div className="page-container">
      <section className="header">
        <h3>Solicitar faixa de numeração</h3>
        <div className="header-actions">
          <button
            className="btn primary"
            onClick={() => {
              setNovaTipo("INTERNACIONAL");
              setNovaQtd("");
              setNovaAberta(true);
            }}
          >
            <Icon name="plus" size={15} /> Nova solicitação
          </button>
        </div>
      </section>
      <div className="dash-note">
        <span>
          Quando o estoque interno não cobre um pedido, solicite numeração: a SEAPI gera ou usa
          uma faixa para a quantidade e a devolve para produção. A <strong>concessão é ato da
          SEAPI</strong> (via integração) — a fábrica acompanha e pode cancelar a própria
          solicitação enquanto aguarda.
        </span>
      </div>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Solicitações de numeração</h2>
            <p>
              Estoque interno atual:{" "}
              {prontoTotalSegmentos(segmentosProduzidos).toLocaleString("pt-BR")} brincos prontos para
              envio
            </p>
          </div>
          <Badge tone={numSolicitacoes.some((s) => s.status === "AGUARDANDO") ? "yellow" : "green"}>
            {numSolicitacoes.filter((s) => s.status === "AGUARDANDO").length} aguardando
          </Badge>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Faixa de numeração</th>
                <th>Brincos</th>
                <th>Tipo</th>
                <th>Data</th>
                <th>Vinculada a</th>
                <th>Situação</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {numSolicitacoes.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <span className="aging-note" style={{ display: "block", padding: "12px 16px" }}>
                      Nenhuma numeração solicitada — as solicitações nascem no atendimento dos
                      pedidos quando o estoque interno não cobre a quantidade, ou na produção
                      manual da fábrica.
                    </span>
                  </td>
                </tr>
              ) : (
                numSolicitacoes.map((s) => {
                  return (
                    <tr key={s.id}>
                      <td className="range-cell">
                        {s.inicio ? (
                          <>
                            <strong>
                              <TagNumeroBrinco tipo={s.tipo} valor={s.inicio} />
                            </strong>
                            <span>
                              até <TagNumeroBrinco tipo={s.tipo} valor={s.fim ?? ""} />
                            </span>
                          </>
                        ) : (
                          <span>— aguardando concessão da SEAPI</span>
                        )}
                      </td>
                      <td>
                        <strong>{s.qty.toLocaleString("pt-BR")}</strong>
                      </td>
                      <td>
                        <Badge tone={s.tipo === "SISBOV" ? "green" : "purple"}>
                          {s.tipo === "SISBOV" ? "Nacional · SISBOV (105)" : "Internacional (076)"}
                        </Badge>
                      </td>
                      <td>{s.data}</td>
                      <td>
                        {/* O número composto do vínculo ("Pedido #47 — ...") sai da célula —
                            o ator identifica o vínculo; o valor completo segue no registro e
                            fica acessível no title (detalhe). Novos registros nascem sem
                            vínculo (só o solicitante). */}
                        <span title={s.vinculada}>
                          {s.vinculada.replace(/^Pedido #\d+ — /, "")}
                        </span>
                      </td>
                      <td>
                        {s.status === "AGUARDANDO" ? (
                          <Badge tone="yellow">Aguardando SEAPI</Badge>
                        ) : s.status === "CANCELADA" ? (
                          <Badge tone="neutral">Cancelada</Badge>
                        ) : (
                          <Badge tone="green">Concedida — disponível para produção</Badge>
                        )}
                      </td>
                      <td>
                        <div className="action-cell">
                          {s.status === "AGUARDANDO" && (
                            <button
                              className="text-btn danger-link"
                              onClick={() => cancelarSolicitacao(s.id)}
                            >
                              Cancelar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
      {novaAberta && (
        <ModalShell
          title="Nova solicitação de numeração"
          subtitle="A SEAPI gera ou usa uma faixa para a quantidade e a devolve para produção."
          onClose={() => setNovaAberta(false)}
        >
          <div className="modal-body atend-modal">
            <label className="scan-input">
              <span>TIPO DO BRINCO</span>
              <div>
                <select
                  value={novaTipo}
                  onChange={(e) => setNovaTipo(e.target.value as "INTERNACIONAL" | "SISBOV")}
                >
                  <option value="INTERNACIONAL">Internacional (076)</option>
                  <option value="SISBOV">Nacional · SISBOV (105)</option>
                </select>
              </div>
            </label>
            <label className="scan-input">
              <span>QUANTIDADE DE BRINCOS</span>
              <div>
                <input
                  type="number"
                  min={1}
                  step="1"
                  value={novaQtd}
                  placeholder="Ex.: 200"
                  onChange={(e) => setNovaQtd(e.target.value)}
                />
              </div>
            </label>
            <p className="modal-copy">
              Use para repor o estoque interno ou atender um pedido maior. A faixa concedida
              chega como numeração disponível para produção — os brincos fabricados com ela
              entram no estoque ao concluir a produção.
            </p>
          </div>
          <div className="modal-actions">
            <button className="btn secondary" onClick={() => setNovaAberta(false)}>
              Cancelar
            </button>
            <button
              className="btn primary"
              disabled={qtdInvalida(novaQtd) !== null}
              onClick={criarSolicitacao}
            >
              Enviar solicitação
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}

function PedidoSdaFormPage({
  notify,
  role,
  pedidos,
  setPedidos,
  guardaVolume,
  mediaPedidosAtor,
  registraAnomaliaVolume,
}: {
  notify: (m: string) => void;
  role: Role;
  pedidos: PedidoSda[];
  setPedidos: React.Dispatch<React.SetStateAction<PedidoSda[]>>;
  guardaVolume: { modo: "BLOQUEAR" | "AVISAR" | "DESABILITAR"; multiplicador: number };
  mediaPedidosAtor: Record<string, number>;
  registraAnomaliaVolume: (entry: {
    quando: string;
    ator: string;
    qty: number;
    media: number;
    vezes: number;
    modo: "BLOQUEAR" | "AVISAR";
  }) => void;
}) {
  const navigate = useNavigate();
  const [novoTipo, setNovoTipo] = useState<string>("INTERNACIONAL");
  const [novaQtd, setNovaQtd] = useState("");
  const [tipoAtor, setTipoAtor] = useState("LOJA_AGROPECUARIA");
  const [buscaAtor, setBuscaAtor] = useState("");
  const [atorSel, setAtorSel] = useState<BaseAtor | null>(null);
  const [origemBrincos, setOrigemBrincos] = useState<"ESTOQUE_CENTRAL" | "FABRICA">("ESTOQUE_CENTRAL");
  const [destinoFabricacao, setDestinoFabricacao] = useState<"DIRETO" | "SEDE">("DIRETO");
  // Base de atores da SEAPI — o TIPO selecionado liga a busca ao perfil do solicitante.
  // Catálogo único promovido para dominio.ts (ATOR_CATALOGO, 08/12): a busca do solicitante
  // aqui e o passo 2 da Transferência em Enviar brincos consomem a MESMA base — nada de
  // lista paralela.
  const baseAtores = ATOR_CATALOGO;
  type BaseAtor = AtorCatalogo;
  // Catálogo único (dominio.ts — TIPOS_ATOR): o select "TIPO DE ATOR SOLICITANTE" deriva
  // do catálogo pela consulta de contexto — nada de lista paralela hardcoded.
  const tiposAtor = tiposDeAtorPara(role).solicitantes.map((s) => s.code);
  const atoresDoTipo = baseAtores.filter((a) => a.tipos.includes(tipoAtor));
  const resultadosAtor = buscaAtor.trim()
    ? atoresDoTipo.filter((a) => `${a.nome} ${a.doc}`.toLowerCase().includes(buscaAtor.trim().toLowerCase()))
    : [];
  function criarPedido() {
    const qtd = Number(novaQtd);
    if (!atorSel) {
      notify("Selecione o ator solicitante na busca.");
      return;
    }
    if (!Number.isFinite(qtd) || qtd <= 0) {
      notify("Informe a quantidade de brincos (maior que zero).");
      return;
    }
    if (!Number.isInteger(qtd)) {
      notify("A quantidade deve ser um número inteiro.");
      return;
    }
    // RN-031 — guarda de volume na declaração: média móvel de 90 dias do ator × multiplicador
    // configurado. Bloquear recusa na hora; Avisar deixa entrar com registro de anomalia;
    // Desabilitar não avalia. Ator sem baseline no período → sem avaliação (honesto).
    const media = mediaPedidosAtor[atorSel.nome];
    if (guardaVolume.modo !== "DESABILITAR" && media != null && qtd > media * guardaVolume.multiplicador) {
      if (guardaVolume.modo === "BLOQUEAR") {
        notify(
          `Guarda de volume — declaração recusada: ${qtd.toLocaleString("pt-BR")} brincos excede o limite do ator (média de ${media.toLocaleString("pt-BR")} × ${guardaVolume.multiplicador}). Reduza a quantidade.`,
        );
        return;
      }
      registraAnomaliaVolume({
        quando: new Date().toLocaleDateString("pt-BR"),
        ator: atorSel.nome,
        qty: qtd,
        media,
        vezes: Math.round((qtd / media) * 10) / 10,
        modo: "AVISAR",
      });
    }
    const novoId = Math.max(0, ...pedidos.map((p) => p.id)) + 1;
    setPedidos((current) => [
      {
        id: novoId,
        ator: atorSel.nome,
        municipio: atorSel.municipio,
        atendente: null,
        tipo: `${labelPerfil(tipoAtor)} · Ligado no novo`,
        qtd,
        tipoBrinco: novoTipo,
        situacao: "SOLICITADO",
        data: "19/06/2025",
        mov: null,
        fila: "pedido",
        aprovador: "SEAPI",
        origem: "SEAPI",
        origemBrincos,
        destinoFabricacao: origemBrincos === "FABRICA" ? destinoFabricacao : undefined,
        motivo: null,
      },
      ...current,
    ]);
    notify(
      "Pedido registrado pela SEAPI — dispensado de aprovação (o aprovador é quem registra); segue direto para o atendimento.",
    );
    navigate(`/${role}/pedidos-sda`);
  }
  return (
    <div style={{ maxWidth: 720, margin: "0 auto" }}>
      <section className="panel request-form">
        <div className="panel-head">
          <div>
            <h2>Novo pedido de brincos</h2>
            <p>
              O pedido especifica o ator solicitante, o tipo do brinco e a quantidade — a faixa
              que atenderá o pedido é definida pela SEAPI no atendimento.
            </p>
          </div>
        </div>
        <div className="modal-body form-grid">
          <label className="wide scan-input compact">
            <span>TIPO DE ATOR SOLICITANTE</span>
            <select
              value={tipoAtor}
              onChange={(e) => {
                setTipoAtor(e.target.value);
                setAtorSel(null);
                setBuscaAtor("");
              }}
            >
              {tiposAtor.map((t) => (
                <option key={t} value={t}>
                  {labelPerfil(t)}
                </option>
              ))}
            </select>
          </label>
          <label className="wide scan-input compact">
            <span>ATOR QUE ESTÁ PEDINDO — BUSCAR POR NOME OU DOC *</span>
            <div className="autocomplete-box">
              <input
                value={atorSel?.nome ?? buscaAtor}
                placeholder="Digite para buscar o ator..."
                onChange={(e) => {
                  setBuscaAtor(e.target.value);
                  setAtorSel(null);
                }}
              />
              {buscaAtor.trim() && !atorSel && (
                <div className="autocomplete-menu">
                  {resultadosAtor.length === 0 ? (
                    <div className="autocomplete-empty">
                      Nenhum ator deste tipo na base de cadastro para "{buscaAtor}".
                    </div>
                  ) : (
                    resultadosAtor.map((a) => (
                      <button
                        key={a.doc}
                        type="button"
                        className="atendente-item"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setAtorSel(a);
                          setBuscaAtor("");
                        }}
                      >
                        <span className="initials">{a.natureza}</span>
                        <span className="atendente-info">
                          <strong>{a.nome}</strong>
                          <small>
                            {a.doc} · {a.municipio} ·{" "}
                            {a.tipos.map((t) => labelPerfil(t)).join(", ")}
                          </small>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </label>
          {atorSel && (
            <div className="allocation-note wide">
              <Icon name="users" />
              <div>
                <span>ATOR SELECIONADO</span>
                <strong>{atorSel.nome}</strong>
                <small>
                  {atorSel.doc} · {atorSel.municipio}
                </small>
              </div>
              <Badge tone="green">Na base de cadastro</Badge>
            </div>
          )}
          <label className="wide scan-input compact">
            <span>TIPO DO BRINCO</span>
            <div>
              <select
                value={novoTipo}
                onChange={(e) => setNovoTipo(e.target.value)}
              >
                {TIPOS_BRINCO
                  .map((e) => (
                    <option key={e.codigo} value={e.codigo}>
                      {e.descricao}
                    </option>
                  ))}
              </select>
            </div>
          </label>
          <label className="wide scan-input compact">
            <span>QUANTIDADE DE BRINCOS</span>
            <div>
              <input
                type="number"
                min={1}
                step="1"
                value={novaQtd}
                placeholder="Ex.: 480"
                onChange={(e) => setNovaQtd(e.target.value)}
              />
            </div>
          </label>
          <div className="wide" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <span className="filter-label" style={{ display: "block", marginBottom: 8 }}>
                ORIGEM DOS BRINCOS — DEFINIDA NO REGISTRO
              </span>
              <div className="chip-set">
                <button
                  type="button"
                  className={`chip ${origemBrincos === "ESTOQUE_CENTRAL" ? "active" : ""}`}
                  onClick={() => setOrigemBrincos("ESTOQUE_CENTRAL")}
                >
                  Do estoque central (SEAPI)
                </button>
                <button
                  type="button"
                  className={`chip ${origemBrincos === "FABRICA" ? "active" : ""}`}
                  onClick={() => setOrigemBrincos("FABRICA")}
                >
                  Fabricação nova via fábrica
                </button>
              </div>
              {origemBrincos === "ESTOQUE_CENTRAL" && (
                <small className="aging-note" style={{ display: "block", marginTop: 6 }}>
                  Estoque central disponível: 1.200 brincos (demo) — sem saldo no atendimento, a
                  SEAPI pode atender por fabricação nova.
                </small>
              )}
            </div>
            {origemBrincos === "FABRICA" && (
              <div>
                <span className="filter-label" style={{ display: "block", marginBottom: 8 }}>
                  DESTINO DA FABRICAÇÃO
                </span>
                <div className="chip-set">
                  <button
                    type="button"
                    className={`chip ${destinoFabricacao === "DIRETO" ? "active" : ""}`}
                    onClick={() => setDestinoFabricacao("DIRETO")}
                  >
                    Direto ao solicitante
                  </button>
                  <button
                    type="button"
                    className={`chip ${destinoFabricacao === "SEDE" ? "active" : ""}`}
                    onClick={() => setDestinoFabricacao("SEDE")}
                  >
                    Via SEAPI (sede) — recebe e distribui
                  </button>
                </div>
                <small className="aging-note" style={{ display: "block", marginTop: 6 }}>
                  A fábrica escolhida no atendimento produz e envia conforme o destino (RN-017).
                </small>
              </div>
            )}
          </div>
        </div>
        <div style={{ padding: "0 24px 24px" }}>
          <p className="modal-copy">
            Pedido registrado pela SEAPI em nome do ator — <strong>dispensado de aprovação</strong>{" "}
            (o aprovador é quem registra — RN-023) e segue direto para o{" "}
            <strong>atendimento</strong>, com a origem dos brincos já definida no registro.
          </p>
        </div>
        <div className="request-submit">
          <p>
            <Icon name="alert" /> Sem etapa de aprovação — o pedido entra na fila aguardando envio.
          </p>
          <div style={{ display: "flex", gap: 12 }}>
            <Link className="btn secondary" to={`/${role}/pedidos-sda`}>
              Cancelar
            </Link>
            <button
              className="btn primary"
              disabled={!atorSel || qtdInvalida(novaQtd) !== null}
              onClick={criarPedido}
            >
              Registrar pedido
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export function AprovacaoDetalhePage() {
  const { pedidoId } = useParams();
  const context = useOutletContext<PrototypeContext>();
  const pedido = context.pedidosSda.find((p) => String(p.id) === pedidoId);

  if (!pedido) {
    return (
      <section className="panel movement-not-found">
        <div className="empty">
          <div>
            <Icon name="alert" size={27} />
          </div>
          <strong>Registro não encontrado</strong>
          <span>O pedido ou pendência informado não existe ou não está disponível para este perfil.</span>
          <Link className="btn secondary" to={`/${context.role}/pedidos-sda`}>
            Voltar às aprovações
          </Link>
        </div>
      </section>
    );
  }

  const ciclo =
    pedido.situacao === "SOLICITADO"
      ? pedido.fila === "movimentacao"
        ? "Solicitado — aguardando decisão da SEAPI"
        : "Solicitado — aguardando aprovação e atendimento da SEAPI"
      : pedido.situacao === "ENVIADO"
        ? "Enviado — aguardando confirmação por leitura no destino"
        : pedido.situacao === "CONCLUIDO"
          ? "Concluído — destino confirmou pela leitura"
          : "Recusado";
  const badge =
    pedido.situacao === "SOLICITADO" ? (
      <Badge tone="yellow">Solicitado</Badge>
    ) : pedido.situacao === "ENVIADO" ? (
      <Badge tone="blue">Enviado</Badge>
    ) : pedido.situacao === "CONCLUIDO" ? (
      <Badge tone="green">Concluído</Badge>
    ) : (
      <Badge tone="red">Recusado</Badge>
    );

  return (
    <>
      <div className="tag-detail-actions tag-detail-hero">
        <Link
          className="tag-back-link"
          to={`/${context.role}/pedidos-sda`}
          aria-label="Voltar às aprovações"
        >
          ←
        </Link>
        <div className="tag-detail-hero-copy">
          <div>
            <h1>{pedido.ator}</h1>
            {badge}
          </div>
          <p>
            {pedido.fila === "movimentacao"
              ? "Lançamento aguardando aprovação"
              : "Pedido ao estoque central"}{" "}
            &middot; {pedido.qtd.toLocaleString("pt-BR")} brincos &middot; {pedido.municipio}
          </p>
        </div>
      </div>

      <div className="tag-detail-grid">
        <section className="panel tag-info-panel custody-panel">
          <div className="panel-head">
            <div>
              <h2>
                {pedido.fila === "movimentacao" ? "Dados do lançamento" : "Dados do pedido"}
              </h2>
              <p>Quem pediu e o que foi composto</p>
            </div>
            <div className="stat-icon blue">
              <Icon name="request" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Solicitante</dt>
                <dd>{pedido.ator}</dd>
              </div>
              <div>
                <dt>Perfil / canal</dt>
                <dd>{pedido.tipo}</dd>
              </div>
              <div>
                <dt>Município</dt>
                <dd>{pedido.municipio}</dd>
              </div>
              {pedido.atendente && (
                <div>
                  <dt>Atendente solicitante</dt>
                  <dd>{pedido.atendente}</dd>
                </div>
              )}
              <div>
                <dt>Quantidade</dt>
                <dd>{pedido.qtd.toLocaleString("pt-BR")} brincos</dd>
              </div>
              <div>
                <dt>Tipo do brinco</dt>
                <dd>{labelTipoBrinco(pedido.tipoBrinco)}</dd>
              </div>
              <div>
                <dt>Data da solicitação</dt>
                <dd>{pedido.data}</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="panel tag-info-panel origin-panel">
          <div className="panel-head">
            <div>
              <h2>Situação e ciclo</h2>
              <p>Onde o registro está na fila</p>
            </div>
            <div className="stat-icon green">
              <Icon name="history" size={18} />
            </div>
          </div>
          <div className="tag-detail-list">
            <dl>
              <div>
                <dt>Situação atual</dt>
                <dd>{badge}</dd>
              </div>
              <div>
                <dt>Ciclo</dt>
                <dd>{ciclo}</dd>
              </div>
              {pedido.situacao === "SOLICITADO" && pedido.fila === "movimentacao" && (
                <>
                  <div>
                    <dt>Aprovador</dt>
                    <dd>
                      {pedido.aprovador === "SEAPI"
                        ? "A SEAPI — política de aprovação ligada na matriz de regras deste perfil"
                        : "O próprio destinatário — pendência exibida no acesso dele"}
                    </dd>
                  </div>
                  <div>
                    <dt>Reserva durante a pendência</dt>
                    <dd>Brincos reservados no estoque do remetente até a decisão.</dd>
                  </div>
                  <div>
                    <dt>Aceite tácito</dt>
                    <dd>
                      O uso de um brinco pelo destinatário durante a pendência consolida o aceite —
                      a reversão posterior só ocorre por estorno.
                    </dd>
                  </div>
                </>
              )}
              {pedido.situacao === "RECUSADO" && pedido.motivo && (
                <div>
                  <dt>Motivo da recusa (trilha de auditoria)</dt>
                  <dd>{pedido.motivo}</dd>
                </div>
              )}
              {pedido.mov && (
                <div>
                  <dt>Lançamento de envio vinculado</dt>
                  <dd>
                    Transferência ESTOQUE SDA → {pedido.ator} — consultável no histórico de
                    lançamentos
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </section>
      </div>
    </>
  );
}

// Rótulos e badges do ciclo do pedido da fábrica (RN-003 — CR-016/CR-017)
const situacaoFabricaLabel: Record<PedidoFabrica["situacao"], string> = {
  PENDENTE: "Pendente",
  EM_PRODUCAO: "Em produção",
  ENVIADO: "Enviado",
  CONCLUIDO: "Concluído",
  RECUSADO: "Recusado",
};
// CR-041/D-4: a situação ENVIADO exibe o LANÇAMENTO EM TRÂNSITO (reservado na custódia da
// fábrica); a recusa pós-envio (D-6a) leva o pedido a RECUSADO com a origem da recusa na
// trilha — destinatário na chegada × SEAPI em trânsito.
function situacaoFabricaBadge(o: PedidoFabrica) {
  if (o.situacao === "PENDENTE") return <Badge tone="yellow">Pendente</Badge>;
  if (o.situacao === "EM_PRODUCAO") return <Badge tone="blue">Em produção</Badge>;
  if (o.situacao === "ENVIADO")
    return (
      <span title="Lançamento em trânsito (CR-041/D-4): brincos reservados na custódia da fábrica até o recebimento abrir a custódia no destino">
        <Badge tone="blue">Em trânsito — reservado na fábrica</Badge>
      </span>
    );
  if (o.situacao === "CONCLUIDO") return <Badge tone="green">Concluído</Badge>;
  const quem =
    o.recusaOrigem === "SEAPI"
      ? "pela SEAPI em trânsito"
      : o.recusaOrigem === "DESTINATARIO"
        ? "pelo destinatário na chegada"
        : "na recusa pré-produção";
  return (
    <span title={`Recusado ${quem}${o.motivoRecusa ? ` — motivo: ${o.motivoRecusa}` : ""} (trilha)`}>
      <Badge tone="red">Recusado {o.recusaOrigem ? `(${o.recusaOrigem === "SEAPI" ? "SEAPI em trânsito" : "destinatário"})` : ""}</Badge>
    </span>
  );
}

// Tela "Meu estoque" da fábrica (ADR-030 — estoque do DOMÍNIO da fábrica, distinto do
// estoque de brincos individuais dos estocadores — StockPage intocada): (0) CUSTÓDIA DA
// FÁBRICA — NOVA (CR-041 fase A): os brincos produzidos nascem JÁ sob custódia da fábrica
// (D-3) com a situação Disponível × Reservado — em trânsito (D-4 — marca na piece); o
// recebimento do destinatário fecha a custódia marcada e abre no destino; recusa/devolução
// removem a marca (D-6a/D-7a); (1) brincos prontos — os SEGMENTOS produzidos por faixa
// concedida (produção por faixa, redesign 04/12/2026: cada produção cria um segmento ini–fim
// com os números concretos; total derivado da soma — não há escalar); (2) numeração
// concedida — faixas do estado único com concessão à fábrica (situacao "Distribuída" +
// destino = titular da fábrica — mesmo recorte escrito pela concessão na
// NumeracaoFabricaPage) com o SALDO RESTANTE por faixa (qty − Σ segmentos produzidos dela).
// Read-only: concessão é ato da SEAPI — nada é editado aqui; produção acontece pela tela
// Pedidos (FactoryPage).
function FabricaEstoquePage({
  role,
  faixas,
  segmentosProduzidos,
}: {
  role: Role;
  faixas: typeof numberingRanges;
  segmentosProduzidos: SegmentoProduzido[];
}) {
  // Aba ativa — estado de UI local (não persiste; F5 volta à primeira, padrão do protótipo)
  const [abaEstoque, setAbaEstoque] = useState<"custodia" | "prontos" | "numeracao">("custodia");
  const fabrica = titularPorRole.fabrica;
  // Custódia da fábrica (CR-041) — pieces do titular da fábrica logada (primeira palavra,
  // padrão contagemEstoqueAtor — não colide com os seeds "Identifica Brasil S.A." /
  // "Brinco Sul Indústria"): nasce VAZIA no seed e se povoa pela produção (D-3).
  const pecasCustodia = Object.entries(faixaPieces)
    .flatMap(([faixaStart, pieces]) =>
      pieces
        .filter((p) => p.titular.split(" ")[0] === FABRICA_CUSTODIA.split(" ")[0])
        .map((p) => ({ ...p, faixaStart })),
    )
    .sort((a, b) => (a.s1 < b.s1 ? -1 : a.s1 > b.s1 ? 1 : 0));
  const custodiaTotal = pecasCustodia.reduce((t, p) => t + p.qty, 0);
  const custodiaReservada = pecasCustodia
    .filter((p) => p.reservada)
    .reduce((t, p) => t + p.qty, 0);
  const custodiaDisponivel = custodiaTotal - custodiaReservada;
  // Faixas concedidas à fábrica — recorte canônico (helper compartilhado com a produção)
  const faixasDaFabrica = faixasConcedidasDaFabrica(faixas, fabrica);
  // Prontos agrupados pela faixa de origem (ordem da listagem de concedidas; segmentos
  // por ini dentro do grupo) — a tabela de prontos mostra faixa de origem + segmento
  const gruposProntos = faixasDaFabrica
    .map((faixa) => ({
      faixa,
      segs: segmentosProduzidos
        .filter((s) => s.faixaStart === faixa.start)
        .sort((a, b) => (a.ini < b.ini ? -1 : a.ini > b.ini ? 1 : 0)),
    }))
    .filter((g) => g.segs.length > 0);
  // Prontos totais = soma dos segmentos (derivação — fonte única; sem escalar de produção)
  const prontoTotal = prontoTotalSegmentos(segmentosProduzidos);
  // Saldo restante de produção — soma dos saldos por faixa concedida
  const saldoTotalProducao = faixasDaFabrica.reduce(
    (t, f) => t + saldoRestanteFaixa(f, segmentosProduzidos),
    0,
  );
  return (
    <div className="page-container">
      <section className="header">
        <h3>Meu estoque</h3>
        <div className="header-actions">
          <Link className="text-btn muted-action chart-btn" to={`/${role}/numeracao-solicitada`}>
            <Icon name="hash" size={16} />
            Solicitar faixa de numeração
          </Link>
        </div>
      </section>
      <div className="dash-note">
        <span>
          Estoque do domínio da fábrica: <strong>custódia do produzido</strong> (CR-041 — brincos
          fabricados ficam sob custódia da fábrica, Disponíveis ou Reservados em trânsito),{" "}
          <strong>brincos prontos</strong> para envio e <strong>numeração concedida</strong> para
          produzir — a custódia do destinatário abre no recebimento (fechar+abrir).
        </span>
      </div>
      {/* Resumo compacto do estoque — os números que estavam nas badges dos painéis sobem
          para cá (padrão stats-grid dos dashboards); as abas organizam as tabelas no
          padrão .dash-tabs (Gestão de numeração "Faixas × Solicitações ao PNIB") */}
      <div className="stats-grid numbering-stats">
        <article className="stat">
          <div
            className={`stat-icon ${custodiaReservada > 0 ? "yellow" : custodiaTotal > 0 ? "green" : "gray"}`}
          >
            <Icon name="factory" />
          </div>
          <div>
            <span>Em custódia da fábrica</span>
            <strong>{custodiaTotal.toLocaleString("pt-BR")}</strong>
            <small>
              {custodiaTotal === 0
                ? "custódia vazia — povoa com a produção (D-3)"
                : custodiaReservada > 0
                  ? `${custodiaDisponivel.toLocaleString("pt-BR")} disponíveis · ${custodiaReservada.toLocaleString("pt-BR")} reservados em trânsito`
                  : "todos disponíveis"}
            </small>
          </div>
        </article>
        <article className="stat">
          <div className={`stat-icon ${prontoTotal > 0 ? "green" : "gray"}`}>
            <Icon name="box" />
          </div>
          <div>
            <span>Prontos para envio</span>
            <strong>{prontoTotal.toLocaleString("pt-BR")}</strong>
            <small>brincos produzidos e numerados (Σ dos segmentos)</small>
          </div>
        </article>
        <article className="stat">
          <div className="stat-icon blue">
            <Icon name="hash" />
          </div>
          <div>
            <span>Saldo para produzir</span>
            <strong>{saldoTotalProducao.toLocaleString("pt-BR")}</strong>
            <small>Σ dos saldos das faixas concedidas</small>
          </div>
        </article>
      </div>
      <div className="dash-tabs" style={{ marginBottom: 14 }}>
        <button
          className={`dash-tab ${abaEstoque === "custodia" ? "active" : ""}`}
          onClick={() => setAbaEstoque("custodia")}
        >
          Custódia da fábrica
        </button>
        <button
          className={`dash-tab ${abaEstoque === "prontos" ? "active" : ""}`}
          onClick={() => setAbaEstoque("prontos")}
        >
          Brincos prontos
        </button>
        <button
          className={`dash-tab ${abaEstoque === "numeracao" ? "active" : ""}`}
          onClick={() => setAbaEstoque("numeracao")}
        >
          Numeração concedida
        </button>
      </div>
      {abaEstoque === "custodia" && (
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Custódia da fábrica</h2>
            <p>
              Brincos produzidos sob custódia da fábrica (CR-041/D-3) — a declaração de envio
              marca o trecho como <strong>Reservado — em trânsito</strong> (D-4, não-disponível —
              padrão RN-033) e não o deixa entrar em novo envio; recebimento, recusa ou devolução
              fecham/movem a custódia
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Segmento em custódia</th>
                <th>Brincos</th>
                <th>Situação</th>
                <th>Produção</th>
                <th>Faixa de origem</th>
              </tr>
            </thead>
            <tbody>
              {pecasCustodia.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <span className="aging-note" style={{ display: "block", padding: "12px 16px" }}>
                      A custódia da fábrica nasce vazia (CR-041) — registre produção na tela{" "}
                      <strong>Pedidos</strong> e os brincos fabricados entram aqui já sob custódia
                      da fábrica, como Disponível (D-3).
                    </span>
                  </td>
                </tr>
              ) : (
                pecasCustodia.map((p) => {
                  const faixaOrigem = faixas.find((f) => f.start === p.faixaStart);
                  return (
                    <tr key={`${p.s1}-${p.s2}-${p.titular}`}>
                      <td className="range-cell">
                        <strong>
                          <TagNumeroBrinco tipo={faixaOrigem?.tipo ?? "INTERNACIONAL"} valor={p.s1} />
                        </strong>
                        <span>
                          até{" "}
                          <TagNumeroBrinco
                            tipo={faixaOrigem?.tipo ?? "INTERNACIONAL"}
                            valor={p.s2}
                          />
                        </span>
                      </td>
                      <td>
                        <strong>{p.qty.toLocaleString("pt-BR")}</strong>
                      </td>
                      <td>
                        {p.reservada ? (
                          <span
                            title={`Reservado em trânsito (CR-041/D-4): brincos do pedido #${p.reserva?.pedidoId} a caminho de ${p.reserva?.destino ?? "—"} — não-disponível para novo envio (padrão RN-033)`}
                          >
                            <Badge tone="yellow">Reservado — em trânsito</Badge>
                          </span>
                        ) : (
                          <Badge tone="green">Disponível</Badge>
                        )}
                      </td>
                      <td>{p.data ?? "—"}</td>
                      <td>
                        {p.faixaStart && faixaOrigem ? (
                          <span className="range-cell">
                            <TagNumeroBrinco tipo={faixaOrigem.tipo} valor={faixaOrigem.start} />
                          </span>
                        ) : (
                          <span className="aging-note">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span>
            Os Reservados NÃO entram na seleção de envio (como o reservado da RN-023 no estoque do
            remetente): o trecho sai da disponibilidade na declaração e volta a ela na recusa
            pós-envio ou na devolução (D-6a/D-7a).
          </span>
        </div>
      </section>
      )}
      {abaEstoque === "prontos" && (
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Brincos prontos</h2>
            <p>
              Produção por faixa — produzir consome o saldo restante de uma faixa concedida e
              cria um segmento pronto com os números concretos; o envio consome prontos
              (ADR-030/CR-018)
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Faixa de origem</th>
                <th>Segmento pronto</th>
                <th>Tipo</th>
                <th>Brincos</th>
                <th>Produção</th>
              </tr>
            </thead>
            <tbody>
              {gruposProntos.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <span className="aging-note" style={{ display: "block", padding: "12px 16px" }}>
                      Nenhum segmento produzido ainda — a fábrica já tem numeração concedida (
                      {saldoTotalProducao.toLocaleString("pt-BR")} brincos de saldo para produzir,
                      na lista abaixo): registre produção na tela Pedidos e o segmento
                      criado aparece aqui, com o intervalo concreto da faixa de origem.
                    </span>
                  </td>
                </tr>
              ) : (
                gruposProntos.map(({ faixa, segs }) =>
                  segs.map((s, i) => (
                    <tr key={s.id}>
                      {i === 0 && (
                        <td className="range-cell" rowSpan={segs.length}>
                          <strong>
                            <TagNumeroBrinco tipo={faixa.tipo} valor={faixa.start} />
                          </strong>
                          <span>
                            até <TagNumeroBrinco tipo={faixa.tipo} valor={faixa.end} />
                          </span>
                        </td>
                      )}
                      <td className="range-cell">
                        <strong>
                          <TagNumeroBrinco tipo={s.tipo} valor={s.ini} />
                        </strong>
                        <span>
                          até <TagNumeroBrinco tipo={s.tipo} valor={s.fim} />
                        </span>
                      </td>
                      <td>
                        <Badge tone={s.tipo === "SISBOV" ? "purple" : "blue"}>
                          {labelTipoBrinco(s.tipo)}
                        </Badge>
                      </td>
                      <td>
                        <strong>{s.qty.toLocaleString("pt-BR")}</strong>
                      </td>
                      <td>{s.data}</td>
                    </tr>
                  )),
                )
              )}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span>
            Prontos por faixa/segmento — o envio consome os prontos mais antigos primeiro
            (FIFO por segmento); a seleção manual de faixa/segmento no envio vem na fase
            seguinte do redesign.
          </span>
        </div>
      </section>
      )}
      {abaEstoque === "numeracao" && (
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Numeração concedida</h2>
            <p>
              Faixas destinadas à fábrica pela SEAPI — produção sempre requer numeração prévia
              e consome o saldo restante por faixa
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Faixa concedida</th>
                <th>Brincos</th>
                <th>Produzido</th>
                <th>Saldo restante</th>
                <th>Tipo</th>
                <th>Origem</th>
                <th>Situação</th>
                <th>Concessão</th>
              </tr>
            </thead>
            <tbody>
              {faixasDaFabrica.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    <span className="aging-note" style={{ display: "block", padding: "12px 16px" }}>
                      Nenhuma numeração concedida ainda — os pedidos chegam pela tela Pedidos:
                      quando um pedido exigir produção, peça a faixa na página{" "}
                      <Link to={`/${role}/numeracao-solicitada`} className="text-btn">
                        Solicitar faixa de numeração
                      </Link>{" "}
                      — a concessão é ato da SEAPI.
                    </span>
                  </td>
                </tr>
              ) : (
                faixasDaFabrica.map((r) => {
                  const produzido = produzidoFaixa(r.start, segmentosProduzidos);
                  const saldo = saldoRestanteFaixa(r, segmentosProduzidos);
                  return (
                    <tr key={r.start}>
                      <td className="range-cell">
                        <strong>
                          <TagNumeroBrinco tipo={r.tipo} valor={r.start} />
                        </strong>
                        <span>
                          até <TagNumeroBrinco tipo={r.tipo} valor={r.end} />
                        </span>
                      </td>
                      <td>
                        <strong>{r.qty.toLocaleString("pt-BR")}</strong>
                      </td>
                      <td>
                        {produzido > 0 ? (
                          <strong>{produzido.toLocaleString("pt-BR")}</strong>
                        ) : (
                          <span className="aging-note">—</span>
                        )}
                      </td>
                      <td>
                        <strong>{saldo.toLocaleString("pt-BR")}</strong>
                      </td>
                      <td>
                        <Badge tone={r.tipo === "SISBOV" ? "purple" : "blue"}>
                          {labelTipoBrinco(r.tipo)}
                        </Badge>
                      </td>
                      <td>
                        <Badge tone={r.origem === "PNIB" ? "purple" : "neutral"}>{r.origem}</Badge>
                      </td>
                      <td>
                        <Badge tone="green">{r.situacao}</Badge>
                      </td>
                      <td>{r.dataCadastro}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span>
            O saldo restante de cada faixa ({saldoTotalProducao.toLocaleString("pt-BR")} brincos
            no total) é o que pode produzir — a produção por faixa consome o saldo e cria um
            segmento pronto com os números concretos (lista acima); a faixa permanece
            "Distribuída" enquanto houver saldo.
          </span>
        </div>
      </section>
      )}
    </div>
  );
}

function FactoryPage({
  notify,
  role,
  pedidosFabrica,
  setPedidosFabrica,
  numSolicitacoes,
  setNumSolicitacoes,
  faixas,
  segmentosProduzidos,
  setSegmentosProduzidos,
  setEnviosTransito,
}: {
  notify: (m: string) => void;
  role: Role;
  pedidosFabrica: PedidoFabrica[];
  setPedidosFabrica: React.Dispatch<React.SetStateAction<PedidoFabrica[]>>;
  numSolicitacoes: NumSolicitacao[];
  setNumSolicitacoes: React.Dispatch<React.SetStateAction<NumSolicitacao[]>>;
  faixas: typeof numberingRanges;
  segmentosProduzidos: SegmentoProduzido[];
  setSegmentosProduzidos: React.Dispatch<React.SetStateAction<SegmentoProduzido[]>>;
  // CR-041/D-4: a declaração de envio registra o lançamento em trânsito na tabela que o
  // Recebimento e as tabs Recebimentos já leem (sem estrutura paralela)
  setEnviosTransito: React.Dispatch<React.SetStateAction<EnvioTransito[]>>;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [qtdEnvio, setQtdEnvio] = useState("");
  const [recusando, setRecusando] = useState<PedidoFabrica | null>(null);
  const [motivoRecusaFabrica, setMotivoRecusaFabrica] = useState("");
  const [producaoAberta, setProducaoAberta] = useState(false);
  const [qtdProducao, setQtdProducao] = useState("");
  // Faixa escolhida no modal de produção por faixa (ref = start da faixa concedida) —
  // a produção SEMPRE referencia a faixa de onde os números saem (redesign 04/12/2026)
  const [faixaProducao, setFaixaProducao] = useState<string | null>(null);
  // Busca e abertura do menu do seletor de faixa — autocomplete no padrão do seletor de
  // ator da distribuição (caixa → menu vertical clicável; sem opções em linha que
  // transbordam o modal)
  const [faixaProducaoBusca, setFaixaProducaoBusca] = useState("");
  const [faixaProducaoListaAberta, setFaixaProducaoListaAberta] = useState(false);
  // Atalho da insuficiência (CR-018): solicitação de faixa à SEAPI INLINE no próprio modal
  // de envio (sem modal sobre modal) — MESMO caminho/estado do fluxo existente ("Nova
  // solicitação de numeração", numSolicitacoes, helper novaNumSolicitacao). Tipo/quantidade
  // derivados do pedido em edição (pré-preenchidos), com override do operador; o modal de
  // envio nunca fecha nem perde o contexto (quantidade digitada, pedido selecionado).
  const [faixaTipoAjuste, setFaixaTipoAjuste] = useState<"INTERNACIONAL" | "SISBOV" | null>(null);
  const [faixaQtdAjuste, setFaixaQtdAjuste] = useState("");
  const [faixaSolicitada, setFaixaSolicitada] = useState<NumSolicitacao | null>(null);
  // Seleção manual de faixa/segmento no envio (Fase 2 — redesign 04/12/2026, D1): ids dos
  // segmentos PRONTOS escolhidos pelo operador para compor o envio do pedido em edição.
  // Combinar múltiplos segmentos é permitido — a validação (soma dos saldos ≥ quantidade
  // enviada) é derivada, e o consumo acontece APENAS nos selecionados (ver
  // consumirSegmentosSelecionados); a sugestão FIFO (D5) é atalho reversível.
  const [segmentosEnvio, setSegmentosEnvio] = useState<number[]>([]);
  const orders = pedidosFabrica;
  const setOrders = setPedidosFabrica;
  const selectedOrder = orders.find((order) => order.id === selected) ?? null;
  // ── Produção por faixa (redesign 04/12/2026) ─────────────────────────────────
  // Faixas concedidas à fábrica — recorte canônico da concessão (Distribuída + destino
  // fábrica), com o SALDO RESTANTE de cada uma (qty − Σ segmentos produzidos dela).
  const fabrica = titularPorRole.fabrica;
  const faixasDaFabrica = faixasConcedidasDaFabrica(faixas, fabrica);
  const saldosProducao = faixasDaFabrica.map((f) => ({
    faixa: f,
    saldo: saldoRestanteFaixa(f, segmentosProduzidos),
  }));
  const faixasProducao = saldosProducao.filter((s) => s.saldo > 0);
  const saldoTotalProducao = saldosProducao.reduce((t, s) => t + s.saldo, 0);
  // Guarda de envio (ADR-030/RN-003 — ERR-055): a declaração de envio valida e consome
  // EXCLUSIVAMENTE os brincos prontos para envio. A numeração concedida NÃO é fonte do
  // envio — só a produção a consome (produzir cria segmentos a partir da faixa escolhida).
  // Prontos totais = soma dos segmentos (derivação — não há escalar de produção).
  // TRANSIÇÃO Fase 2 (D1 — seleção manual de faixa/segmento no envio): até lá o envio
  // valida e consome contra o total derivado (FIFO — ver declararEnvio).
  const prontosParaEnvio = prontoTotalSegmentos(segmentosProduzidos);
  // CR-044: prontos DISPONÍVEIS POR TIPO — a condição do envio direto do pedido pendente
  // casa o TIPO do brinco do pedido com os segmentos prontos do tipo correspondente
  // (SISBOV×SISBOV, Internacional×Internacional — sem misturar tipos na comparação).
  const prontosDoTipo = (tipo: string) =>
    segmentosProduzidos.filter((s) => s.tipo === tipo).reduce((t, s) => t + s.qty, 0);
  // Origem = TIPO DE ATOR do solicitante (catálogo único — dominio.ts TIPOS_ATOR): pedido
  // registrado pela SEAPI → o solicitante é a SEAPI; pedido da loja → o titular (store) é
  // o solicitante e o rótulo vem do perfilLabel do tipo cujo ator canônico é o store.
  // Solicitante fora do catálogo (caso raro) → nome cru (fallback honesto, badge neutro).
  function origemTipoAtor(o: PedidoFabrica): { label: string; doCatalogo: boolean } {
    if (o.origem === "SEAPI") {
      const seapi = TIPOS_ATOR.find((t) => t.id === "seapi");
      return { label: seapi?.perfilLabel ?? "SEAPI", doCatalogo: true };
    }
    const tipo = TIPOS_ATOR.find((t) => t.ator === o.store);
    return tipo
      ? { label: tipo.perfilLabel, doCatalogo: true }
      : { label: o.store, doCatalogo: false };
  }
  // Déficit do pedido em edição (insuficiência de prontos — CR-018): o que falta para a
  // quantidade declarada caber no estoque; 0 quando a quantidade é inválida ou cabe.
  const qtdEnvioNum = Number(qtdEnvio);
  // Pré-validação de formato (inteiro > 0 — utilitária qtdInvalida): PRÉ-REQUISITO antes
  // da checagem de estoque — o ERR-055 (excede prontos) só é avaliado com quantidade válida.
  const erroQtdEnvio = qtdInvalida(qtdEnvio, "quantidade enviada");
  const deficitEnvio =
    selectedOrder &&
    Number.isFinite(qtdEnvioNum) &&
    qtdEnvioNum > 0 &&
    Number.isInteger(qtdEnvioNum)
      ? Math.max(0, qtdEnvioNum - prontosParaEnvio)
      : 0;
  // Erro de envio DERIVADO do estado atual (ERR-055 — revalidação reativa, não snapshot):
  // a mensagem é recalculada a cada render com o número vigente de prontos — registrar
  // produção credita prontos e o erro some sozinho (e o botão de envio reabilita), sem
  // string congelada em estado.
  const erroEnvio = !selectedOrder
    ? ""
    : erroQtdEnvio
      ? erroQtdEnvio
      : qtdEnvioNum > prontosParaEnvio
        ? `A quantidade excede os brincos prontos para envio (${prontosParaEnvio.toLocaleString("pt-BR")} disponíveis) — registre produção com a numeração concedida antes de enviar (ERR-055).`
        : "";
  // ── Seleção manual de segmentos (Fase 2 — D1) ────────────────────────────────
  // Segmentos disponíveis, em ordem canônica (ini crescente): cada um exibe o intervalo
  // concreto, o tipo e o SALDO (qty do segmento — já líquida dos envios anteriores).
  const segmentosDisponiveisEnvio = [...segmentosProduzidos].sort((a, b) =>
    a.ini < b.ini ? -1 : a.ini > b.ini ? 1 : 0,
  );
  // Faixa de origem escolhida no modal de envio (seleção explícita de faixa): pré-selecionada
  // na mais antiga com prontos para o pedido (o comportamento FIFO de antes vira o default);
  // trocar a faixa recalcula os segmentos visíveis e a validação para a escolhida. A lista
  // mostra faixas/numerações — sem expor a origem do brinco (transparência da fábrica).
  const [faixaEnvioSel, setFaixaEnvioSel] = useState<string | null>(null);
  const faixasComProntosEnvio = faixasDaFabrica
    .filter((f) => segmentosDisponiveisEnvio.some((s) => s.faixaStart === f.start))
    .sort((a, b) => {
      const maisAntiga = (fx: typeof a) =>
        Math.min(
          ...segmentosDisponiveisEnvio
            .filter((s) => s.faixaStart === fx.start)
            .map((s) => Number(chaveDataCadastro(s.data))),
        );
      const ka = maisAntiga(a);
      const kb = maisAntiga(b);
      if (ka !== kb) return ka < kb ? -1 : 1;
      return a.start < b.start ? -1 : 1;
    });
  const segmentosFaixaEnvioSel = faixaEnvioSel
    ? segmentosDisponiveisEnvio.filter((s) => s.faixaStart === faixaEnvioSel)
    : [];
  const somaProntosFaixaEnvio = segmentosFaixaEnvioSel.reduce((t, s) => t + s.qty, 0);
  const somaSelecionadaEnvio = segmentosProduzidos
    .filter((s) => segmentosEnvio.includes(s.id))
    .reduce((t, s) => t + s.qty, 0);
  // Erro da seleção manual (validação qty ≤ saldo SOMADO dos segmentos escolhidos):
  // derivado e revalidado a cada render — alterar a seleção ou registrar produção
  // reabilita o botão sozinho (mesma técnica do erroEnvio, sem string congelada).
  const erroSelecaoEnvio =
    !selectedOrder || !!erroQtdEnvio || !(qtdEnvioNum > 0)
      ? ""
      : somaSelecionadaEnvio < qtdEnvioNum
        ? `A seleção cobre ${somaSelecionadaEnvio.toLocaleString("pt-BR")} de ${qtdEnvioNum.toLocaleString("pt-BR")} brincos — selecione mais segmentos de origem ou reduza a quantidade enviada.`
        : "";
  // Composição derivada do envio: quanto cada segmento selecionado contribui, na ordem
  // canônica (exibida antes de confirmar — o operador vê o trecho exato que o comprador
  // vai receber). Corte parcial: sai SEMPRE do INÍCIO do saldo restante do segmento
  // (trecho [ini .. ini+k−1]; o ini do segmento avança k) — o que sobra segue contíguo.
  const composicaoEnvio = (() => {
    if (!selectedOrder || !!erroQtdEnvio || !(qtdEnvioNum > 0)) return null;
    const pecas: { tipo: SegmentoProduzido["tipo"]; ini: string; fim: string; qty: number }[] = [];
    let falta = qtdEnvioNum;
    for (const s of segmentosDisponiveisEnvio) {
      if (!segmentosEnvio.includes(s.id)) continue;
      if (falta <= 0) break;
      const k = Math.min(s.qty, falta);
      pecas.push({ tipo: s.tipo, ini: s.ini, fim: somarSeqBrinco(s.ini, k - 1), qty: k });
      falta -= k;
    }
    return { pecas, falta };
  })();
  // Tipo/quantidade efetivos da solicitação inline: pré-preenchidos do pedido em edição e
  // do déficit atual (reativos), com override explícito do operador quando preenchidos.
  const faixaTipoEfetiva: "INTERNACIONAL" | "SISBOV" =
    faixaTipoAjuste ?? (selectedOrder?.tipo === "SISBOV" ? "SISBOV" : "INTERNACIONAL");
  const faixaQtdEfetiva = faixaQtdAjuste !== "" ? Number(faixaQtdAjuste) : deficitEnvio;
  // Override do operador também é INTEIRO > 0 (mesma utilitária da cadeia); o déficit
  // pré-preenchido já nasce inteiro por construção (Math.max sobre inteiros).
  const faixaQtdInvalida =
    faixaQtdAjuste.trim() !== "" ? qtdInvalida(faixaQtdAjuste, "quantidade da faixa") : "";
  // Produção: formato INTEIRO > 0 antes da guarda do saldo da faixa (mesma utilitária) —
  // vazio não exibe erro (o botão segue desabilitado, como antes).
  const erroQtdProducao = qtdProducao.trim() !== "" ? qtdInvalida(qtdProducao) : "";
  // Faixa selecionada no modal de produção + saldo restante dela (guarda POR FAIXA — a
  // quantidade declarada não pode exceder o saldo restante da faixa escolhida).
  const faixaProducaoSel =
    faixasDaFabrica.find((f) => f.start === faixaProducao) ?? null;
  const saldoFaixaProducao = faixaProducaoSel
    ? saldoRestanteFaixa(faixaProducaoSel, segmentosProduzidos)
    : 0;
  // Opções do menu do seletor de faixa: todas com saldo quando a busca está vazia; com
  // busca, filtra pelo intervalo (formatado e cru), tipo e origem — MESMA técnica do
  // autocomplete do seletor de ator da distribuição
  const resultadosFaixaProducao = faixaProducaoBusca.trim()
    ? faixasProducao.filter(({ faixa }) =>
        `${formatarNumeroBrinco(faixa.tipo, faixa.start)} ${formatarNumeroBrinco(
          faixa.tipo,
          faixa.end,
        )} ${faixa.start} ${faixa.end} ${labelTipoBrinco(faixa.tipo)}`
          .toLowerCase()
          .includes(faixaProducaoBusca.trim().toLowerCase()),
      )
    : faixasProducao;
  const qtdProducaoNum = Number(qtdProducao);
  const qtdProducaoValida =
    Number.isFinite(qtdProducaoNum) && qtdProducaoNum > 0 && Number.isInteger(qtdProducaoNum);
  // Preview do segmento a criar: ini = primeiro ponto não produzido da faixa (start + Σ
  // segmentos dela), fim = ini + qtd − 1 — só com quantidade válida dentro do saldo.
  const iniPreview =
    faixaProducaoSel && qtdProducaoValida && qtdProducaoNum <= saldoFaixaProducao
      ? somarSeqBrinco(faixaProducaoSel.start, produzidoFaixa(faixaProducaoSel.start, segmentosProduzidos))
      : null;
  const fimPreview = iniPreview ? somarSeqBrinco(iniPreview, qtdProducaoNum - 1) : null;
  const origemSelecionada = selectedOrder ? origemTipoAtor(selectedOrder) : null;
  const pendentes = orders.filter((o) => o.situacao === "PENDENTE").length;
  const producao = orders.filter((o) => o.situacao === "EM_PRODUCAO").length;
  const enviados = orders.filter((o) => o.situacao === "ENVIADO" || o.situacao === "CONCLUIDO").length;
  // Sugestão FIFO dentro da faixa escolhida (a escolha de faixa é do operador; a sugestão
  // respeita o recorte dela — sem misturar faixas na seleção)
  function sugerirSelecaoEnvio(qtd: number) {
    const recorte = faixaEnvioSel
      ? segmentosProduzidos.filter((s) => s.faixaStart === faixaEnvioSel)
      : segmentosProduzidos;
    setSegmentosEnvio(sugerirSelecaoFIFO(recorte, qtd));
  }
  // Troca da faixa de origem no modal: recalcula a seleção para a faixa escolhida (FIFO
  // dentro dela, se a quantidade já é válida) — os segmentos das outras faixas saem.
  function trocarFaixaEnvio(faixaStart: string) {
    setFaixaEnvioSel(faixaStart);
    const daFaixa = segmentosProduzidos.filter((s) => s.faixaStart === faixaStart);
    setSegmentosEnvio(sugerirSelecaoFIFO(daFaixa, qtdEnvioNum));
  }
  function abrirDeclararEnvio(order: PedidoFabrica) {
    setSelected(order.id);
    setQtdEnvio(String(order.qty));
    setFaixaTipoAjuste(null);
    setFaixaQtdAjuste("");
    setFaixaSolicitada(null);
    // Pré-seleção FIFO (atalho D5 reversível) já no tamanho do pedido — ponto de partida;
    // a escolha final é do operador (D1), segmento a segmento na lista do modal.
    // CR-044: o recorte da sugestão considera APENAS os prontos do TIPO do pedido
    // (sem misturar tipos no default — SISBOV×SISBOV, Internacional×Internacional).
    const sugeridos = sugerirSelecaoFIFO(
      segmentosProduzidos.filter((s) => s.tipo === order.tipo),
      order.qty,
    );
    // Faixa default = onde o FIFO começa (a mais antiga com prontos para o pedido) — o
    // comportamento de antes vira o default do seletor; o operador pode escolher outra.
    const primeiro = sugeridos.length > 0
      ? segmentosProduzidos.find((s) => s.id === sugeridos[0])
      : null;
    setFaixaEnvioSel(primeiro?.faixaStart ?? null);
    setSegmentosEnvio(
      primeiro
        ? sugeridos.filter((id) => segmentosProduzidos.find((s) => s.id === id)?.faixaStart === primeiro.faixaStart)
        : [],
    );
  }
  function declararEnvio() {
    if (!selectedOrder || erroEnvio || erroSelecaoEnvio) return;
    const qtd = qtdEnvioNum;
    // Fonte única do envio: os prontos DERIVADOS dos segmentos (ADR-030) — nunca a
    // numeração concedida. Fase 2 (D1 — seleção manual de faixa/segmento): o consumo
    // segue EXCLUSIVAMENTE os segmentos escolhidos no modal (nada de FIFO automático —
    // ele resta apenas como sugestão pré-marcada); o corte parcial sai do INÍCIO do
    // saldo do segmento e os intervalos concretos seguem registrados no estado único e
    // na notificação do pedido (vínculo).
    const { restantes, intervalos } = consumirSegmentosSelecionados(
      segmentosProduzidos,
      segmentosEnvio,
      qtd,
    );
    setSegmentosProduzidos(restantes);
    // CR-041/D-4 — o envio vira LANÇAMENTO com reserva: os brincos enviados saem da
    // disponibilidade da custódia da fábrica e ficam RESERVADOS EM TRÂNSITO (linha aberta
    // marcada, padrão RN-033). A custódia do destinatário abre só no recebimento
    // (fechar+abrir); a recusa pós-envio/devolução remove a marca (D-6a/D-7a).
    for (const i of intervalos) {
      reservarCustodiaFabrica(i.ini, i.fim, selectedOrder.id, destinoDoEnvio(selectedOrder));
    }
    // CR-041/D-4 — a fila de trânsito: cada intervalo vira um lançamento em trânsito na
    // MESMA tabela que o Recebimento já lê (sem estrutura paralela) — é a fonte NOVA das
    // tabs Recebimentos (§5/§13) e o alvo da recusa pós-envio (D-6a).
    setEnviosTransito((current) => [
      ...intervalos.map((i, idx) => ({
        id: Math.max(0, ...current.map((e) => e.id)) + 1 + idx,
        tipo: "abastecimento" as const,
        origem: FABRICA_CUSTODIA,
        quantidade: Number(i.fim) - Number(i.ini) + 1,
        inicio: i.ini,
        fim: i.fim,
        dataEnvio: new Date().toLocaleDateString("pt-BR"),
        daFabrica: true,
        pedidoId: selectedOrder.id,
        destino: destinoDoEnvio(selectedOrder),
      })),
      ...current,
    ]);
    setOrders((current) =>
      current.map((o) => (o.id === selectedOrder.id ? { ...o, situacao: "ENVIADO" } : o)),
    );
    const rotuloIntervalos = intervalos
      .map((i) => `${formatarNumeroBrinco(i.tipo, i.ini)} a ${formatarNumeroBrinco(i.tipo, i.fim)}`)
      .join(" · ");
    notify(
      selectedOrder.destinoSede
        ? `Envio declarado (lançamento com reserva — CR-041/D-4): ${qtd.toLocaleString("pt-BR")} brincos ficam RESERVADOS em trânsito na custódia da fábrica (${rotuloIntervalos}) até o estoque central confirmar pela leitura; a custódia do destino abre só no recebimento.`
        : `Envio declarado (lançamento com reserva — CR-041/D-4): ${qtd.toLocaleString("pt-BR")} brincos ficam RESERVADOS em trânsito na custódia da fábrica (${rotuloIntervalos}) até ${selectedOrder.store} confirmar pela leitura; a custódia do destino abre só no recebimento.`,
    );
    setSelected(null);
    setQtdEnvio("");
    setSegmentosEnvio([]);
    setFaixaEnvioSel(null);
  }
  function iniciarProducao(order: PedidoFabrica) {
    setOrders((current) =>
      current.map((o) => (o.id === order.id ? { ...o, situacao: "EM_PRODUCAO" } : o)),
    );
    notify(
      `Pedido em produção — os brincos de ${order.store} serão fabricados com a numeração concedida.`,
    );
  }
  function confirmarRecusaFabrica() {
    if (!recusando || !motivoRecusaFabrica.trim()) return;
    setOrders((current) =>
      current.map((o) =>
        o.id === recusando.id
          ? { ...o, situacao: "RECUSADO", motivoRecusa: motivoRecusaFabrica.trim() }
          : o,
      ),
    );
    notify("Pedido recusado com motivo registrado — o solicitante vê a observação na solicitação.");
    setRecusando(null);
    setMotivoRecusaFabrica("");
  }
  // Registrar produção POR FAIXA (modal próprio): consome o saldo restante da FAIXA
  // escolhida e cria um segmento pronto com os números concretos [próximo .. próximo+qtd−1]
  // — a faixa permanece "Distribuída" (o consumo é por segmento). Guarda (ADR-030): só
  // produz até o saldo restante da faixa selecionada — o modal exibe o saldo, mostra erro
  // ao exceder e desabilita o submit (mesma tríade do modal de envio).
  function registrarProducao() {
    const faixa = faixaProducaoSel;
    const qtd = Number(qtdProducao);
    // Formato INTEIRO > 0 é pré-requisito (qtdInvalida) — a guarda do saldo da faixa vem depois
    if (
      !faixa ||
      !Number.isFinite(qtd) ||
      qtd <= 0 ||
      !Number.isInteger(qtd) ||
      qtd > saldoRestanteFaixa(faixa, segmentosProduzidos)
    )
      return;
    const ini = somarSeqBrinco(faixa.start, produzidoFaixa(faixa.start, segmentosProduzidos));
    const fim = somarSeqBrinco(ini, qtd - 1);
    setSegmentosProduzidos((cur) => [
      ...cur,
      {
        id: Math.max(0, ...cur.map((s) => s.id)) + 1,
        faixaStart: faixa.start,
        // tipo do seed/estado de faixa é string — o valor é sempre o par canônico
        tipo: faixa.tipo as SegmentoProduzido["tipo"],
        ini,
        fim,
        qty: qtd,
        data: new Date().toLocaleDateString("pt-BR"),
      },
    ]);
    // CR-041/D-3 — a produção cria os brincos JÁ NA CUSTÓDIA DA FÁBRICA (modelo uniforme:
    // vale também para produção para estoque próprio, sem pedido — o fabricante é fixado
    // no ato). A piece nasce Disponível e é a fonte da tabela "Custódia da fábrica" (§6.1).
    abrirCustodiaFabrica(
      faixa.start,
      ini,
      fim,
      qtd,
      selectedOrder ? `pedido #${selectedOrder.id} — ${selectedOrder.store}` : "estoque próprio",
    );
    notify(
      `Produção registrada — ${qtd.toLocaleString("pt-BR")} brincos prontos (${formatarNumeroBrinco(
        faixa.tipo,
        ini,
      )} a ${formatarNumeroBrinco(faixa.tipo, fim)}) da faixa concedida ${formatarNumeroBrinco(
        faixa.tipo,
        faixa.start,
      )}. Os brincos entraram na custódia da fábrica como Disponível (CR-041/D-3).`,
    );
    setProducaoAberta(false);
    setQtdProducao("");
    setFaixaProducao(null);
    setFaixaProducaoBusca("");
    setFaixaProducaoListaAberta(false);
  }
  // Caminho 1 da insuficiência (CR-018/RN-003/ADR-030): a numeração concedida cobre o
  // déficit → a produção acontece na hora, do tamanho EXATO do déficit, a partir da
  // PRIMEIRA faixa concedida cujo saldo restante cobre o déficit inteiro (política
  // automática do atalho — D5 na fase de envio selecionado). Saldo disperso entre faixas →
  // o atalho não produz (nenhuma faixa única cobre): o operador produz faixa a faixa pela
  // ação Registrar produção. O modal mantém o pedido em edição.
  function produzirDeficit() {
    if (!selectedOrder) return;
    const deficit = Math.max(0, Number(qtdEnvio) - prontosParaEnvio);
    if (!(deficit > 0) || !Number.isInteger(deficit)) return;
    const alvo = faixasProducao.find((s) => s.saldo >= deficit);
    if (!alvo) return;
    const ini = somarSeqBrinco(
      alvo.faixa.start,
      produzidoFaixa(alvo.faixa.start, segmentosProduzidos),
    );
    const fim = somarSeqBrinco(ini, deficit - 1);
    const novoSeg: SegmentoProduzido = {
      id: Math.max(0, ...segmentosProduzidos.map((s) => s.id)) + 1,
      faixaStart: alvo.faixa.start,
      // tipo do seed/estado de faixa é string — o valor é sempre o par canônico
      tipo: alvo.faixa.tipo as SegmentoProduzido["tipo"],
      ini,
      fim,
      qty: deficit,
      data: new Date().toLocaleDateString("pt-BR"),
    };
    setSegmentosProduzidos((cur) => [...cur, novoSeg]);
    // CR-041/D-3 — o atalho do déficit também abre a custódia da fábrica (modelo uniforme).
    abrirCustodiaFabrica(
      alvo.faixa.start,
      ini,
      fim,
      deficit,
      `pedido #${selectedOrder.id} — ${selectedOrder.store}`,
    );
    // A seleção manual acompanha o atalho (D5 reversível): re-sugere o FIFO já incluindo
    // o segmento recém-produzido — a escolha final segue do operador (desmarcar/trocar é
    // livre); sem isso a seleção pré-marcada ficaria cobrindo menos que a quantidade.
    setSegmentosEnvio(
      sugerirSelecaoFIFO([...segmentosProduzidos, novoSeg], Number(qtdEnvio)),
    );
    notify(
      `Produção registrada — ${deficit.toLocaleString("pt-BR")} brincos da faixa concedida ${formatarNumeroBrinco(
        alvo.faixa.tipo,
        alvo.faixa.start,
      )} viraram prontos (${formatarNumeroBrinco(alvo.faixa.tipo, ini)} a ${formatarNumeroBrinco(
        alvo.faixa.tipo,
        fim,
      )}) e entraram na custódia da fábrica; conclua o envio do pedido de ${selectedOrder.store}.`,
    );
  }
  // Caminho 2 da insuficiência (CR-018): a concedida NÃO cobre o déficit → solicitação de
  // faixa à SEAPI INLINE no próprio modal de envio (sem modal sobre modal), pelo MESMO
  // caminho/estado do fluxo existente (numSolicitacoes, status AGUARDANDO — a concessão é
  // ato da SEAPI; helper novaNumSolicitacao compartilhado com a página Solicitar faixa de
  // numeração). O pedido permanece no modal até o estoque permitir o envio.
  function solicitarFaixaParaDeficit() {
    if (!selectedOrder || faixaQtdInvalida || !(faixaQtdEfetiva > 0)) return;
    const nova = novaNumSolicitacao(numSolicitacoes, {
      qty: faixaQtdEfetiva,
      tipo: faixaTipoEfetiva,
      vinculada: `Pedido #${selectedOrder.id} — ${selectedOrder.store}`,
    });
    setNumSolicitacoes((current) => [nova, ...current]);
    setFaixaSolicitada(nova);
    notify(
      `Solicitação #${nova.id} enviada à SEAPI — faixa para produzir ${nova.qty.toLocaleString("pt-BR")} brincos (${labelTipoBrinco(nova.tipo)}); acompanhe na página Solicitar faixa de numeração.`,
    );
  }
  return (
    <div className="factory-page">
      <section className="stats-grid numbering-stats">
        <article className="stat">
          <div className="stat-icon blue">
            <Icon name="box" />
          </div>
          <div>
            <span>Estoque interno</span>
            <strong>{prontosParaEnvio.toLocaleString("pt-BR")}</strong>
            <small>brincos prontos para envio (Σ dos segmentos)</small>
          </div>
        </article>
        <article className="stat">
          <div className="stat-icon yellow">
            <Icon name="history" />
          </div>
          <div>
            <span>Pedidos pendentes</span>
            <strong>{pendentes}</strong>
            <small>aguardando ação</small>
          </div>
        </article>
        <article className="stat">
          <div className="stat-icon green">
            <Icon name="transfer" />
          </div>
          <div>
            <span>Enviados</span>
            <strong>{enviados}</strong>
            <small>pedidos</small>
          </div>
        </article>
      </section>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Produção e numeração</h2>
            <p>
              Produção por faixa: escolha a faixa concedida e produza até o saldo restante dela
              — produção sempre requer numeração prévia
            </p>
          </div>
          {faixasProducao.length > 0 && (
            <button
              className="btn small primary"
              title="Sempre antes de produzir é necessário que haja numeração concedida com saldo"
              onClick={() => {
                // Abre VAZIO — sem faixa pré-selecionada e sem quantidade pré-preenchida:
                // abrir vazio → escolher a faixa → digitar a quantidade → produzir
                // (a quantidade fica a cargo do operador, dentro do saldo restante)
                setFaixaProducao(null);
                setQtdProducao("");
                setFaixaProducaoBusca("");
                setFaixaProducaoListaAberta(false);
                setProducaoAberta(true);
              }}
            >
              Registrar produção
            </button>
          )}
        </div>
        <MiniBars
          rows={[
            {
              label: "Prontos para envio (produzidos e numerados — Σ segmentos)",
              value: prontosParaEnvio,
              color: "#4BA044",
            },
            {
              label: "Numeração concedida — saldo restante para produzir",
              value: saldoTotalProducao,
              color: "#3b648c",
            },
          ]}
          unit="brincos"
        />
      </section>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Fila de fabricação</h2>
            <p>Pedidos de lojas agropecuárias e da SEAPI — ordenados por data da solicitação</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Solicitante</th>
                <th>Origem</th>
                <th>Tipo do brinco</th>
                <th>Data</th>
                <th>Quantidade</th>
                <th>Situação</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const origemPedido = origemTipoAtor(o);
                // CR-044: prontos Disponíveis na custódia da fábrica PARA O TIPO do pedido —
                // condição de exibição/habilitação do envio direto no pendente (≥ qty).
                const prontosPedido = prontosDoTipo(o.tipo);
                const cobreEnvioDireto = prontosPedido >= o.qty;
                return (
                <tr key={o.id}>
                  <td className="route-cell">
                    <strong>{o.store}</strong>
                    <span>{o.city}</span>
                    {o.situacao === "RECUSADO" && o.motivoRecusa && (
                      <span>
                        Motivo da recusa ({o.recusaOrigem === "SEAPI" ? "SEAPI em trânsito" : o.recusaOrigem === "DESTINATARIO" ? "destinatário na chegada" : "pré-produção"}): {o.motivoRecusa}
                      </span>
                    )}
                  </td>
                  <td>
                    <Badge
                      tone={
                        origemPedido.doCatalogo
                          ? o.origem === "SEAPI"
                            ? "purple"
                            : "blue"
                          : "neutral"
                      }
                    >
                      {origemPedido.label}
                    </Badge>
                  </td>
                  <td>{labelTipoBrinco(o.tipo)}</td>
                  <td>{o.date}</td>
                  <td>
                    <strong>{o.qty.toLocaleString("pt-BR")} brincos</strong>
                  </td>
                  <td>{situacaoFabricaBadge(o)}</td>
                  <td>
                    <div className="action-cell">
                      {o.situacao === "PENDENTE" && (
                        <>
                          {/* CR-044: o envio direto no PENDENTE é CONDICIONAL — só habilita
                              quando os prontos Disponíveis da custódia da fábrica PARA O TIPO
                              do pedido cobrem a quantidade; senão desabilitado com o saldo
                              honesto no title. A nota textual saiu da célula (decisão do
                              operador 10/12 — só poluía a tabela): a informação de saldo vive
                              no title da ação e dentro do modal (que é o MESMO do pós-aceite —
                              seleção de faixa/segmento + ciclo D-4 idênticos; transição
                              PENDENTE → ENVIADO direto, sem EM_PRODUCAO). */}
                          <button
                            className="btn small primary"
                            disabled={!cobreEnvioDireto}
                            title={
                              cobreEnvioDireto
                                ? `Prontos disponíveis: ${prontosPedido.toLocaleString("pt-BR")}`
                                : `Prontos disponíveis: ${prontosPedido.toLocaleString("pt-BR")} · faltam ${(o.qty - prontosPedido).toLocaleString("pt-BR")} para este pedido — inicie a produção`
                            }
                            onClick={() => abrirDeclararEnvio(o)}
                          >
                            Declarar envio
                          </button>
                          <button className="text-btn" onClick={() => iniciarProducao(o)}>
                            Iniciar produção
                          </button>
                          <button
                            className="text-btn danger-link"
                            onClick={() => {
                              setRecusando(o);
                              setMotivoRecusaFabrica("");
                            }}
                          >
                            Recusar
                          </button>
                        </>
                      )}
                      {o.situacao === "EM_PRODUCAO" && (
                        <button className="btn small primary" onClick={() => abrirDeclararEnvio(o)}>
                          Declarar envio
                        </button>
                      )}
                      {(o.situacao === "ENVIADO" || o.situacao === "CONCLUIDO") && (
                        <button className="text-btn">Ver envio</button>
                      )}
                      {o.situacao === "RECUSADO" && <span className="aging-note">—</span>}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span>
            Pedidos diretos das lojas chegam aqui no ato da solicitação; pedidos da SEAPI (fabricação
            nova) chegam após o atendimento na tela de Pedidos de Brincos — numerações solicitadas à
            SEAPI ficam na página{" "}
            <Link to={`/${role}/numeracao-solicitada`} className="text-btn">
              Solicitar faixa de numeração
            </Link>
            .
          </span>
        </div>
      </section>
      {selected && selectedOrder && (
        <ModalShell
          title={`Declarar envio — pedido de ${selectedOrder.store}`}
          subtitle="Envio por quantidade com SELEÇÃO MANUAL dos segmentos de origem (faixa concedida · intervalo · saldo) — os intervalos escolhidos são registrados no estado único."
          onClose={() => {
            setSelected(null);
            setFaixaTipoAjuste(null);
            setFaixaQtdAjuste("");
            setFaixaSolicitada(null);
            setSegmentosEnvio([]);
            setFaixaEnvioSel(null);
          }}
        >
          <div className="modal-body atend-modal">
            <div className="allocation-note">
              <Icon name="box" />
              <div>
                <span>PRONTOS PARA ENVIO</span>
                <strong>
                  {prontosParaEnvio.toLocaleString("pt-BR")} brincos disponíveis para envio
                </strong>
              </div>
            </div>
            <div className="allocation-note">
              <Icon name="request" />
              <div>
                <span>PEDIDO A ATENDER</span>
                <strong>
                  {selectedOrder.qty.toLocaleString("pt-BR")} brincos ·{" "}
                  {labelTipoBrinco(selectedOrder.tipo)}
                </strong>
                {origemSelecionada && (
                  <span>
                    Solicitante: {origemSelecionada.label} · {selectedOrder.store}
                  </span>
                )}
              </div>
            </div>
            <label className="scan-input">
              <span>QUANTIDADE ENVIADA</span>
              <div>
                <input
                  type="number"
                  min={1}
                  step="1"
                  value={qtdEnvio}
                  onChange={(e) => setQtdEnvio(e.target.value)}
                />
              </div>
            </label>
            {erroEnvio && (
              <p className="form-error">
                <Icon name="alert" size={15} /> {erroEnvio}
              </p>
            )}
            {erroSelecaoEnvio && (
              <p className="form-error">
                <Icon name="alert" size={15} /> {erroSelecaoEnvio}
              </p>
            )}
            {/* Seleção manual de faixa/segmento (Fase 2 — D1 + seleção explícita de faixa):
                o operador escolhe A FAIXA de origem do envio (pré-selecionada na mais antiga
                com prontos — o FIFO de antes é o default) e, dentro dela, os segmentos. */}
            <div className="scan-input">
              <span>FAIXA DE ORIGEM DO ENVIO</span>
              <div>
                <select
                  value={faixaEnvioSel ?? ""}
                  onChange={(e) => trocarFaixaEnvio(e.target.value)}
                  disabled={faixasComProntosEnvio.length === 0}
                >
                  {faixasComProntosEnvio.length === 0 && (
                    <option value="">Nenhuma faixa com prontos disponíveis</option>
                  )}
                  {faixasComProntosEnvio.map((f) => {
                    const prontosFaixa = segmentosDisponiveisEnvio
                      .filter((s) => s.faixaStart === f.start)
                      .reduce((t, s) => t + s.qty, 0);
                    return (
                      <option key={f.start} value={f.start}>
                        {formatarNumeroBrinco(f.tipo, f.start)} a{" "}
                        {formatarNumeroBrinco(f.tipo, f.end)} · {prontosFaixa.toLocaleString("pt-BR")}{" "}
                        prontos
                      </option>
                    );
                  })}
                </select>
              </div>
              {faixaEnvioSel && (
                <p className="form-hint" style={{ margin: "4px 0 0" }}>
                  Faixa escolhida tem {somaProntosFaixaEnvio.toLocaleString("pt-BR")} brincos
                  prontos para envio.
                </p>
              )}
            </div>
            <div className="scan-input">
              <span>SEGMENTOS DE ORIGEM DO ENVIO — SELEÇÃO MANUAL</span>
            </div>
            <div className="scope-targets" style={{ gridTemplateColumns: "1fr", marginTop: 5 }}>
              <span className="scope-targets-title">
                Segmentos prontos — {segmentosEnvio.length} selecionado(s) ·{" "}
                {somaSelecionadaEnvio.toLocaleString("pt-BR")} brincos na seleção
              </span>
              {segmentosFaixaEnvioSel.length === 0 ? (
                <span style={{ fontSize: 12.5, color: "#6b7280" }}>
                  {faixasComProntosEnvio.length === 0
                    ? "Nenhum segmento produzido — registre produção com a numeração concedida antes de enviar."
                    : "A faixa escolhida não tem segmentos prontos — escolha outra faixa ou registre produção."}
                </span>
              ) : (
                <>
                  {segmentosFaixaEnvioSel.map((s) => (
                    <label key={s.id} className="scope-target">
                      <input
                        type="checkbox"
                        checked={segmentosEnvio.includes(s.id)}
                        onChange={(e) =>
                          setSegmentosEnvio((cur) =>
                            e.target.checked
                              ? [...cur, s.id]
                              : cur.filter((x) => x !== s.id),
                          )
                        }
                      />
                      <span style={{ display: "grid", gap: 2 }}>
                        <span>
                          {formatarNumeroBrinco(s.tipo, s.ini)} a{" "}
                          {formatarNumeroBrinco(s.tipo, s.fim)}
                        </span>
                        <span style={{ color: "#6b7280" }}>
                          {labelTipoBrinco(s.tipo)} · saldo{" "}
                          {s.qty.toLocaleString("pt-BR")} brincos · produzido em {s.data}
                          {selectedOrder && s.tipo !== selectedOrder.tipo
                            ? ` · tipo diferente do pedido (${labelTipoBrinco(selectedOrder.tipo)})`
                            : ""}
                        </span>
                      </span>
                    </label>
                  ))}
                  <button
                    type="button"
                    className="text-btn"
                    disabled={!!erroQtdEnvio || !(qtdEnvioNum > 0)}
                    onClick={() => sugerirSelecaoEnvio(qtdEnvioNum)}
                  >
                    Sugerir seleção (FIFO — do mais antigo)
                  </button>
                </>
              )}
            </div>
            {composicaoEnvio &&
              composicaoEnvio.falta === 0 &&
              composicaoEnvio.pecas.length > 0 && (
                <div className="allocation-note">
                  <Icon name="transfer" />
                  <div>
                    <span>COMPOSIÇÃO DO ENVIO — TRECHO EXATO QUE O COMPRADOR RECEBERÁ</span>
                    <strong>
                      {composicaoEnvio.pecas
                        .map(
                          (p) =>
                            `${p.qty.toLocaleString("pt-BR")} brincos: ${formatarNumeroBrinco(
                              p.tipo,
                              p.ini,
                            )} a ${formatarNumeroBrinco(p.tipo, p.fim)}`,
                        )
                        .join(" · ")}
                    </strong>
                    <span>
                      Corte parcial sai sempre do início do saldo do segmento selecionado — o
                      segmento parcial segue com o ini avançado.
                    </span>
                  </div>
                </div>
              )}
            {deficitEnvio > 0 && (
              <div className="atend-warn">
                <Icon name="alert" size={14} />
                <div style={{ display: "grid", gap: 4 }}>
                  <span>
                    Prontos para envio: <strong>{prontosParaEnvio.toLocaleString("pt-BR")}</strong>{" "}
                    · faltam <strong>{deficitEnvio.toLocaleString("pt-BR")}</strong> para este
                    pedido.
                  </span>
                  {faixasProducao.some((s) => s.saldo >= deficitEnvio) ? (
                    <span>
                      A numeração concedida cobre o déficit (
                      {faixasProducao
                        .find((s) => s.saldo >= deficitEnvio)!
                        .saldo.toLocaleString("pt-BR")}{" "}
                      brincos de saldo na faixa{" "}
                      {formatarNumeroBrinco(
                        faixasProducao.find((s) => s.saldo >= deficitEnvio)!.faixa.tipo,
                        faixasProducao.find((s) => s.saldo >= deficitEnvio)!.faixa.start,
                      )}
                      ) —{" "}
                      <button className="text-btn" onClick={produzirDeficit}>
                        Registrar produção
                      </button>{" "}
                      produz agora pela faixa concedida (segmento com os números concretos); na
                      sequência, declare o envio.
                    </span>
                  ) : saldoTotalProducao >= deficitEnvio ? (
                    <span>
                      O saldo concedido total (
                      {saldoTotalProducao.toLocaleString("pt-BR")} brincos) cobre o déficit, mas
                      disperso entre faixas — nenhuma faixa única cobre: produza faixa a faixa
                      pela ação <strong>Registrar produção</strong> (painel Produção e numeração)
                      e declare o envio na sequência.
                    </span>
                  ) : (
                    <>
                      <span>
                        A numeração concedida (
                        {saldoTotalProducao.toLocaleString("pt-BR")}) não cobre o
                        déficit — solicite a faixa aqui mesmo (a concessão é ato da SEAPI).
                      </span>
                      <div
                        style={{
                          display: "grid",
                          gap: 10,
                          padding: "10px 12px",
                          background: "#fff",
                          border: "1px solid #e5e7eb",
                          borderRadius: 8,
                        }}
                      >
                        {faixaSolicitada ? (
                          <span>
                            <strong>
                              Solicitação #{faixaSolicitada.id} enviada à SEAPI — AGUARDANDO
                            </strong>{" "}
                            · faixa para produzir{" "}
                            {faixaSolicitada.qty.toLocaleString("pt-BR")} brincos (
                            {labelTipoBrinco(faixaSolicitada.tipo)}). Com a concessão, registre a
                            produção e conclua o envio — o pedido segue em edição neste modal.
                          </span>
                        ) : (
                          <>
                            <label className="scan-input">
                              <span>TIPO DO BRINCO</span>
                              <div className="chip-set">
                                <button
                                  type="button"
                                  className={`chip ${faixaTipoEfetiva === "INTERNACIONAL" ? "active" : ""}`}
                                  onClick={() => setFaixaTipoAjuste("INTERNACIONAL")}
                                >
                                  Internacional (076)
                                </button>
                                <button
                                  type="button"
                                  className={`chip ${faixaTipoEfetiva === "SISBOV" ? "active" : ""}`}
                                  onClick={() => setFaixaTipoAjuste("SISBOV")}
                                >
                                  Nacional · SISBOV (105)
                                </button>
                              </div>
                            </label>
                            <label className="scan-input">
                              <span>QUANTIDADE DA FAIXA — DÉFICIT DO PEDIDO (AJUSTÁVEL)</span>
                              <div>
                                <input
                                  type="number"
                                  min={1}
                                  step="1"
                                  value={String(faixaQtdEfetiva)}
                                  onChange={(e) => setFaixaQtdAjuste(e.target.value)}
                                />
                              </div>
                            </label>
                            {faixaQtdInvalida && (
                              <p className="form-error">
                                <Icon name="alert" size={15} /> {faixaQtdInvalida}
                              </p>
                            )}
                            <div>
                              <button
                                className="btn small primary"
                                disabled={!!faixaQtdInvalida || !(faixaQtdEfetiva > 0)}
                                onClick={solicitarFaixaParaDeficit}
                              >
                                Solicitar à SEAPI
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
            <p className="modal-copy">
              {selectedOrder.destinoSede
                ? "Os brincos seguem para o estoque central SDA — o pedido segue o ciclo padrão após o recebimento."
                : `Os brincos seguem direto para ${selectedOrder.store} — o estoque central não entra no caminho.`}
            </p>
          </div>
          <div className="modal-actions">
            <button
              className="btn secondary"
              onClick={() => {
                setSelected(null);
                setFaixaTipoAjuste(null);
                setFaixaQtdAjuste("");
                setFaixaSolicitada(null);
                setSegmentosEnvio([]);
              }}
            >
              Cancelar
            </button>
            <button
              className="btn primary"
              disabled={!!erroEnvio || !!erroSelecaoEnvio}
              onClick={declararEnvio}
            >
              Declarar envio
            </button>
          </div>
        </ModalShell>
      )}
      {recusando && (
        <ModalShell
          title={`Recusar pedido de ${recusando.store}`}
          subtitle="O motivo é obrigatório e fica registrado na trilha de auditoria."
          onClose={() => {
            setRecusando(null);
            setMotivoRecusaFabrica("");
          }}
        >
          <div className="modal-body atend-modal">
            <label className="scan-input">
              <span>MOTIVO DA RECUSA</span>
              <div className="textarea-box">
                <textarea
                  value={motivoRecusaFabrica}
                  onChange={(e) => setMotivoRecusaFabrica(e.target.value)}
                  placeholder="Ex.: capacidade de produção comprometida no período"
                />
              </div>
            </label>
          </div>
          <div className="modal-actions">
            <button
              className="btn secondary"
              onClick={() => {
                setRecusando(null);
                setMotivoRecusaFabrica("");
              }}
            >
              Cancelar
            </button>
            <button
              className="btn primary"
              disabled={!motivoRecusaFabrica.trim()}
              onClick={confirmarRecusaFabrica}
            >
              Confirmar recusa
            </button>
          </div>
        </ModalShell>
      )}
      {producaoAberta && (
        <ModalShell
          title="Registrar produção"
          subtitle="Produção por faixa — escolha a faixa concedida e declare a quantidade (até o saldo restante dela): os brincos nascem com os números concretos do segmento."
          onClose={() => setProducaoAberta(false)}
        >
          <div className="modal-body atend-modal">
            <div className="allocation-note">
              <Icon name="hash" />
              <div>
                <span>NUMERAÇÃO CONCEDIDA — SALDO PARA PRODUZIR</span>
                <strong>
                  {saldoTotalProducao.toLocaleString("pt-BR")} brincos (
                  {faixasProducao.length} {faixasProducao.length === 1 ? "faixa" : "faixas"} com
                  saldo)
                </strong>
              </div>
            </div>
            <label className="scan-input">
              <span>FAIXA CONCEDIDA — DE ONDE OS NÚMEROS SAEM</span>
              <div className="autocomplete-box">
                <input
                  placeholder={
                    faixasProducao.length === 0
                      ? "Sem faixas concedidas com saldo restante..."
                      : "Selecione a faixa concedida…"
                  }
                  value={
                    faixaProducaoSel
                      ? `${formatarNumeroBrinco(faixaProducaoSel.tipo, faixaProducaoSel.start)} até ${formatarNumeroBrinco(faixaProducaoSel.tipo, faixaProducaoSel.end)}`
                      : faixaProducaoBusca
                  }
                  onChange={(e) => {
                    setFaixaProducaoBusca(e.target.value);
                    setFaixaProducao(null);
                  }}
                  onFocus={() => setFaixaProducaoListaAberta(true)}
                  onBlur={() => {
                    // Atraso curto para o clique no item do menu vencer o blur do input
                    window.setTimeout(() => setFaixaProducaoListaAberta(false), 150);
                  }}
                />
                {faixaProducaoListaAberta && (
                  <div className="autocomplete-menu">
                    {faixasProducao.length === 0 ? (
                      <div className="autocomplete-empty">
                        Nenhuma faixa concedida com saldo restante — solicite numeração à SEAPI.
                      </div>
                    ) : resultadosFaixaProducao.length === 0 ? (
                      <div className="autocomplete-empty">
                        Nenhuma faixa encontrada para a busca "{faixaProducaoBusca.trim()}".
                      </div>
                    ) : (
                      resultadosFaixaProducao.map(({ faixa, saldo }) => (
                        <button
                          key={faixa.start}
                          type="button"
                          className="autocomplete-item"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            // Só seleciona a faixa — a quantidade NÃO é pré-preenchida;
                            // o operador digita (dentro do saldo restante exibido no item)
                            setFaixaProducao(faixa.start);
                            setFaixaProducaoBusca("");
                            setFaixaProducaoListaAberta(false);
                          }}
                        >
                          <span className="autocomplete-item-corpo">
                            <strong className="autocomplete-item-titulo">
                              <TagNumeroBrinco tipo={faixa.tipo} valor={faixa.start} /> até{" "}
                              <TagNumeroBrinco tipo={faixa.tipo} valor={faixa.end} />
                            </strong>
                            <small className="autocomplete-item-sub">
                              saldo restante{" "}
                              {saldo.toLocaleString("pt-BR")} de{" "}
                              {faixa.qty.toLocaleString("pt-BR")} brincos
                            </small>
                          </span>
                          <span className="autocomplete-rotulo">
                            {labelTipoBrinco(faixa.tipo)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </label>
            {faixaProducaoSel && (
              <div className="allocation-note">
                <Icon name="hash" size={16} />
                <div>
                  <span>FAIXA SELECIONADA — SALDO PARA PRODUZIR</span>
                  <strong>
                    <TagNumeroBrinco tipo={faixaProducaoSel.tipo} valor={faixaProducaoSel.start} />{" "}
                    até <TagNumeroBrinco tipo={faixaProducaoSel.tipo} valor={faixaProducaoSel.end} />
                  </strong>
                  <small>
                    {labelTipoBrinco(faixaProducaoSel.tipo)} · origem {faixaProducaoSel.origem} ·
                    saldo restante {saldoFaixaProducao.toLocaleString("pt-BR")} de{" "}
                    {faixaProducaoSel.qty.toLocaleString("pt-BR")} brincos
                  </small>
                </div>
                <button
                  type="button"
                  className="text-btn"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setFaixaProducao(null)}
                >
                  Trocar de faixa
                </button>
              </div>
            )}
            <label className="scan-input">
              <span>QUANTIDADE A PRODUZIR — ATÉ O SALDO RESTANTE DA FAIXA ESCOLHIDA</span>
              <div>
                <input
                  type="number"
                  min={1}
                  step="1"
                  max={saldoFaixaProducao}
                  value={qtdProducao}
                  onChange={(e) => setQtdProducao(e.target.value)}
                />
              </div>
            </label>
            {erroQtdProducao ? (
              <p className="form-error">
                <Icon name="alert" size={15} /> {erroQtdProducao}
              </p>
            ) : (
              faixaProducaoSel &&
              qtdProducaoValida &&
              qtdProducaoNum > saldoFaixaProducao && (
                <p className="form-error">
                  <Icon name="alert" size={15} /> A quantidade excede o saldo restante da faixa
                  selecionada ({saldoFaixaProducao.toLocaleString("pt-BR")} brincos) — produza até
                  esse limite, escolha outra faixa ou solicite nova faixa à SEAPI.
                </p>
              )
            )}
            {iniPreview && fimPreview && faixaProducaoSel && (
              <div className="allocation-note">
                <Icon name="box" />
                <div>
                  <span>SEGMENTO A CRIAR (PREVIEW)</span>
                  <strong>
                    <TagNumeroBrinco tipo={faixaProducaoSel.tipo} valor={iniPreview} /> até{" "}
                    <TagNumeroBrinco tipo={faixaProducaoSel.tipo} valor={fimPreview} />
                  </strong>
                  <span>
                    Do primeiro ponto não produzido da faixa — a faixa permanece "Distribuída" e
                    o saldo restante cai para{" "}
                    {(saldoFaixaProducao - qtdProducaoNum).toLocaleString("pt-BR")} brincos.
                  </span>
                </div>
              </div>
            )}
            <p className="modal-copy">
              Sempre antes de produzir é necessário que haja numeração — produzir por faixa
              consome o saldo restante da faixa escolhida e cria um segmento pronto com os
              números concretos; o envio consome os prontos.
            </p>
          </div>
          <div className="modal-actions">
            <button
              className="btn secondary"
              onClick={() => {
                setProducaoAberta(false);
                setFaixaProducao(null);
                setQtdProducao("");
                setFaixaProducaoBusca("");
                setFaixaProducaoListaAberta(false);
              }}
            >
              Cancelar
            </button>
            <button
              className="btn primary"
              disabled={
                !faixaProducaoSel ||
                !qtdProducaoValida ||
                !!erroQtdProducao ||
                qtdProducaoNum > saldoFaixaProducao
              }
              onClick={() => registrarProducao()}
            >
              Registrar produção
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}

export function RequestDetailPage() {
  const { requestId } = useParams();
  const context = useOutletContext<PrototypeContext>();
  const request = context.requests.find((item) => item.id === requestId);

  if (!request) {
    return (
      <section className="panel movement-not-found">
        <div className="empty">
          <div>
            <Icon name="alert" size={27} />
          </div>
          <strong>Solicitação não encontrada</strong>
          <span>O pedido informado não existe ou não está disponível para este perfil.</span>
          <Link className="btn secondary" to={`/${context.role}/solicitar`}>
            Voltar às solicitações
          </Link>
        </div>
      </section>
    );
  }

  const statusTone =
    request.status === "Atendida" ? "green" : request.status === "Recusada" ? "red" : "yellow";

  return (
    <>
      <div className="request-detail-actions">
        <Link className="back-link" to={`/${context.role}/solicitar`}>
          <span>←</span> Voltar às solicitações
        </Link>
        <Badge tone={statusTone}>{request.status}</Badge>
      </div>

      <section className="request-detail-summary">
        <div className="request-detail-icon">
          <Icon name="request" size={23} />
        </div>
        <div>
          <span>SOLICITAÇÃO DE BRINCOS</span>
          <h2>#PED-2026-{request.id}</h2>
          <p>
            Registrada em {request.date} · Última atualização em {request.updatedAt}
          </p>
        </div>
        <div className="request-detail-quantity">
          <strong>{request.quantity}</strong>
          <span>brincos solicitados</span>
        </div>
      </section>

      <div className="request-detail-grid">
        <section className="panel request-detail-panel">
          <div className="panel-head">
            <div>
              <h2>Dados da solicitação</h2>
              <p>Informações enviadas pela loja</p>
            </div>
          </div>
          <dl className="request-detail-list">
            <div>
              <dt>Solicitante</dt>
              <dd>Agropecuária Pampa Sul Ltda.</dd>
            </div>
            <div>
              <dt>Município</dt>
              <dd>Bagé/RS</dd>
            </div>
            <div>
              <dt>Quantidade</dt>
              <dd>{request.quantity} brincos</dd>
            </div>
            <div>
              <dt>Responsável</dt>
              <dd>Mariana Teixeira Oliveira</dd>
            </div>
            <div className="wide">
              <dt>Observação</dt>
              <dd>Reposição programada para atendimento aos produtores da região.</dd>
            </div>
          </dl>
        </section>

        <section className="panel request-detail-panel factory-request-panel">
          <div className="panel-head">
            <div>
              <h2>Atendimento da fábrica</h2>
              <p>Produção, embalagem e expedição</p>
            </div>
          </div>
          <dl className="request-detail-list">
            <div className="wide">
              <dt>Fábrica responsável</dt>
              <dd>{request.factory}</dd>
            </div>
            <div className="request-status-field">
              <dt>Situação</dt>
              <dd>
                <Badge tone={statusTone}>{request.status}</Badge>
              </dd>
            </div>
            {request.status === "Atendida" && (
              <>
                <div>
                  <dt>Caixas declaradas</dt>
                  <dd>2 caixas</dd>
                </div>
                <div>
                  <dt>Data do envio</dt>
                  <dd>02/06/2025</dd>
                </div>
              </>
            )}
            {request.status === "Recusada" && (
              <div className="wide request-refusal">
                <dt>Motivo da recusa</dt>
                <dd>Quantidade indisponível para o prazo solicitado.</dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      <section className="panel request-progress-panel">
        <div className="panel-head">
          <div>
            <h2>Andamento da solicitação</h2>
            <p>Eventos registrados entre a loja e a fábrica.</p>
          </div>
        </div>
        <div className="request-progress">
          <article className="done">
            <span className="request-progress-marker">
              <Icon name="check" size={15} />
            </span>
            <div>
              <span>{request.date} · 10:18</span>
              <strong>Solicitação enviada</strong>
              <p>Pedido registrado pela Agropecuária Pampa Sul.</p>
            </div>
          </article>
          <article className={request.status !== "Recusada" ? "done" : "rejected"}>
            <span className="request-progress-marker">
              <Icon name={request.status === "Recusada" ? "close" : "factory"} size={15} />
            </span>
            <div>
              <span>{request.updatedAt}</span>
              <strong>
                {request.status === "Recusada"
                  ? "Solicitação recusada"
                  : request.status === "Atendida"
                    ? "Produção concluída"
                    : "Aguardando atendimento da fábrica"}
              </strong>
              <p>
                {request.status === "Recusada"
                  ? "A fábrica informou indisponibilidade para o prazo."
                  : request.status === "Atendida"
                    ? "Brincos produzidos e organizados em caixas."
                    : "O pedido está na fila de produção da fábrica."}
              </p>
            </div>
          </article>
          {request.status === "Atendida" && (
            <article className="done">
              <span className="request-progress-marker">
                <Icon name="transfer" size={15} />
              </span>
              <div>
                <span>02/06/2025 · 16:42</span>
                <strong>Envio declarado</strong>
                <p>As caixas já podem ser recebidas pela loja com o leitor.</p>
              </div>
            </article>
          )}
        </div>
      </section>
    </>
  );
}

// Tela "Pedidos" do SOLICITANTE — COMPARTILHADA pelos papéis que pedem brincos (loja,
// prefeitura, cooperativa): "Meus pedidos" em primeiro plano + "Novo pedido" em modal.
// O titular/papel vem do contexto — cada ator vê os SEUS pedidos pela própria lente.
// Rodada 09/12/2026: aba "Meus pedidos" no layout FLAT da casa (sem o card encapsulador
// — padrão da Gestão de numeração e do Meus atendentes): filters-card (busca única por
// destino/tipo do brinco — live filtering — + status, com Limpar e badge de filtros
// ativos) e visão dupla cards × tabela com o toggle no header-actions (convenção da
// numeracao). Cards no grid-card canônico com acento/badge por status (verde Atendida,
// vermelho Recusada, amarelo Pendente) e chevron para o detalhe; tabela .data-table
// canônica com as MESMAS ações nas duas visões. Filtros e visão são UI local — não
// persistem (F5 volta ao padrão cards). A aba Recebimentos segue intocada
// (SecaoRecebimentosLeitura — compartilhada com outras telas).
// Acento e badge do card por status do pedido — mesmas cores dos tons de Badge da casa
// (badge-green/badge-red/badge-yellow).
const ACENTO_POR_STATUS: Record<RequestRecord["status"], string> = {
  Atendida: "linear-gradient(90deg, #2e7d32, #66bb6a)",
  Recusada: "linear-gradient(90deg, #aa393c, #e57373)",
  Pendente: "linear-gradient(90deg, #e65100, #ffb74d)",
};
const BADGE_POR_STATUS: Record<
  RequestRecord["status"],
  { background: string; color: string }
> = {
  Atendida: { background: "#e8f5e9", color: "#2e7d32" },
  Recusada: { background: "#fae5e5", color: "#aa393c" },
  Pendente: { background: "#fff3e0", color: "#e65100" },
};
function PedidosSolicitantePage({
  role,
  requests,
  onCreate,
  envios,
  boxes,
  recusarEnviosFabrica,
}: {
  role: Role;
  requests: RequestRecord[];
  onCreate: (quantity: number, factory: string, tipoBrinco?: string) => void;
  envios: EnvioTransito[];
  boxes: CaixaConferencia[];
  // CR-041/D-6a: recusa pós-envio pelo destinatário (motivo obrigatório — ERR-064)
  recusarEnviosFabrica: (
    ids: number[],
    motivo: string,
    origem: "DESTINATARIO" | "SEAPI",
  ) => { ok: boolean; erro?: string };
}) {
  const [abaPedidos, setAbaPedidos] = useState<"pedidos" | "recebimentos">("pedidos");
  const podeReceber = temRecebimentoPapel(role);
  const [qty, setQty] = useState(240);
  const [novoTipo, setNovoTipo] = useState<string>("INTERNACIONAL");
  const [destination, setDestination] = useState("Identifica Brasil S.A. — Porto Alegre/RS");
  const [novaAberta, setNovaAberta] = useState(false);
  const isSeapi = destination === SEAPI_LABEL;
  function enviar() {
    if (isSeapi) onCreate(qty, destination);
    else onCreate(qty, destination, novoTipo);
    setNovaAberta(false);
  }
  // Rodada 09/12/2026 — visão dupla (cards × tabela) + barra de filtros, copiadas da
  // Gestão de numeração (NumberingPage) e do painel de atendentes: UI local — não
  // persiste (F5 volta ao padrão cards). A busca ÚNICA casa o destino (fábrica/SEAPI) e
  // o tipo do brinco; o select de status deriva os valores reais dos pedidos do papel
  // ("Pendente" | "Atendida" | "Recusada"). O filtro aplica nas DUAS visões.
  const [viewMode, setViewMode] = useState<"cards" | "lista">("cards");
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("Todos os status");
  const statusPedidos = Array.from(new Set(requests.map((r) => r.status)));
  const pedidosFiltrados = requests.filter((r) => {
    if (filtroStatus !== "Todos os status" && r.status !== filtroStatus) return false;
    const q = busca.trim().toLowerCase();
    if (q) {
      const alvo = `${r.factory} ${r.tipoBrinco ? labelTipoBrinco(r.tipoBrinco) : ""}`.toLowerCase();
      if (!alvo.includes(q)) return false;
    }
    return true;
  });
  const activeFilterCount = [
    filtroStatus !== "Todos os status",
    busca.trim() !== "",
  ].filter(Boolean).length;
  function limparFiltros() {
    setBusca("");
    setFiltroStatus("Todos os status");
  }
  return (
    <div className="page-container">
      <section className="header">
        <h3>Pedidos</h3>
        <div className="header-actions">
          <button className="btn primary" onClick={() => setNovaAberta(true)}>
            <Icon name="plus" /> Novo pedido
          </button>
          {abaPedidos === "pedidos" && (
            <div className="layout-toggle">
              <button
                className={`layout-btn ${viewMode === "lista" ? "active" : ""}`}
                onClick={() => setViewMode("lista")}
                title="Tabela"
                aria-label="Visualização em tabela"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
                </svg>
              </button>
              <button
                className={`layout-btn ${viewMode === "cards" ? "active" : ""}`}
                onClick={() => setViewMode("cards")}
                title="Cards"
                aria-label="Visualização em cards"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
                </svg>
              </button>
            </div>
          )}
        </div>
      </section>
      {podeReceber && (
        <div className="dash-tabs" style={{ marginBottom: 14 }}>
          <button
            className={`dash-tab ${abaPedidos === "pedidos" ? "active" : ""}`}
            onClick={() => setAbaPedidos("pedidos")}
          >
            Meus pedidos
          </button>
          <button
            className={`dash-tab ${abaPedidos === "recebimentos" ? "active" : ""}`}
            onClick={() => setAbaPedidos("recebimentos")}
          >
            Recebimentos
          </button>
        </div>
      )}
      {abaPedidos === "pedidos" && (
        <>
          {/* Rodada 09/12/2026 — layout flat (sem o card encapsulador): o conteúdo senta
              direto no page-container após as dash-tabs, como na numeracao. O h3 do header
              + a aba já nomeiam a lista; a informação do antigo subtítulo vira dash-note. */}
          <div className="dash-note">
            <span>
              Seus pedidos de brincos à fábrica ou à SEAPI — acompanhe o atendimento pelo status.
            </span>
          </div>
          {requests.length > 0 && (
            <form className="filters-card" onSubmit={(e) => e.preventDefault()}>
              <div className="filters-header">
                <button type="button" className="filters-toggle" onClick={() => setFiltersExpanded((v) => !v)}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                    <path d={filtersExpanded ? "M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" : "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"}/>
                  </svg>
                  <span className="filters-title">Filtros</span>
                  {activeFilterCount > 0 && <span className="filter-count-badge">{activeFilterCount}</span>}
                </button>
                <div className="filters-header-actions">
                  <button type="button" className="btn-search" onClick={() => {}}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                    </svg>
                    Pesquisar
                  </button>
                  <button type="button" className="btn-clear" onClick={limparFiltros}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                    Limpar
                  </button>
                </div>
              </div>
              {filtersExpanded && (
                <div className="filters-body">
                  <div className="filter-row filter-row--full">
                    <div className="search-field filter-field">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                      </svg>
                      <input
                        placeholder="Buscar por destino ou tipo de brinco..."
                        value={busca}
                        onChange={(e) => setBusca(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="filter-row">
                    <select
                      className="filter-field"
                      value={filtroStatus}
                      onChange={(e) => setFiltroStatus(e.target.value)}
                      aria-label="Filtrar por status do pedido"
                    >
                      <option>Todos os status</option>
                      {statusPedidos.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </form>
          )}
          {requests.length === 0 ? (
            // Lista sem pedidos — o texto orienta o Novo pedido (mesma regra do painel
            // de atendentes: sem filtros quando não há o que filtrar).
            <p className="modal-copy" style={{ padding: "0 0 14px" }}>
              Nenhum pedido registrado — use o botão "Novo pedido" acima.
            </p>
          ) : pedidosFiltrados.length === 0 ? (
            // Estado vazio HONESTO da busca — distinto do vazio de lista: há pedidos,
            // mas nenhum casa com os filtros ativos.
            <p className="modal-copy" style={{ padding: "0 0 14px" }}>
              Nenhum pedido encontrado para a busca
            </p>
          ) : viewMode === "lista" ? (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  {/* Rodada 10/12/2026 — coluna "Pedido" removida: o identificador não diz
                      nada ao solicitante na tabela; vive no detalhe (o chevron de Ações
                      navega com o id preservado no aria-label/title e na URL). */}
                  <tr>
                    <th>Destino</th>
                    <th>Tipo</th>
                    <th>Quantidade</th>
                    <th>Solicitado em</th>
                    <th>Status</th>
                    <th className="th-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {pedidosFiltrados.map((r) => (
                    <tr key={r.id}>
                      <td>{r.factory}</td>
                      <td>
                        {r.tipoBrinco
                          ? labelTipoBrinco(r.tipoBrinco)
                          : "Definido pela SEAPI no atendimento"}
                      </td>
                      <td>{r.quantity.toLocaleString("pt-BR")}</td>
                      <td>{r.date}</td>
                      <td>
                        <Badge
                          tone={
                            r.status === "Atendida"
                              ? "green"
                              : r.status === "Recusada"
                                ? "red"
                                : "yellow"
                          }
                        >
                          {r.status}
                        </Badge>
                      </td>
                      <td className="td-actions">
                        <div className="action-cell">
                          <Link
                            className="icon-btn"
                            to={`/${role}/solicitar/${r.id}`}
                            aria-label={`Ver detalhes da solicitação #PED-2026-${r.id}`}
                            title="Ver detalhes da solicitação"
                          >
                            <Icon name="chevron" size={16} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            // Visão cards no padrão canônico da casa (.grid-cards > .grid-card, como a
            // numeracao e o Meus atendentes): acento com gradiente + badge por status no
            // header, título = destino, divider e info-rows com ícone (tipo, solicitação,
            // quantidade); chevron no header navega ao detalhe.
            <div className="grid-cards">
              {pedidosFiltrados.map((r) => (
                <div key={r.id} className="grid-card">
                  <div
                    className="grid-card-accent"
                    style={{ background: ACENTO_POR_STATUS[r.status] }}
                  />
                  <div className="grid-card-body">
                    <div className="grid-card-header">
                      <span className="categoria-badge" style={BADGE_POR_STATUS[r.status]}>
                        {r.status}
                      </span>
                      <Link
                        className="grid-card-btn"
                        to={`/${role}/solicitar/${r.id}`}
                        aria-label={`Ver detalhes da solicitação #PED-2026-${r.id}`}
                        title="Ver detalhes da solicitação"
                      >
                        <Icon name="chevron" size={18} />
                      </Link>
                    </div>
                    <div className="grid-card-title">{r.factory}</div>
                    <div className="grid-card-divider" />
                    <div className="grid-card-info">
                      <div className="grid-card-info-row">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.83z"/><line x1="7" y1="7" x2="7.01" y2="7"/>
                        </svg>
                        <span>
                          Tipo:{" "}
                          <strong>
                            {r.tipoBrinco
                              ? labelTipoBrinco(r.tipoBrinco)
                              : "Definido pela SEAPI no atendimento"}
                          </strong>
                        </span>
                      </div>
                      <div className="grid-card-info-row">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                        </svg>
                        <span>Solicitado em: <strong>{r.date}</strong></span>
                      </div>
                      <div className="grid-card-info-row">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>
                        </svg>
                        <span>Quantidade: <strong>{r.quantity.toLocaleString("pt-BR")} brincos</strong></span>
                      </div>
                    </div>
                    <div className="grid-card-footer">
                      <div className="grid-card-tag">
                        <span className="tag-label">Pedido</span>
                        <span className="tag-value">#PED-2026-{r.id}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {podeReceber && abaPedidos === "recebimentos" && (
        <SecaoRecebimentosLeitura
          role={role}
          // Visão do solicitante: o destino é sempre o próprio ator — sem a coluna Destino
          mostrarDestino={false}
          // CR-041/D-4 — fonte NOVA: o lançamento em trânsito da FÁBRICA destinado ao
          // titular logado (antes: fatia própria de envios a caminho). O destinatário
          // recusa na chegada (D-6a — motivo obrigatório).
          envios={enviosFabricaDoTitular(envios, role)}
          boxes={boxes}
          recusar={(envioId, motivo) =>
            recusarEnviosFabrica([envioId], motivo, "DESTINATARIO")
          }
        />
      )}

      {novaAberta && (
        <ModalShell
          title="Novo pedido"
          subtitle={
            isSeapi
              ? "Informe a quantidade necessária — a SEAPI fabricará com faixa dedicada."
              : "Informe a fábrica e a quantidade necessária."
          }
          onClose={() => setNovaAberta(false)}
        >
          <div className="modal-body form-grid">
            <label className="wide">
              <span>{isSeapi ? "Solicitar diretamente à SEAPI" : "Fábrica habilitada"}</span>
              <select value={destination} onChange={(e) => setDestination(e.target.value)}>
                <option>Identifica Brasil S.A. — Porto Alegre/RS</option>
                <option>Brinco Sul Indústria Ltda. — Caxias do Sul/RS</option>
                <option>{SEAPI_LABEL}</option>
              </select>
            </label>
            {!isSeapi && (
              <label className="wide">
                <span>TIPO DO BRINCO</span>
                <div>
                  <select value={novoTipo} onChange={(e) => setNovoTipo(e.target.value)}>
                    {TIPOS_BRINCO
                      .map((e) => (
                        <option key={e.codigo} value={e.codigo}>
                          {e.descricao}
                        </option>
                      ))}
                  </select>
                </div>
              </label>
            )}
            <label className="wide">
              <span>Quantidade de brincos</span>
              <input
                type="number"
                min="1"
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
              />
              {qty <= 0 && (
                <small className="field-error">Informe uma quantidade maior que zero.</small>
              )}
            </label>
            <label className="wide">
              <span>Observação</span>
              <textarea placeholder="Opcional" />
            </label>
            {isSeapi && (
              <div className="seapi-flow-note">
                <Icon name="factory" size={15} />
                <p>
                  <strong>
                    Você pode pedir brincos diretamente à SEAPI.</strong> Ao atender,
                  a SEAPI decide o tipo de brinco, escolhe a fábrica e o sistema gera
                  automaticamente uma <strong>faixa dedicada ao seu pedido</strong> — os
                  brincos fabricados chegam direto ao seu estoque, com confirmação pela
                  leitura do código de barras.
                </p>
              </div>
            )}
          </div>
          <div className="request-submit">
            <p>
              <Icon name="alert" />
              {isSeapi
                ? " A SEAPI receberá a solicitação imediatamente."
                : " A fábrica receberá a solicitação imediatamente."}
            </p>
            <button className="btn primary" disabled={qty <= 0} onClick={enviar}>
              Enviar pedido
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}

function TransferModal({ close, finish }: { close: () => void; finish: (m: string) => void }) {
  const [dest, setDest] = useState("");
  return (
    <ModalShell
      title="Transferir brincos"
      subtitle="A custódia será alterada após a confirmação."
      onClose={close}
    >
      <div className="modal-body">
        <div className="movement-summary">
          <span>FAIXA SELECIONADA</span>
          <strong>
            {formatarCodigoRecebimento("076210077200001")} a {formatarCodigoRecebimento("076210077200240")}
          </strong>
          <small>240 brincos disponíveis</small>
        </div>
        <label className="field">
          <span>Destino da transferência</span>
          <select value={dest} onChange={(e) => setDest(e.target.value)}>
            <option value="">Selecione um estocador...</option>
            <option>Antônio Carlos Silveira — PF</option>
            <option>Comercial Rural Tradição Ltda. — PJ</option>
            <option>Depósito central SEAPI</option>
          </select>
        </label>
        <div className="warning-box">
          <Icon name="alert" />
          <p>
            <strong>Confirme o destinatário</strong>Esta ação transfere a custódia da faixa inteira
            e gera um lançamento auditável.
          </p>
        </div>
      </div>
      <div className="modal-actions">
        <button className="btn secondary" onClick={close}>
          Cancelar
        </button>
        <button
          className="btn primary"
          disabled={!dest}
          onClick={() =>
            finish("Transferência concluída. O estoque do destinatário foi atualizado.")
          }
        >
          Confirmar transferência
        </button>
      </div>
    </ModalShell>
  );
}

function LossModal({
  close,
  finish,
  exigeLeitor,
}: {
  close: () => void;
  finish: (m: string) => void;
  exigeLeitor?: boolean;
}) {
  const [reason, setReason] = useState("");
  // Flag ORIGEM da matriz (CR-033): os modais existentes também honram a regra — o registro
  // só confirma depois da leitura pelo leitor (simulada na demo); entrada manual não basta.
  const [lido, setLido] = useState(false);
  return (
    <ModalShell
      title="Registrar perda"
      subtitle="Sem destinatário — o brinco fica na sua custódia, marcado como Perdido."
      onClose={close}
    >
      <div className="modal-body">
        <div className="warning-box">
          <Icon name="alert" />
          <div>
            <strong>A custódia não fecha</strong>
            <span>
              Os brincos informados ficam MARCADOS como Perdidos na sua custódia — fora de
              venda, transferência e envio até serem encontrados ou cancelados. Encontrou?
              Confirme o achado no estoque e ele volta a Disponível.
            </span>
          </div>
        </div>
        {exigeLeitor && (
          <>
            <div className="info-note" style={{ borderColor: "#8b6ce0" }}>
              <Icon name="scan" size={16} />
              <span>
                <Badge tone="purple">Leitor exigido pela matriz</Badge> A célula Enviar do seu
                perfil (Perda · Enviar) exige a leitura do brinco eletrônico — a leitura do leitor
                (HID) deve cobrir os brincos antes da confirmação; use{" "}
                <strong>Simular leitura</strong> para demonstrar.
              </span>
            </div>
            <div className="envio-status" style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Badge tone={lido ? "green" : "yellow"}>{lido ? "Leitura recebida" : "Aguardando o leitor…"}</Badge>
              <button className="btn secondary" onClick={() => setLido(true)}>
                <Icon name="scan" size={14} /> Simular leitura
              </button>
            </div>
          </>
        )}
        <label className="field">
          <span>Justificativa obrigatória</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Descreva as circunstâncias da perda..."
            maxLength={300}
          />
          <small>{reason.length}/300 caracteres</small>
        </label>
      </div>
      <div className="modal-actions">
        <button className="btn secondary" onClick={close}>
          Cancelar
        </button>
        <button
          className="btn danger"
          disabled={!reason.trim() || (exigeLeitor === true && !lido)}
          onClick={() =>
            finish(
              "Perda registrada — os brincos ficam marcados como Perdidos na sua custódia, com a justificativa na trilha. Encontrou? O achado devolve o brinco à disposição.",
            )
          }
        >
          Confirmar registro de perda
        </button>
      </div>
    </ModalShell>
  );
}

// CR-045 (D-3) — formulário do CANCELADO (perda definitiva): seleção das pieces
// Disponíveis OU Perdidas da custódia do declarante, agrupadas por tipo do brinco,
// com justificativa obrigatória e validação pela célula Cancelado · Enviar da matriz
// (mesmo mecanismo de entrada da Perda — o bloqueio é honesto: mensagem cita a matriz).
// A confirmação FECHA a custódia de cada piece selecionada (fecha-sem-abrir — sem
// recebimento, sem volta) e devolve ao chamador os dados do lançamento para o histórico.
function CanceladoModal({
  close,
  finish,
  regras,
  perfil,
  ator,
}: {
  close: () => void;
  finish: (resultado: { qtd: number; items: string; motivo: string; mensagem: string }) => void;
  regras: Record<string, PerfilRegras>;
  perfil: string;
  ator: string;
}) {
  const [motivo, setMotivo] = useState("");
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const celularAberta = podeDeclararCancelado(perfil, regras);
  // Pieces da custódia do declarante elegíveis ao cancelamento: Disponíveis OU Perdidas
  // (não aplicados, não reservadas em trânsito — RN-033), agrupadas por tipo do brinco.
  const elegiveis = Object.entries(faixaPieces)
    .flatMap(([faixaStart, pieces]) =>
      pieces
        .filter(
          (p) =>
            !p.reservada &&
            !p.note.includes("aplicados") &&
            mesmoTitular(p.titular, ator),
        )
        .map((p) => ({ ...p, faixaStart })),
    )
    .sort((a, b) => (a.s1 < b.s1 ? -1 : a.s1 > b.s1 ? 1 : 0));
  const porTipo = [
    { tipo: "INTERNACIONAL (076)", prefixo: "076", pecas: elegiveis.filter((p) => p.s1.startsWith("076")) },
    { tipo: "Nacional · SISBOV (105)", prefixo: "105", pecas: elegiveis.filter((p) => p.s1.startsWith("105")) },
  ].filter((g) => g.pecas.length > 0);
  const qtdSelecionada = elegiveis
    .filter((p) => selecionadas.includes(p.s1))
    .reduce((t, p) => t + p.qty, 0);
  const perdidasSelecionadas = elegiveis.filter(
    (p) => selecionadas.includes(p.s1) && p.perdida,
  ).length;
  function alternar(s1: string) {
    setSelecionadas((cur) =>
      cur.includes(s1) ? cur.filter((c) => c !== s1) : [...cur, s1],
    );
    setErro("");
  }
  function confirmar() {
    if (!celularAberta) {
      setErro(
        "A célula Cancelado · Enviar do seu perfil está bloqueada na matriz de regras — o cancelamento não está disponível para este perfil. A SEAPI pode abri-la em Perfis e regras de fluxo (efeito prospectivo).",
      );
      return;
    }
    if (selecionadas.length === 0) {
      setErro("Selecione ao menos uma faixa/intervalo da sua custódia para cancelar.");
      return;
    }
    if (!motivo.trim()) {
      setErro("A justificativa é obrigatória — o cancelamento é definitivo e fica na trilha.");
      return;
    }
    const alvos = elegiveis.filter((p) => selecionadas.includes(p.s1));
    let qtd = 0;
    const trechos: string[] = [];
    for (const p of alvos) {
      const cancelados = cancelarCustodiaDefinitiva(ator, p.s1, p.s2);
      qtd += cancelados;
      trechos.push(`${p.s1} a ${p.s2}`);
    }
    finish({
      qtd,
      items: trechos.join(" · "),
      motivo: motivo.trim(),
      mensagem:
        `Cancelado registrado — ${qtd.toLocaleString("pt-BR")} brincos saem DEFINITIVAMENTE de circulação, com a justificativa na trilha.` +
        (perdidasSelecionadas > 0
          ? ` ${perdidasSelecionadas === 1 ? "Intervalo perdido incluído" : `${perdidasSelecionadas} intervalos perdidos incluídos`} — o cancelamento fechou o estado Perdido.`
          : ""),
    });
  }
  return (
    <ModalShell
      title="Declarar cancelado"
      subtitle="A perda definitiva — o brinco sai de circulação para sempre."
      onClose={close}
    >
      <div className="modal-body">
        <div className="danger-banner">
          <Icon name="alert" />
          <div>
            <strong>Atenção: saída definitiva</strong>
            <span>
              O cancelamento fecha a custódia dos brincos selecionados — sem recebimento e sem
              volta. Use para brincos irrecuperáveis, inclusive os em estado Perdido que não
              foram encontrados.
            </span>
          </div>
        </div>
        {!celularAberta && (
          <div className="warning-box">
            <Icon name="alert" />
            <div>
              <strong>Célula bloqueada na matriz</strong>
              <span>
                A célula Cancelado · Enviar do seu perfil está bloqueada — a declaração não
                executa. A SEAPI pode abrir a regra em Perfis e regras de fluxo (efeito
                prospectivo).
              </span>
            </div>
          </div>
        )}
        <div className="field">
          <span>Brincos da sua custódia — Disponíveis ou Perdidos</span>
          {porTipo.length === 0 ? (
            <p className="aging-note" style={{ padding: "8px 0" }}>
              Nenhum brinco elegível na sua custódia — só é cancelável o que está Disponível ou
              Perdido sob a sua posse.
            </p>
          ) : (
            porTipo.map((grupo) => (
              <div key={grupo.prefixo} style={{ marginBottom: 10 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: "#59697c",
                    margin: "6px 0 4px",
                  }}
                >
                  {grupo.tipo} · {grupo.pecas.length}{" "}
                  {grupo.pecas.length === 1 ? "intervalo" : "intervalos"}
                </div>
                {grupo.pecas.map((p) => {
                  const marcada = selecionadas.includes(p.s1);
                  return (
                    <label
                      key={p.s1}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 8px",
                        borderRadius: 8,
                        cursor: "pointer",
                        background: marcada ? "#eef4ee" : "transparent",
                      }}
                    >
                      <input type="checkbox" checked={marcada} onChange={() => alternar(p.s1)} />
                      <span style={{ flex: 1 }}>
                        <strong style={{ fontFamily: "monospace" }}>
                          {formatarCodigoRecebimento(p.s1)} a {formatarCodigoRecebimento(p.s2)}
                        </strong>
                        <small style={{ display: "block", color: "#59697c" }}>
                          {p.qty.toLocaleString("pt-BR")} brincos · {p.note}
                        </small>
                      </span>
                      <Badge tone={p.perdida ? "yellow" : "green"}>
                        {p.perdida ? "Perdido" : "Disponível"}
                      </Badge>
                    </label>
                  );
                })}
              </div>
            ))
          )}
          <small>
            {qtdSelecionada > 0
              ? `${qtdSelecionada.toLocaleString("pt-BR")} brincos selecionados`
              : "Nenhum brinco selecionado"}
          </small>
        </div>
        <label className="field">
          <span>Justificativa obrigatória</span>
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Informe o motivo e o processo administrativo — o cancelamento é definitivo..."
            maxLength={300}
          />
          <small>{motivo.length}/300 caracteres · permanente e auditável</small>
        </label>
        {erro && (
          <div className="warning-box">
            <Icon name="alert" />
            <div>
              <strong>Não foi possível declarar</strong>
              <span>{erro}</span>
            </div>
          </div>
        )}
      </div>
      <div className="modal-actions">
        <button className="btn secondary" onClick={close}>
          Cancelar
        </button>
        <button
          className="btn danger"
          disabled={
            selecionadas.length === 0 || !motivo.trim() || qtdSelecionada === 0
          }
          title={
            selecionadas.length === 0
              ? "Selecione os brincos a cancelar"
              : !motivo.trim()
                ? "A justificativa é obrigatória"
                : "Fecha a custódia dos brincos selecionados — definitivo"
          }
          onClick={confirmar}
        >
          Confirmar cancelamento
        </button>
      </div>
    </ModalShell>
  );
}

function ReverseModal({
  close,
  finish,
  exigeLeitor,
}: {
  close: () => void;
  finish: () => void;
  exigeLeitor?: boolean;
}) {
  // Flag ORIGEM da matriz (CR-033): a devolução declarada num perfil com a célula Enviar
  // sinalizada só confirma pela leitura do leitor (simulada na demo)
  const [lido, setLido] = useState(false);
  return (
    <ModalShell
      title="Devolver lançamento"
      subtitle="Um novo lançamento será criado e vinculado ao original."
      onClose={close}
    >
      <div className="modal-body">
        <div className="movement-summary">
          <span>LANÇAMENTO ORIGINAL</span>
          <strong>#LAN-2025-1841 · Venda</strong>
          <small>12 brincos · João Pedro Fagundes</small>
        </div>
        {exigeLeitor && (
          <>
            <div className="info-note" style={{ borderColor: "#8b6ce0" }}>
              <Icon name="scan" size={16} />
              <span>
                <Badge tone="purple">Leitor exigido pela matriz</Badge> A célula Enviar do seu
                perfil (Devolução · Enviar) exige a leitura do brinco eletrônico — a leitura deve
                cobrir os brincos a devolver antes da confirmação; use{" "}
                <strong>Simular leitura</strong> para demonstrar (RN-012).
              </span>
            </div>
            <div className="envio-status" style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Badge tone={lido ? "green" : "yellow"}>{lido ? "Leitura recebida" : "Aguardando o leitor…"}</Badge>
              <button className="btn secondary" onClick={() => setLido(true)}>
                <Icon name="scan" size={14} /> Simular leitura
              </button>
            </div>
          </>
        )}
        <div className="success-banner">
          <Icon name="check" />
          <div>
            <strong>Brincos elegíveis para devolução</strong>
            <span>Nenhum dos 12 brincos foi utilizado pelo produtor.</span>
          </div>
        </div>
        <p className="modal-copy">
          Ao confirmar, a custódia retornará à Agropecuária Pampa Sul e o vínculo com a venda
          original será preservado.
        </p>
      </div>
      <div className="modal-actions">
        <button className="btn secondary" onClick={close}>
          Cancelar
        </button>
        <button className="btn primary" disabled={exigeLeitor === true && !lido} onClick={finish}>
          Confirmar devolução
        </button>
      </div>
    </ModalShell>
  );
}

function VoidModal({ close, finish }: { close: () => void; finish: () => void }) {
  const [reason, setReason] = useState("");
  return (
    <ModalShell
      title="Estornar lançamento"
      subtitle="Ação exclusiva da fiscalização SEAPI."
      onClose={close}
    >
      <div className="modal-body">
        <div className="danger-banner">
          <Icon name="alert" />
          <div>
            <strong>Há brincos já utilizados</strong>
            <span>
              O estorno administrativo corrigirá a cadeia de custódia sem apagar o histórico.
            </span>
          </div>
        </div>
        <label className="field">
          <span>Justificativa obrigatória para o estorno</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Informe o motivo e a referência do processo administrativo..."
          />
          <small>Esta informação será permanente e auditável.</small>
        </label>
      </div>
      <div className="modal-actions">
        <button className="btn secondary" onClick={close}>
          Cancelar
        </button>
        <button className="btn danger" disabled={!reason.trim()} onClick={finish}>
          Confirmar estorno
        </button>
      </div>
    </ModalShell>
  );
}
