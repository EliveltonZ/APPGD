import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { fetchAgenda, salvarMargem } from "../../../services/agenda";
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
import { CHAVE_AVISO_DIA, deveAvisarHoje, lerErroApi } from "../../../features/agenda/acoes";
import { contarForaDaGrade } from "../../../features/agenda/grade";
import { PainelAgenda } from "../../../features/agenda/components/PainelAgenda";
import type { PainelHandle } from "../../../features/agenda/components/PainelAgenda";
import { ModalSemEstimativa } from "../../../features/agenda/components/ModalSemEstimativa";
import { ModalAConferir } from "../../../features/agenda/components/ModalAConferir";
import { ModalEstimativa } from "../../../features/agenda/components/ModalEstimativa";
import { ModalPostos } from "../../../features/agenda/components/ModalPostos";
import { ModalAvisos } from "../../../features/agenda/components/ModalAvisos";
import "./Agenda.css";

const UMA_HORA_MS = 3_600_000;
const UM_MINUTO_MS = 60_000;

/** Listas que abrem em janela. */
type Lista = "conferir" | "semEstimativa";
/** Janela aberta (uma por vez, como o #modal do protótipo). A estimativa abre por cima dos detalhes. */
type Janela =
  | { tipo: Lista }
  | { tipo: "estimativa"; oc: number }
  | { tipo: "postos" }
  | { tipo: "avisos"; hoje: string };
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
  // Painel fixo por padrão (protótipo: só fica solto se a pessoa soltou)
  const [fixado, setFixado] = useState(() => {
    try { return localStorage.getItem("agenda.painelFixado") !== "0"; } catch { return true; }
  });
  const painelRef = useRef<PainelHandle>(null);
  const [janela, setJanela] = useState<Janela | null>(null);
  // Avisos do dia: dia (do servidor) da primeira busca do dia, à espera da agenda montada
  const [avisoPendente, setAvisoPendente] = useState<string | null>(null);
  const avisoVisto = useRef(false);
  const ultimaRef = useRef(0); // quando foi a última atualização bem-sucedida
  const emAndamento = useRef(false); // evita duas buscas ao mesmo tempo
  const deNovo = useRef(false); // pedido de atualização durante outra: busca de novo no fim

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

  // Depois de gravar, a busca precisa acontecer mesmo se outra já estiver em andamento
  // (senão a janela mostraria dados antigos): marca "de novo" e a busca em andamento repete no fim.
  const atualizar = useCallback(async () => {
    if (emAndamento.current) { deNovo.current = true; return; }
    emAndamento.current = true;
    setAtualizando(true);
    try {
      do {
        deNovo.current = false;
        try {
          const d = await fetchAgenda();
          setDados(d);
          ultimaRef.current = Date.now();
          setAtualizadoEm(horaAgora());
          // Primeira busca desta abertura: é a primeira entrada do dia? (data guardada no navegador)
          if (!avisoVisto.current) {
            avisoVisto.current = true;
            const hoje = d.agora.slice(0, 10);
            let ultimo: string | null = null;
            try { ultimo = localStorage.getItem(CHAVE_AVISO_DIA); } catch { /* sem armazenamento */ }
            if (deveAvisarHoje(ultimo, hoje)) {
              try { localStorage.setItem(CHAVE_AVISO_DIA, hoje); } catch { /* sem armazenamento */ }
              setAvisoPendente(hoje);
            }
          }
        } catch (e) {
          // Erro: avisa e mantém os dados anteriores na tela
          toastRef.current.error(e instanceof Error ? e.message : "Não foi possível atualizar a Agenda.");
        }
      } while (deNovo.current);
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

  // ── Janelas: listas, estimativa, postos e avisos do dia ──
  const abrirLista = useCallback((lista: Lista) => setJanela({ tipo: lista }), []);
  const abrirEstimativa = useCallback((oc: number) => setJanela({ tipo: "estimativa", oc }), []);
  const fecharJanela = useCallback(() => setJanela(null), []);
  const nSem = agenda?.semEstimativa.length ?? 0;
  // Blocos em posto sem coluna na grade (não são desenhados): contam em A conferir, para nada sumir sem aviso
  const nForaDaGrade = useMemo(() => (agenda && dados ? contarForaDaGrade(agenda, dados) : 0), [agenda, dados]);
  const nConferir = agenda ? agenda.aConferir.length + agenda.semPosto.length + nForaDaGrade : 0;

  // Ajustes durante o desenho (padrão do React para estado que depende de outro valor):
  // - avisos do dia: só abre se há algo em Sem estimativa ou A conferir e nenhuma outra janela está aberta;
  // - lista que ficou vazia fecha sozinha (protótipo: openSemModal/openCfModal sem itens).
  if (avisoPendente && agenda) {
    setAvisoPendente(null);
    if ((nSem > 0 || nConferir > 0) && !janela) setJanela({ tipo: "avisos", hoje: avisoPendente });
  }
  if (agenda && ((janela?.tipo === "semEstimativa" && nSem === 0) || (janela?.tipo === "conferir" && nConferir === 0))) {
    setJanela(null);
  }

  // Margem de segurança: grava e recalcula (a fila anda)
  const gravarMargem = useCallback(async (dias: number): Promise<boolean> => {
    try {
      await salvarMargem(dias);
    } catch (e) {
      toastRef.current.error(lerErroApi(e).mensagem);
      return false;
    }
    await atualizar();
    return true;
  }, [atualizar]);
  const irHoje = useCallback(() => setFoco({ id: "", modo: "hoje" }), []);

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
        onCadastroPostos={() => setJanela({ tipo: "postos" })}
        onPinEntrar={() => painelRef.current?.entrar()}
        onPinSair={() => painelRef.current?.sair()}
      />
      <main className="agenda-corpo">
        {agenda && dados && (
          <PainelAgenda
            ref={painelRef}
            agenda={agenda}
            margem={dados.config.margemDias}
            podeEditar={podeEditar}
            fixado={fixado}
            onAbrirLista={abrirLista}
            onIrHoje={irHoje}
            onSalvarMargem={gravarMargem}
            foraDaGrade={nForaDaGrade}
          />
        )}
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
      {janela && agenda && dados && (
        <>
          {janela.tipo === "semEstimativa" && (
            <ModalSemEstimativa agenda={agenda} dados={dados} podeEditar={podeEditar} onFechar={fecharJanela} onSalvo={atualizar} />
          )}
          {janela.tipo === "conferir" && (
            <ModalAConferir
              agenda={agenda}
              dados={dados}
              podeEditar={podeEditar}
              foraDaGrade={nForaDaGrade}
              onFechar={fecharJanela}
              onSalvo={atualizar}
            />
          )}
          {janela.tipo === "estimativa" && (
            <ModalEstimativa
              key={janela.oc}
              oc={janela.oc}
              agenda={agenda}
              dados={dados}
              podeEditar={podeEditar}
              onFechar={fecharJanela}
              onSalvo={atualizar}
            />
          )}
          {janela.tipo === "postos" && (
            <ModalPostos dados={dados} podeEditar={podeEditar} onFechar={fecharJanela} onSalvo={atualizar} />
          )}
          {janela.tipo === "avisos" && (
            <ModalAvisos hoje={janela.hoje} nSem={nSem} nConferir={nConferir} onAbrir={abrirLista} onFechar={fecharJanela} />
          )}
        </>
      )}
    </div>
  );
}
