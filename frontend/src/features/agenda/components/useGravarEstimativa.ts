import { useState } from "react";
import { useToast } from "../../../context/ToastContext";
import { salvarEstimativa } from "../../../services/agenda";
import type { Estimativa } from "../engine/tipos";
import type { CampoEstimativa } from "../acoes";
import { CAMPOS_ESTIMATIVA, lerDias, lerErroApi, paraCampo, validarEstimativa } from "../acoes";

type Campos = Record<CampoEstimativa, string>;
/** Confirmação de "tudo zerado" pendente: de qual O.C. e o que fazer ao confirmar. */
export interface Zerado { oc: number; salvar: () => void }

/**
 * Campos, validação e gravação da estimativa (substituição completa).
 * - O campo é de texto (aceita vírgula, como se escreve no Brasil): cada digitação é conferida por
 *   lerDias; o que não é tempo válido ("1..2", letras, mais de 50 dias) fica em `ruins` e bloqueia o
 *   salvar, em vez de gravar vazio e apagar o serviço sem avisar.
 * - Ao sair do campo, o valor vira o ¼ de dia mais próximo: a pessoa vê o que será gravado.
 * - Erros do servidor por campo voltam em `erros`; o resto vira aviso. Tudo zerado chama `onZerado` antes de gravar.
 */
export function useGravarEstimativa(
  oc: number,
  inicial: Estimativa | undefined,
  onSalvo: () => Promise<void>,
  onZerado: (z: Zerado) => void,
) {
  const toast = useToast();
  const [campos, setCampos] = useState<Campos>(() => ({
    montagem: paraCampo(inicial?.montagem), paineis: paraCampo(inicial?.paineis), acabamento: paraCampo(inicial?.acabamento),
  }));
  const [ruins, setRuins] = useState<Partial<Record<CampoEstimativa, boolean>>>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const temRuim = CAMPOS_ESTIMATIVA.some((c) => ruins[c]);

  const mudar = (c: CampoEstimativa, valor: string) => {
    const r = lerDias(valor);
    const erro = "erro" in r ? r.erro : null;
    setCampos((v) => ({ ...v, [c]: valor }));
    setRuins((x) => ({ ...x, [c]: erro != null }));
    setErros((e) => {
      const n = { ...e };
      if (erro) n[c] = erro;
      else delete n[c];
      return n;
    });
  };

  // Sair do campo: mostra o valor já arredondado para o ¼ de dia
  const arredondar = (c: CampoEstimativa) => {
    if (ruins[c]) return;
    const r = lerDias(campos[c]);
    if ("quartos" in r && r.quartos != null) {
      const txt = paraCampo(r.quartos);
      if (txt !== campos[c]) setCampos((v) => ({ ...v, [c]: txt }));
    }
  };

  const gravar = async (envio: Record<CampoEstimativa, number | null>) => {
    setSalvando(true);
    try {
      await salvarEstimativa(oc, envio);
      setErros({});
      await onSalvo();
    } catch (e) {
      const { campos: porCampo, mensagem } = lerErroApi(e);
      setErros(porCampo);
      if (!Object.keys(porCampo).length) toast.error(mensagem);
    } finally {
      setSalvando(false);
    }
  };

  const salvar = () => {
    if (salvando) return;
    if (temRuim) {
      setErros(validarEstimativa(campos).erros);
      return;
    }
    const r = validarEstimativa(campos);
    setErros(r.erros);
    if (!r.envio) return;
    const envio = r.envio;
    if (r.tudoZerado) { onZerado({ oc, salvar: () => void gravar(envio) }); return; }
    void gravar(envio);
  };

  return { campos, erros, salvando, temRuim, mudar, arredondar, salvar };
}

/** O que o useGravarEstimativa devolve (o CampoDias usa). */
export type EstadoEstimativa = ReturnType<typeof useGravarEstimativa>;
