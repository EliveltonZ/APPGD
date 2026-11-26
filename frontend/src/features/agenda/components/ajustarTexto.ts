// ── Ajuste do texto dos blocos (porta fitText do protótipo) ──
// Cliente e ambiente quebram em até 3 linhas sem cortar palavra; a letra cresce um pouco com o zoom
// (máx. +20%). Trabalha em lotes (escreve tudo, mede tudo) para não deixar a tela lenta.
const LC_MAX = 3;
const FS_BASE = 10;
const FS_MAXESC = 1.2;

interface Medida {
  sg: HTMLElement;
  bt: HTMLElement | null;
  cli: HTMLElement | null;
  amb: HTMLElement | null;
  nc?: number;
  na?: number;
  over?: number;
}

const cabeTudo = (x: Medida): boolean => {
  if (x.sg.scrollHeight > x.sg.clientHeight + 1) return false;
  if (x.bt && x.bt.scrollWidth > x.bt.clientWidth + 1) return false;
  return ![x.cli, x.amb].some((el) => el && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1));
};
const liberaQuebra = (lista: Medida[]) => {
  for (const x of lista) for (const el of [x.cli, x.amb]) {
    if (!el) continue;
    el.classList.add("wr");
    el.style.setProperty("--lc", String(LC_MAX));
  }
};

export function ajustarTexto(raiz: HTMLElement, zoom: number) {
  const todos: Medida[] = [...raiz.querySelectorAll<HTMLElement>(".ag-quadro .seg")].map((sg) => ({
    sg,
    bt: sg.querySelector<HTMLElement>(":scope > .bt"),
    cli: sg.querySelector<HTMLElement>(":scope > .cli"),
    amb: sg.querySelector<HTMLElement>(":scope > .amb"),
  })).filter((x) => x.cli || x.amb);
  // Volta ao estado inicial (o React reaproveita os elementos entre um desenho e outro)
  for (const x of todos) {
    x.sg.style.fontSize = "";
    x.bt?.classList.remove("semico");
    for (const el of [x.cli, x.amb]) { if (el) { el.classList.remove("wr"); el.style.removeProperty("--lc"); } }
  }
  // Tamanhos a tentar: do maior (cresce na metade do ritmo do zoom) até o normal
  const maxE = Math.min(FS_MAXESC, 1 + Math.max(0, zoom - 1) * 0.5);
  const niveis: number[] = [];
  for (let e = maxE; e > 1.001; e -= 0.05) niveis.push(e);
  let resta = todos;
  for (const e of niveis) {
    for (const x of resta) x.sg.style.fontSize = `${(FS_BASE * e).toFixed(2)}px`;
    liberaQuebra(resta);
    resta = resta.filter((x) => !cabeTudo(x));
    if (!resta.length) return;
  }
  // Tamanho normal: libera a quebra e, se faltar altura, tira linhas do texto mais comprido
  for (const x of resta) x.sg.style.fontSize = "";
  liberaQuebra(resta);
  const tiraIco = resta.map((x) => Boolean(x.bt && x.bt.querySelector(".icos") && x.bt.scrollWidth > x.bt.clientWidth + 1));
  resta.forEach((x, i) => { if (tiraIco[i]) x.bt?.classList.add("semico"); });
  // Palavra que não cabe inteira → uma linha só, com "…"
  const volta = resta.map((x) => [x.cli, x.amb].filter((el): el is HTMLElement => Boolean(el && el.scrollWidth > el.clientWidth + 1)));
  volta.forEach((l) => l.forEach((el) => el.classList.remove("wr")));
  const lh = FS_BASE * 1.18;
  for (const x of resta) {
    x.over = x.sg.scrollHeight - x.sg.clientHeight;
    x.nc = x.cli ? Math.round(x.cli.offsetHeight / lh) : 0;
    x.na = x.amb ? Math.round(x.amb.offsetHeight / lh) : 0;
  }
  for (const x of resta) {
    if ((x.over ?? 0) <= 1) continue;
    let nc = x.nc ?? 0;
    let na = x.na ?? 0;
    let tirar = Math.ceil(((x.over ?? 0) - 1) / lh);
    while (tirar > 0 && (nc > 1 || na > 1)) {
      if (na >= nc && na > 1) na--; else nc--;
      tirar--;
    }
    x.cli?.style.setProperty("--lc", String(Math.max(1, nc)));
    x.amb?.style.setProperty("--lc", String(Math.max(1, na)));
  }
}
