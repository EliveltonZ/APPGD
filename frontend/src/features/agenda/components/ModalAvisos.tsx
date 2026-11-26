import { fmtData } from "../detalhe";
import { JanelaAgenda } from "./JanelaAgenda";

interface Props {
  /** Hoje ("AAAA-MM-DD", do servidor). */
  hoje: string;
  nSem: number;
  nConferir: number;
  onAbrir: (lista: "semEstimativa" | "conferir") => void;
  onFechar: () => void;
}

// "Avisos do dia" (porta maybeNotify do protótipo): na primeira entrada do dia, o que precisa de atenção.
// É a única janela que abre sozinha.
export function ModalAvisos({ hoje, nSem, nConferir, onAbrir, onFechar }: Props) {
  return (
    <JanelaAgenda rotulo="Avisos do dia" estreita onFechar={onFechar}>
      <div className="eyebrow">{fmtData(hoje)}</div>
      <h2>Avisos do dia</h2>
      <p className="muted" style={{ margin: "0 0 12px" }}>Antes de começar, há itens que precisam de atenção:</p>
      {nSem > 0 && (
        <div className="note">
          <span>
            <b>{nSem}</b> {nSem > 1 ? "projetos sem estimativa" : "projeto sem estimativa"}<br />
            <span className="muted">Ficam fora da agenda até o tempo ser informado.</span>
          </span>
          <button type="button" className="pri" onClick={() => onAbrir("semEstimativa")}>Informar tempo</button>
        </div>
      )}
      {nConferir > 0 && (
        <div className="note warn">
          <span>
            <b>{nConferir}</b> {nConferir > 1 ? "apontamentos a conferir" : "apontamento a conferir"}<br />
            <span className="muted">Inícios sem posto ou blocos que ficaram fora da agenda.</span>
          </span>
          <button type="button" className="pri" onClick={() => onAbrir("conferir")}>Conferir</button>
        </div>
      )}
      <div className="btns" style={{ marginTop: 12 }}>
        <button type="button" onClick={onFechar}>Ver depois</button>
      </div>
    </JanelaAgenda>
  );
}
