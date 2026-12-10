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

// Movimentos regulados pela matriz de custódia (RN-012) — uma linha, única definição.
// CR-045: "Cancelado" é o 8º lançamento regulável — a perda DEFINITIVA (o brinco sai de
// circulação para sempre; sem recebimento, sem volta). O V1 semeia a célula só para a
// SEAPI (padrão do estorno CR-013/RN-005 — a SEAPI MAY delegar pela matriz).
export const perfilMovimentos = [
  "Abastecimento",
  "Venda",
  "Transferência",
  "Devolução",
  "Perda",
  "Animal Identificado",
  "Estorno",
  "Cancelado",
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
// fábrica), Estorno (exclusivo da SEAPI na matriz) e Cancelado (declarado do próprio estoque,
// CR-045 — fora da tela Enviar brincos, padrão do modal de Perda) nunca aparecem para estocadores.
export function movimentosEnvioDoPerfil(
  perfil: string,
  regras: Record<string, PerfilRegras>,
): string[] {
  return perfilMovimentos
    .filter((m) => m !== "Abastecimento" && m !== "Estorno" && m !== "Cancelado")
    .filter((m) => (regras[perfil]?.[m]?.origem?.tipo ?? "LIVRE") !== "BLOQUEIO");
}

// CR-045 (D-3): a célula Cancelado · Enviar do perfil regula a declaração do cancelamento
// na tela de estoque (RN-033: BLOQUEIO = ausente do acesso; o seed autoriza só a SEAPI,
// que MAY delegar pela matriz — efeito prospectivo).
export function podeDeclararCancelado(
  perfil: string,
  regras: Record<string, PerfilRegras>,
): boolean {
  return (regras[perfil]?.["Cancelado"]?.origem?.tipo ?? "LIVRE") !== "BLOQUEIO";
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
// Variante DETALHADA ({ code, label }) para a UI casar o tipo escolhido com o catálogo de
// atores por código (passo 2 da Transferência — destino em dois níveis); a variante simples
// (rótulos) segue existindo com a mesma assinatura — deriva desta, zero divergência.
export function candidatosDestinoDetalhado(
  perfil: string,
  movimento: string,
  regras: Record<string, PerfilRegras>,
): { code: string; label: string }[] {
  const origem = regras[perfil]?.[movimento]?.origem;
  if (!origem || origem.tipo === "BLOQUEIO") return [];
  // O PRÓPRIO perfil entra quando o ESCOPO o declara (RN-030 — produtor→produtor; o motor
  // de coerência já avaliava o caso). Sem ESCOPO a exclusão continua: por padrão a
  // transferência não declara para si mesmo.
  const escopoIncluiProprio = origem.tipo === "ESCOPO" && (origem.alvos ?? []).includes(perfil);
  return Object.keys(regras)
    .filter((c) => (c !== perfil || escopoIncluiProprio) && c !== "FABRICA")
    .filter((c) => origem.tipo !== "ESCOPO" || (origem.alvos ?? []).includes(c))
    .filter((c) => {
      const destino = regras[c]?.[movimento]?.destino;
      if (!destino || destino.tipo === "LIVRE") return true;
      if (destino.tipo === "BLOQUEIO") return false;
      return (destino.alvos ?? []).includes(perfil);
    })
    .map((c) => ({ code: c, label: labelPerfil(c) }));
}

export function candidatosDestino(
  perfil: string,
  movimento: string,
  regras: Record<string, PerfilRegras>,
): string[] {
  return candidatosDestinoDetalhado(perfil, movimento, regras).map((c) => c.label);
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
// Motor de coerência da matriz (candidato iii de support/MATRIZ-IMPLICACOES-CRUZADAS.md —
// consumido pelo painel read-only da aba Perfis). Generaliza a mecânica de interseção
// RN-033 (candidatosDestino/consultaVendaDaLoja) para TODOS os pares perfil×movimento e
// REPORTA — nunca edita — as configurações incoerentes da matriz vigente:
//   · I1 ALCANCE (dura) — célula viva que nunca executa: o lado autoriza o movimento, mas
//     TODAS as contrapartes negam o par (a interseção esvazia em silêncio); e o reverso —
//     lado DESTINO aberto sem NENHUMA origem possível.
//   · I2 NECESSIDADE (advertência) — ORIGEM ESCOPO(S) exige que cada alvo do escopo contenha
//     o remetente no próprio DESTINO (LIVRE, ESCOPO incluindo-o — ou com aprovação, que
//     combina); senão a operação específica é inalcançável (o vendedor autoriza, o comprador
//     bloqueia — §5 da análise).
//   · I3 DEPENDÊNCIA (advertência) — célula que sustenta fluxos de terceiros: Receber ·
//     Abastecimento bloqueado mata o término de pedidos RN-014 / envio direto RN-017 /
//     adoção RN-013/032 do perfil; Estorno declarado sem nenhum executor tira a única saída
//     pós-uso (RN-005).
// NÃO são incoerências: flags de leitor assimétricas (por célula — legítimas, CR-031/033);
// assimetrias declarativas fora da matriz (Abastecimento×ENVIO_FABRICA — CR-013); postura
// declarada BLOQUEIO dos dois lados do mesmo perfil (§7 da análise — interseção vazia é,
// às vezes, a política correta); Perda/Animal Identificado/Cancelado (sem contraparte por
// construção — PERFIS §3.5/3.6; Cancelado é CR-045). A função é pura: mesmo estado, mesma lista — o painel exibe ao vivo.
// ─────────────────────────────────────────────────────────────────────────────

// Movimentos sem contraparte (célula DESTINO não aplicável) — fora do motor.
// CR-045: Cancelado entra com a mesma natureza (saída na posse do titular — sem destinatário).
const MOVIMENTOS_SEM_CONTRAPARTE = ["Perda", "Animal Identificado", "Cancelado"];

export type ClasseCoerencia = "I1" | "I2" | "I3" | "I4";
export type SeveridadeCoerencia = "bloqueio" | "advertencia";

export type IncoerenciaMatriz = {
  classe: ClasseCoerencia;
  severidade: SeveridadeCoerencia;
  movimento: string;
  titulo: string;
  motivo: string;
  celulas: { perfil: string; lado: "origem" | "destino" }[];
};

// O lado ORIGEM do perfil autoriza enviar o movimento para o alvo? (interseção RN-033, lado 1;
// sem restrição registrada = LIVRE — postura padrão RN-012, mesma leitura de movimentosEnvioDoPerfil)
function origemAutoriza(
  regras: Record<string, PerfilRegras>,
  perfil: string,
  movimento: string,
  alvo: string,
): boolean {
  const origem = regras[perfil]?.[movimento]?.origem;
  if (!origem || origem.tipo === "LIVRE") return true;
  if (origem.tipo === "BLOQUEIO") return false;
  return (origem.alvos ?? []).includes(alvo);
}

// O lado ORIGEM do perfil está vivo (≠ BLOQUEIO)?
function origemViva(
  regras: Record<string, PerfilRegras>,
  perfil: string,
  movimento: string,
): boolean {
  return (regras[perfil]?.[movimento]?.origem?.tipo ?? "LIVRE") !== "BLOQUEIO";
}

// O lado DESTINO do perfil está vivo (≠ BLOQUEIO)?
function destinoVivo(
  regras: Record<string, PerfilRegras>,
  perfil: string,
  movimento: string,
): boolean {
  return (regras[perfil]?.[movimento]?.destino?.tipo ?? "LIVRE") !== "BLOQUEIO";
}

// O lado DESTINO do perfil aceita o par com o remetente? (interseção RN-033, lado 2 —
// APROVACAO combina: difere a execução, não nega o par — RN-023/CR-014)
function destinoAceita(
  regras: Record<string, PerfilRegras>,
  destino: string,
  movimento: string,
  remetente: string,
): boolean {
  const regra = regras[destino]?.[movimento]?.destino;
  if (!regra || regra.tipo === "LIVRE") return true;
  if (regra.tipo === "BLOQUEIO") return false;
  return (regra.alvos ?? []).includes(remetente);
}

export function avaliarCoerenciaMatriz(
  regras: Record<string, PerfilRegras>,
): IncoerenciaMatriz[] {
  const perfis = Object.keys(regras);
  const achados: IncoerenciaMatriz[] = [];
  const movimentos = perfilMovimentos.filter(
    (m) => !MOVIMENTOS_SEM_CONTRAPARTE.includes(m),
  );
  // Perfis SEM tela de Recebimento própria (catálogo TIPOS_ATOR — recebe: false): o brinco
  // chega por aceite/pendência, e uma exigência de leitor no DESTINO não tem onde operar
  // (guarda D-1 — CR-040). Derivado do catálogo — nada hardcoded: o seed/catálogo muda, a
  // lista muda (perfis customizados sem papel não geram I4 — não há tela de quem derivar).
  const perfisSemRecebimento = TIPOS_ATOR.filter((t) => !t.recebe).map((t) => t.perfil);

  for (const movimento of movimentos) {
    // ── I1 (forma típica — par inalcançável) + I2 (escopo exige contraparte): lado ORIGEM
    //    vivo × contrapartes DESTINO ──
    for (const p of perfis) {
      const origem = regras[p]?.[movimento]?.origem;
      const tipo = origem?.tipo ?? "LIVRE";
      if (tipo === "BLOQUEIO") continue;
      const alvosEscopo = tipo === "ESCOPO" ? (origem?.alvos ?? []) : null;
      // Candidatos = interseção RN-033: os demais perfis (a fábrica nunca é contraparte —
      // mesma exclusão da candidatosDestino); o próprio perfil entra só quando o escopo o
      // declara (titular↔titular do mesmo perfil — RN-030, produtor→produtor).
      const candidatos = perfis.filter((c) => {
        if (c === "FABRICA") return false;
        if (c === p) return alvosEscopo?.includes(p) ?? false;
        return !alvosEscopo || alvosEscopo.includes(c);
      });
      if (
        candidatos.length > 0 &&
        !candidatos.some((c) => destinoAceita(regras, c, movimento, p))
      ) {
        achados.push({
          classe: "I1",
          severidade: "bloqueio",
          movimento,
          titulo: `Enviar ${movimento} de ${labelPerfil(p)} não executa para nenhum destinatário`,
          motivo:
            tipo === "ESCOPO"
              ? `O Enviar · ${movimento} de ${labelPerfil(p)} está restrito ao escopo, mas nenhum destinatário elegível aceita receber ${movimento} de ${labelPerfil(p)} — a interseção da matriz esvazia em silêncio e a célula inteira vira configuração morta.`
              : `O Enviar · ${movimento} de ${labelPerfil(p)} está aberto (Livre), mas todos os demais perfis negam receber ${movimento} de ${labelPerfil(p)} — a interseção da matriz esvazia em silêncio e a célula inteira vira configuração morta.`,
          celulas: [{ perfil: p, lado: "origem" }],
        });
      }
      // I2 — cada alvo do escopo deveria aceitar o remetente no próprio Receber
      if (alvosEscopo) {
        for (const alvo of alvosEscopo) {
          if (alvo === "FABRICA") continue; // fora da matriz como contraparte (CR-013)
          const regraAlvo = regras[alvo]?.[movimento]?.destino;
          const negaComo =
            !regraAlvo || regraAlvo.tipo === "LIVRE"
              ? null
              : regraAlvo.tipo === "BLOQUEIO"
                ? "Bloqueado"
                : `Escopo que não inclui ${labelPerfil(p)}`;
          if (negaComo) {
            achados.push({
              classe: "I2",
              severidade: "advertencia",
              movimento,
              titulo: `Escopo exige contraparte: ${labelPerfil(alvo)} não aceita receber ${movimento} de ${labelPerfil(p)}`,
              motivo: `O Enviar · ${movimento} de ${labelPerfil(p)} ficou restrito ao escopo, e o Receber · ${movimento} de ${labelPerfil(alvo)} nega o par (${negaComo}). Essa operação específica fica inalcançável — quem envia autoriza, quem recebe bloqueia. Para o par executar, o Receber do alvo precisa conter ${labelPerfil(p)} (Livre, Escopo incluindo-o — ou com aprovação, que combina).`,
              celulas: [
                { perfil: p, lado: "origem" },
                { perfil: alvo, lado: "destino" },
              ],
            });
          }
        }
      }
    }
    // ── I1 reverso — lado DESTINO vivo sem nenhuma origem possível ──
    for (const d of perfis) {
      if (!destinoVivo(regras, d, movimento)) continue;
      const temPar = perfis.some(
        (p) =>
          p !== d &&
          origemAutoriza(regras, p, movimento, d) &&
          destinoAceita(regras, d, movimento, p),
      );
      if (!temPar) {
        const destino = regras[d]?.[movimento]?.destino;
        const abertoComo =
          destino?.tipo === "ESCOPO"
            ? `Escopo · ${destino.alvos?.length ?? 0} ${((destino.alvos?.length ?? 0) === 1 ? "ator" : "atores")}`
            : "Livre";
        achados.push({
          classe: "I1",
          severidade: "bloqueio",
          movimento,
          titulo: `Receber ${movimento} de ${labelPerfil(d)} sem nenhum remetente possível`,
          motivo: `O Receber · ${movimento} de ${labelPerfil(d)} está aberto (${abertoComo}), mas nenhum par chega a ele: não existe Enviar · ${movimento} vivo que liste ${labelPerfil(d)} — e o que listasse seria negado por este Receber. O lado declarado nunca executa (config morta silenciosa).`,
          celulas: [{ perfil: d, lado: "destino" }],
        });
      }
    }
    // ── I3 — dependência de fluxo (célula que sustenta terceiros) ──
    if (movimento === "Abastecimento") {
      for (const x of perfis) {
        if (x === "FABRICA") continue; // origem declarada do fluxo — não é receptor (CR-013)
        if (!destinoVivo(regras, x, movimento)) {
          achados.push({
            classe: "I3",
            severidade: "advertencia",
            movimento,
            titulo: `Receber Abastecimento bloqueado sustenta fluxos de terceiros`,
            motivo: `Com o Receber · Abastecimento de ${labelPerfil(x)} bloqueado, o perfil não conclui fornecimento algum: pedidos ao estoque central (RN-014) ficam sem término (presos em ENVIADO), o envio direto da fábrica (RN-017) não tem confirmação e a adoção de novo (RN-013/032) fica comprometida — ator ligado ao novo sem conseguir receber fornecimento.`,
            celulas: [{ perfil: x, lado: "destino" }],
          });
        }
      }
    }
    if (movimento === "Estorno") {
      const fluxoDeclarado = perfis.some(
        (p) => origemViva(regras, p, movimento) || destinoVivo(regras, p, movimento),
      );
      const temExecutor = perfis.some((p) => origemViva(regras, p, movimento));
      if (fluxoDeclarado && !temExecutor) {
        achados.push({
          classe: "I3",
          severidade: "advertencia",
          movimento,
          titulo: "Estorno declarado sem nenhum executor",
          motivo: `Nenhuma célula Enviar · Estorno está aberta — nenhum perfil declara estorno pela matriz, e o estorno é a única saída pós-uso (RN-005): brincos já aplicados ficam sem caminho de correção pela custódia. (No protótipo, o fluxo de estorno do demo vive por atalho de papel, fora da matriz.)`,
          celulas: perfis
            .filter((p) => destinoVivo(regras, p, movimento))
            .map((p) => ({ perfil: p, lado: "destino" as const })),
        });
      }
    }
    // ── I4 (CR-040/D-1) — exige leitor no DESTINO de perfil sem tela de recebimento ──
    //    Fábrica e produtor não têm tela de Recebimento (recebe: false no catálogo TIPOS_ATOR):
    //    o brinco chega por aceite/pendência, e a exigência de leitor não tem onde operar.
    //    Advertência (padrão I2 — sem bloqueio); BLOQUEIO prevalece (célula nem abre — o flag
    //    é irrelevante nela, mesma leitura de leitorExigidoNoDestino).
    for (const p of perfis) {
      if (!perfisSemRecebimento.includes(p)) continue;
      const destino = regras[p]?.[movimento]?.destino;
      if (!destino || destino.tipo === "BLOQUEIO" || !destino.exigeLeitor) continue;
      achados.push({
        classe: "I4",
        severidade: "advertencia",
        movimento,
        titulo: `Receber ${movimento} de ${labelPerfil(p)} exige leitor sem tela de recebimento`,
        motivo: `O Receber · ${movimento} de ${labelPerfil(p)} exige o leitor, mas o perfil não tem tela de recebimento própria — o brinco chega por aceite/pendência (Central de Pendências, venda e transferências), e a exigência de leitor não tem onde operar.`,
        celulas: [{ perfil: p, lado: "destino" }],
      });
    }
  }

  const rank = { I1: 0, I2: 1, I3: 2, I4: 3 } as const;
  return achados.sort((a, b) => rank[a.classe] - rank[b.classe]);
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

// ─────────────────────────────────────────────────────────────────────────────
// CATÁLOGO ÚNICO DE ATORES (base demo de titulares) — promovido da tela de Pedidos da
// SEAPI (antes `baseAtores` local, 08/12/2026): nome, tipos de perfil na matriz, município,
// documento e natureza. Consumidores derivam DAQUI — nada de lista paralela: o form
// "Novo pedido de brincos" da SEAPI (busca do solicitante) e o passo 2 da Transferência
// na tela Enviar brincos (busca do destinatário) filtram este MESMO catálogo pelo tipo
// de perfil escolhido. Todo tipo do perfilLabel tem representante na base demo.
// ─────────────────────────────────────────────────────────────────────────────

export type AtorCatalogo = {
  nome: string;
  tipos: string[];
  municipio: string;
  doc: string;
  natureza: "PF" | "PJ";
};

export const ATOR_CATALOGO: AtorCatalogo[] = [
  { nome: "Agropecuária Pampa Sul Ltda.", tipos: ["LOJA_AGROPECUARIA"], municipio: "Pelotas", doc: "05.043.762/0001-68", natureza: "PJ" },
  { nome: "Comercial Rural Tradição Ltda.", tipos: ["LOJA_AGROPECUARIA"], municipio: "Santa Maria", doc: "12.345.678/0001-90", natureza: "PJ" },
  { nome: "Prefeitura Municipal de Bagé", tipos: ["PREFEITURA"], municipio: "Bagé", doc: "92.876.543/0001-10", natureza: "PJ" },
  { nome: "Cooperativa Agropecuária Vale do Verde", tipos: ["COOPERATIVA_LEITE"], municipio: "Frederico Westphalen", doc: "45.678.912/0001-33", natureza: "PJ" },
  { nome: "Fazenda Boa Vista Agropecuária Ltda.", tipos: ["PRODUTOR"], municipio: "Uruguaiana", doc: "51.999.888/0001-77", natureza: "PJ" },
  { nome: "João Pedro Fagundes", tipos: ["PRODUTOR"], municipio: "Dom Pedrito", doc: "234.567.890-11", natureza: "PF" },
  { nome: "Antônio Carlos Silveira", tipos: ["CREDENCIADO", "PRODUTOR"], municipio: "Rio Grande", doc: "123.456.789-00", natureza: "PF" },
  { nome: "Maria Inês Ferreira", tipos: ["CREDENCIADO", "PRODUTOR"], municipio: "Bagé", doc: "987.654.321-00", natureza: "PF" },
  { nome: "Fábrica de Brincos Oficiais RS Ltda.", tipos: ["FABRICA"], municipio: "Porto Alegre", doc: "33.222.111/0001-44", natureza: "PJ" },
  { nome: "Inspetoria de Defesa Agropecuária — Região Sul", tipos: ["INSPETORIA"], municipio: "Pelotas", doc: "66.111.222/0001-55", natureza: "PJ" },
  { nome: "Escritório de Defesa Agropecuária — Caxias do Sul", tipos: ["POSTO"], municipio: "Caxias do Sul", doc: "77.222.333/0001-66", natureza: "PJ" },
  { nome: "Depósito central SEAPI", tipos: ["SEAPI"], municipio: "Porto Alegre", doc: "10.000.000/0001-91", natureza: "PJ" },
];
