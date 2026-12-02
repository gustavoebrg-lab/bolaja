// "O que este resultado muda?" — conclusões calculadas só com dados completos.
// Escopo: cada partida é analisada isoladamente sobre a tabela oficial atual
// (os demais jogos da rodada não entram na conta de cada cartão).
import { rank, applyScore, hasScore } from './table.js';

const inRange = (pos, r) => pos >= r.from && pos <= r.to;

// Da mais importante para a menos importante. Só a primeira que muda por time é usada.
const TRANSITIONS = [
  { key: 'titulo', gain: (n) => `${n} assume a liderança`, loss: (n) => `${n} perde a liderança` },
  {
    key: 'rebaixamento',
    gain: (n) => `${n} cai para a zona de rebaixamento`,
    loss: (n) => `${n} sai da zona de rebaixamento`,
  },
  {
    key: 'libertadores',
    gain: (n) => `${n} entra na zona de classificação para a Libertadores`,
    loss: (n) => `${n} sai da zona de classificação para a Libertadores`,
  },
  { key: 'g4', gain: (n) => `${n} entra no G4`, loss: (n) => `${n} sai do G4` },
  {
    key: 'sulamericana',
    gain: (n) => `${n} entra na zona da Sul-Americana`,
    loss: (n) => `${n} sai da zona da Sul-Americana`,
  },
];

export function impactsAvailable(standings, zones) {
  if (!Array.isArray(standings) || standings.length !== zones.totalTeams) {
    return { ok: false, reason: 'Classificação incompleta: cenários indisponíveis.' };
  }
  const bad = standings.some((r) => ![r.points, r.wins, r.gd, r.gf, r.played].every(Number.isFinite));
  return bad ? { ok: false, reason: 'Classificação com dados inválidos: cenários indisponíveis.' } : { ok: true };
}

function transitionsFor(before, after, teamId, zones, names) {
  const b = before.find((r) => r.teamId === teamId);
  const a = after.find((r) => r.teamId === teamId);
  if (!b || !a) return null;
  for (const t of TRANSITIONS) {
    const rule = zones.rules[t.key];
    const was = inRange(b.pos, rule);
    const is = inRange(a.pos, rule);
    if (was === is) continue;
    const name = names.get(teamId);
    const text = is ? t.gain(name) : t.loss(name);
    const uncertain = a.tie || b.tie;
    return { key: `${t.key}:${is ? 'in' : 'out'}`, text: `${text} (${b.pos}º → ${a.pos}º)`, uncertain };
  }
  return null;
}

function linesFor(base, match, h, a, zones, names) {
  const after = rank(applyScore(base, match.home.id, match.away.id, h, a));
  return [match.home.id, match.away.id]
    .map((id) => transitionsFor(base, after, id, zones, names))
    .filter(Boolean);
}

const NOTE = 'desempate por confronto direto não calculado';

const sentence = (parts, prefix) =>
  `${prefix}${parts.text}${parts.uncertain ? ` — ${NOTE}` : ''}.`;

// Retorna null quando o jogo não muda nenhuma zona (não é "decisivo").
export function impactForMatch(officialRanked, match, zones, { includeLive = true } = {}) {
  const names = new Map([
    [match.home.id, match.home.short],
    [match.away.id, match.away.short],
  ]);
  if (![match.home.id, match.away.id].every((id) => officialRanked.some((r) => r.teamId === id))) return null;

  if (match.status === 'live') {
    if (!includeLive || !hasScore(match)) return null;
    const lines = linesFor(officialRanked, match, match.score.home, match.score.away, zones, names);
    if (!lines.length) return null;
    return {
      kind: 'live',
      scope: 'single-match',
      lines: lines.map((l) => sentence(l, 'Com este resultado, ')),
    };
  }

  if (match.status !== 'scheduled') return null;

  const variants = [
    { id: 'home', label: `Se ${match.home.short} vencer`, scores: [[1, 0], [4, 0]] },
    { id: 'draw', label: 'Se empatarem', scores: [[0, 0], [3, 3]] },
    { id: 'away', label: `Se ${match.away.short} vencer`, scores: [[0, 1], [0, 4]] },
  ];
  const scenarios = [];
  for (const v of variants) {
    const runs = v.scores.map(([h, a]) => linesFor(officialRanked, match, h, a, zones, names));
    const [main] = runs;
    if (!main.length && runs.every((r) => !r.length)) continue;
    const sameKeys = (x, y) => x.map((l) => l.key).join('|') === y.map((l) => l.key).join('|');
    const goalsDependent = !runs.every((r) => sameKeys(r, main));
    // Se o resultado depende do saldo de gols, só exibimos o que vale nas duas variantes.
    const robust = goalsDependent
      ? main.filter((l) => runs.every((r) => r.some((x) => x.key === l.key)))
      : main;
    const lines = robust.map((l) => sentence(l, ''));
    if (goalsDependent) {
      const extra = main.length > robust.length || runs.some((r) => r.length > robust.length);
      if (extra) lines.push('Outras mudanças dependem do saldo de gols.');
    }
    if (lines.length) scenarios.push({ id: v.id, label: v.label, lines });
  }
  return scenarios.length ? { kind: 'scenarios', scope: 'single-match', scenarios } : null;
}
