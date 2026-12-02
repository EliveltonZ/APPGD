import { useEffect, useMemo, useRef } from "react";
import type { Agenda } from "../engine/montar";
import type { DadosAgenda } from "../engine/tipos";
import type { Detalhe } from "../detalhe";
import { detalheDe, fmtData, lembretesDoDia, lerId } from "../detalhe";

interface Props {
  agenda: Agenda;
  dados: Pick<DadosAgenda, "postos" | "postoUsuario" | "usuarios">;
  /** Id do bloco (peça, fila, "av:<O.C.>") ou "avd:<dia>" (lista do dia no Sem Mont./Custom.). */
  id: string;
  podeEditar: boolean;
  onFechar: () => void;
  /** Abre os detalhes de outro bloco (da lista do dia). */
  onAbrir: (id: string) => void;
  /** Fecha os detalhes e leva até o par no outro setor. */
  onIrParaPar: (id: string) => void;
  onEditarEstimativa: (oc: number) => void;
}

// Painel de detalhes do bloco (porta dBlock/dPiece/dAvulsa/openAvDia do protótipo).
// Tudo como texto do React: nome de cliente nunca vira HTML.
export function DetalheBloco({ agenda, dados, id, podeEditar, onFechar, onAbrir, onIrParaPar, onEditarEstimativa }: Props) {
  const fechar = useRef<HTMLButtonElement>(null);
  // "Ir para o bloco" leva o foco para o par: aí não volta para o bloco antigo
  const voltarFoco = useRef(true);

  // Foco no "×" ao abrir; ao fechar, volta para onde estava (ex.: o bloco), sem rolar a agenda
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    fechar.current?.focus();
    return () => {
      if (voltarFoco.current && antes && document.contains(antes)) antes.focus({ preventScroll: true });
    };
  }, []);

  const irParaPar = (pid: string) => {
    voltarFoco.current = false;
    onIrParaPar(pid);
  };

  const lido = lerId(id);
  const dia = lido?.tipo === "dia" ? lido.dia : null;
  const det = useMemo(() => (dia == null ? detalheDe(agenda, dados, id) : null), [agenda, dados, id, dia]);
  const lista = useMemo(() => (dia != null ? lembretesDoDia(agenda, dia) : null), [agenda, dia]);

  let conteudo;
  if (lista && dia != null) {
    conteudo = (
      <>
        <h2 id="ag-det-titulo">Sem Mont./Custom. · {fmtData(agenda.cal.data(dia))}</h2>
        <p className="muted">Lembretes do posto Sem Mont./Custom. neste dia.</p>
        <table className="ag-det__tab">
          <thead><tr><th>O.C.</th><th>Cliente · ambiente</th><th>Prazo</th><th>Situação</th><th /></tr></thead>
          <tbody>
            {lista.map((x) => (
              <tr key={x.id}>
                <td><b>{x.oc}</b></td>
                <td>{x.cliente}<br /><span className="muted">{x.ambiente}{x.lote != null && <> · L{x.lote}</>}</span></td>
                <td>{x.prazo}</td>
                <td>{x.situacao}</td>
                <td><button type="button" onClick={() => onAbrir(x.id)}>Detalhes</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  } else if (det) {
    conteudo = <Corpo det={det} podeEditar={podeEditar} onAbrir={onAbrir} onIrParaPar={irParaPar} onEditarEstimativa={onEditarEstimativa} />;
  } else {
    conteudo = <p id="ag-det-titulo">Este bloco não está mais na agenda (os dados foram atualizados).</p>;
  }

  return (
    <div className="agenda-sobre">
      <div className="ag-det__fundo" onClick={onFechar} />
      <div className="ag-det" role="dialog" aria-modal="true" aria-labelledby="ag-det-titulo">
        <button type="button" className="xclose" ref={fechar} aria-label="Fechar" onClick={onFechar}>×</button>
        {conteudo}
      </div>
    </div>
  );
}

function Corpo({ det, podeEditar, onAbrir, onIrParaPar, onEditarEstimativa }: {
  det: Detalhe;
  podeEditar: boolean;
  onAbrir: (id: string) => void;
  onIrParaPar: (id: string) => void;
  onEditarEstimativa: (oc: number) => void;
}) {
  return (
    <>
      <div className="eyebrow">{det.eyebrow}</div>
      <h2 id="ag-det-titulo">
        O.C. {det.oc}{" "}
        <span className="h2ct">
          {det.contrato != null && <>- Contrato {det.contrato}</>}
          {det.vendedor && <> · Vendedor: {det.vendedor}</>}
        </span>
      </h2>
      <p>
        <b>{det.cliente}</b>{det.ambiente && <> · {det.ambiente}</>}{det.numproj && <> · {det.numproj}</>}
      </p>
      <div className="chips">
        {det.chips.map((c) => <span key={c.texto} className={`chip ${c.cls === "late" ? "late-c" : c.cls ?? ""}`}>{c.texto}</span>)}
      </div>
      <dl className="kv">
        {det.linhas.map((l) => (
          <div key={l.rotulo} className="kv__l">
            <dt>{l.rotulo}</dt>
            <dd className={l.apagado ? "muted" : undefined}>{l.destaque ? <b>{l.valor}</b> : l.valor}</dd>
          </div>
        ))}
      </dl>
      {det.alertaPrazo && <div className="alert">{det.alertaPrazo}</div>}
      {det.estourou && <div className="alert warn"><b>Passou do tempo estimado.</b> {det.estourou}</div>}
      {det.pausa && (
        <div className="pausabox"><span><b>⏸ Em pausa</b> · outro bloco começou neste posto antes do fim deste.</span></div>
      )}
      {det.texto && <p className="muted pequeno">{det.texto}</p>}
      {det.agrupadas.length > 0 && (
        <>
          <h3>Serviços curtos neste ¼</h3>
          <table className="ag-det__tab">
            <thead><tr><th>O.C.</th><th>Ambiente</th><th>Serviço</th><th>Quem</th><th>Início</th><th>Fim</th><th /></tr></thead>
            <tbody>
              {det.agrupadas.map((a) => (
                <tr key={a.id}>
                  <td><b>{a.oc}</b></td>
                  <td>{a.cliente && <>{a.cliente}<br /></>}<span className={a.cliente ? "muted" : undefined}>{a.ambiente}</span></td>
                  <td>{a.servico}</td>
                  <td>{a.quem}</td>
                  <td>{a.inicio}</td>
                  <td>{a.fim}</td>
                  <td><button type="button" onClick={() => onAbrir(a.id)}>Ver detalhes</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {det.par && (
        <div className="parbox">
          <span><b>{det.par.titulo}</b><br /><span className="muted">{det.par.onde}</span></span>
          <button type="button" onClick={() => onIrParaPar(det.id)}>Ir para o bloco</button>
        </div>
      )}
      {det.pendencia && (
        <div className="pend">
          <b>⚠ Pendência (expedição)</b><br />
          {det.pendenciaTxt ? <span className="pend__txt">{det.pendenciaTxt}</span> : <span className="muted">sem descrição na Expedição</span>}
        </div>
      )}
      {podeEditar && (
        <div className="btns">
          <button type="button" onClick={() => onEditarEstimativa(det.oc)}>Editar estimativa</button>
        </div>
      )}
    </>
  );
}
