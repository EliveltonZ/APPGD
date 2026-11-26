import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { fetchAgenda } from "../../../services/agenda";
import { montarAgenda } from "../../../features/agenda/engine/montar";
import type { DadosAgenda } from "../../../features/agenda/engine/tipos";
import { AgendaHeader } from "../../../features/agenda/components/AgendaHeader";
import { AgendaGrade } from "../../../features/agenda/components/AgendaGrade";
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
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [fixado, setFixado] = useState(() => {
    try { return localStorage.getItem("agenda.painelFixado") === "1"; } catch { return false; }
  });
  const ultimaRef = useRef(0); // quando foi a última atualização bem-sucedida
  const emAndamento = useRef(false); // evita duas buscas ao mesmo tempo

  // Se montar a agenda falhar, não derruba a tela: fica sem agenda e mostra aviso
  const { agenda, erroMontar } = useMemo(() => {
    if (!dados) return { agenda: null, erroMontar: false };
    try {
      return { agenda: montarAgenda(dados), erroMontar: false };
    } catch {
      return { agenda: null, erroMontar: true };
    }
  }, [dados]);

  // O toast muda de identidade a cada render do provedor; guardar numa ref evita
  // que "atualizar" mude e dispare nova busca (laço infinito em caso de erro)
  const toastRef = useRef(toast);
  useEffect(() => { toastRef.current = toast; });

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
      toastRef.current.error(e instanceof Error ? e.message : "Não foi possível atualizar a Agenda.");
    } finally {
      emAndamento.current = false;
      setAtualizando(false);
    }
  }, []);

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
        {erroMontar && <p>Não foi possível montar a agenda com os dados recebidos. Clique em ↻ ou avise o responsável.</p>}
        {!agenda && !erroMontar && (atualizando ? <p>Carregando a Agenda…</p> : <p>Não foi possível carregar a Agenda. Use o botão ↻ para tentar de novo.</p>)}
        {agenda && dados && (
          <AgendaGrade
            agenda={agenda}
            dados={dados}
            selecionado={selecionado}
            onSelecionar={setSelecionado}
            onAbrirDetalhe={() => { /* a Tarefa 11 abre os detalhes do bloco */ }}
            onPassarMouse={() => { /* a Tarefa 11 mostra a caixa de informações */ }}
          />
        )}
      </main>
    </div>
  );
}
