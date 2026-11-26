import { useState } from "react";
import type { Agenda } from "../engine/montar";
import type { DadosAgenda } from "../engine/tipos";
import type { CampoEstimativa } from "../acoes";
import { SEM_PRAZO_TXT } from "../acoes";
import type { Zerado } from "./useGravarEstimativa";
import { useGravarEstimativa } from "./useGravarEstimativa";
import { CaixaZerado, CampoDias } from "./ModalSemEstimativa";
import { JanelaAgenda } from "./JanelaAgenda";

interface Props {
  oc: number;
  agenda: Agenda;
  dados: Pick<DadosAgenda, "estimativas">;
  podeEditar: boolean;
  onFechar: () => void;
  onSalvo: () => Promise<void>;
}

// Estimativa de um pedido aberta pelos detalhes do bloco ("Editar estimativa").
// Porta a parte "Estimativa de tempo (em dias)" do dBlock do protótipo, com os três serviços.
export function ModalEstimativa({ oc, agenda, dados, podeEditar, onFechar, onSalvo }: Props) {
  const ped = agenda.pedidos.get(oc);
  const semPrazo = !ped?.prazo;
  const [zerado, setZerado] = useState<Zerado | null>(null);
  // Gravou: fecha a janela (os detalhes por baixo mostram a agenda nova)
  const est = useGravarEstimativa(oc, dados.estimativas.find((x) => x.oc === oc), async () => { await onSalvo(); onFechar(); }, setZerado);
  const { erros, salvando, temRuim, salvar } = est;
  const bloqueado = !podeEditar || semPrazo || salvando;
  const campo = (c: CampoEstimativa, rotulo: string) => <CampoDias campo={c} rotulo={rotulo} est={est} desativado={bloqueado} />;

  const erroGeral = erros.prazo ?? erros.geral ?? erros.ordemdecompra;

  return (
    <JanelaAgenda rotulo={`Estimativa da O.C. ${oc}`} onFechar={onFechar} onEsc={() => (zerado ? setZerado(null) : onFechar())}>
      <button type="button" className="xclose" aria-label="Fechar" onClick={onFechar}>×</button>
      <h2>O.C. {oc}</h2>
      {ped && <p><b>{ped.cliente}</b>{ped.ambiente && <> · {ped.ambiente}</>}</p>}
      {semPrazo && <div className="alert">{SEM_PRAZO_TXT}</div>}
      <h3>Estimativa de tempo (em dias)</h3>
      <div className="form">
        <div className="row2">{campo("montagem", "Montagem / separação")}</div>
        <p className="muted" style={{ fontSize: 12 }}>Zero ou vazio = o ambiente não precisa deste serviço e o bloco sai da agenda.</p>
        <div className="row2">{campo("paineis", "Painéis")}{campo("acabamento", "Acabamento")}</div>
        <p className="muted" style={{ fontSize: 12 }}>
          Na fila, o bloco ocupa a soma dos dois. Se for dividido entre duas pessoas, cada parte usa o seu tempo. Zero ou
          vazio nos dois = sem customização (o bloco sai da agenda).
        </p>
        {erroGeral && <span className="erro">{erroGeral}</span>}
        {zerado && <CaixaZerado oc={oc} onConfirmar={() => { const z = zerado; setZerado(null); z.salvar(); }} onVoltar={() => setZerado(null)} />}
        {podeEditar && (
          <div className="btns">
            <button type="button" disabled={bloqueado || temRuim} title={semPrazo ? SEM_PRAZO_TXT : undefined} onClick={salvar}>
              Salvar estimativa
            </button>
          </div>
        )}
      </div>
    </JanelaAgenda>
  );
}
