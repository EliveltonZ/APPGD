import { useEffect, useMemo, useRef, useState } from "react";
import type { EstadoEstimativa } from "./useGravarEstimativa";
import type { Agenda } from "../engine/montar";
import type { DadosAgenda } from "../engine/tipos";
import type { CampoEstimativa } from "../acoes";
import { SEM_PRAZO_TXT, passoDias } from "../acoes";
import type { Zerado } from "./useGravarEstimativa";
import { useGravarEstimativa } from "./useGravarEstimativa";
import { diaMes } from "../grade";
import { JanelaAgenda } from "./JanelaAgenda";


interface Props {
  agenda: Agenda;
  dados: Pick<DadosAgenda, "estimativas">;
  podeEditar: boolean;
  onFechar: () => void;
  /** Depois de gravar: busca a agenda de novo. */
  onSalvo: () => Promise<void>;
}

// Janela "Sem estimativa" (porta openSemModal do protótipo): lista os ambientes e permite
// informar o tempo ali mesmo, em dias de ¼ em ¼.
export function ModalSemEstimativa({ agenda, dados, podeEditar, onFechar, onSalvo }: Props) {
  const [zerado, setZerado] = useState<Zerado | null>(null);

  // Ordem do protótipo: prazo, depois O.C. (sem data de entrega por último)
  const linhas = useMemo(() => [...agenda.semEstimativa].sort((a, b) => {
    const pa = agenda.pedidos.get(a.oc)?.prazo ?? "9999", pb = agenda.pedidos.get(b.oc)?.prazo ?? "9999";
    return (pa < pb ? -1 : pa > pb ? 1 : 0) || a.oc - b.oc;
  }), [agenda]);

  return (
    <JanelaAgenda rotulo="Sem estimativa" larga onFechar={onFechar} onEsc={() => (zerado ? setZerado(null) : onFechar())}>
      <h2>Sem estimativa ({linhas.length})</h2>
      <p className="muted" style={{ margin: "0 0 12px" }}>
        Informe o tempo estimado em dias (de ¼ em ¼). Deixe vazio ou zero o serviço que o ambiente não tem: ele não gera bloco.
      </p>
      <table className="sem-est">
        <thead>
          <tr><th>O.C.</th><th>Cliente · ambiente</th><th>Prazo</th><th>Montagem</th><th>Painéis</th><th>Acabam.</th><th /></tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <LinhaSem
              key={l.oc}
              oc={l.oc}
              semPrazo={l.semPrazo}
              agenda={agenda}
              dados={dados}
              podeEditar={podeEditar}
              onZerado={setZerado}
              onSalvo={onSalvo}
            />
          ))}
        </tbody>
      </table>
      <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>
        Se o ambiente não passa por montagem nem por customização, deixe tudo zero ou vazio: ele não ocupa os postos de
        montagem e customização e aparece no posto <b>Sem Mont./Custom.</b>, no dia do prazo, só para lembrar que existe.
      </p>
      {zerado && <CaixaZerado oc={zerado.oc} onConfirmar={() => { const z = zerado; setZerado(null); z.salvar(); }} onVoltar={() => setZerado(null)} />}
      <div className="btns" style={{ marginTop: 12 }}>
        <button type="button" onClick={onFechar}>Fechar</button>
      </div>
    </JanelaAgenda>
  );
}

/** Campo de tempo em dias (de ¼ em ¼), igual nas duas janelas de estimativa. */
export function CampoDias({ campo, rotulo, est, desativado, semRotulo }: {
  campo: CampoEstimativa;
  rotulo: string;
  est: EstadoEstimativa;
  desativado: boolean;
  /** Sem o nome em cima do campo (lista Sem estimativa: o nome fica no cabeçalho da tabela). */
  semRotulo?: boolean;
}) {
  const erro = est.erros[campo];
  // ▲▼ e setas do teclado: ¼ de dia por vez
  const passo = (delta: 1 | -1) => {
    const novo = passoDias(est.campos[campo], delta);
    if (novo != null) est.mudar(campo, novo);
  };
  return (
    <label>
      {!semRotulo && rotulo}
      <span className="dias">
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={semRotulo ? rotulo : undefined}
          value={est.campos[campo]}
          disabled={desativado}
          aria-invalid={erro ? true : undefined}
          title={erro}
          onChange={(e) => est.mudar(campo, e.target.value)}
          onBlur={() => est.arredondar(campo)}
          onKeyDown={(e) => {
            if (e.key === "Enter") est.salvar();
            else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); passo(e.key === "ArrowUp" ? 1 : -1); }
          }}
        />
        <span className="dias__setas">
          <button type="button" tabIndex={-1} disabled={desativado} aria-label={`${rotulo}: mais ¼ de dia`} title="Mais ¼ de dia" onClick={() => passo(1)}>▲</button>
          <button type="button" tabIndex={-1} disabled={desativado} aria-label={`${rotulo}: menos ¼ de dia`} title="Menos ¼ de dia" onClick={() => passo(-1)}>▼</button>
        </span>
      </span>
      {erro && <span className="erro">{erro}</span>}
    </label>
  );
}

/**
 * Aviso de estimativas zeradas (texto do protótipo), com "Salvar mesmo assim" e "Voltar e corrigir".
 * Abre numa janela própria por cima da lista, para aparecer mesmo com a lista rolada.
 */
export function CaixaZerado({ oc, onConfirmar, onVoltar }: { oc: number; onConfirmar: () => void; onVoltar: () => void }) {
  const confirmar = useRef<HTMLButtonElement>(null);
  // Foco no "Salvar mesmo assim" (roda depois do foco que a janela dá a si mesma)
  useEffect(() => { confirmar.current?.focus({ preventScroll: true }); }, []);
  return (
    <JanelaAgenda rotulo={`Estimativas zeradas · O.C. ${oc}`} estreita onFechar={onVoltar}>
      <h2>⚠ Estimativas zeradas · O.C. {oc}</h2>
      <p>
        Montagem, painéis e acabamento estão zerados. Isso indica que o ambiente <b>não passa por montagem nem por
        customização</b>. Ele não ocupará esses postos e irá para o posto <b>Sem Mont./Custom.</b>, no dia do prazo.
      </p>
      <p>Deseja salvar mesmo assim?</p>
      <div className="btns" style={{ marginTop: 12 }}>
        <button type="button" className="pri" ref={confirmar} onClick={onConfirmar}>Salvar mesmo assim</button>
        <button type="button" onClick={onVoltar}>Voltar e corrigir</button>
      </div>
    </JanelaAgenda>
  );
}

function LinhaSem({ oc, semPrazo, agenda, dados, podeEditar, onZerado, onSalvo }: {
  oc: number;
  semPrazo: boolean;
  agenda: Agenda;
  dados: Pick<DadosAgenda, "estimativas">;
  podeEditar: boolean;
  onZerado: (z: Zerado) => void;
  onSalvo: () => Promise<void>;
}) {
  const ped = agenda.pedidos.get(oc);
  const est = useGravarEstimativa(oc, dados.estimativas.find((x) => x.oc === oc), onSalvo, onZerado);
  const { erros, salvando, temRuim, salvar } = est;
  const bloqueado = !podeEditar || semPrazo || salvando;
  const campo = (c: CampoEstimativa, rotulo: string) => <CampoDias campo={c} rotulo={rotulo} est={est} desativado={bloqueado} semRotulo />;

  return (
    <tr>
      <td><b>{oc}</b></td>
      <td>{ped?.cliente}<br /><span className="muted">{ped?.ambiente}</span></td>
      <td>{semPrazo || !ped?.prazo ? <span className="muted">{SEM_PRAZO_TXT}</span> : diaMes(ped.prazo)}</td>
      <td><div className="estc">{campo("montagem", "Montagem")}</div></td>
      <td><div className="estc">{campo("paineis", "Painéis")}</div></td>
      <td><div className="estc">{campo("acabamento", "Acabamento")}</div></td>
      <td className="acts">
        {podeEditar && (
          <button type="button" className="pri" disabled={bloqueado || temRuim} title={semPrazo ? SEM_PRAZO_TXT : undefined} onClick={salvar}>
            Salvar
          </button>
        )}
        {(erros.prazo || erros.geral || erros.ordemdecompra) && <span className="erro">{erros.prazo ?? erros.geral ?? erros.ordemdecompra}</span>}
      </td>
    </tr>
  );
}
