// Textos prontos para o X. Funções puras (testáveis). Limite do X: 280; links contam 23.
export const X_LIMIT = 280;
const URL_WEIGHT = 23;
const TZ = 'America/Sao_Paulo';

export function weighted(text, hasUrl = false) {
  let n = 0;
  for (const ch of text) n += ch.codePointAt(0) > 0x2e7f ? 2 : 1;
  return n + (hasUrl ? URL_WEIGHT + 1 : 0);
}

const placar = (m) => `${m.home.short} ${m.score.home}–${m.score.away} ${m.away.short}`;
const hora = (iso) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const dia = (iso) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso)).replace(' de ', ' ');

function fit(lines, limit, hasUrl) {
  const out = [];
  for (const line of lines) {
    const next = [...out, line].join('\n');
    if (weighted(next, hasUrl) > limit) break;
    out.push(line);
  }
  return out.join('\n');
}

export function buildTexts(snap, url) {
  const demo = snap.source.mode === 'demo';
  const tag = demo ? '[DEMONSTRAÇÃO — dados fictícios]\n' : '';
  const rodada = snap.round.number;
  const jogos = snap.matches;
  const ao = jogos.filter((m) => m.status === 'live' && m.score);
  const enc = jogos.filter((m) => m.status === 'finished' && m.score);
  const min = (m) => (m.minute ? ` (${m.minute})` : '');
  const items = [];

  const resumo = [
    `${tag}Brasileirão · Rodada ${rodada}`,
    ...ao.slice(0, 4).map((m) => `🔴 ${placar(m)}${min(m)}`),
    ...enc.slice(0, 4).map((m) => `✅ ${placar(m)}`),
    snap.standings[0] ? `Líder: ${snap.standings[0].short} (${snap.standings[0].points} pts)` : '',
    '#Brasileirão',
  ].filter(Boolean);
  items.push({ id: 'resumo', titulo: 'Resumo da rodada', text: fit(resumo, X_LIMIT, true), url });

  const s = snap.standings;
  if (s.length >= 6) {
    const top = s.slice(0, 5).map((r) => `${r.pos}º ${r.short} ${r.points}`).join(' · ');
    const z4 = s.filter((r) => r.zone === 'rebaixamento').map((r) => r.short).join(', ');
    items.push({
      id: 'tabela', titulo: 'Classificação',
      text: fit([`${tag}Brasileirão · Rodada ${rodada}`, `Topo: ${top}`, z4 ? `Zona de rebaixamento: ${z4}` : '', '#Brasileirão'].filter(Boolean), X_LIMIT, true),
      url,
    });
  }

  for (const m of jogos) {
    if (!m.impact) continue;
    let lines;
    if (m.impact.kind === 'live') {
      lines = [`${tag}${placar(m)}${min(m)}`, ...m.impact.lines];
    } else {
      const c = m.impact.scenarios[0];
      lines = [`${tag}${m.home.short} x ${m.away.short} · ${dia(m.kickoff)}, ${hora(m.kickoff)}`, `${c.label}: ${c.lines[0]}`];
    }
    items.push({ id: `jogo-${m.id}`, titulo: `${m.home.short} x ${m.away.short} — o que muda`, text: fit([...lines, '#Brasileirão'], X_LIMIT, true), url });
  }
  return items.slice(0, 8);
}

export const intentUrl = (text, url) =>
  `https://x.com/intent/post?text=${encodeURIComponent(text)}${url ? `&url=${encodeURIComponent(url)}` : ''}`;
