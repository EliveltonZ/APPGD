import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { fetchAgenda } from "../../../services/agenda";
import { montarAgenda } from "../../../features/agenda/engine/montar";
import type { DadosAgenda } from "../../../features/agenda/engine/tipos";
import { AgendaHeader } from "../../../features/agenda/components/AgendaHeader";
import "./Agenda.css";

const UMA_HORA_MS = 3_600_000;
const UM_MINUTO_MS = 60_000;

function horaAgora(): string {
  const h = new Date();
  return `${String(h.getHours()).padStart(2, "0")}:${String(h.getMinutes()).padStart(2, "0")}`;
}

// Página da Agenda de Produção (sem AppLayout: cabeçalho próprio em tela cheia)
export function AgendaPage() {
  const { user } = useAuth();
  const toast = useToast();
  const podeEditar = Boolean(user?.permissions?.agenda_editar);

  const [dados, setDados] = useState<DadosAgenda | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState("");
  const [atualizando, setAtualizando] = useState(false);
  const [fixado, setFixado] = useState(() => {
    try { return localStorage.getItem("agenda.painelFixado") === "1"; } catch { return false; }
  });
  const ultimaRef = useRef(0); // quando foi a última atualização bem-sucedida
  const emAndamento = useRef(false); // evita duas buscas ao mesmo tempo

  const agenda = useMemo(() => (dados ? montarAgenda(dados) : null), [dados]);

  const atualizar = useCallback(async () => {
    if (emAndamento.current) return;
    emAndamento.current = true;
    setAtualizando(true);
    try {
      setDados(await fetchAgenda());
      ultimaRef.current = Date.now();
      setAtualizadoEm(horaAgora());
    } catch (e) {
      // Erro: avisa e mantém os dados anteriores na tela
      toast.error(e instanceof Error ? e.message : "Não foi possível atualizar a Agenda.");
    } finally {
      emAndamento.current = false;
      setAtualizando(false);
    }
  }, [toast]);

  // Ao abrir + a cada 60 min
  useEffect(() => {
    void atualizar();
    const id = setInterval(() => void atualizar(), UMA_HORA_MS);
    return () => clearInterval(id);
  }, [atualizar]);

  // Ao voltar para a aba, se a última atualização tem mais de 1 min
  useEffect(() => {
    const aoVoltar = () => {
      if (document.visibilityState === "visible" && Date.now() - ultimaRef.current > UM_MINUTO_MS) {
        void atualizar();
      }
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [atualizar]);

  function alternarFixar() {
    setFixado((v) => {
      try { localStorage.setItem("agenda.painelFixado", v ? "0" : "1"); } catch { /* sem armazenamento */ }
      return !v;
    });
  }

  return (
    <div className="agenda-page">
      <AgendaHeader
        agenda={agenda}
        atualizadoEm={atualizadoEm}
        atualizando={atualizando}
        fixado={fixado}
        podeEditar={podeEditar}
        onAtualizar={() => void atualizar()}
        onAlternarFixar={alternarFixar}
        onEscolher={() => { /* a Tarefa 11 liga ao rolar/selecionar */ }}
      />
      <main className="agenda-corpo">
        {!agenda && (atualizando ? <p>Carregando a Agenda…</p> : <p>Não foi possível carregar a Agenda. Use o botão ↻ para tentar de novo.</p>)}
        {agenda && (
          <>
            <strong>Dados carregados (a grade vem na próxima tarefa)</strong>
            <ul>
              <li>Blocos na fila: {agenda.fila.length}</li>
              <li>Peças na grade: {agenda.pecas.length}</li>
              <li>Pedidos sem estimativa: {agenda.semEstimativa.length}</li>
            </ul>
          </>
        )}
      </main>
    </div>
  );
}
