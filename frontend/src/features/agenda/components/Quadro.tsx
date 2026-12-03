import { memo, useMemo } from "react";
import type { CSSProperties } from "react";
import type { Calendario } from "../engine/calendario";
import type { Coluna, Desenho, Grupo, Linhas } from "../grade";
import { G, infoDia, trechos } from "../grade";
import { BlocoAgenda } from "./BlocoAgenda";

// ── Um quadro (Montagem ou Customização + Flexíveis) ──
const ROTULO: Record<Grupo, string> = { M: "Montagem", C: "Customização", F: "Flexíveis" };

function Cabecalho({ c }: { c: Coluna }) {
  let nome;
  let titulo: string | undefined = c.ativo ? undefined : "Posto inativo (mostrado porque tem peça na agenda)";
  if (c.tipo === "avulsas") {
    nome = <>{c.nome}</>;
    titulo = "Ambientes sem montagem e sem customização (lembretes no dia do prazo)";
  } else if (c.tipo === "bancada") {
    // Como no protótipo: "Bancada Livre · 2 pessoas"; os nomes aparecem ao passar o mouse
    const ps = c.pessoas ?? [];
    nome = <>{c.nome} <span className="oc">· {ps.length === 0 ? "nenhuma pessoa" : ps.length === 1 ? "1 pessoa" : `${ps.length} pessoas`}</span></>;
    titulo = `Pessoas: ${ps.join(", ") || "nenhuma"}${c.ativo ? "" : " · posto inativo (mostrado porque tem peça na agenda)"}`;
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
  /** Par do selecionado (mesma O.C. no outro setor). */
  pares: Set<string>;
}

function QuadroBase({ colunas, desenhos, faixaMargem, cal, hojeDia, linhas, w, selecionado, pares }: QuadroProps) {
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
            return <BlocoAgenda key={b.id} desenho={b} indice={pi} w={w} pw={pw} linhas={linhas} selecionado={b.id === selecionado} par={pares.has(b.id)} />;
          })}
        </div>
      </div>
    </div>
  );
}
export const Quadro = memo(QuadroBase);
