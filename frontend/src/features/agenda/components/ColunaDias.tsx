import { memo } from "react";
import type { Calendario } from "../engine/calendario";
import type { Linhas } from "../grade";
import { infoDia } from "../grade";

// Coluna fixa dos dias (dia da semana, data, "hoje", facultativo)
export const ColunaDias = memo(function ColunaDias({ cal, hojeDia, linhas }: { cal: Calendario; hojeDia: number; linhas: Linhas }) {
  return (
    <div className="cv">
      <div className="ghead"><div className="corner"><span className="lbl">Dia</span></div></div>
      <div className="rows">
        {linhas.altura.map((h, d) => {
          const info = infoDia(cal, d);
          if (!info.util) {
            return (
              <div key={d} className="row off" style={{ height: h }}>
                <div className="dl"><span>{info.semana}</span><b>{info.dm}</b></div>
              </div>
            );
          }
          return (
            <div key={d} className={`row${d === hojeDia ? " today" : ""}${d < hojeDia ? " past" : ""}`} style={{ height: h }}>
              <div className="dl">
                <span>{info.semana}</span>
                <b>{info.dm}</b>
                {d === hojeDia && <em>hoje</em>}
                {info.facultativo && <i className="dtag fac" title="Ponto facultativo · dia normal de trabalho">{info.facultativo}</i>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
