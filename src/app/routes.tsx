import { createBrowserRouter, Navigate } from "react-router";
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
        path: "venda",
        element: <ModulePage page="venda" />,
      },
      {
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
        path: "numeracao-fabrica",
        element: <ModulePage page="numeracao-fabrica" />,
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
        // Fila de pedidos virou ABA dentro de Lançamentos — deep link legado redireciona
        element: <Navigate to="/fabrica/historico" replace />,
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
