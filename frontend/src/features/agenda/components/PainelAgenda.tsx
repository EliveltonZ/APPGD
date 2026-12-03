import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Ref } from "react";
import type { Agenda } from "../engine/montar";
import { MARGEM_MAX, lerMargem, passamTxt } from "../acoes";

/** Comandos do painel solto: o alfinete do cabeçalho mostra/esconde ao passar o mouse. */
export interface PainelHandle {
  entrar: () => void;
  sair: () => void;
}

interface Props {
  agenda: Agenda;
  margem: number;
  podeEditar: boolean;
  fixado: boolean;
  onAbrirLista: (lista: "semEstimativa" | "conferir") => void;
  onIrHoje: () => void;
  /** Grava a margem; devolve false se não gravou (o campo volta ao valor salvo). */
  onSalvarMargem: (dias: number) => Promise<boolean>;
  /** Blocos em posto sem coluna na grade: entram na contagem de A conferir. */
  foraDaGrade?: number;
  ref?: Ref<PainelHandle>;
}

/** Espera antes de esconder o painel solto ao tirar o mouse (ms), como o protótipo. */
const ESCONDER_MS = 350;

// Painel entre o cabeçalho e a agenda (porta #mid/#painel, renderBar e renderTrays do protótipo):
// legenda, avisos Sem estimativa | A conferir, Reorganizar, margem de segurança, Ir para hoje e
// contador de blocos que passam do prazo. Fixo ou solto (aparece ao passar o mouse no 📌).
export function PainelAgenda({ agenda, margem, podeEditar, fixado, onAbrirLista, onIrHoje, onSalvarMargem, foraDaGrade = 0, ref }: Props) {
  const [peek, setPeek] = useState(false);
  const [salvandoMargem, setSalvandoMargem] = useState(false); // campo travado: um PUT por vez
  const meio = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const timer = useRef(0);

  // Ao fixar ou soltar, o painel solto começa escondido (applyPin do protótipo)
  const [fixadoAntes, setFixadoAntes] = useState(fixado);
  if (fixado !== fixadoAntes) {
    setFixadoAntes(fixado);
    setPeek(false);
  }

  const entrar = () => {
    if (fixado) return;
    clearTimeout(timer.current);
    setPeek(true);
  };
  const sair = () => {
    if (fixado) return;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      // Não some enquanto a pessoa digita a margem
      const ae = document.activeElement;
      if (ae && meio.current?.contains(ae) && ae.matches("input,select")) return;
      setPeek(false);
    }, ESCONDER_MS);
  };
  useImperativeHandle(ref, () => ({ entrar, sair }));
  useEffect(() => () => clearTimeout(timer.current), []);

  // Margem: grava no "change" (sair do campo, Enter ou setinhas), como o protótipo
  const salvarRef = useRef(onSalvarMargem);
  useEffect(() => { salvarRef.current = onSalvarMargem; });
  const margemRef = useRef(margem);
  useEffect(() => {
    margemRef.current = margem;
    if (campo.current) campo.current.value = String(margem);
  }, [margem]);
  useEffect(() => {
    const el = campo.current;
    if (!el) return;
    const mudou = async () => {
      const v = lerMargem(el.value);
      el.value = String(v);
      if (v === margemRef.current) return;
      setSalvandoMargem(true);
      try {
        const ok = await salvarRef.current(v);
        if (!ok) el.value = String(margemRef.current);
      } finally {
        setSalvandoMargem(false);
      }
    };
    el.addEventListener("change", mudou);
    return () => el.removeEventListener("change", mudou);
  }, []);

  const nSem = agenda.semEstimativa.length;
  const nConferir = agenda.aConferir.length + agenda.semPosto.length + foraDaGrade;
  const late = passamTxt(agenda.passamDoPrazo);

  return (
    <div
      ref={meio}
      className={`agenda-sobre ag-mid${fixado ? "" : " solto"}${peek ? " peek" : ""}`}
      onMouseEnter={entrar}
      onMouseLeave={sair}
    >
      <div className="ag-painel">
        <div className="legend">
          <span className="lg"><i className="sw st-agenda" />Em agenda</span>
          <span className="lg"><i className="sw st-prod" />Em produção</span>
          <span className="lg"><i className="sw st-pronto" />Pronto p/ montar/separar</span>
          <span className="lg"><i className="sw st-and" />Em andamento</span>
          <span className="lg"><i className="sw st-int" />Em pausa</span>
          <span className="lg"><i className="sw st-conc" />Concluído</span>
          <span className="lg"><i className="sw late" />Passa do prazo</span>
          <span className="lg"><i className="sw mgs" />Margem de segurança</span>
          <span className="lg">
            <svg className="pend-svg" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <path d="M12 2.6 22.6 21H1.4z" fill="#FFC107" stroke="#1d1d1b" strokeWidth="1.7" strokeLinejoin="round" />
              <rect x="10.9" y="8.6" width="2.2" height="7" rx="1.1" fill="#1d1d1b" />
              <circle cx="12" cy="18.1" r="1.3" fill="#1d1d1b" />
            </svg>
            Pendência (expedição)
          </span>
        </div>
        {(nSem > 0 || nConferir > 0) && (
          <div className="trays">
            {nSem > 0 && (
              <button type="button" className="tray sem" onClick={() => onAbrirLista("semEstimativa")}>
                <span className="lbl">Sem estimativa ({nSem})</span>
                <span className="muted">Informe o tempo estimado para entrar na agenda</span>
                <span className="go">ver ›</span>
              </button>
            )}
            {nConferir > 0 && (
              <button type="button" className="tray warn" onClick={() => onAbrirLista("conferir")}>
                <span className="lbl" style={{ color: "var(--warn)" }}>A conferir ({nConferir})</span>
                <span>Confira os apontamentos.</span>
                <span className="go">ver ›</span>
              </button>
            )}
          </div>
        )}
        <div className="tools">
          <div className="grp">
            <span className="lbl">Reorganizar</span>
            {/* Na Etapa 1 a agenda é sempre "Mais cedo possível" (calculada na hora) */}
            <button type="button" aria-pressed="true" title="Cada bloco no primeiro espaço livre, na ordem do prazo">
              Mais cedo possível
            </button>
          </div>
          <div className="grp" title="Dias úteis reservados entre o que está em andamento e a fila, para absorver atrasos sem empurrar a fila">
            <label className="lbl" htmlFor="ag-margem">Margem de segurança</label>
            <input
              ref={campo}
              id="ag-margem"
              type="number"
              min="0"
              max={MARGEM_MAX}
              step="1"
              style={{ width: 56 }}
              defaultValue={margem}
              disabled={!podeEditar || salvandoMargem}
            />
            <span className="muted">dias</span>
          </div>
          <button type="button" onClick={onIrHoje}>Ir para hoje</button>
          <span className="late-txt" role="status">
            {late && <><span className="pisca" aria-hidden="true">🚨</span>{late}</>}
          </span>
        </div>
      </div>
    </div>
  );
}
