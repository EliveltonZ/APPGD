import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

interface Props {
  /** Nome da janela para leitores de tela (o protótipo usa aria-label). */
  rotulo: string;
  /** Janela larga (listas com tabela). */
  larga?: boolean;
  /** Estreita (Avisos do dia: 440px). */
  estreita?: boolean;
  onFechar: () => void;
  /** Esc: por padrão fecha; quem tem confirmação aberta fecha só a confirmação. */
  onEsc?: () => void;
  children: ReactNode;
}

// Janela no meio da tela (porta #modal/.mbox do protótipo): fecha ao clicar fora ou com Esc.
// O Esc é pego antes de todos (fase de captura) e não segue adiante, para não fechar também os
// detalhes nem desfazer a seleção. A busca de pessoa (.bwrap) trata o próprio Esc.
export function JanelaAgenda({ rotulo, larga, estreita, onFechar, onEsc, children }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const escRef = useRef(onEsc ?? onFechar);
  useEffect(() => { escRef.current = onEsc ?? onFechar; });

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest?.(".bwrap")) return; // a busca fecha a si mesma
      e.preventDefault();
      e.stopPropagation();
      escRef.current();
    };
    document.addEventListener("keydown", tecla, true);
    return () => document.removeEventListener("keydown", tecla, true);
  }, []);

  // Foco na janela ao abrir; ao fechar, volta para onde estava (sem rolar a agenda)
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    caixa.current?.focus({ preventScroll: true });
    return () => { if (antes && document.contains(antes)) antes.focus({ preventScroll: true }); };
  }, []);

  return (
    <div className="agenda-sobre ag-modal" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div
        ref={caixa}
        tabIndex={-1}
        className={`mbox${larga ? " wide" : ""}${estreita ? " estreita" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={rotulo}
      >
        {children}
      </div>
    </div>
  );
}
