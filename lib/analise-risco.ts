export type LinhaAnalise = {
  codigo: string;
  nome: string;
  calha: string;
  pop: number;
  ivm: number;
  irg: number;
  nivel: number;
  prioridade: string;
  eventoCritico: string;
  ivsQar?: { ivs0a100: number; pessoas1Mais: number; pessoas2Mais: number } | null;
};

export function media(v: number[]) {
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0;
}

export function mediana(v: number[]) {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Regressão linear simples e correlação de Pearson. Retorna null sem variação suficiente. */
export function regressao(x: number[], y: number[]) {
  const n = Math.min(x.length, y.length);
  if (n < 3) return null;
  const mx = media(x.slice(0, n));
  const my = media(y.slice(0, n));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  if (sxx === 0 || syy === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r: sxy / Math.sqrt(sxx * syy), n };
}

/**
 * Ameaça acima do esperado pela vulnerabilidade: resíduo do IRG na reta IVM→IRG.
 * Resíduo positivo = o município está pior do que municípios de vulnerabilidade parecida.
 */
export function desviosDaTendencia<T extends LinhaAnalise>(rows: T[]) {
  const reg = regressao(rows.map((r) => r.ivm), rows.map((r) => r.irg));
  if (!reg) return { reg: null, itens: [] as Array<{ row: T; esperado: number; residuo: number }> };
  const itens = rows
    .map((row) => {
      const esperado = reg.intercept + reg.slope * row.ivm;
      return { row, esperado, residuo: row.irg - esperado };
    })
    .sort((a, b) => b.residuo - a.residuo);
  return { reg, itens };
}

/** Curva de concentração: quantos municípios (do maior IRG ao menor) reúnem a fatia da população em N4+. */
export function concentracaoPopulacional<T extends LinhaAnalise>(rows: T[], nivelMin = 4) {
  const alvo = rows.filter((r) => r.nivel >= nivelMin).sort((a, b) => b.pop - a.pop);
  const total = alvo.reduce((s, r) => s + r.pop, 0);
  let acc = 0;
  const pontos = alvo.map((row) => {
    acc += row.pop;
    return { row, acumuladoPct: total ? (acc / total) * 100 : 0 };
  });
  const paraMetade = pontos.findIndex((p) => p.acumuladoPct >= 50) + 1;
  return { total, pontos, paraMetade: total ? paraMetade : 0 };
}

export type ResumoCalha = {
  calha: string;
  n: number;
  irgMedio: number;
  irgMin: number;
  irgMax: number;
  pop: number;
  emN4: number;
  pior: LinhaAnalise;
};

export function resumoPorCalha(rows: LinhaAnalise[]): ResumoCalha[] {
  const grupos = new Map<string, LinhaAnalise[]>();
  for (const r of rows) grupos.set(r.calha || "Sem calha", [...(grupos.get(r.calha || "Sem calha") ?? []), r]);
  return [...grupos.entries()]
    .map(([calha, g]) => {
      const irgs = g.map((r) => r.irg);
      return {
        calha,
        n: g.length,
        irgMedio: media(irgs),
        irgMin: Math.min(...irgs),
        irgMax: Math.max(...irgs),
        pop: g.reduce((s, r) => s + r.pop, 0),
        emN4: g.filter((r) => r.nivel >= 4).length,
        pior: g.reduce((a, b) => (b.irg > a.irg ? b : a)),
      };
    })
    .sort((a, b) => b.irgMedio - a.irgMedio);
}

/** Saúde × risco: onde há muita gente com comorbidade E risco territorial alto (prioridade de ação). */
export function exposicaoComorbidade<T extends LinhaAnalise>(rows: T[], nivelMin = 3) {
  const alvo = rows.filter((r) => r.ivsQar && r.nivel >= nivelMin);
  const pessoas = alvo.reduce((s, r) => s + (r.ivsQar?.pessoas1Mais ?? 0), 0);
  const totalPessoas = rows.reduce((s, r) => s + (r.ivsQar?.pessoas1Mais ?? 0), 0);
  // O ranking não filtra por risco: quem concentra mais pessoas com comorbidade (ex.: Manaus) aparece mesmo com IRG baixo.
  const ranking = rows
    .filter((r) => r.ivsQar)
    .sort((a, b) => (b.ivsQar?.pessoas1Mais ?? 0) - (a.ivsQar?.pessoas1Mais ?? 0));
  const lider = ranking[0];
  return {
    pessoas,
    totalPessoas,
    pct: totalPessoas ? (pessoas / totalPessoas) * 100 : 0,
    ranking,
    lider,
    pctLider: lider && totalPessoas ? ((lider.ivsQar?.pessoas1Mais ?? 0) / totalPessoas) * 100 : 0,
  };
}

/** Frases curtas para quem lê o painel sem abrir os gráficos. */
export function leituras(rows: LinhaAnalise[]): string[] {
  if (!rows.length) return [];
  const out: string[] = [];
  const f = (n: number, d = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: d });
  const conc = concentracaoPopulacional(rows);
  if (conc.total) {
    out.push(`${conc.paraMetade} município(s) reúnem metade da população em risco N4+ (${f(conc.total)} hab.).`);
  }
  const { reg, itens } = desviosDaTendencia(rows);
  if (reg) {
    const forca = Math.abs(reg.r) >= 0.7 ? "forte" : Math.abs(reg.r) >= 0.4 ? "moderada" : "fraca";
    out.push(`Vulnerabilidade explica ${f(reg.r ** 2 * 100)}% da variação do IRG (correlação ${forca}, r = ${f(reg.r, 2)}).`);
    const topo = itens[0];
    if (topo && topo.residuo > 2) out.push(`${topo.row.nome} tem IRG ${f(topo.residuo, 1)} pontos acima do esperado para sua vulnerabilidade.`);
  }
  const dom = new Map<string, number>();
  for (const r of rows.filter((x) => x.nivel >= 4)) dom.set(r.eventoCritico, (dom.get(r.eventoCritico) ?? 0) + 1);
  const [evento, qtd] = [...dom.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (evento) out.push(`${evento} é o evento crítico de ${qtd} município(s) em N4+.`);
  const calhas = resumoPorCalha(rows);
  if (calhas.length > 1) out.push(`Calha de maior IRG médio: ${calhas[0].calha} (${f(calhas[0].irgMedio, 1)}).`);
  const s = exposicaoComorbidade(rows);
  if (s.totalPessoas) out.push(`≈ ${f(s.pct)}% das pessoas com comorbidade vivem em município N3+ (≈ ${f(s.pessoas)}).`);
  return out;
}
