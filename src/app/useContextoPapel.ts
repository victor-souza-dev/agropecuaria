// useContextoPapel.ts — hook que centraliza o CONTEXTO DERIVADO DO PAPEL LOGADO: dado o
// role e a matriz vigente, expõe perfil, ator titular, regras do perfil, movimentos de
// envio, exigência de leitor (por lado da matriz), candidatos de destino e as bandeiras
// de acesso (podeEnviar / temRecebimento). Fonte da verdade: dominio.ts (catálogo único
// TIPOS_ATOR + consultas) — o hook só amarra em memo para as telas consumirem de um
// objeto só em vez dos helpers soltos.
import { useMemo } from "react";
import {
  PAPEIS_COM_RECEBIMENTO,
  atorPorRole,
  candidatosDestino,
  leitorExigidoNaOrigem,
  leitorExigidoNoDestino,
  movimentosEnvioDoPerfil,
  perfilPorRole,
  podeEnviarPapel,
  TIPOS_ATOR,
  type PerfilRegras,
  type Role,
} from "./dominio";

export type ContextoPapel = {
  role: Role;
  /** Código do perfil do papel na matriz (perfilPorRole) */
  perfil: string;
  /** Nome canônico do ator titular (atorPorRole) — quem logado decide/recebe */
  ator: string;
  /** Rótulo de exibição do papel (sidebar / card PERFILE ATIVO) */
  labelPapel: string;
  /** Identificação do titular para exibição (detail do card) */
  detailPapel: string;
  /** Rótulo canônico do perfil (perfilLabel do catálogo) */
  perfilLabelPapel: string;
  /** Células da matriz DO PERFIL do logado — regrasDoPerfil[movimento].origem/.destino */
  regrasDoPerfil: PerfilRegras | undefined;
  /** Lançamentos com ORIGEM ≠ BLOQUEIO — os tipos que o papel pode ENVIAR (RN-033) */
  movimentosEnvio: string[];
  /** "Envio" disponível para o papel (RN-033/CR-013 — fábrica fora) */
  podeEnviar: boolean;
  /** Página de Recebimento válida para o papel (guarda de rota) */
  temRecebimento: boolean;
  /** Flag de leitor da matriz por movimento e lado ("origem" = Enviar · "destino" = Receber) */
  exigeLeitor: (movimento: string, lado?: "origem" | "destino") => boolean;
  /** Candidatos de destino do movimento — interseção dos dois lados (RN-033) */
  candidatosDestino: (movimento: string) => string[];
};

export function useContextoPapel(
  role: Role,
  regras: Record<string, PerfilRegras>,
): ContextoPapel {
  return useMemo(() => {
    const perfil = perfilPorRole[role];
    const tipo = TIPOS_ATOR.find((t) => t.id === role);
    return {
      role,
      perfil,
      ator: atorPorRole[role],
      labelPapel: tipo?.label ?? perfil,
      detailPapel: tipo?.detail ?? "",
      perfilLabelPapel: tipo?.perfilLabel ?? perfil,
      regrasDoPerfil: regras[perfil],
      movimentosEnvio: movimentosEnvioDoPerfil(perfil, regras),
      podeEnviar: podeEnviarPapel(role, regras),
      temRecebimento: PAPEIS_COM_RECEBIMENTO.includes(role),
      exigeLeitor: (movimento: string, lado: "origem" | "destino" = "origem") =>
        lado === "destino"
          ? leitorExigidoNoDestino(perfil, movimento, regras)
          : leitorExigidoNaOrigem(perfil, movimento, regras),
      candidatosDestino: (movimento: string) => candidatosDestino(perfil, movimento, regras),
    };
  }, [role, regras]);
}
