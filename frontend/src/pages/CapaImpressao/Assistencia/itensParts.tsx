import { B } from "./constants";
import type { Peca } from "./types";

function notNull(v: unknown): string {
  const s = String(v ?? "");
  return s === "null" || s === "" ? "-" : s;
}

const COLS = "55px 45px 1fr 150px 180px";

const headerCellStyle = {
  padding: "3px 4px",
  borderRight: B,
  borderBottom: B,
  background: "#BDD7EE",
  display: "flex",
  alignItems: "center" as const,
};

const cellStyle = {
  padding: "3px 4px",
  borderRight: B,
  borderBottom: B,
  display: "flex",
  alignItems: "center" as const,
};

export function PartsTableHeader() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: COLS, borderTop: B, borderLeft: B }}>
      <div style={headerCellStyle}><label className="form-label fw-bold margin-0">Ordem</label></div>
      <div style={headerCellStyle}><label className="form-label fw-bold margin-0">Qtd</label></div>
      <div style={headerCellStyle}><label className="form-label fw-bold margin-0">Peça</label></div>
      <div style={headerCellStyle}><label className="form-label fw-bold margin-0">Cor</label></div>
      <div style={headerCellStyle}><label className="form-label fw-bold margin-0">Dimensões</label></div>
    </div>
  );
}

export function PecaItem({ peca }: { peca: Peca }) {
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: COLS, borderLeft: B }}>
        <div style={cellStyle}>{notNull(peca.codigo)}</div>
        <div style={cellStyle}>{notNull(peca.qtd)}</div>
        <div style={cellStyle}>{notNull(peca.peca)}</div>
        <div style={cellStyle}>{notNull(peca.cor)}</div>
        <div style={cellStyle}>{notNull(peca.dimensoes)}</div>
      </div>
      <div style={{ display: "flex", borderLeft: B, borderRight: B, borderBottom: B, padding: "3px 4px" }}>
        <label className="form-label fw-bold text-danger margin-0">Observações:</label>
        <label className="form-label margin-0" style={{ marginLeft: 4 }}>{notNull(peca.observacoes)}</label>
      </div>
    </div>
  );
}
