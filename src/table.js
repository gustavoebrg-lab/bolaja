// Cálculo de classificação. Funções puras, sem dependências.
// Critérios aplicados: pontos, vitórias, saldo de gols, gols pró.
// Confronto direto, cartões e sorteio NÃO são calculados: empates nesses
// quatro critérios são sinalizados com `tie: true`.

export function cmp(a, b) {
  return b.points - a.points || b.wins - a.wins || b.gd - a.gd || b.gf - a.gf || 0;
}

export function rank(rows) {
  const sorted = [...rows].sort((a, b) => cmp(a, b) || a.name.localeCompare(b.name, 'pt-BR'));
  return sorted.map((r, i) => ({
    ...r,
    pos: i + 1,
    tie:
      (i > 0 && cmp(sorted[i - 1], r) === 0) ||
      (i < sorted.length - 1 && cmp(r, sorted[i + 1]) === 0),
  }));
}

function add(r, gf, ga) {
  const w = gf > ga;
  const d = gf === ga;
  return {
    ...r,
    played: r.played + 1,
    wins: r.wins + (w ? 1 : 0),
    draws: r.draws + (d ? 1 : 0),
    losses: r.losses + (!w && !d ? 1 : 0),
    gf: r.gf + gf,
    ga: r.ga + ga,
    gd: r.gd + gf - ga,
    points: r.points + (w ? 3 : d ? 1 : 0),
  };
}

export function applyScore(rows, homeId, awayId, h, a) {
  return rows.map((r) => (r.teamId === homeId ? add(r, h, a) : r.teamId === awayId ? add(r, a, h) : r));
}

const isNum = (n) => Number.isInteger(n) && n >= 0;
export const hasScore = (m) => m.score && isNum(m.score.home) && isNum(m.score.away);

// Aplica o placar atual de partidas ao vivo sobre a tabela oficial (provisória).
export function projectLive(rows, matches) {
  return matches
    .filter((m) => m.status === 'live' && hasScore(m))
    .reduce((acc, m) => applyScore(acc, m.home.id, m.away.id, m.score.home, m.score.away), rows);
}
