import { useEffect, useRef, useState } from "react";
import type { DadosAgenda, Posto } from "../engine/tipos";
import { ConfirmModal } from "../../../components/ConfirmModal";
import { useToast } from "../../../context/ToastContext";
import { atualizarPosto, criarPosto, definirPessoasDoPosto } from "../../../services/agenda";
import {
  NOME_POSTO_MAX, SETOR_TXT, TIPO_TXT, avisosDeTroca, candidatosDoPosto, lerErroApi, listaAoColocar, nomePessoa,
  pessoasDoPosto, postosOrdenados, tiposDoSetor, validarNovoPosto,
} from "../acoes";
import type { FormPosto } from "../acoes";
import { JanelaAgenda } from "./JanelaAgenda";

type Dados = Pick<DadosAgenda, "postos" | "postoUsuario" | "usuarios">;

interface Props {
  dados: Dados;
  podeEditar: boolean;
  onFechar: () => void;
  onSalvo: () => Promise<void>;
}

interface Confirmacao { mensagem: string; rotulo: string; executar: () => void }

// Janela "Postos de trabalho" (porta openPostosModal do protótipo): quem ocupa cada posto, com busca
// por nome ou ID. Grava direto (não há Simulação na Etapa 1). Acréscimos da Etapa 1: "+ Novo posto"
// e desativar/reativar posto.
export function ModalPostos({ dados, podeEditar, onFechar, onSalvo }: Props) {
  const toast = useToast();
  const [confirmar, setConfirmar] = useState<Confirmacao | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroPosto, setErroPosto] = useState<{ id: number; texto: string } | null>(null);
  const [novo, setNovo] = useState<FormPosto | null>(null);
  const [errosNovo, setErrosNovo] = useState<Record<string, string>>({});
  // Bancada: depois de colocar alguém, a busca abre de novo para colocar mais (como o protótipo)
  const [reabrir, setReabrir] = useState<{ id: number; n: number }>({ id: 0, n: 0 });

  const executar = async (acao: () => Promise<unknown>, postoId: number | null): Promise<boolean> => {
    setSalvando(true);
    setErroPosto(null);
    try {
      await acao();
      await onSalvo();
      return true;
    } catch (e) {
      const { campos, mensagem } = lerErroApi(e);
      if (postoId != null && Object.keys(campos).length) setErroPosto({ id: postoId, texto: mensagem });
      else toast.error(mensagem);
      return false;
    } finally {
      setSalvando(false);
    }
  };

  const pedirConfirmacao = (c: Confirmacao) => {
    // Tira o foco do botão: Enter na confirmação não pode clicar de novo nele por baixo
    (document.activeElement as HTMLElement | null)?.blur();
    setConfirmar(c);
  };

  const definir = (p: Posto, lista: number[]) => {
    if (salvando) return;
    const fazer = async () => {
      const ok = await executar(() => definirPessoasDoPosto(p.id, lista), p.id);
      // Colocou alguém na bancada: a busca abre de novo (nova chave = campo novo, já aberto)
      if (ok && p.tipo === "bancada" && lista.length > pessoasDoPosto(dados, p.id).length) setReabrir((r) => ({ id: p.id, n: r.n + 1 }));
    };
    const avisos = avisosDeTroca(dados, p.id, lista);
    if (avisos.length) { pedirConfirmacao({ mensagem: avisos.join(" "), rotulo: "Confirmar", executar: () => void fazer() }); return; }
    void fazer();
  };

  const alternarAtivo = (p: Posto) => {
    if (salvando) return;
    const envio = { nome: p.nome, setor: p.setor, tipo: p.tipo, ordem: p.ordem, ativo: !p.ativo };
    const fazer = () => void executar(() => atualizarPosto(p.id, envio), p.id);
    if (p.ativo) {
      pedirConfirmacao({
        mensagem: `Desativar o posto ${p.nome}? Ele deixa de receber blocos da fila; o que já foi feito nele continua na agenda.`,
        rotulo: "Desativar",
        executar: fazer,
      });
      return;
    }
    fazer();
  };

  const salvarNovo = async () => {
    if (!novo || salvando) return;
    const r = validarNovoPosto(novo, dados.postos);
    setErrosNovo(r.erros);
    if (!r.envio) return;
    const envio = r.envio;
    setSalvando(true);
    try {
      await criarPosto(envio);
      await onSalvo();
      setNovo(null);
      setErrosNovo({});
    } catch (e) {
      const { campos, mensagem } = lerErroApi(e);
      setErrosNovo(campos);
      if (!Object.keys(campos).length) toast.error(mensagem);
    } finally {
      setSalvando(false);
    }
  };

  const chip = (p: Posto, uid: number) => (
    <span key={uid} className="pchip">
      {nomePessoa(dados, uid)} <span className="muted">ID {uid}</span>
      {podeEditar && (
        <button
          type="button"
          aria-label={`Tirar ${nomePessoa(dados, uid)} do posto`}
          disabled={salvando}
          onClick={() => definir(p, pessoasDoPosto(dados, p.id).filter((x) => x !== uid))}
        >
          ×
        </button>
      )}
    </span>
  );

  const busca = (p: Posto, dica: string) => podeEditar && p.ativo && (
    <BuscaPessoa
      key={`b-${p.id}-${reabrir.id === p.id ? reabrir.n : 0}`}
      dados={dados}
      posto={p}
      dica={dica}
      abrirJa={reabrir.id === p.id && reabrir.n > 0}
      onEscolher={(uid) => definir(p, listaAoColocar(dados, p.id, uid))}
    />
  );

  return (
    <JanelaAgenda rotulo="Postos de trabalho" onFechar={onFechar} onEsc={() => (confirmar ? setConfirmar(null) : onFechar())}>
      <h2>Postos de trabalho</h2>
      <p className="muted" style={{ margin: "0 0 12px" }}>
        Busque a pessoa pelo nome ou pelo ID do usuário. É o mesmo usuário do apontamento: quando ela registra um início,
        o bloco cai neste posto. Posto sem pessoa fica como vago e não recebe blocos automaticamente.
      </p>
      <table>
        <thead><tr><th>Posto</th><th>Setor</th><th>Quem ocupa</th></tr></thead>
        <tbody>
          {postosOrdenados(dados.postos).map((p) => {
            const pessoas = pessoasDoPosto(dados, p.id);
            const nomeCel = (
              <td>
                <b>{p.nome}</b>
                {!p.ativo && <span className="muted"> (desativado)</span>}
                {/* O Sem Mont./Custom. não se desativa: é onde aparecem os lembretes (o backend também recusa) */}
                {podeEditar && !(p.tipo === "avulsas" && p.ativo) && (
                  <><br /><button type="button" className="mini" disabled={salvando} onClick={() => alternarAtivo(p)}>{p.ativo ? "desativar" : "reativar"}</button></>
                )}
              </td>
            );
            const erro = erroPosto?.id === p.id && <span className="erro">{erroPosto.texto}</span>;
            if (p.tipo === "avulsas") {
              return (
                <tr key={p.id}>{nomeCel}<td>{SETOR_TXT[p.setor]}</td>
                  <td className="muted">Automático: ambientes sem montagem e sem customização</td></tr>
              );
            }
            if (p.tipo === "bancada") {
              return (
                <tr key={p.id}>{nomeCel}<td>{SETOR_TXT[p.setor]}</td>
                  <td>
                    <div className="pchips">
                      {pessoas.length ? pessoas.map((u) => chip(p, u)) : <span className="muted">ninguém ainda</span>}
                      {busca(p, "Adicionar pessoa (nome ou ID)")}
                    </div>
                    <span className="muted" style={{ fontSize: 11 }}>Várias pessoas. Nunca recebe blocos automáticos; só apontados.</span>
                    {erro}
                  </td>
                </tr>
              );
            }
            return (
              <tr key={p.id}>{nomeCel}<td>{SETOR_TXT[p.setor]}</td>
                <td>
                  <div className="pchips">
                    {pessoas.length ? pessoas.map((u) => chip(p, u)) : <span className="vagotx">— vago —</span>}
                    {busca(p, pessoas.length ? "Trocar pessoa (nome ou ID)" : "Buscar pessoa (nome ou ID)")}
                  </div>
                  {erro}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {novo && (
        <div className="form" style={{ marginTop: 12 }}>
          <h3>Novo posto</h3>
          <div className="row2">
            <label>
              Nome
              <input
                type="text"
                maxLength={NOME_POSTO_MAX}
                value={novo.nome}
                autoFocus
                aria-invalid={errosNovo.nome ? true : undefined}
                onChange={(e) => setNovo({ ...novo, nome: e.target.value })}
              />
              {errosNovo.nome && <span className="erro">{errosNovo.nome}</span>}
            </label>
            <label>
              Setor
              <select
                value={novo.setor}
                onChange={(e) => {
                  // Setor Flexível só aceita Bancada: troca o tipo se o escolhido não vale para o setor
                  const setor = e.target.value;
                  const tipos = tiposDoSetor(setor);
                  setNovo({ ...novo, setor, tipo: (tipos as string[]).includes(novo.tipo) ? novo.tipo : tipos[0] });
                }}
              >
                {Object.entries(SETOR_TXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              {errosNovo.setor && <span className="erro">{errosNovo.setor}</span>}
            </label>
            <label>
              Tipo
              <select value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value })}>
                {tiposDoSetor(novo.setor).map((k) => <option key={k} value={k}>{TIPO_TXT[k]}</option>)}
              </select>
              {errosNovo.tipo && <span className="erro">{errosNovo.tipo}</span>}
            </label>
          </div>
          {(errosNovo.ordem || errosNovo.ativo) && <span className="erro">{errosNovo.ordem ?? errosNovo.ativo}</span>}
          <div className="btns">
            <button type="button" className="pri" disabled={salvando} onClick={() => void salvarNovo()}>Salvar posto</button>
            <button type="button" onClick={() => { setNovo(null); setErrosNovo({}); }}>Cancelar</button>
          </div>
        </div>
      )}

      <div className="btns" style={{ marginTop: 12 }}>
        {podeEditar && !novo && (
          <button type="button" onClick={() => setNovo({ nome: "", setor: "M", tipo: "fixo" })}>+ Novo posto</button>
        )}
        <button type="button" className="pri" onClick={onFechar}>Fechar</button>
      </div>
      <ConfirmModal
        isOpen={confirmar != null}
        message={confirmar?.mensagem ?? ""}
        confirmLabel={confirmar?.rotulo ?? "Confirmar"}
        cancelLabel="Voltar"
        onConfirm={() => { const c = confirmar; setConfirmar(null); c?.executar(); }}
        onCancel={() => setConfirmar(null)}
      />
    </JanelaAgenda>
  );
}

// Lupa que vira campo de busca, com sugestões (↑/↓/Enter/Esc), como o protótipo
function BuscaPessoa({ dados, posto, dica, abrirJa, onEscolher }: {
  dados: Dados;
  posto: Posto;
  dica: string;
  /** Já nasce aberta (bancada, depois de colocar alguém). */
  abrirJa: boolean;
  onEscolher: (usuarioId: number) => void;
}) {
  const [aberta, setAberta] = useState(abrirJa);
  const [q, setQ] = useState("");
  const [ativo, setAtivo] = useState(0);
  const lupa = useRef<HTMLButtonElement>(null);
  const timer = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  const lista = candidatosDoPosto(dados, posto.id, q);
  const atual = Math.min(ativo, Math.max(0, lista.length - 1));
  const fechar = () => { setAberta(false); setQ(""); setAtivo(0); };
  const escolher = (uid: number) => { fechar(); onEscolher(uid); };

  return (
    <div className="bwrap">
      {!aberta ? (
        <button ref={lupa} type="button" className="lupa" title={dica} aria-label={dica} onClick={() => setAberta(true)}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.7" />
            <path d="M10.4 10.4 14 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      ) : (
        <input
          type="search"
          className="busca"
          placeholder={dica}
          autoComplete="off"
          autoFocus
          aria-label={`Buscar pessoa para o ${posto.nome}`}
          value={q}
          onChange={(e) => { setQ(e.target.value); setAtivo(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setAtivo(Math.min(atual + 1, lista.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo(Math.max(atual - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); if (lista[atual]) escolher(lista[atual].id); }
            else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              fechar();
              requestAnimationFrame(() => lupa.current?.focus());
            }
          }}
          onBlur={() => { clearTimeout(timer.current); timer.current = window.setTimeout(fechar, 150); }}
        />
      )}
      {aberta && q.trim() && (
        <div className="sug">
          {lista.length ? lista.map((x, k) => (
            <button
              key={x.id}
              type="button"
              className={k === atual ? "on" : undefined}
              onMouseDown={(e) => { e.preventDefault(); escolher(x.id); }}
            >
              <b>{x.nome}</b> <span className="muted">ID {x.id}{x.posto ? ` · hoje no ${x.posto.nome}` : " · sem posto"}</span>
            </button>
          )) : <div className="muted" style={{ padding: "6px 8px" }}>Ninguém encontrado</div>}
        </div>
      )}
    </div>
  );
}
