import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import logo from "../../../assets/logo.png";
import type { Agenda } from "../engine/montar";
import type { ResultadoBusca } from "../engine/busca";
import { BuscaAgenda } from "./BuscaAgenda";

interface Props {
  agenda: Agenda | null;
  atualizadoEm: string; // "HH:MM" ou ""
  atualizando: boolean;
  fixado: boolean;
  podeEditar: boolean;
  onAtualizar: () => void;
  onAlternarFixar: () => void;
  onEscolher: (r: ResultadoBusca) => void;
  onCadastroPostos?: () => void;
  /** Painel solto: passar o mouse no alfinete mostra o painel (protótipo: peekOn/peekOff). */
  onPinEntrar?: () => void;
  onPinSair?: () => void;
}

// Cabeçalho próprio da Agenda (tela cheia, sem o menu lateral do sistema)
export function AgendaHeader(p: Props) {
  const [menuAberto, setMenuAberto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Fecha o menu ao clicar fora dele
  useEffect(() => {
    if (!menuAberto) return;
    const fora = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuAberto(false);
    };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [menuAberto]);

  const titulo = p.atualizadoEm
    ? `Atualizado às ${p.atualizadoEm} · clique para atualizar agora`
    : "Clique para atualizar agora";

  return (
    <header className="agenda-header">
      <Link to="/" className="agenda-header__logo" aria-label="Voltar ao início">
        <img src={logo} alt="GD" />
      </Link>

      {p.podeEditar && (
        <div className="agenda-header__menu" ref={menuRef}>
          <button type="button" aria-label="Menu" aria-expanded={menuAberto} onClick={() => setMenuAberto((v) => !v)}>
            ☰
          </button>
          {menuAberto && (
            <div className="agenda-header__menulista">
              <button type="button" onClick={() => { setMenuAberto(false); p.onCadastroPostos?.(); }}>
                Cadastro de postos
              </button>
            </div>
          )}
        </div>
      )}

      <h1>Agenda de Produção</h1>

      <BuscaAgenda agenda={p.agenda} onEscolher={p.onEscolher} />

      <span className="agenda-header__espaco" />

      <button
        type="button"
        className={`agenda-header__refresh${p.atualizando ? " gira" : ""}`}
        title={titulo}
        aria-label="Atualizar"
        disabled={p.atualizando}
        onClick={p.onAtualizar}
      >
        <span>↻</span>
      </button>

      <button
        type="button"
        className="agenda-header__pin"
        aria-pressed={p.fixado}
        aria-label="Fixar painel"
        title={p.fixado ? "Desafixar o painel para ampliar a agenda" : "Painel solto: passe o mouse para ver · clique para fixar de novo"}
        onClick={p.onAlternarFixar}
        onMouseEnter={p.onPinEntrar}
        onMouseLeave={p.onPinSair}
      >
        <span aria-hidden="true">📌</span>
      </button>
    </header>
  );
}
