import { useEffect, useMemo, useRef, useState } from "react";
import type { Agenda } from "../engine/montar";
import type { DadosAgenda } from "../engine/tipos";
import type { ItemConferir } from "../engine/apontamentos";
import { ConfirmModal } from "../../../components/ConfirmModal";
import { useToast } from "../../../context/ToastContext";
import { definirPessoasDoPosto } from "../../../services/agenda";
import { postoTxt } from "../detalhe";
import {
  aceitaPessoas, avisosDeTroca, chaveConferir, clienteAmbiente, lerErroApi, listaAoColocar, mensagemConferir, mensagemSemPosto,
  nomePessoa, pessoaDesativadaTxt, postosOrdenados, quandoTxt,
} from "../acoes";
import { foraDaGradeTxt } from "../grade";
import { JanelaAgenda } from "./JanelaAgenda";

type Dados = Pick<DadosAgenda, "postos" | "postoUsuario" | "usuarios" | "usuariosInativos">;

interface Props {
  agenda: Agenda;
  dados: Dados;
  podeEditar: boolean;
  onFechar: () => void;
  onSalvo: () => Promise<void>;
  /** Blocos em posto sem coluna na grade (não desenhados): só o aviso, para nada sumir sem explicação. */
  foraDaGrade?: number;
}

// Janela "A conferir" (porta openCfModal do protótipo): inícios de pessoas sem posto — com a
// escolha do posto ali mesmo — e os demais apontamentos e blocos que ficaram fora da agenda.
export function ModalAConferir({ agenda, dados, podeEditar, onFechar, onSalvo, foraDaGrade = 0 }: Props) {
  const toast = useToast();
  const [confirmar, setConfirmar] = useState<{ mensagem: string; executar: () => void } | null>(null);
  const [salvando, setSalvando] = useState(false);

  const semPosto = agenda.aConferir.filter((i) => i.motivo === "sem-posto");
  const outros = agenda.aConferir.filter((i) => i.motivo !== "sem-posto");
  const total = agenda.aConferir.length + agenda.semPosto.length + foraDaGrade;
  const postos = useMemo(() => postosOrdenados(dados.postos).filter(aceitaPessoas), [dados.postos]);

  // Depois de "Confirmar posto": quando a agenda nova chegar, confere se o item saiu da lista.
  // Se continua (ex.: a pessoa já estava neste posto, mas só desde depois desse início), explica.
  const toastRef = useRef(toast);
  useEffect(() => { toastRef.current = toast; });
  const conferirDepois = useRef<{ chave: string; agendaAntes: Agenda; texto: string } | null>(null);
  useEffect(() => {
    const c = conferirDepois.current;
    if (!c || agenda === c.agendaAntes) return;
    conferirDepois.current = null;
    if (agenda.aConferir.some((i) => chaveConferir(i) === c.chave)) toastRef.current.error(c.texto);
  }, [agenda]);

  const ligar = (item: ItemConferir, usuarioId: number, postoId: number) => {
    if (salvando) return;
    const lista = listaAoColocar(dados, postoId, usuarioId);
    const nomePosto = dados.postos.find((p) => p.id === postoId)?.nome ?? `Posto ${postoId}`;
    const executar = async () => {
      setSalvando(true);
      try {
        // A nova ligação começa no início apontado (o backend recusa se sobrepuser o histórico)
        await definirPessoasDoPosto(postoId, lista, { usuarioId, inicio: item.inicio });
        conferirDepois.current = {
          chave: chaveConferir(item),
          agendaAntes: agenda,
          texto: `${nomePessoa(dados, usuarioId)} está no ${nomePosto}, mas o início da O.C. ${item.oc} continua em A conferir: `
            + `a passagem dela por esse posto começa depois desse início. Ajuste pelo cadastro de postos.`,
        };
        await onSalvo();
      } catch (e) {
        toast.error(lerErroApi(e).mensagem);
      } finally {
        setSalvando(false);
      }
    };
    const avisos = avisosDeTroca(dados, postoId, lista);
    if (avisos.length) {
      // Tira o foco do botão: Enter na confirmação não pode clicar de novo nele por baixo
      (document.activeElement as HTMLElement | null)?.blur();
      setConfirmar({ mensagem: avisos.join(" "), executar: () => void executar() });
      return;
    }
    void executar();
  };

  return (
    <JanelaAgenda rotulo="A conferir" larga onFechar={onFechar} onEsc={() => (confirmar ? setConfirmar(null) : onFechar())}>
      <h2>A conferir ({total})</h2>
      {semPosto.length > 0 && (
        <>
          <h3 className="lbl" style={{ margin: "12px 0 6px" }}>Inícios sem posto ({semPosto.length})</h3>
          <p className="muted" style={{ margin: "0 0 8px" }}>
            Apontamentos de início feitos por pessoas sem posto ligado. Escolha em qual posto o bloco deve aparecer.
          </p>
        </>
      )}
      {semPosto.map((it, i) => (
        <LinhaSemPosto
          key={`${it.oc}-${it.parte}-${it.inicio}-${i}`}
          item={it}
          agenda={agenda}
          dados={dados}
          postos={postos}
          podeEditar={podeEditar}
          salvando={salvando}
          onLigar={ligar}
        />
      ))}
      {outros.length > 0 && (
        <>
          <h3 className="lbl" style={{ margin: "12px 0 6px" }}>Outros apontamentos ({outros.length})</h3>
          {outros.map((it, i) => (
            <div key={`${it.oc}-${it.parte}-${it.inicio}-${i}`} className="cfrow">
              <p>{mensagemConferir(dados, it)} <span className="muted">{clienteAmbiente(agenda.pedidos.get(it.oc))}</span></p>
            </div>
          ))}
        </>
      )}
      {agenda.semPosto.length > 0 && (
        <>
          <h3 className="lbl" style={{ margin: "12px 0 6px" }}>Blocos fora da agenda ({agenda.semPosto.length})</h3>
          {agenda.semPosto.map((b) => (
            <div key={b.id} className="cfrow">
              <p>
                O.C. <b>{b.oc}</b> · {clienteAmbiente(agenda.pedidos.get(b.oc))} ({b.setor === "M" ? "montagem" : "customização"}): {mensagemSemPosto(b)}
              </p>
            </div>
          ))}
        </>
      )}
      {foraDaGrade > 0 && (
        <>
          <h3 className="lbl" style={{ margin: "12px 0 6px" }}>Fora da grade ({foraDaGrade})</h3>
          <div className="cfrow"><p>{foraDaGradeTxt(foraDaGrade)}</p></div>
        </>
      )}
      <div className="btns" style={{ marginTop: 12 }}>
        <button type="button" onClick={onFechar}>Fechar</button>
      </div>
      <ConfirmModal
        isOpen={confirmar != null}
        message={confirmar?.mensagem ?? ""}
        confirmLabel="Confirmar posto"
        cancelLabel="Voltar"
        onConfirm={() => { const c = confirmar; setConfirmar(null); c?.executar(); }}
        onCancel={() => setConfirmar(null)}
      />
    </JanelaAgenda>
  );
}

function LinhaSemPosto({ item, agenda, dados, postos, podeEditar, salvando, onLigar }: {
  item: ItemConferir;
  agenda: Agenda;
  dados: Dados;
  postos: Dados["postos"];
  podeEditar: boolean;
  salvando: boolean;
  onLigar: (item: ItemConferir, usuarioId: number, postoId: number) => void;
}) {
  const [posto, setPosto] = useState("");
  const [faltou, setFaltou] = useState(false);
  const ped = agenda.pedidos.get(item.oc);
  const nome = nomePessoa(dados, item.usuarioId);
  const usuarioId = item.usuarioId;
  // Pessoa desativada no sistema: o backend recusaria a ligação — explica como resolver
  const desativada = pessoaDesativadaTxt(dados, usuarioId);

  return (
    <div className="cfrow">
      <p>
        <b>{nome}</b> iniciou {item.setor === "C" ? "customização" : "montagem"} · O.C. <b>{item.oc}</b>
        {ped && <> · {ped.cliente}{ped.ambiente && <> · {ped.ambiente}</>}</>} em {quandoTxt(item.inicio)}.
      </p>
      {desativada && <p className="muted">{desativada}</p>}
      {podeEditar && usuarioId != null && !desativada && (
        <div className="btns">
          <select
            aria-label="Posto"
            value={posto}
            style={faltou ? { borderColor: "var(--late)" } : undefined}
            onChange={(e) => { setPosto(e.target.value); setFaltou(false); }}
          >
            <option value="" disabled>(Selecione um posto)</option>
            {postos.map((p) => <option key={p.id} value={p.id}>{postoTxt(dados, p.id)}</option>)}
          </select>
          <button
            type="button"
            className="pri"
            disabled={salvando}
            onClick={(e) => {
              // Obriga a escolher um posto
              if (!posto) { setFaltou(true); (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus(); return; }
              onLigar(item, usuarioId, Number(posto));
            }}
          >
            Confirmar posto
          </button>
        </div>
      )}
    </div>
  );
}
