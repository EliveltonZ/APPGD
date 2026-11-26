import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent, UIEvent } from "react";
import type { Agenda } from "../engine/montar";
import type { DadosAgenda } from "../engine/tipos";
import type { Calendario } from "../engine/calendario";
import type { Coluna, Desenho, Grupo, Linhas } from "../grade";
import {
  ALTURA_UTIL, G, LARGURA_DIAS, diaNoTopo, infoDia, larguraBase, limitarZoom, montarColunas,
  montarDesenhos, montarLinhas, trechos,
} from "../grade";
import { BlocoAgenda } from "./BlocoAgenda";

interface Props {
  agenda: Agenda;
  /** Dados brutos: a grade precisa dos postos, das passagens e dos nomes das pessoas. */
  dados: Pick<DadosAgenda, "postos" | "postoUsuario" | "usuarios">;
  selecionado: string | null;
  onSelecionar: (id: string | null) => void;
  onAbrirDetalhe: (id: string) => void;
  onPassarMouse: (id: string | null, x: number, y: number) => void;
}

const CHAVE_ZOOM = "agenda.zoom";
const CHAVE_DIVISORIA = "agenda.divisoria";
/** Passo do zoom nos botões e em cada "clique" da rodinha. */
const PASSO_ZOOM = 0.05;
/** Tempo máximo entre dois cliques para contar como duplo clique (ms). */
const DUPLO_CLIQUE_MS = 450;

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

// ── Ajuste do texto dos blocos (porta fitText do protótipo) ──
// Cliente e ambiente quebram em até 3 linhas sem cortar palavra; a letra cresce um pouco com o zoom
// (máx. +20%). Trabalha em lotes (escreve tudo, mede tudo) para não deixar a tela lenta.
const LC_MAX = 3;
const FS_BASE = 10;
const FS_MAXESC = 1.2;

interface Medida {
  sg: HTMLElement;
  bt: HTMLElement | null;
  cli: HTMLElement | null;
  amb: HTMLElement | null;
  nc?: number;
  na?: number;
  over?: number;
}

const cabeTudo = (x: Medida): boolean => {
  if (x.sg.scrollHeight > x.sg.clientHeight + 1) return false;
  if (x.bt && x.bt.scrollWidth > x.bt.clientWidth + 1) return false;
  return ![x.cli, x.amb].some((el) => el && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1));
};
const liberaQuebra = (lista: Medida[]) => {
  for (const x of lista) for (const el of [x.cli, x.amb]) {
    if (!el) continue;
    el.classList.add("wr");
    el.style.setProperty("--lc", String(LC_MAX));
  }
};

function ajustarTexto(raiz: HTMLElement, zoom: number) {
  const todos: Medida[] = [...raiz.querySelectorAll<HTMLElement>(".ag-quadro .seg")].map((sg) => ({
    sg,
    bt: sg.querySelector<HTMLElement>(":scope > .bt"),
    cli: sg.querySelector<HTMLElement>(":scope > .cli"),
    amb: sg.querySelector<HTMLElement>(":scope > .amb"),
  })).filter((x) => x.cli || x.amb);
  // Volta ao estado inicial (o React reaproveita os elementos entre um desenho e outro)
  for (const x of todos) {
    x.sg.style.fontSize = "";
    x.bt?.classList.remove("semico");
    for (const el of [x.cli, x.amb]) { if (el) { el.classList.remove("wr"); el.style.removeProperty("--lc"); } }
  }
  // Tamanhos a tentar: do maior (cresce na metade do ritmo do zoom) até o normal
  const maxE = Math.min(FS_MAXESC, 1 + Math.max(0, zoom - 1) * 0.5);
  const niveis: number[] = [];
  for (let e = maxE; e > 1.001; e -= 0.05) niveis.push(e);
  let resta = todos;
  for (const e of niveis) {
    for (const x of resta) x.sg.style.fontSize = `${(FS_BASE * e).toFixed(2)}px`;
    liberaQuebra(resta);
    resta = resta.filter((x) => !cabeTudo(x));
    if (!resta.length) return;
  }
  // Tamanho normal: libera a quebra e, se faltar altura, tira linhas do texto mais comprido
  for (const x of resta) x.sg.style.fontSize = "";
  liberaQuebra(resta);
  const tiraIco = resta.map((x) => Boolean(x.bt && x.bt.querySelector(".icos") && x.bt.scrollWidth > x.bt.clientWidth + 1));
  resta.forEach((x, i) => { if (tiraIco[i]) x.bt?.classList.add("semico"); });
  // Palavra que não cabe inteira → uma linha só, com "…"
  const volta = resta.map((x) => [x.cli, x.amb].filter((el): el is HTMLElement => Boolean(el && el.scrollWidth > el.clientWidth + 1)));
  volta.forEach((l) => l.forEach((el) => el.classList.remove("wr")));
  const lh = FS_BASE * 1.18;
  for (const x of resta) {
    x.over = x.sg.scrollHeight - x.sg.clientHeight;
    x.nc = x.cli ? Math.round(x.cli.offsetHeight / lh) : 0;
    x.na = x.amb ? Math.round(x.amb.offsetHeight / lh) : 0;
  }
  for (const x of resta) {
    if ((x.over ?? 0) <= 1) continue;
    let nc = x.nc ?? 0;
    let na = x.na ?? 0;
    let tirar = Math.ceil(((x.over ?? 0) - 1) / lh);
    while (tirar > 0 && (nc > 1 || na > 1)) {
      if (na >= nc && na > 1) na--; else nc--;
      tirar--;
    }
    x.cli?.style.setProperty("--lc", String(Math.max(1, nc)));
    x.amb?.style.setProperty("--lc", String(Math.max(1, na)));
  }
}

// ── Um quadro (Montagem ou Customização + Flexíveis) ──
const ROTULO: Record<Grupo, string> = { M: "Montagem", C: "Customização", F: "Flexíveis" };

function Cabecalho({ c }: { c: Coluna }) {
  let nome;
  let titulo: string | undefined = c.ativo ? undefined : "Posto inativo (mostrado porque tem peça na agenda)";
  if (c.tipo === "avulsas") {
    nome = <>{c.nome}</>;
    titulo = "Ambientes sem montagem e sem customização (lembretes no dia do prazo)";
  } else if (c.tipo === "bancada" && c.pessoa == null) {
    nome = <>{c.nome} <span className="oc">· nenhuma pessoa</span></>;
  } else {
    nome = <>{c.nome} - <span className="oc">{c.pessoa ?? "Vago"}</span></>;
  }
  const cls = `ph${c.grupo === "F" ? " flex" : ""}${c.grupo === "C" ? " cust" : ""}${c.vago ? " vago" : ""}${c.ativo ? "" : " inativo"}`;
  return (
    <div className={cls} title={titulo}>
      <span className="nm">{nome}</span>
      <span className="mt"><span>manhã</span><span>tarde</span></span>
    </div>
  );
}

interface QuadroProps {
  colunas: Coluna[];
  desenhos: Desenho[];
  faixaMargem: Record<number, number[]>;
  cal: Calendario;
  hojeDia: number;
  linhas: Linhas;
  w: number;
  selecionado: string | null;
}

function QuadroBase({ colunas, desenhos, faixaMargem, cal, hojeDia, linhas, w, selecionado }: QuadroProps) {
  const pw = 4 * w + G;
  const total = colunas.length * pw;

  // Fundo (linhas dos dias): só muda com a agenda, o zoom ou as colunas
  const fundo = useMemo(() => linhas.altura.map((h, d) => {
    const info = infoDia(cal, d);
    if (!info.util) {
      return (
        <div key={d} className="row off" style={{ height: h }}>
          <div className="offband"><span>{info.motivo}</span></div>
        </div>
      );
    }
    return (
      <div key={d} className={`row${d === hojeDia ? " today" : ""}${d < hojeDia ? " past" : ""}`} style={{ height: h }}>
        {colunas.map((c) => <div key={c.chave} className={`pc${c.grupo === "F" ? " flex" : c.vago ? " vago" : ""}`} />)}
      </div>
    );
  }), [linhas, cal, hojeDia, colunas]);

  const indice = useMemo(() => new Map(colunas.map((c, i) => [c.chave, i])), [colunas]);

  // Margem de segurança desenhada (faixa tracejada)
  const faixas = useMemo(() => colunas.flatMap((c, pi) => {
    if (c.tipo !== "fixo") return [];
    return trechos(faixaMargem[c.postoId] ?? []).flatMap((r) => {
      const topo = linhas.topo[r.dia];
      const altura = linhas.altura[r.dia];
      if (topo == null || altura == null) return [];
      return [(
        <div
          key={`${c.chave}:${r.dia}`}
          className="faixa"
          style={{ left: pi * pw + r.q0 * w + 2, top: topo + 4, width: (r.q1 - r.q0 + 1) * w - 4, height: altura - 8 }}
        >
          {r.q1 - r.q0 >= 1 ? "margem" : ""}
        </div>
      )];
    });
  }), [colunas, faixaMargem, linhas, pw, w]);

  // Grupos do cabeçalho (faixa com o nome do setor)
  const grupos: { g: Grupo; l: Coluna[] }[] = [];
  for (const c of colunas) {
    const ult = grupos[grupos.length - 1];
    if (ult && ult.g === c.grupo) ult.l.push(c); else grupos.push({ g: c.grupo, l: [c] });
  }

  return (
    <div className="cv" style={{ width: total, "--w": `${w}px` } as CSSProperties}>
      <div className="ghead" style={{ width: total }}>
        {grupos.map((g, i) => (
          <div key={`${g.g}:${i}`} className={`hgrp hg-${g.g}`} style={{ width: g.l.length * pw }}>
            <div className="gband"><span>{ROTULO[g.g]}</span></div>
            <div className="gposts">{g.l.map((c) => <Cabecalho key={c.chave} c={c} />)}</div>
          </div>
        ))}
      </div>
      <div className="rows" style={{ width: total, height: linhas.total }}>
        {fundo}
        <div className="ov" style={{ width: total, height: linhas.total }}>
          {faixas}
          {desenhos.map((b) => {
            const pi = indice.get(b.coluna);
            if (pi == null) return null;
            return <BlocoAgenda key={b.id} desenho={b} indice={pi} w={w} pw={pw} linhas={linhas} selecionado={b.id === selecionado} />;
          })}
        </div>
      </div>
    </div>
  );
}
const Quadro = memo(QuadroBase);

// Coluna fixa dos dias (dia da semana, data, "hoje", facultativo)
const ColunaDias = memo(function ColunaDias({ cal, hojeDia, linhas }: { cal: Calendario; hojeDia: number; linhas: Linhas }) {
  return (
    <div className="cv">
      <div className="ghead"><div className="corner"><span className="lbl">Dia</span></div></div>
      <div className="rows">
        {linhas.altura.map((h, d) => {
          const info = infoDia(cal, d);
          if (!info.util) {
            return (
              <div key={d} className="row off" style={{ height: h }}>
                <div className="dl"><span>{info.semana}</span><b>{info.dm}</b></div>
              </div>
            );
          }
          return (
            <div key={d} className={`row${d === hojeDia ? " today" : ""}${d < hojeDia ? " past" : ""}`} style={{ height: h }}>
              <div className="dl">
                <span>{info.semana}</span>
                <b>{info.dm}</b>
                {d === hojeDia && <em>hoje</em>}
                {info.facultativo && <i className="dtag fac" title="Ponto facultativo · dia normal de trabalho">{info.facultativo}</i>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

// Grade da Agenda: dois quadros (Montagem | Customização + Flexíveis) com coluna de dias fixa,
// rolagem vertical junta, divisória arrastável e zoom 70–200%. Porta paneHTML/render do protótipo.
export function AgendaGrade({ agenda, dados, selecionado, onSelecionar, onAbrirDetalhe, onPassarMouse }: Props) {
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
  const divisoria = useRef<number | null>(lerNumero(CHAVE_DIVISORIA));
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
    if (divisoria.current == null) divisoria.current = Math.round(mx * 0.62);
    pm.style.width = `${Math.max(0, Math.min(divisoria.current, mx))}px`;
    if (padRef.current) padRef.current.style.height = `${pc.offsetHeight - pc.clientHeight}px`;
  }, [w, largura, colunas, linhas, maxDivisoria]);

  // Ajusta o texto dos blocos depois de desenhar
  useLayoutEffect(() => {
    if (raizRef.current) ajustarTexto(raizRef.current, zoom);
  }, [desenhosM, desenhosC, w, alturaUtil, zoom, largura]);

  // ── Zoom ──
  const mudarZoom = useCallback((valor: number) => {
    const z = limitarZoom(valor);
    const atual = zoomRef.current;
    if (Math.abs(z - atual) < 0.001) return;
    topoAntes.current = paneCRef.current?.scrollTop ?? null;
    if (divisoria.current != null) divisoria.current = Math.round((divisoria.current * z) / atual);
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
      pc.scrollTop += e.deltaY;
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
    cliqueZoom.current = window.setTimeout(() => { cliqueZoom.current = 0; setEditandoZoom(true); }, 260);
  };
  useEffect(() => () => clearTimeout(cliqueZoom.current), []);

  const fecharEdicaoZoom = (texto: string | null) => {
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
  const salvarDivisoria = () => { if (divisoria.current != null) gravar(CHAVE_DIVISORIA, divisoria.current); };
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
        />
      </div>
    </div>
  );
}
