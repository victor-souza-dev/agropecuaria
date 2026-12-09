import { createBrowserRouter, Navigate, redirect } from "react-router";
import Prototype, {
  ModulePage,
  MovementItemsPage,
  MovementDetailPage,
  AuditoriaMovimentacaoPage,
  AprovacaoDetalhePage,
  RequestDetailPage,
  TagDetailPage,
  RangeDetailPage,
  AuditoriaFaixaPage,
} from "./Prototype";

function EmptyRoute() {
  return null;
}

export const router = createBrowserRouter([
  {
    path: "/",
    element: <Navigate to="/loja/estoque" replace />,
  },
  {
    path: "/:role",
    Component: Prototype,
    children: [
      {
        index: true,
        Component: EmptyRoute,
      },
      {
        path: "estoque",
        element: <ModulePage page="estoque" />,
      },
      {
        path: "estoque/estocador",
        element: <ModulePage page="estoque" />,
      },
      {
        path: "estoque/faixa",
        element: <ModulePage page="estoque" />,
      },
      {
        path: "estoque/brinco/:tagNumber",
        element: <TagDetailPage />,
      },
      {
        path: "recebimento",
        element: <ModulePage page="recebimento" />,
      },
      {
        // A rota dedicada da Venda saiu (09/12/2026 — decisão do operador): a venda é
        // declarada INLINE no passo "Comprador" da tela Enviar brincos (/enviar). Sem
        // redirect loader: nada aponta mais para cá — o menu saiu junto e a canonização
        // de URL da casca resolve qualquer deep link legado para a primeira tela do papel.
        path: "historico",
        element: <ModulePage page="historico" />,
      },
      {
        path: "historico/:movementId/itens",
        element: <MovementItemsPage />,
      },
      {
        path: "historico/:movementId",
        element: <MovementDetailPage />,
      },
      {
        path: "historico/:movementId/auditoria",
        element: <AuditoriaMovimentacaoPage />,
      },
      {
        path: "habilitacao",
        element: <ModulePage page="habilitacao" />,
      },
      {
        path: "habilitacao/dashboard",
        element: <ModulePage page="habilitacao" />,
      },
      {
        path: "habilitacao/novo",
        element: <ModulePage page="habilitacao" />,
      },
      {
        path: "habilitacao/regras",
        element: <ModulePage page="habilitacao" />,
      },
      {
        path: "habilitacao/saude",
        element: <ModulePage page="habilitacao" />,
      },
      {
        path: "habilitacao/auditoria",
        element: <ModulePage page="habilitacao" />,
      },
      {
        path: "habilitacao/estocador-auditoria",
        element: <ModulePage page="habilitacao" />,
      },
      {
        path: "habilitacao/estocador/:nome",
        element: <ModulePage page="habilitacao" />,
      },
      {
        path: "fabricas",
        element: <ModulePage page="fabricas" />,
      },
      {
        path: "fabricas/vinculo",
        element: <ModulePage page="fabricas" />,
      },
      {
        path: "fabricas/:nome",
        element: <ModulePage page="fabricas" />,
      },
      {
        path: "meus-atendentes",
        element: <ModulePage page="meus-atendentes" />,
      },
      {
        path: "meus-atendentes/novo",
        element: <ModulePage page="meus-atendentes-novo" />,
      },
      {
        path: "pedidos-sda",
        element: <ModulePage page="pedidos-sda" />,
      },
      {
        path: "pedidos-sda/novo",
        element: <ModulePage page="pedidos-sda-novo" />,
      },
      {
        path: "pedidos-sda/:pedidoId",
        element: <AprovacaoDetalhePage />,
      },
      {
        path: "numeracao-solicitada",
        element: <ModulePage page="numeracao-solicitada" />,
      },
      {
        path: "numeracao",
        element: <ModulePage page="numeracao" />,
      },
      {
        path: "numeracao/dashboard",
        element: <ModulePage page="numeracao" />,
      },
      {
        path: "automacoes",
        element: <ModulePage page="automacoes" />,
      },
      {
        path: "automacoes/auditoria",
        element: <ModulePage page="automacoes" />,
      },
      {
        // Deep link legado da tela removida "Numeração da fábrica" (07/12/2026 — saiu do
        // menu): a solicitação de numeração é demanda (pedido de numeração) e a concessão
        // é o atendimento, logo virou a tab "Numeração" da tela de Pedidos da SEAPI.
        // Redirect em LOADER (não em componente) — roda ANTES do render, sem correr com o
        // efeito de canonização de URL da casca (que não conhece o path legado).
        path: "numeracao-fabrica",
        loader: ({ params }) =>
          redirect(`/${params.role ?? "seapi"}/pedidos-sda?aba=numeracao`),
        element: null,
      },
      {
        path: "numeracao/:rangeId",
        element: <RangeDetailPage />,
      },
      {
        path: "numeracao/:rangeId/auditoria",
        element: <AuditoriaFaixaPage />,
      },
      {
        path: "pedidos",
        element: <ModulePage page="pedidos" />,
      },
      {
        path: "solicitar",
        element: <ModulePage page="solicitar" />,
      },
      {
        path: "solicitar/:requestId",
        element: <RequestDetailPage />,
      },
      {
        path: "enviar",
        element: <ModulePage page="enviar" />,
      },
      {
        path: "*",
        Component: EmptyRoute,
      },
    ],
  },
  {
    path: "*",
    element: <Navigate to="/loja/estoque" replace />,
  },
]);
