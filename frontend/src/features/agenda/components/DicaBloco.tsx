import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Ref } from "react";
import type { Agenda } from "../engine/montar";
import type { DadosAgenda } from "../engine/tipos";
import { dicaDe } from "../detalhe";

/** Comando da caixa: a página só repassa o mouse, sem guardar nada no próprio estado. */
export interface DicaHandle {
  mover: (id: string | null, x: number, y: number) => void;
}

interface Props {
  agenda: Agenda;
  dados: Pick<DadosAgenda, "postos" | "postoUsuario" | "usuarios">;
  ref?: Ref<DicaHandle>;
}

/** Espera antes de mostrar a caixa ao entrar num bloco (ms). */
const ATRASO_MS = 180;

// Caixa ao passar o mouse (porta tipHTML/placeTip do protótipo).
// Só redesenha quando muda o bloco; a posição segue o mouse direto no elemento (sem render).
export function DicaBloco({ agenda, dados, ref }: Props) {
  const [id, setId] = useState<string | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: 0, y: 0 });
  const alvo = useRef<string | null>(null);
  const timer = useRef(0);

  const posicionar = useCallback(() => {
    const el = caixa.current;
    if (!el) return;
    const { x, y } = pos.current;
    const w = el.offsetWidth, h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    let l = x + 14, t = y + 16;
    if (l + w > vw - 8) l = Math.max(8, x - w - 14);
    if (t + h > vh - 8) t = Math.max(8, y - h - 12);
    el.style.left = `${l}px`;
    el.style.top = `${t}px`;
  }, []);

  useImperativeHandle(ref, () => ({
    mover(novo, x, y) {
      pos.current = { x, y };
      if (novo === alvo.current) {
        posicionar(); // mesmo bloco: só acompanha o mouse
        return;
      }
      alvo.current = novo;
      clearTimeout(timer.current);
      setId(null);
      if (novo != null) timer.current = window.setTimeout(() => setId(novo), ATRASO_MS);
    },
  }), [posicionar]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const dica = useMemo(() => (id ? dicaDe(agenda, dados, id) : null), [agenda, dados, id]);

  // Ao aparecer (ou trocar de conteúdo), já nasce junto do mouse
  useLayoutEffect(() => { if (dica) posicionar(); }, [dica, posicionar]);

  if (!dica) return null;
  return (
    <div className="agenda-sobre ag-dica" ref={caixa} role="tooltip">
      <div className="tt">{dica.titulo}</div>
      {dica.texto != null ? <div>{dica.texto}</div> : (
        <>
          <div className="tl">
            O.C. <b>{dica.oc}</b>{dica.contrato != null && <> - Contrato {dica.contrato}</>}
            {dica.setor && (
              <> <i className="ico ico-fora tset" title={dica.setor === "M" ? "Bloco de montagem" : dica.setor === "C" ? "Bloco de customização" : "Montagem + Customização no mesmo bloco"}>{dica.setor}</i></>
            )}
            {dica.fora && <> <span className="tfora">{dica.fora}</span></>}
          </div>
          <div className="tl"><b>{dica.cliente}</b></div>
          {dica.ambiente && <div className="tl">{dica.ambiente}</div>}
          <div className="tl">{dica.prazoLote}</div>
          {dica.chips.length > 0 && (
            <div className="tchips">
              {dica.chips.map((c) => <span key={c.texto} className={`tchip${c.cls === "late" ? " late" : ""}`}>{c.texto}</span>)}
            </div>
          )}
          {dica.curtas && (
            <div className="tcurtas">
              <div className="tcurtas__t">Serviços curtos neste ¼:</div>
              {dica.curtas.map((c) => <div key={c} className="tl">{c}</div>)}
            </div>
          )}
          {dica.pendencia && (
            <div className="tpend"><b>⚠ Pendência:</b> {dica.pendenciaTxt ?? <span className="muted">sem descrição na Expedição</span>}</div>
          )}
          {dica.rodape && <div className="thint">{dica.rodape}</div>}
        </>
      )}
    </div>
  );
}
