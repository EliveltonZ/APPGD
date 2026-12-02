import { B } from "./constants";

// Sem altura fixa nem overflow escondido de propósito — a observação pode
// ser longa, e a capa não pode cortar o texto na impressão.
export function ObservacoesBlock({ observacoes }: { observacoes?: string }) {
  if (!observacoes) return null;
  return (
    <div style={{ marginTop: 10, border: B, padding: "4px 8px" }}>
      <label className="form-label fw-bold" style={{ display: "block" }}>
        OBSERVAÇÕES:
      </label>
      <label
        className="form-label"
        style={{ display: "block", whiteSpace: "pre-wrap", wordBreak: "break-word" }}
      >
        {observacoes}
      </label>
    </div>
  );
}
