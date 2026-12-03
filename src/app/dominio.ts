// dominio.ts — FONTE ÚNICA dos tipos de ator e do contexto derivado das regras de perfis.
// Centraliza o que antes estava espalhado pelo Prototype.tsx: catálogo de papéis (antes
// `roles`), papel → perfil da matriz (antes `perfilPorRole`), papel → ator titular (antes
// `atorPorRole`), papéis com recebimento (antes `PAPEIS_COM_RECEBIMENTO`) e os helpers
// derivados da matriz (`movimentosEnvioDoPerfil`, `leitorExigidoNaOrigem`,
// `leitorExigidoNoDestino`, `candidatosDestino`). Prototype.tsx importa TUDO daqui sob os
// mesmos nomes — os call sites existentes não mudam; nada de lista paralela.

// ─────────────────────────────────────────────────────────────────────────────
// Tipos fundamentais (movidos do Prototype.tsx — única definição)
// ─────────────────────────────────────────────────────────────────────────────

export type Role =
  | "seapi"
  | "loja"
  | "pf"
  | "prefeitura"
  | "cooperativa"
  | "ida"
  | "posto"
  | "fabrica"
  | "produtor";

// Postura padrão (RN-012): sem restrição registrada = fluxo livre com qualquer titular
export type RegraFluxo = {
  tipo: "LIVRE" | "BLOQUEIO" | "ESCOPO";
  alvos?: string[];
  aprovacao?: { aprovador: "SEAPI" | "DESTINO" } | null;
  // Flag por célula (mesmo modelo do APROVACAO), nos DOIS lados da matriz (CR-033):
  // · lado DESTINO (Receber) — o recebimento do perfil exige leitura do brinco eletrônico
  //   (entrada manual desabilitada na tela de Recebimento do perfil);
  // · lado ORIGEM (Enviar) — a declaração do envio exige leitura (entrada manual desabilitada
  //   na tela Enviar brincos e nas telas dedicadas — a matriz não pode ser contornada).
  // BLOQUEIO prevalece (célula bloqueada nem abre); na Venda/ORIGEM o flag é redundante —
  // a venda já exige leitura individual (RN-009).
  exigeLeitor?: boolean;
};

export type PerfilRegras = Record<string, { origem: RegraFluxo; destino: RegraFluxo }>;

export type PerfilCatalogo = { code: string; desc: string; holders: number; label?: string };

// Movimentos regulados pela matriz de custódia (RN-012) — uma linha, única definição
export const perfilMovimentos = [
  "Abastecimento",
  "Venda",
  "Transferência",
  "Devolução",
  "Perda",
  "Animal Identificado",
  "Estorno",
];

// ─────────────────────────────────────────────────────────────────────────────
// Rótulos de exibição por perfil (decisão do operador 25/11/2026 — ADR-026): o código
// canônico do banco (tabela SDA_CREDENCIADO do legado) permanece CREDENCIADO; a UI mostra
// "Habilitado". Única tabela de rótulos — labelPerfil é a porta de entrada.
// ─────────────────────────────────────────────────────────────────────────────

export const perfilLabel: Record<string, string> = {
  CREDENCIADO: "Habilitado",
  LOJA_AGROPECUARIA: "Loja Agropecuária",
  PREFEITURA: "Prefeitura",
  COOPERATIVA_LEITE: "Cooperativa de Leite",
  INSPETORIA: "Inspetoria de Defesa Agropecuária (IDA)",
  POSTO: "Escritório de Defesa Agropecuária (EDA)",
  SEAPI: "SEAPI",
  FABRICA: "Fábrica de brincos",
  PRODUTOR: "Produtor",
};

export function labelPerfil(code: string) {
  return perfilLabel[code] ?? code;
}

// ─────────────────────────────────────────────────────────────────────────────
// CATÁLOGO ÚNICO DE TIPOS DE ATOR — cada tipo amarra o papel (rota/sidebar) ao perfil da
// matriz, ao ator titular (quem decide/recebe na Central de Pendências) e aos rótulos de
// exibição. Todas as estruturas derivadas (perfilPorRole, atorPorRole,
// PAPEIS_COM_RECEBIMENTO, o select "TIPO DE ATOR SOLICITANTE", os compradores da venda)
// derivam DAQUI — editar o catálogo propaga para todo o protótipo.
// ─────────────────────────────────────────────────────────────────────────────

export type TipoAtor = {
  /** Papel logado — segmento da rota (/:role) e chave do menu */
  id: Role;
  /** Código do perfil na matriz RN-012 (chave de regras / PerfilRegras) */
  perfil: string;
  /** Rótulo canônico do perfil (perfilLabel) — usado em dropdowns e badges */
  perfilLabel: string;
  /** Rótulo de exibição do papel (sidebar "Visualizando como", card PERFILE ATIVO) */
  label: string;
  /** Identificação do titular para exibição (detail do card do papel) */
  detail: string;
  /** Nome canônico do ator titular — quem decide/recebe (Central de Pendências, lançamentos) */
  ator: string;
  /** O papel tem a página de Recebimento válida (guarda de rota — refinamento 03/12) */
  recebe: boolean;
};

export const TIPOS_ATOR: TipoAtor[] = [
  {
    id: "seapi",
    perfil: "SEAPI",
    perfilLabel: perfilLabel.SEAPI,
    label: "SEAPI",
    detail: "Fiscal estadual",
    ator: "SEAPI",
    recebe: true,
  },
  {
    id: "loja",
    perfil: "LOJA_AGROPECUARIA",
    perfilLabel: perfilLabel.LOJA_AGROPECUARIA,
    label: "Atendente de agropecuária",
    detail: "Marina Duarte · Pampa Sul Ltda.",
    ator: "Agropecuária Pampa Sul Ltda.",
    recebe: true,
  },
  {
    id: "pf",
    perfil: "CREDENCIADO",
    perfilLabel: perfilLabel.CREDENCIADO,
    label: "Habilitado (credenciado)",
    detail: "Antônio C. Silveira",
    ator: "Antônio Carlos Silveira",
    recebe: true,
  },
  {
    id: "prefeitura",
    perfil: "PREFEITURA",
    perfilLabel: perfilLabel.PREFEITURA,
    label: "Estocador municipal",
    detail: "Prefeitura de Bagé",
    ator: "Prefeitura Municipal de Bagé",
    recebe: true,
  },
  {
    id: "cooperativa",
    perfil: "COOPERATIVA_LEITE",
    perfilLabel: perfilLabel.COOPERATIVA_LEITE,
    label: "Integradora de leite",
    detail: "Cooperativa Vale do Verde",
    ator: "Cooperativa Agropecuária Vale do Verde",
    recebe: true,
  },
  {
    id: "ida",
    perfil: "INSPETORIA",
    perfilLabel: perfilLabel.INSPETORIA,
    label: "Inspetoria (IDA)",
    detail: "Fiscal estadual · Inspetoria de Bagé",
    ator: "Inspetoria de Defesa Agropecuária — Região Sul",
    recebe: true,
  },
  {
    id: "posto",
    perfil: "POSTO",
    perfilLabel: perfilLabel.POSTO,
    label: "Escritório (EDA)",
    detail: "Atendente · EDA Hulha Negra",
    ator: "Escritório de Defesa Agropecuária — Caxias do Sul",
    recebe: true,
  },
  {
    id: "fabrica",
    perfil: "FABRICA",
    perfilLabel: perfilLabel.FABRICA,
    label: "Fábrica de brincos",
    detail: "Identifica Brasil S.A.",
    ator: "Fábrica de Brincos Oficiais RS Ltda.",
    recebe: false,
  },
  {
    id: "produtor",
    perfil: "PRODUTOR",
    perfilLabel: perfilLabel.PRODUTOR,
    label: "Produtor rural",
    detail: "João Pedro Fagundes",
    ator: "João Pedro Fagundes",
    recebe: false,
  },
];

// Estruturas derivadas do catálogo — as antigas constantes do Prototype.tsx (mesmos nomes,
// mesmos conteúdos; Prototype.tsx importa daqui e os call sites ficam intocados).

/** Papel logado → código do perfil na matriz RN-012 — chave da modularização por papel (RN-033) */
export const perfilPorRole: Record<Role, string> = Object.fromEntries(
  TIPOS_ATOR.map((t) => [t.id, t.perfil]),
) as Record<Role, string>;

/** Ator titular de cada role — usado pela Central de Pendências (quem logado decide/recebe) */
export const atorPorRole: Record<Role, string> = Object.fromEntries(
  TIPOS_ATOR.map((t) => [t.id, t.ator]),
) as Record<Role, string>;

/** Papéis com a página de Recebimento válida (refinamento 03/12 — acesso via "Novo lançamento") */
export const PAPEIS_COM_RECEBIMENTO: Role[] = TIPOS_ATOR.filter((t) => t.recebe).map((t) => t.id);

// ─────────────────────────────────────────────────────────────────────────────
// Consultas por contexto — derivadas SEMPRE da matriz vigente (nada hardcoded: o seed
// muda, a lista muda — padrão PERFIS §2)
// ─────────────────────────────────────────────────────────────────────────────

// Lançamentos com ORIGEM ≠ BLOQUEIO na matriz do perfil — os tipos que o papel pode ENVIAR
// (RN-033: derivação pelo papel; sem restrição registrada = LIVRE). Abastecimento (origem é a
// fábrica) e Estorno (exclusivo da SEAPI na matriz) nunca aparecem para estocadores.
export function movimentosEnvioDoPerfil(
  perfil: string,
  regras: Record<string, PerfilRegras>,
): string[] {
  return perfilMovimentos
    .filter((m) => m !== "Abastecimento" && m !== "Estorno")
    .filter((m) => (regras[perfil]?.[m]?.origem?.tipo ?? "LIVRE") !== "BLOQUEIO");
}

// Flag ORIGEM do perfil (CR-033): a célula Enviar do lançamento exige leitura do brinco —
// a declaração do envio opera em modo leitor (entrada manual bloqueada). BLOQUEIO prevalece
// (a tela nem abre para o lançamento — ausente do acesso, RN-033).
export function leitorExigidoNaOrigem(
  perfil: string,
  movimento: string,
  regras: Record<string, PerfilRegras>,
): boolean {
  const regra = regras[perfil]?.[movimento]?.origem;
  return !!regra && regra.tipo !== "BLOQUEIO" && !!regra.exigeLeitor;
}

// Flag DESTINO do perfil (mesmo modelo do CR-033, lado Receber): o recebimento do lançamento
// exige leitura — a tela de Recebimento do perfil opera em modo leitor (entrada manual
// bloqueada). BLOQUEIO prevalece (recebimento indisponível — ausente do acesso, RN-033).
export function leitorExigidoNoDestino(
  perfil: string,
  movimento: string,
  regras: Record<string, PerfilRegras>,
): boolean {
  const regra = regras[perfil]?.[movimento]?.destino;
  return !!regra && regra.tipo !== "BLOQUEIO" && !!regra.exigeLeitor;
}

// Candidatos de destino da declaração = interseção dos dois lados (RN-033): alvos do ESCOPO
// da origem × DESTINO de cada candidato (não BLOQUEIO; ESCOPO com o remetente nos alvos).
// Nada hardcoded: o seed muda, a lista muda (padrão da tela de venda — PERFIS §2).
export function candidatosDestino(
  perfil: string,
  movimento: string,
  regras: Record<string, PerfilRegras>,
): string[] {
  const origem = regras[perfil]?.[movimento]?.origem;
  if (!origem || origem.tipo === "BLOQUEIO") return [];
  return Object.keys(regras)
    .filter((c) => c !== perfil && c !== "FABRICA")
    .filter((c) => origem.tipo !== "ESCOPO" || (origem.alvos ?? []).includes(c))
    .filter((c) => {
      const destino = regras[c]?.[movimento]?.destino;
      if (!destino || destino.tipo === "LIVRE") return true;
      if (destino.tipo === "BLOQUEIO") return false;
      return (destino.alvos ?? []).includes(perfil);
    })
    .map(labelPerfil);
}

// "Envio" disponível para o papel? (RN-033/CR-013: fábrica declara pelo fluxo próprio —
// ENVIO_FABRICA — e fica fora da declaração comum; sem movimento livre = sem envio)
export function podeEnviarPapel(role: Role, regras: Record<string, PerfilRegras>): boolean {
  return (
    role !== "fabrica" && movimentosEnvioDoPerfil(perfilPorRole[role], regras).length > 0
  );
}

// "Recebimento" válido para o papel? (página saiu do menu no refinamento 03/12, mas segue
// acessível pelo dropdown "Novo lançamento" — guarda de rota)
export function temRecebimentoPapel(role: Role): boolean {
  return PAPEIS_COM_RECEBIMENTO.includes(role);
}

// ─────────────────────────────────────────────────────────────────────────────
// Compradores da venda (CR-026/RN-012) — DERIVADOS DA MATRIZ, antes inline na tela de
// Venda do papel loja. O perfil vendedor é o da loja (catálogo, id "loja"); um perfil-
// comprador entra pela MESMA mecânica da candidatosDestino (RN-033): interseção dos DOIS
// lados — o lado ORIGEM da vendedora restringe quando ESCOPO (LIVRE não restringe; BLOQUEIO
// nem abre a tela) × o lado DESTINO de cada candidato (LIVRE entra; BLOQUEIO fora; ESCOPO
// só com a vendedora nos alvos). NADA hardcoded: fábrica e SEAPI ficam fora no seed porque
// a Venda/DESTINO delas é BLOQUEIO — o seed muda, a lista muda (padrão PERFIS §2). O
// CREDENCIADO não vende (Venda/ORIGEM BLOQUEIO — CR-025) mas compra: para SER comprador só
// o lado DESTINO do candidato importa.
// ─────────────────────────────────────────────────────────────────────────────

export const PERFIL_LOJA_AGROPECUARIA =
  TIPOS_ATOR.find((t) => t.id === "loja")?.perfil ?? "LOJA_AGROPECUARIA";

export function consultaVendaDaLoja(
  regras: Record<string, PerfilRegras>,
  perfis: PerfilCatalogo[],
): { bloqueada: boolean; compradores: { code: string; label: string }[] } {
  const perfilVendedor = PERFIL_LOJA_AGROPECUARIA;
  const origemVenda = regras[perfilVendedor]?.["Venda"]?.origem ?? { tipo: "LIVRE" };
  const bloqueada = origemVenda.tipo === "BLOQUEIO";
  // Mesma mecânica da candidatosDestino (RN-033) — sem exclusão fora da matriz: com o lado
  // ORIGEM da vendedora LIVRE, TODOS os tipos do catálogo (menos a própria vendedora) cujo
  // DESTINO da Venda autoriza entram — o seed muda, a lista muda (padrão PERFIS §2).
  const compradores = bloqueada
    ? []
    : perfis
        .filter((p) => p.code !== perfilVendedor)
        .filter((p) => origemVenda.tipo !== "ESCOPO" || (origemVenda.alvos ?? []).includes(p.code))
        .filter((p) => {
          const destino = regras[p.code]?.["Venda"]?.destino;
          if (!destino || destino.tipo === "LIVRE") return true;
          if (destino.tipo === "BLOQUEIO") return false;
          return (destino.alvos ?? []).includes(perfilVendedor);
        })
        .map((p) => ({ code: p.code, label: p.label ?? labelPerfil(p.code) }));
  return { bloqueada, compradores };
}

// ─────────────────────────────────────────────────────────────────────────────
// tiposDeAtorPara — consulta por contexto: o que o papel chamador enxerga de TIPOS de ator.
// · solicitantes — o catálogo completo do papel solicitante (select "TIPO DE ATOR
//   SOLICITANTE" do formulário de pedidos da SEAPI — nada de lista paralela);
// · compradoresVenda — os compradores elegíveis da venda, JÁ filtrados pela matriz
//   (tela de Venda da loja; exigem regras + perfis no ctx).
// ─────────────────────────────────────────────────────────────────────────────

export function tiposDeAtorPara(
  papel: Role,
  ctx?: { regras?: Record<string, PerfilRegras>; perfis?: PerfilCatalogo[] },
): {
  solicitantes: { code: string; label: string }[];
  compradoresVenda: { code: string; label: string }[];
} {
  const solicitantes = TIPOS_ATOR.map((t) => ({
    code: t.perfil,
    label: t.perfilLabel ?? labelPerfil(t.perfil),
  }));
  const compradoresVenda =
    ctx?.regras && ctx?.perfis ? consultaVendaDaLoja(ctx.regras, ctx.perfis).compradores : [];
  // O papel entra na assinatura para manter a leitura "o que ESTE papel enxerga" — hoje o
  // catálogo de solicitantes é o mesmo para qualquer chamador (o formulário é da SEAPI).
  void papel;
  return { solicitantes, compradoresVenda };
}
