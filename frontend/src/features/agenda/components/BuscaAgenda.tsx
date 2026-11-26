import { useMemo, useState } from "react";
import type { Agenda } from "../engine/montar";
import { buscarNaAgenda } from "../engine/busca";
import type { ResultadoBusca } from "../engine/busca";

interface Props {
  agenda: Agenda | null;
  onEscolher: (r: ResultadoBusca) => void;
}

// Texto de "onde está" para cada tipo de resultado
function textoOnde(r: ResultadoBusca): string {
  switch (r.onde.tipo) {
    case "bloco": return "na fila";
    case "peca": return "na grade";
    case "sem-estimativa": return "sem estimativa";
    case "avulsa": return "peça avulsa";
    default: return "fora da agenda";
  }
}

// Campo de busca por O.C. ou cliente, com lista de sugestões
export function BuscaAgenda({ agenda, onEscolher }: Props) {
  const [texto, setTexto] = useState("");
  const [aberta, setAberta] = useState(false);
  const [ativo, setAtivo] = useState(0);

  const lista = useMemo(
    () => (agenda && texto.trim() ? buscarNaAgenda(agenda, texto) : []),
    [agenda, texto],
  );

  function escolher(r: ResultadoBusca) {
    setAberta(false);
    onEscolher(r);
  }

  function aoTeclar(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAberta(true);
      setAtivo((a) => Math.max(0, Math.min(a + 1, lista.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAtivo((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (lista[ativo]) escolher(lista[ativo]);
    } else if (e.key === "Escape") {
      e.stopPropagation();
      setAberta(false);
      e.currentTarget.blur();
    }
  }

  return (
    <div className="agenda-busca">
      <input
        type="search"
        value={texto}
        placeholder="Buscar O.C. ou cliente"
        aria-label="Buscar O.C. ou cliente"
        onChange={(e) => { setTexto(e.target.value); setAtivo(0); setAberta(true); }}
        onFocus={() => { if (texto.trim()) setAberta(true); }}
        // Atraso curto para o clique na sugestão acontecer antes de fechar
        onBlur={() => setTimeout(() => setAberta(false), 150)}
        onKeyDown={aoTeclar}
      />
      {aberta && texto.trim() && (
        <div className="agenda-busca__lista" role="listbox">
          {lista.length === 0 && <div className="agenda-busca__vazio">Nada encontrado</div>}
          {lista.map((r, k) => (
            <button
              key={`${r.oc}-${r.ambiente}-${k}`}
              type="button"
              role="option"
              aria-selected={k === ativo}
              className={k === ativo ? "on" : ""}
              // mousedown só segura o foco; a escolha vale no clique completo
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(r)}
            >
              <b>O.C. {r.oc}</b> · {r.cliente}
              <br />
              <span>{r.ambiente} · {textoOnde(r)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
