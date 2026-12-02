import { memo } from "react";
import type { Desenho, Icone, Linhas, TextoBloco } from "../grade";
import { trechoDoTexto, trechos } from "../grade";

interface Props {
  desenho: Desenho;
  /** Posição da coluna dentro do quadro. */
  indice: number;
  /** Largura de ¼ de dia e do posto inteiro (4 quartos + espaço), em px. */
  w: number;
  pw: number;
  linhas: Linhas;
  selecionado: boolean;
  /** Par do bloco selecionado (pula de leve e fica contornado). */
  par: boolean;
}

// Ícones da 1ª linha (somem se não couberem ao lado da O.C.)
const ICONE: Record<Icone, [string, string]> = {
  par: ["⇄", "Tem bloco no outro setor"],
  fora: ["C", "Customização fora do quadro de customização"],
  foraM: ["M", "Montagem fora do quadro de montagem"],
  mc: ["M+C", "Montagem + Customização no mesmo bloco"],
};

function Calendario() {
  return (
    <svg className="cal" viewBox="0 0 16 16" width="10" height="10" aria-label="Prazo" role="img">
      <rect x="1.75" y="3" width="12.5" height="11.25" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M1.75 6.6h12.5M5 1.5v3M11 1.5v3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function Pendencia() {
  return (
    <i className="ico-svg" title="Pendência (expedição)">
      <svg className="pend-svg" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
        <path d="M12 2.6 22.6 21H1.4z" fill="#FFC107" stroke="#1d1d1b" strokeWidth="1.7" strokeLinejoin="round" />
        <rect x="10.9" y="8.6" width="2.2" height="7" rx="1.1" fill="#1d1d1b" />
        <circle cx="12" cy="18.1" r="1.3" fill="#1d1d1b" />
      </svg>
    </i>
  );
}

// Texto do bloco: O.C. + ícones · cliente · ambiente (· nº do projeto) · prazo · etiquetas
// Tudo como texto do React (nome de cliente nunca vira HTML)
function Texto({ t }: { t: TextoBloco }) {
  const temIcos = t.icones.length > 0 || t.agrupadas > 0;
  const temL5 = t.etiquetas.length > 0 || t.pendencia;
  return (
    <>
      <div className="bt">
        <b>{t.oc}</b>
        {temIcos && (
          <span className="icos">
            {t.agrupadas > 0 && (
              <i className="ico ico-grp" title={`Mais ${t.agrupadas} serviço(s) curto(s) começado(s) neste ¼`}>+{t.agrupadas}</i>
            )}
            {t.icones.map((k) => (
              <i key={k} className={`ico ico-${k}`} title={ICONE[k][1]}>{ICONE[k][0]}</i>
            ))}
          </span>
        )}
      </div>
      <div className="cli">{t.cliente}</div>
      <div className="amb">
        {t.ambiente}
        {t.numproj && <span className="nw"> · {t.numproj}</span>}
      </div>
      {t.prazo && <div><Calendario /> {t.prazo}</div>}
      {temL5 && (
        <div className="l5">
          {t.etiquetas.map((e) => <i key={e} className="tag">{e}</i>)}
          {t.pendencia && <Pendencia />}
        </div>
      )}
    </>
  );
}

const COR_CLASSE: Record<Desenho["cor"], string> = {
  agenda: "st-agenda", prod: "st-prod", pronto: "st-pronto", and: "st-and", int: "st-int", conc: "st-conc",
};

// Um bloco da grade: um pedaço por dia (posição absoluta), texto só no pedaço mais comprido.
// Cada pedaço leva data-id = BlocoFila.id / Peca.id (ou av:/avd: nos lembretes).
function BlocoAgendaBase({ desenho: b, indice, w, pw, linhas, selecionado, par }: Props) {
  const t = trechos(b.slots);
  if (!t.length) return null;
  const ti = trechoDoTexto(t);
  // Nome para leitor de tela e teclado (só no pedaço com o texto, que recebe o foco)
  const rotulo = b.tipo === "mais"
    ? `Mais ${b.mais} blocos neste dia, ver lista`
    : b.texto ? [`O.C. ${b.texto.oc}`, b.texto.cliente, b.texto.ambiente].filter(Boolean).join(" · ") : `Bloco ${b.id}`;
  const base = b.tipo === "mais"
    ? "seg av more"
    : `seg ${b.tipo === "lembrete" ? "av " : ""}${COR_CLASSE[b.cor]}${b.atrasado ? " late" : ""}`;
  return (
    <>
      {t.map((r, i) => {
        const primeiro = i === 0;
        const ultimo = i === t.length - 1;
        const topo = linhas.topo[r.dia];
        const altura = linhas.altura[r.dia];
        if (topo == null || altura == null) return null;
        // Bancada Livre: trecho que coincide com outra pessoa ocupa só a sua faixa da linha
        let y0 = topo + (primeiro ? 3 : 0);
        let y1 = topo + altura - (ultimo ? 3 : -1);
        const f = b.faixas?.[r.dia];
        if (f) {
          const h = (y1 - y0) / f.n;
          y0 += f.i * h;
          y1 = y0 + h - (f.i < f.n - 1 ? 2 : 0);
        }
        const cls = `${base}${primeiro ? " first" : ""}${ultimo ? " last" : ""}${selecionado ? " sel" : ""}${par ? " par" : ""}${f ? " faixa-b" : ""}`;
        const comTexto = i === ti;
        return (
          <div
            key={r.dia}
            className={cls}
            data-id={b.id}
            role={comTexto ? "button" : undefined}
            tabIndex={comTexto ? 0 : undefined}
            aria-label={comTexto ? rotulo : undefined}
            aria-pressed={comTexto && b.tipo !== "mais" ? selecionado : undefined}
            title={b.tipo === "mais" ? `Mais ${b.mais} blocos neste dia · clique para ver` : undefined}
            style={{
              left: indice * pw + r.q0 * w + 1,
              top: y0,
              width: (r.q1 - r.q0 + 1) * w - 2,
              height: y1 - y0,
            }}
          >
            {comTexto && (b.tipo === "mais"
              ? <><div className="bt"><b>+{b.mais}</b></div><div>blocos</div><div>ver lista</div></>
              : b.texto && <Texto t={b.texto} />)}
          </div>
        );
      })}
    </>
  );
}

export const BlocoAgenda = memo(BlocoAgendaBase);
