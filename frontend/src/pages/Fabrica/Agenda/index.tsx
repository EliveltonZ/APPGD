import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { fetchAgenda } from "../../../services/agenda";
import { montarAgenda } from "../../../features/agenda/engine/montar";
import type { DadosAgenda } from "../../../features/agenda/engine/tipos";
import { AgendaHeader } from "../../../features/agenda/components/AgendaHeader";
import { AgendaGrade } from "../../../features/agenda/components/AgendaGrade";
import type { Foco } from "../../../features/agenda/components/AgendaGrade";
import { DicaBloco } from "../../../features/agenda/components/DicaBloco";
import type { DicaHandle } from "../../../features/agenda/components/DicaBloco";
import { DetalheBloco } from "../../../features/agenda/components/DetalheBloco";
import { MenuBloco } from "../../../features/agenda/components/MenuBloco";
import type { OpcaoMenu } from "../../../features/agenda/components/MenuBloco";
import type { ResultadoBusca } from "../../../features/agenda/engine/busca";
import { acharItem, paresDe } from "../../../features/agenda/detalhe";
import "./Agenda.css";

const UMA_HORA_MS = 3_600_000;
const UM_MINUTO_MS = 60_000;

/** Listas que abrem em janela (a Tarefa 12 implementa). */
type Lista = "conferir" | "semEstimativa";
/** Opções do botão direito no bloco. */
type OpcaoBloco = "detalhes" | "par";

function horaAgora(): string {
  const h = new Date();
  return `${String(h.getHours()).padStart(2, "0")}:${String(h.getMinutes()).padStart(2, "0")}`;
}

// Página da Agenda de Produção (sem AppLayout: cabeçalho próprio em tela cheia)
export function AgendaPage() {
  const { user } = useAuth();
  const toast = useToast();
  const podeEditar = Boolean(user?.permissions?.agenda_editar);

  const [dados, setDados] = useState<DadosAgenda | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState("");
  const [atualizando, setAtualizando] = useState(false);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<string | null>(null); // bloco com o painel de detalhes aberto
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [foco, setFoco] = useState<Foco | null>(null); // pedido para a grade rolar até um bloco
  // A caixa do mouse guarda a própria posição: a página não redesenha a cada movimento
  const dicaRef = useRef<DicaHandle>(null);
  const [fixado, setFixado] = useState(() => {
    try { return localStorage.getItem("agenda.painelFixado") === "1"; } catch { return false; }
  });
  const ultimaRef = useRef(0); // quando foi a última atualização bem-sucedida
  const emAndamento = useRef(false); // evita duas buscas ao mesmo tempo

  // Se montar a agenda falhar, não derruba a tela: fica sem agenda e mostra aviso
  const { agenda, erroMontar } = useMemo(() => {
    if (!dados) return { agenda: null, erroMontar: false };
    try {
      return { agenda: montarAgenda(dados), erroMontar: false };
    } catch {
      return { agenda: null, erroMontar: true };
    }
  }, [dados]);

  // Atualizou e o bloco selecionado sumiu da agenda: desfaz a seleção
  // (ajuste durante o desenho, padrão do React para estado que depende de outro valor)
  const [agendaAnterior, setAgendaAnterior] = useState(agenda);
  if (agenda !== agendaAnterior) {
    setAgendaAnterior(agenda);
    if (selecionado && (!agenda || !acharItem(agenda, selecionado))) setSelecionado(null);
  }

  // O toast muda de identidade a cada render do provedor; guardar numa ref evita
  // que "atualizar" mude e dispare nova busca (laço infinito em caso de erro)
  const toastRef = useRef(toast);
  useEffect(() => { toastRef.current = toast; });

  const atualizar = useCallback(async () => {
    if (emAndamento.current) return;
    emAndamento.current = true;
    setAtualizando(true);
    try {
      setDados(await fetchAgenda());
      ultimaRef.current = Date.now();
      setAtualizadoEm(horaAgora());
    } catch (e) {
      // Erro: avisa e mantém os dados anteriores na tela
      toastRef.current.error(e instanceof Error ? e.message : "Não foi possível atualizar a Agenda.");
    } finally {
      emAndamento.current = false;
      setAtualizando(false);
    }
  }, []);

  // Ao abrir + a cada 60 min
  useEffect(() => {
    void atualizar();
    const id = setInterval(() => void atualizar(), UMA_HORA_MS);
    return () => clearInterval(id);
  }, [atualizar]);

  // Ao voltar para a aba, se a última atualização tem mais de 1 min
  useEffect(() => {
    const aoVoltar = () => {
      if (document.visibilityState === "visible" && Date.now() - ultimaRef.current > UM_MINUTO_MS) {
        void atualizar();
      }
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [atualizar]);

  // ── Ganchos da Tarefa 12 (janelas de listas e de estimativa) ──
  const abrirLista = useCallback((lista: Lista) => {
    void lista; // a Tarefa 12 abre a janela "A conferir" ou "Sem estimativa"
  }, []);
  const abrirEstimativa = useCallback((oc: number) => {
    void oc; // a Tarefa 12 abre a edição da estimativa desta O.C.
  }, []);

  // ── Seleção, detalhes, menu e caixa do mouse ──
  const esconderDica = useCallback(() => dicaRef.current?.mover(null, 0, 0), []);
  const passarMouse = useCallback((id: string | null, x: number, y: number) => dicaRef.current?.mover(id, x, y), []);
  const abrirDetalhe = useCallback((id: string) => { esconderDica(); setDetalhe(id); }, [esconderDica]);
  const abrirMenu = useCallback((id: string, x: number, y: number) => setMenu({ id, x, y }), []);
  // Ao fechar o menu, o foco do teclado volta para o bloco (sem rolar a agenda)
  const fecharMenu = useCallback(() => {
    if (menu) {
      document.querySelector<HTMLElement>(`.agenda-grade .seg[role="button"][data-id="${CSS.escape(menu.id)}"]`)
        ?.focus({ preventScroll: true });
    }
    setMenu(null);
  }, [menu]);
  const fecharDetalhe = useCallback(() => setDetalhe(null), []);
  // Seleciona o bloco e leva a vista até o par dele no outro setor
  const irParaPar = useCallback((id: string) => {
    setDetalhe(null);
    setSelecionado(id);
    setFoco({ id, modo: "par" });
  }, []);

  // Busca: rola até o bloco, seleciona como um clique, destaca o par e pisca 2 vezes
  const irPara = useCallback((r: ResultadoBusca) => {
    const { tipo, id, slot } = r.onde;
    if (tipo === "sem-estimativa") { abrirLista("semEstimativa"); return; }
    if (tipo === "fora") {
      toastRef.current.error(`O.C. ${r.oc} não está na grade — veja A conferir.`);
      abrirLista("conferir");
      return;
    }
    const alvo = tipo === "avulsa" ? `av:${r.oc}` : id;
    if (!alvo) return;
    setDetalhe(null);
    setMenu(null);
    setSelecionado(alvo);
    setFoco({ id: alvo, modo: "achado", slot });
  }, [abrirLista]);

  // Esc: fecha os detalhes; sem detalhes, desfaz a seleção (o menu e a busca tratam o próprio Esc)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (detalhe) { setDetalhe(null); return; }
      if (selecionado) setSelecionado(null);
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [detalhe, selecionado]);

  // Clique fora da agenda desfaz a seleção (menos na busca, no menu ☰ e nas janelas da agenda)
  useEffect(() => {
    if (!selecionado || detalhe) return;
    const clique = (e: MouseEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (!alvo || !document.contains(alvo)) return; // alvo já substituído por um redesenho
      if (alvo.closest(".agenda-grade, .agenda-sobre, .agenda-busca, .agenda-header__menu")) return;
      setSelecionado(null);
    };
    document.addEventListener("click", clique);
    return () => document.removeEventListener("click", clique);
  }, [selecionado, detalhe]);

  // Opções do botão direito (só dados; a ação fica em escolherMenu)
  const opcoesMenu = useMemo((): { titulo: string; opcoes: OpcaoMenu<OpcaoBloco>[] } | null => {
    if (!menu || !agenda) return null;
    const it = acharItem(agenda, menu.id);
    if (!it) return null;
    const oc = it.tipo === "peca" ? it.peca.oc : it.tipo === "fila" ? it.bloco.oc : it.lembrete.oc;
    const cliente = agenda.pedidos.get(oc)?.cliente;
    const opcoes: OpcaoMenu<OpcaoBloco>[] = [{ chave: "detalhes", texto: "Abrir detalhes" }];
    if (it.tipo !== "lembrete" && paresDe(agenda, menu.id).length) {
      const setor = it.tipo === "peca" ? it.peca.setor : it.bloco.setor;
      opcoes.push({ chave: "par", texto: `Ir para o bloco correspondente (${setor === "M" ? "customização" : "montagem"})` });
    }
    return { titulo: cliente ? `O.C. ${oc} · ${cliente}` : `O.C. ${oc}`, opcoes };
  }, [menu, agenda]);

  const escolherMenu = useCallback((chave: OpcaoBloco) => {
    if (!menu) return;
    if (chave === "par") { irParaPar(menu.id); return; }
    setSelecionado(menu.id);
    abrirDetalhe(menu.id);
  }, [menu, irParaPar, abrirDetalhe]);

  function alternarFixar() {
    setFixado((v) => {
      try { localStorage.setItem("agenda.painelFixado", v ? "0" : "1"); } catch { /* sem armazenamento */ }
      return !v;
    });
  }

  return (
    <div className="agenda-page">
      <AgendaHeader
        agenda={agenda}
        atualizadoEm={atualizadoEm}
        atualizando={atualizando}
        fixado={fixado}
        podeEditar={podeEditar}
        onAtualizar={() => void atualizar()}
        onAlternarFixar={alternarFixar}
        onEscolher={irPara}
      />
      <main className="agenda-corpo">
        {erroMontar && <p>Não foi possível montar a agenda com os dados recebidos. Clique em ↻ ou avise o responsável.</p>}
        {!agenda && !erroMontar && (atualizando ? <p>Carregando a Agenda…</p> : <p>Não foi possível carregar a Agenda. Use o botão ↻ para tentar de novo.</p>)}
        {agenda && dados && (
          <AgendaGrade
            agenda={agenda}
            dados={dados}
            selecionado={selecionado}
            onSelecionar={setSelecionado}
            onAbrirDetalhe={abrirDetalhe}
            onPassarMouse={passarMouse}
            onMenu={abrirMenu}
            foco={foco}
          />
        )}
      </main>
      {agenda && dados && <DicaBloco ref={dicaRef} agenda={agenda} dados={dados} />}
      {menu && opcoesMenu && (
        <MenuBloco
          x={menu.x}
          y={menu.y}
          titulo={opcoesMenu.titulo}
          opcoes={opcoesMenu.opcoes}
          onEscolher={escolherMenu}
          onFechar={fecharMenu}
        />
      )}
      {detalhe && agenda && dados && (
        <DetalheBloco
          agenda={agenda}
          dados={dados}
          id={detalhe}
          podeEditar={podeEditar}
          onFechar={fecharDetalhe}
          onAbrir={abrirDetalhe}
          onIrParaPar={irParaPar}
          onEditarEstimativa={abrirEstimativa}
        />
      )}
    </div>
  );
}
