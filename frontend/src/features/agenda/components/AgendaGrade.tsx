import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent, UIEvent } from "react";
import type { Agenda } from "../engine/montar";
import type { DadosAgenda } from "../engine/tipos";
import type { Calendario } from "../engine/calendario";
import type { Linhas } from "../grade";
import {
  ALTURA_UTIL, G, LARGURA_DIAS, diaNoTopo, larguraBase, limitarZoom, montarColunas,
  montarDesenhos, montarLinhas,
} from "../grade";
import { Q } from "../engine/calendario";
import { paresDe } from "../detalhe";
import { ajustarTexto } from "./ajustarTexto";
import { ColunaDias } from "./ColunaDias";
import { Quadro } from "./Quadro";

interface Props {
  agenda: Agenda;
  /** Dados brutos: a grade precisa dos postos, das passagens e dos nomes das pessoas. */
  dados: Pick<DadosAgenda, "postos" | "postoUsuario" | "usuarios">;
  selecionado: string | null;
  onSelecionar: (id: string | null) => void;
  onAbrirDetalhe: (id: string) => void;
  onPassarMouse: (id: string | null, x: number, y: number) => void;
  /** Botão direito num bloco (posição do mouse na tela). */
  onMenu: (id: string, x: number, y: number) => void;
  /** Pedido para levar a vista até um bloco (busca) ou até o par do selecionado. Um objeto novo a cada pedido. */
  foco: Foco | null;
}

/**
 * achado: rola até o bloco `id` (ou até o dia de `slot`, se ele não estiver desenhado) e faz piscar 2 vezes;
 * par: rola até o par do bloco selecionado e faz ele pular de novo;
 * hoje: rola até o dia de hoje (botão "Ir para hoje" do painel; `id` não é usado).
 */
export interface Foco {
  id: string;
  modo: "achado" | "par" | "hoje";
  slot?: number;
}

const CHAVE_ZOOM = "agenda.zoom";
const CHAVE_DIVISORIA = "agenda.divisoria";
/** Passo do zoom nos botões e em cada "clique" da rodinha. */
const PASSO_ZOOM = 0.05;
/** Tempo máximo entre dois cliques para contar como duplo clique (ms). */
const DUPLO_CLIQUE_MS = 450;
/** Duração das 2 piscadas do bloco achado (2 × 1,2 s). */
const PISCAR_MS = 2400;

function lerNumero(chave: string): number | null {
  try {
    const v = parseFloat(localStorage.getItem(chave) ?? "");
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}
function gravar(chave: string, valor: number) {
  try { localStorage.setItem(chave, String(valor)); } catch { /* sem armazenamento */ }
}

// Rola o quadro na horizontal se o bloco estiver fora da vista (porta revealPar)
function mostrarNaHorizontal(el: HTMLElement) {
  const pn = el.closest<HTMLElement>(".pane");
  if (!pn || pn.clientWidth < 40) return;
  const l = el.offsetLeft;
  if (l < pn.scrollLeft || l + el.offsetWidth > pn.scrollLeft + pn.clientWidth) pn.scrollLeft = Math.max(0, l - 24);
}

// Grade da Agenda: dois quadros (Montagem | Customização + Flexíveis) com coluna de dias fixa,
// rolagem vertical junta, divisória arrastável e zoom 70–200%. Porta paneHTML/render do protótipo.
function AgendaGradeBase({ agenda, dados, selecionado, onSelecionar, onAbrirDetalhe, onPassarMouse, onMenu, foco }: Props) {
  const raizRef = useRef<HTMLDivElement>(null);
  const diasRef = useRef<HTMLDivElement>(null);
  const paneMRef = useRef<HTMLDivElement>(null);
  const paneCRef = useRef<HTMLDivElement>(null);
  const divRef = useRef<HTMLDivElement>(null);
  const padRef = useRef<HTMLDivElement>(null);

  const [zoom, setZoom] = useState(() => {
    const z = lerNumero(CHAVE_ZOOM);
    return z != null && z >= 0.7 && z <= 2 ? z : 1;
  });
  const [largura, setLargura] = useState(0); // largura útil da grade (medida na tela)
  const [editandoZoom, setEditandoZoom] = useState(false);

  // Largura do quadro de Montagem (px); null = 62% do máximo
  const [divisoriaSalva] = useState(() => lerNumero(CHAVE_DIVISORIA));
  const divisoria = useRef<number | null>(divisoriaSalva);
  // A pessoa já mexeu na divisória (neste navegador)? Se não, o padrão de 62% é recalculado a cada medida
  const divisoriaDoUsuario = useRef(divisoriaSalva != null);
  const zoomRef = useRef(zoom);
  const topoAntes = useRef<number | null>(null);
  const anterior = useRef<{ cal: Calendario; linhas: Linhas } | null>(null);

  // ── Dados derivados (só mudam com a agenda) ──
  const colunas = useMemo(() => montarColunas(agenda, dados), [agenda, dados]);
  const { desenhosM, desenhosC } = useMemo(() => {
    const chM = new Set(colunas.montagem.map((c) => c.chave));
    const todos = montarDesenhos(agenda, [...colunas.montagem, ...colunas.customizacao]);
    return { desenhosM: todos.filter((d) => chM.has(d.coluna)), desenhosC: todos.filter((d) => !chM.has(d.coluna)) };
  }, [agenda, colunas]);

  // Par do selecionado (mesma O.C. no outro setor): pula de leve e fica contornado
  const pares = useMemo(() => new Set(paresDe(agenda, selecionado)), [agenda, selecionado]);

  // ── Medidas ──
  // Largura base: a 100%, com a divisória toda à direita, cabem 6 postos de montagem
  // (tira a coluna do dia, a divisória e a barra de rolagem)
  const base = largura ? larguraBase(largura - LARGURA_DIAS - 7 - 10 - 2, colunas.montagem.length) : 41;
  const w = Math.round(base * zoom);
  const alturaUtil = Math.round(ALTURA_UTIL * zoom);
  const linhas = useMemo(() => montarLinhas(agenda.cal, agenda.ultimoDia, alturaUtil), [agenda, alturaUtil]);

  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  // Mede a largura da grade (e de novo quando a janela muda de tamanho)
  useEffect(() => {
    const el = raizRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLargura(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Mantém o mesmo dia no topo quando o zoom ou a agenda mudam; na 1ª vez, hoje no topo
  useLayoutEffect(() => {
    const rolarPara = (y: number) => {
      for (const p of [diasRef.current, paneMRef.current, paneCRef.current]) if (p) p.scrollTop = y;
    };
    const ant = anterior.current;
    anterior.current = { cal: agenda.cal, linhas };
    if (!ant) { rolarPara(linhas.topo[agenda.hojeDia] ?? 0); return; }
    if (ant.linhas === linhas) return;
    const y = topoAntes.current ?? paneCRef.current?.scrollTop ?? 0;
    topoAntes.current = null;
    const d = diaNoTopo(ant.linhas, y);
    const frac = ant.linhas.altura[d] ? (y - ant.linhas.topo[d]) / ant.linhas.altura[d] : 0;
    const nd = Math.max(0, Math.min(linhas.topo.length - 1, agenda.cal.diaDe(ant.cal.data(d))));
    rolarPara((linhas.topo[nd] ?? 0) + frac * (linhas.altura[nd] ?? 0));
  }, [agenda, linhas]);

  // Largura máxima do quadro de Montagem: todos os postos dele, sem esconder a customização
  const maxDivisoria = useCallback((): number => {
    const sc = raizRef.current, pm = paneMRef.current, dc = diasRef.current, sp = divRef.current;
    if (!sc || !pm || !dc || !sp) return 0;
    const cv = pm.firstElementChild as HTMLElement | null;
    const cheio = (cv?.offsetWidth ?? 0) + (pm.offsetWidth - pm.clientWidth);
    return Math.max(0, Math.min(cheio, sc.clientWidth - dc.offsetWidth - sp.offsetWidth - 3));
  }, []);

  // Aplica a divisória e compensa a barra horizontal na coluna dos dias (linhas alinhadas)
  useLayoutEffect(() => {
    const pm = paneMRef.current, pc = paneCRef.current;
    if (!pm || !pc) return;
    const mx = maxDivisoria();
    // Enquanto a pessoa não mexeu, vale 62% do máximo (recalculado: a 1ª medida pode vir com largura 0)
    if (!divisoriaDoUsuario.current || divisoria.current == null) divisoria.current = Math.round(mx * 0.62);
    pm.style.width = `${Math.max(0, Math.min(divisoria.current, mx))}px`;
    if (padRef.current) padRef.current.style.height = `${pc.offsetHeight - pc.clientHeight}px`;
  }, [w, largura, colunas, linhas, maxDivisoria]);

  // Ajusta o texto dos blocos depois de desenhar
  useLayoutEffect(() => {
    if (raizRef.current) ajustarTexto(raizRef.current, zoom);
  }, [desenhosM, desenhosC, w, alturaUtil, zoom, largura]);

  // ── Levar a vista até um bloco ──
  const rolarVertical = useCallback((y: number) => {
    for (const p of [diasRef.current, paneMRef.current, paneCRef.current]) if (p) p.scrollTop = Math.max(0, y);
  }, []);

  const focoFeito = useRef<Foco | null>(null);
  const timerPiscar = useRef(0);
  useEffect(() => () => clearTimeout(timerPiscar.current), []);
  useLayoutEffect(() => {
    const raiz = raizRef.current;
    if (!foco || focoFeito.current === foco || !raiz) return;
    focoFeito.current = foco;
    if (foco.modo === "hoje") { rolarVertical(linhas.topo[agenda.hojeDia] ?? 0); return; }
    const pedacos = (id: string) => [...raiz.querySelectorAll<HTMLElement>(`.ag-quadro .seg[data-id="${CSS.escape(id)}"]`)];
    let els = foco.modo === "par" ? [...raiz.querySelectorAll<HTMLElement>(".ag-quadro .seg.par")] : pedacos(foco.id);
    let dia: number | null = null;
    if (!els.length && foco.modo === "achado" && foco.slot != null) {
      // Lembrete escondido no "+N ver lista": destaca o "+N" do dia (dia parado vai para o próximo útil)
      dia = Math.floor(foco.slot / Q);
      let d = dia;
      while (d <= agenda.ultimoDia && !agenda.cal.util(d)) d++;
      els = pedacos(`avd:${d}`);
    }
    if (els.length) dia = diaNoTopo(linhas, Math.min(...els.map((el) => parseFloat(el.style.top) || 0)));
    if (dia == null) return;
    // Um dia acima do bloco, para o cabeçalho dos postos não cobrir
    rolarVertical((linhas.topo[dia] ?? 0) - alturaUtil);
    if (els[0]) mostrarNaHorizontal(els[0]);
    if (foco.modo === "par") {
      // Faz o par pular de novo
      for (const el of els) { el.style.animation = "none"; void el.offsetWidth; el.style.animation = ""; }
      // O foco do teclado vai para o par (sem rolar de novo)
      els.find((el) => el.tabIndex >= 0)?.focus({ preventScroll: true });
      return;
    }
    clearTimeout(timerPiscar.current);
    raiz.querySelectorAll(".seg.achado").forEach((el) => el.classList.remove("achado"));
    for (const el of els) { void el.offsetWidth; el.classList.add("achado"); }
    timerPiscar.current = window.setTimeout(() => els.forEach((el) => el.classList.remove("achado")), PISCAR_MS);
  }, [foco, agenda, linhas, alturaUtil, rolarVertical]);

  // Ao selecionar, traz o par para a vista na horizontal (só quando a seleção muda, não a cada atualização)
  const selAnterior = useRef(selecionado);
  useLayoutEffect(() => {
    if (selAnterior.current === selecionado) return;
    selAnterior.current = selecionado;
    if (!pares.size) return;
    const el = raizRef.current?.querySelector<HTMLElement>(".ag-quadro .seg.par");
    if (el) mostrarNaHorizontal(el);
  }, [selecionado, pares]);

  // ── Zoom ──
  const mudarZoom = useCallback((valor: number) => {
    const z = limitarZoom(valor);
    const atual = zoomRef.current;
    if (Math.abs(z - atual) < 0.001) return;
    topoAntes.current = paneCRef.current?.scrollTop ?? null;
    if (divisoriaDoUsuario.current && divisoria.current != null) divisoria.current =Math.round((divisoria.current * z) / atual);
    zoomRef.current = z;
    gravar(CHAVE_ZOOM, z);
    setZoom(z);
  }, []);

  // Ctrl + rodinha: acumula o giro e muda 5% a cada "clique" completo; rodinha na coluna dos dias rola os quadros
  useEffect(() => {
    const dc = diasRef.current, pm = paneMRef.current, pc = paneCRef.current;
    if (!dc || !pm || !pc) return;
    let acumulado = 0;
    let alvo: number | null = null;
    let timer = 0;
    const rodinhaZoom = (e: WheelEvent): boolean => {
      if (!e.ctrlKey) return false;
      e.preventDefault();
      acumulado += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      const passos = Math.trunc(acumulado / 100);
      if (!passos) return true;
      acumulado -= passos * 100;
      alvo = limitarZoom((alvo ?? zoomRef.current) - passos * PASSO_ZOOM);
      clearTimeout(timer);
      timer = window.setTimeout(() => { const z = alvo; alvo = null; if (z != null) mudarZoom(z); }, 16);
      return true;
    };
    const naColunaDias = (e: WheelEvent) => {
      e.preventDefault();
      if (rodinhaZoom(e)) return;
      // deltaMode: 0 = px, 1 = linhas (≈16px), 2 = páginas (altura visível)
      const fator = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? pc.clientHeight : 1;
      pc.scrollTop += e.deltaY * fator;
    };
    const nosQuadros = (e: WheelEvent) => { rodinhaZoom(e); };
    dc.addEventListener("wheel", naColunaDias, { passive: false });
    pm.addEventListener("wheel", nosQuadros, { passive: false });
    pc.addEventListener("wheel", nosQuadros, { passive: false });
    return () => {
      clearTimeout(timer);
      dc.removeEventListener("wheel", naColunaDias);
      pm.removeEventListener("wheel", nosQuadros);
      pc.removeEventListener("wheel", nosQuadros);
    };
  }, [mudarZoom]);

  // Texto do zoom: 1 clique = digitar o valor; 2 cliques = voltar para 100%
  const cliqueZoom = useRef(0);
  const clicarTextoZoom = () => {
    if (cliqueZoom.current) {
      clearTimeout(cliqueZoom.current);
      cliqueZoom.current = 0;
      mudarZoom(1);
      return;
    }
    cliqueZoom.current = window.setTimeout(() => {
      cliqueZoom.current = 0;
      zoomFeito.current = false;
      setEditandoZoom(true);
    }, 260);
  };
  useEffect(() => () => clearTimeout(cliqueZoom.current), []);

  // Aplica uma vez só: o Esc (ou o Enter) fecha o campo e o "blur" que vem depois não aplica de novo
  const zoomFeito = useRef(false);
  const fecharEdicaoZoom = (texto: string | null) => {
    if (zoomFeito.current) return;
    zoomFeito.current = true;
    setEditandoZoom(false);
    if (texto == null) return;
    const v = parseFloat(texto.replace(",", "."));
    if (!Number.isNaN(v)) mudarZoom(v / 100);
  };

  // ── Rolagem vertical junta ──
  const aoRolar = (e: UIEvent<HTMLDivElement>) => {
    const y = e.currentTarget.scrollTop;
    for (const p of [diasRef.current, paneMRef.current, paneCRef.current]) if (p && p !== e.currentTarget && p.scrollTop !== y) p.scrollTop = y;
    sairDoBloco(0, 0);
  };

  // ── Divisória ──
  const arrasto = useRef<{ x: number; w: number } | null>(null);
  const salvarDivisoria = () => {
    if (divisoria.current == null) return;
    divisoriaDoUsuario.current = true;
    gravar(CHAVE_DIVISORIA, divisoria.current);
  };
  const aoApertarDivisoria = (e: PointerEvent<HTMLDivElement>) => {
    if (!paneMRef.current) return;
    arrasto.current = { x: e.clientX, w: paneMRef.current.offsetWidth };
    e.currentTarget.classList.add("on");
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const aoMoverDivisoria = (e: PointerEvent<HTMLDivElement>) => {
    const a = arrasto.current;
    if (!a || !paneMRef.current) return;
    divisoria.current = Math.max(0, Math.min(maxDivisoria(), a.w + e.clientX - a.x));
    paneMRef.current.style.width = `${divisoria.current}px`;
  };
  const aoSoltarDivisoria = (e: PointerEvent<HTMLDivElement>) => {
    if (!arrasto.current) return;
    arrasto.current = null;
    e.currentTarget.classList.remove("on");
    salvarDivisoria();
  };
  const teclaDivisoria = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || !paneMRef.current) return;
    e.preventDefault();
    const passo = 4 * w + G;
    divisoria.current = Math.max(0, Math.min(maxDivisoria(), paneMRef.current.offsetWidth + (e.key === "ArrowRight" ? passo : -passo)));
    paneMRef.current.style.width = `${divisoria.current}px`;
    salvarDivisoria();
  };

  // ── Clique, duplo clique e mouse sobre os blocos ──
  const ultimoClique = useRef<{ id: string; t: number } | null>(null);
  const aoClicar = (e: MouseEvent<HTMLDivElement>) => {
    const alvo = e.target as HTMLElement;
    if (alvo.closest(".ag-zoom, .ag-split, .ghead")) return;
    const el = alvo.closest<HTMLElement>("[data-id]");
    if (!el) { ultimoClique.current = null; onSelecionar(null); return; }
    const id = el.dataset.id ?? "";
    // "+N ver lista" abre a lista do dia direto
    if (id.startsWith("avd:")) { onAbrirDetalhe(id); return; }
    const agora = Date.now();
    const u = ultimoClique.current;
    if (u && u.id === id && agora - u.t < DUPLO_CLIQUE_MS) {
      // Duplo clique: o bloco fica selecionado (o 1º clique pode ter desmarcado) e abre os detalhes
      ultimoClique.current = null;
      onSelecionar(id);
      onAbrirDetalhe(id);
      return;
    }
    ultimoClique.current = { id, t: agora };
    onSelecionar(selecionado === id ? null : id);
  };

  // Teclado: Enter seleciona; Enter de novo (ou Shift+Enter) abre os detalhes. Esc é tratado na página.
  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || (e.key !== "Enter" && e.key !== " ")) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>(".seg[data-id]");
    if (!el) return;
    e.preventDefault();
    const id = el.dataset.id ?? "";
    if (id.startsWith("avd:")) { onAbrirDetalhe(id); return; }
    onSelecionar(id);
    if (e.shiftKey || selecionado === id) onAbrirDetalhe(id);
  };

  // Botão direito: menu com "Abrir detalhes" / "Ir para o correspondente"
  const aoMenu = (e: MouseEvent<HTMLDivElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>(".seg[data-id]");
    const id = el?.dataset.id ?? "";
    if (!el || !id || id.startsWith("avd:")) return;
    e.preventDefault();
    sairDoBloco(e.clientX, e.clientY);
    // Tecla de menu do teclado: sem posição do mouse, abre junto do bloco
    if (!e.clientX && !e.clientY) {
      const r = el.getBoundingClientRect();
      onMenu(id, r.left + 8, r.top + 8);
      return;
    }
    onMenu(id, e.clientX, e.clientY);
  };

  const sobre = useRef<string | null>(null);
  const sairDoBloco = (x: number, y: number) => {
    if (sobre.current == null) return;
    sobre.current = null;
    onPassarMouse(null, x, y);
  };
  const aoMoverMouse = (e: MouseEvent<HTMLDivElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-id]");
    const id = el?.dataset.id ?? null;
    if (id == null) { sairDoBloco(e.clientX, e.clientY); return; }
    sobre.current = id;
    onPassarMouse(id, e.clientX, e.clientY);
  };

  return (
    <div
      className="agenda-grade"
      ref={raizRef}
      onClick={aoClicar}
      onKeyDown={aoTeclar}
      onContextMenu={aoMenu}
      onMouseMove={aoMoverMouse}
      onMouseLeave={(e) => sairDoBloco(e.clientX, e.clientY)}
      onPointerDown={(e) => sairDoBloco(e.clientX, e.clientY)}
    >
      <div className="ag-zoom" role="group" aria-label="Zoom da agenda" title="Zoom da agenda · também com Ctrl + rodinha do mouse">
        <button type="button" aria-label="Diminuir zoom" onClick={() => mudarZoom(zoom - PASSO_ZOOM)}>−</button>
        {editandoZoom ? (
          <input
            type="number"
            min={70}
            max={200}
            step={1}
            defaultValue={Math.round(zoom * 100)}
            aria-label="Zoom em %"
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); fecharEdicaoZoom(e.currentTarget.value); }
              else if (e.key === "Escape") { e.preventDefault(); fecharEdicaoZoom(null); }
            }}
            onBlur={(e) => fecharEdicaoZoom(e.currentTarget.value)}
          />
        ) : (
          <button type="button" className="ag-zoom__txt" title="1 clique: digitar o zoom · 2 cliques: voltar para 100%" onClick={clicarTextoZoom}>
            {Math.round(zoom * 100)}%
          </button>
        )}
        <button type="button" aria-label="Aumentar zoom" onClick={() => mudarZoom(zoom + PASSO_ZOOM)}>+</button>
      </div>

      <div className="pane ag-dias" ref={diasRef} onScroll={aoRolar}>
        <ColunaDias cal={agenda.cal} hojeDia={agenda.hojeDia} linhas={linhas} />
        <div ref={padRef} />
      </div>
      <div className="pane ag-quadro ag-paneM" ref={paneMRef} onScroll={aoRolar}>
        <Quadro
          colunas={colunas.montagem}
          desenhos={desenhosM}
          faixaMargem={agenda.faixaMargem}
          cal={agenda.cal}
          hojeDia={agenda.hojeDia}
          linhas={linhas}
          w={w}
          selecionado={selecionado}
          pares={pares}
        />
      </div>
      <div
        className="ag-split"
        ref={divRef}
        role="separator"
        aria-orientation="vertical"
        aria-label="Divisória entre Montagem e Customização"
        tabIndex={0}
        title="Arraste para os lados"
        onPointerDown={aoApertarDivisoria}
        onPointerMove={aoMoverDivisoria}
        onPointerUp={aoSoltarDivisoria}
        onPointerCancel={aoSoltarDivisoria}
        onKeyDown={teclaDivisoria}
      />
      <div className="pane ag-quadro ag-paneC" ref={paneCRef} onScroll={aoRolar}>
        <Quadro
          colunas={colunas.customizacao}
          desenhos={desenhosC}
          faixaMargem={agenda.faixaMargem}
          cal={agenda.cal}
          hojeDia={agenda.hojeDia}
          linhas={linhas}
          w={w}
          selecionado={selecionado}
          pares={pares}
        />
      </div>
    </div>
  );
}

export const AgendaGrade = memo(AgendaGradeBase);
