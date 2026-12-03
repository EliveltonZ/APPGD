import { useEffect, useLayoutEffect, useRef } from "react";

export interface OpcaoMenu<C extends string = string> {
  chave: C;
  texto: string;
}

interface Props<C extends string> {
  x: number;
  y: number;
  titulo: string;
  opcoes: OpcaoMenu<C>[];
  onEscolher: (chave: C) => void;
  onFechar: () => void;
}

// Menu do botão direito no bloco (porta openCtx do protótipo).
// Fecha ao clicar fora, com Esc, ao rolar ou ao mudar o tamanho da janela.
export function MenuBloco<C extends string>({ x, y, titulo, opcoes, onEscolher, onFechar }: Props<C>) {
  const ref = useRef<HTMLDivElement>(null);

  // Não deixa o menu sair da tela; foco na primeira opção (teclado)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.left = `${Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8))}px`;
    el.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }, [x, y]);

  useEffect(() => {
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onFechar(); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onFechar(); } };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla, true);
    window.addEventListener("scroll", onFechar, true);
    window.addEventListener("resize", onFechar);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla, true);
      window.removeEventListener("scroll", onFechar, true);
      window.removeEventListener("resize", onFechar);
    };
  }, [onFechar]);

  return (
    <div className="agenda-sobre">
      <div className="ag-ctx" ref={ref} role="menu" aria-label={titulo} style={{ left: x, top: y }}>
        <div className="ctx-h">{titulo}</div>
        {opcoes.map((o) => (
          <button key={o.chave} type="button" role="menuitem" onClick={() => { onFechar(); onEscolher(o.chave); }}>{o.texto}</button>
        ))}
      </div>
    </div>
  );
}
