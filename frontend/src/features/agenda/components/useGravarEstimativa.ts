import { useState } from "react";
import { useToast } from "../../../context/ToastContext";
import { salvarEstimativa } from "../../../services/agenda";
import type { CampoEstimativa } from "../acoes";
import { lerErroApi, validarEstimativa } from "../acoes";

type Campos = Record<CampoEstimativa, string>;
/** Confirmação de "tudo zerado" pendente: de qual O.C. e o que fazer ao confirmar. */
export interface Zerado { oc: number; salvar: () => void }

/**
 * Valida e grava a estimativa (substituição completa). Erros do servidor por campo voltam em `setErros`;
 * o resto vira aviso. Tudo zerado chama `onZerado` antes de gravar.
 */
export function useGravarEstimativa(oc: number, onSalvo: () => Promise<void>, onZerado: (z: Zerado) => void) {
  const toast = useToast();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  const gravar = async (envio: Record<CampoEstimativa, number | null>) => {
    setSalvando(true);
    try {
      await salvarEstimativa(oc, envio);
      setErros({});
      await onSalvo();
    } catch (e) {
      const { campos, mensagem } = lerErroApi(e);
      setErros(campos);
      if (!Object.keys(campos).length) toast.error(mensagem);
    } finally {
      setSalvando(false);
    }
  };

  const salvar = (campos: Campos) => {
    if (salvando) return;
    const r = validarEstimativa(campos);
    setErros(r.erros);
    if (!r.envio) return;
    const envio = r.envio;
    if (r.tudoZerado) { onZerado({ oc, salvar: () => void gravar(envio) }); return; }
    void gravar(envio);
  };

  return { erros, salvando, salvar };
}
