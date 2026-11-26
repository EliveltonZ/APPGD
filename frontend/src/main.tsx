// ── Entry point da aplicação React ───────────────────────────────────────────
// Define a árvore de providers e todas as rotas do sistema.
//
// Como funciona o roteamento:
//   1. As rotas protegidas são geradas automaticamente a partir de ROUTE_ITEMS
//      (definido em config/appRoutes.ts) usando o PAGE_MAP abaixo.
//   2. O componente <ProtectedRoute> verifica se o usuário tem a permissão
//      correspondente ao caminho antes de renderizar a página.
//   3. Rotas de impressão (/impressao/*) são públicas e não têm layout.
//
// Para adicionar uma nova página:
//   1. Crie o componente em pages/
//   2. Importe abaixo
//   3. Adicione ao PAGE_MAP com a mesma permissionKey de appRoutes.ts

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import type { ComponentType } from "react";
import { AuthProvider } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { ProtectedRoute, PublicRoute } from "./components/ProtectedRoute";
import { ROUTE_ITEMS } from "./config/appRoutes";

// ── Páginas fixas ─────────────────────────────────────────────────────────────
import { LoginPage } from "./pages/Login";
import { MenuPage } from "./pages/Menu";
import { NotFoundPage } from "./pages/NotFound";

// ── Pedidos ───────────────────────────────────────────────────────────────────
import { NovoProjetoPage } from "./pages/Pedidos/NovoProjeto";
import { EditaProjetoPage } from "./pages/Pedidos/EditaProjeto";
import { ExcluirProjetoPage } from "./pages/Pedidos/ExcluirProjeto";

// ── Compras ───────────────────────────────────────────────────────────────────
import { RelatorioComprasPage } from "./pages/Compras/Relatorio";
import { ItensPedidoPage } from "./pages/Compras/ItensPedido";
import { ComprasLiberacoesPage } from "./pages/Compras/Liberacoes";
import { ComprasNecessidadesPage } from "./pages/Compras/Necessidades";
import { ComprasConfirmarPage } from "./pages/Compras/Confirmar";
import { ComprasPedidosPage } from "./pages/Compras/Pedidos";
import { LancamentoAcessoriosPage } from "./pages/Compras/LancamentoAcessorios";

// ── Fábrica ───────────────────────────────────────────────────────────────────
import { PcpPage } from "./pages/Fabrica/Painel";
import { ProducaoPage } from "./pages/Fabrica/Producao";
import { ApontamentoPage } from "./pages/Fabrica/Apontamento";
import { ExpedicaoPage } from "./pages/Fabrica/Expedicao";
import { RelatoriosPcpPage } from "./pages/Fabrica/Relatorios";
import { ParadasPage } from "./pages/Fabrica/Paradas";
import { FabricaValidarXmlPage } from "./pages/Fabrica/ValidarXml";
import { FabricaSolicitacaoInternaPage } from "./pages/Fabrica/SolicitacaoInterna";
import { AgendaPage } from "./pages/Fabrica/Agenda";

// ── Logística ─────────────────────────────────────────────────────────────────
import { LogisticaStatusPage } from "./pages/Logistica/Status";
import { PlanejamentoPage } from "./pages/Logistica/Planejamento";

// ── Assistências ──────────────────────────────────────────────────────────────
import { AssistenciasNovaPage } from "./pages/Assistencias/Nova";
import { AssistenciasProducaoPage } from "./pages/Assistencias/Producao";
import { AssistenciasLogisticaPage } from "./pages/Assistencias/Logistica";
import { AssistenciasQualidadePage } from "./pages/Assistencias/Qualidade";

// ── Financeiro ────────────────────────────────────────────────────────────────
import { FinanceiroValoresPage } from "./pages/Financeiro/Valores";

// ── Dashboards ────────────────────────────────────────────────────────────────
import { DashboardsPrincipalPage } from "./pages/Dashboards";

// ── Configurações ─────────────────────────────────────────────────────────────
import { ConfigSenhaPage } from "./pages/Configuracoes/Senha";
import { ConfigAcessosPage } from "./pages/Configuracoes/Acessos";
import { ConfigTerminalPinPage } from "./pages/Configuracoes/TerminalPin";

// ── Almoxarifado ──────────────────────────────────────────────────────────────
import { AlmoxarifadoEstoquePage } from "./pages/Almoxarifado/Estoque";
import { AlmoxarifadoBaixasPage } from "./pages/Almoxarifado/Baixas";
import { AlmoxarifadoNotaFiscalPage } from "./pages/Almoxarifado/NotaFiscal";
import { AlmoxarifadoTransferenciasPage } from "./pages/Almoxarifado/Transferencias";
import { AlmoxarifadoAjustePage } from "./pages/Almoxarifado/Ajuste";
import { AlmoxarifadoVinculosPage } from "./pages/Almoxarifado/Vinculos";

// ── Cadastros ─────────────────────────────────────────────────────────────────
import { CadastrosPage } from "./pages/Cadastros";
import { CadastrosUsuariosPage } from "./pages/Cadastros/Usuarios";
import { ImpressaoCrachaPage } from "./pages/Cadastros/ImpressaoCracha";
import { CadastrosMateriaisPage } from "./pages/Cadastros/Materiais";
import { CadastrosLocalizacoesPage } from "./pages/Cadastros/Localizacoes";
import { CadastrosFornecedoresPage } from "./pages/Cadastros/Fornecedores";

// ── Impressão (iframe, sem layout) ────────────────────────────────────────────
import {
  CapaImpressaoPage,
  CapaPendenciasPage,
  CapaVerificacaoPage,
  CapaAssistenciaPage,
} from "./pages/CapaImpressao";
import { ListaSeparacaoPage } from "./pages/Almoxarifado/ListaSeparacao";
import { OrcamentoImpressaoPage } from "./pages/Compras/OrcamentoImpressao";

// ── Terminal (público, sem login) ─────────────────────────────────────────────
import { ApontamentoPublicoPage } from "./pages/Terminal/Apontamento";

// ── Sandbox (desenvolvimento) ─────────────────────────────────────────────────
import { SandboxPage } from "./pages/Sandbox";
// Temporária — ver comentário no próprio arquivo. Remover junto com o
// service/rota de backend quando a decisão sobre o XML "LISTING" for tomada.
import { XmlLogisticaAnaliseTempPage } from "./pages/XmlLogisticaAnaliseTemp";

import "./index.css";

/**
 * Mapeamento de chave de permissão → componente de página.
 *
 * Ao adicionar uma nova rota em src/config/appRoutes.ts:
 *   1. Crie o componente de página.
 *   2. Importe-o acima.
 *   3. Adicione uma entrada abaixo com a mesma permissionKey.
 */
const PAGE_MAP: Record<string, ComponentType> = {
  pedidos_novo: NovoProjetoPage,
  pedidos_editar: EditaProjetoPage,
  pedidos_excluir: ExcluirProjetoPage,
  compras_lista: RelatorioComprasPage,
  compras_pendencias: ItensPedidoPage,
  compras_liberacoes: ComprasLiberacoesPage,
  compras_necessidades: ComprasNecessidadesPage,
  compras_confirmar: ComprasConfirmarPage,
  compras_pedidos: ComprasPedidosPage,
  compras_lancamento_acessorios: LancamentoAcessoriosPage,
  pcp_painel: PcpPage,
  pcp_producao: ProducaoPage,
  pcp_apontamento: ApontamentoPage,
  pcp_expedicao: ExpedicaoPage,
  logistica_planejamento: PlanejamentoPage,
  pcp_relatorios: RelatoriosPcpPage,
  estoque_reservar: FabricaValidarXmlPage,
  fabrica_solicitacao_interna: FabricaSolicitacaoInternaPage,
  agenda_ver: AgendaPage,
  agenda_editar: AgendaPage,
  logistica_status: LogisticaStatusPage,
  assistencias_nova: AssistenciasNovaPage,
  assistencias_producao: AssistenciasProducaoPage,
  assistencias_logistica: AssistenciasLogisticaPage,
  assistencias_qualidade: AssistenciasQualidadePage,
  financeiro_valores: FinanceiroValoresPage,
  dashboards_principal: DashboardsPrincipalPage,
  config_senha: ConfigSenhaPage,
  config_acessos: ConfigAcessosPage,
  config_terminal_pin: ConfigTerminalPinPage,
  cadastros_equipe:    CadastrosPage,
  cadastros_qualidade: CadastrosPage,
  cadastros_comercial: CadastrosPage,
  cadastros_clientes:  CadastrosPage,
  cadastros_usuarios:  CadastrosUsuariosPage,
  cadastros_impressao_cracha: ImpressaoCrachaPage,
  cadastros_materiais:    CadastrosMateriaisPage,
  cadastros_localizacoes: CadastrosLocalizacoesPage,
  cadastros_fornecedores: CadastrosFornecedoresPage,
  paradas_maquina:     ParadasPage,
  paradas_admin:       ParadasPage,
  almoxarifado_estoque: AlmoxarifadoEstoquePage,
  almoxarifado_baixas: AlmoxarifadoBaixasPage,
  almoxarifado_nota_fiscal: AlmoxarifadoNotaFiscalPage,
  almoxarifado_transferencias: AlmoxarifadoTransferenciasPage,
  almoxarifado_ajuste: AlmoxarifadoAjustePage,
  almoxarifado_vinculos: AlmoxarifadoVinculosPage,
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            {/* Rota pública */}
            <Route
              path="/login"
              element={
                <PublicRoute>
                  <LoginPage />
                </PublicRoute>
              }
            />

            {/* Page Inicial — sempre acessível para usuários autenticados */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <MenuPage />
                </ProtectedRoute>
              }
            />

            {/* Rotas protegidas — geradas automaticamente a partir de appRoutes.ts.
                Vários itens podem compartilhar o mesmo path (permissões alternativas
                para a mesma página) — gera-se apenas uma <Route> por path. */}
            {(() => {
              const seenPaths = new Set<string>();
              return ROUTE_ITEMS.map((route) => {
                if (seenPaths.has(route.path)) return null;
                const Page = PAGE_MAP[route.permissionKey];
                if (!Page) return null;
                seenPaths.add(route.path);
                return (
                  <Route
                    key={route.path}
                    path={route.path}
                    element={
                      <ProtectedRoute>
                        <Page />
                      </ProtectedRoute>
                    }
                  />
                );
              });
            })()}

            {/* Impressão — sem layout, acesso livre (protegidas pela API autenticada) */}
            <Route path="/impressao/capa" element={<CapaImpressaoPage />} />
            <Route path="/impressao/capa-pendencias" element={<CapaPendenciasPage />} />
            <Route path="/impressao/capa-verificacao" element={<CapaVerificacaoPage />} />
            <Route path="/impressao/capa-assistencia" element={<CapaAssistenciaPage />} />
            <Route path="/impressao/lista-separacao" element={<ListaSeparacaoPage />} />
            <Route path="/impressao/orcamento" element={<OrcamentoImpressaoPage />} />

            {/* Terminal público de apontamento — sem login, sem AppLayout.
                Protegido só pelo PIN do terminal (backend: kioskAuth). */}
            <Route path="/terminal/apontamento" element={<ApontamentoPublicoPage />} />

            {/* Sandbox — apenas em desenvolvimento */}
            {import.meta.env.DEV && <Route path="/sandbox" element={<SandboxPage />} />}
            {import.meta.env.DEV && (
              <Route path="/xml-logistica-temp" element={<XmlLogisticaAnaliseTempPage />} />
            )}

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  </StrictMode>,
);
