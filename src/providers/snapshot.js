// Retrato de DADOS REAIS conferidos manualmente em fontes públicas (data/real-snapshot.json).
// Não é ao vivo: não há placares nem atualização automática. Serve para publicar agenda e tabela reais.
import { readFileSync } from 'node:fs';

const raw = JSON.parse(readFileSync(new URL('../../data/real-snapshot.json', import.meta.url), 'utf8'));
const teams = new Map(raw.teams.map((t) => [t.id, t]));
const team = (id) => { const t = teams.get(id); return { id: t.id, name: t.name, short: t.short, tla: t.tla }; };

export function createSnapshotProvider() {
  return {
    id: 'snapshot',
    mode: 'snapshot',
    label: 'Retrato conferido manualmente em fontes públicas (sem placar ao vivo)',
    delayed: false,
    fixedData: true,
    capturedAt: raw.capturedAt,
    async fetchStandings() {
      const rows = raw.standings.map((r) => ({ ...r, name: teams.get(r.teamId).name, short: teams.get(r.teamId).short, tla: teams.get(r.teamId).tla }));
      return { rows, currentRound: raw.round, season: raw.season, fetchedAt: raw.capturedAt };
    },
    async fetchMatches(round) {
      const list = round === raw.round ? raw.matches : [];
      return { round, fetchedAt: raw.capturedAt, matches: list.map((m) => ({ id: m.id, round: m.round, kickoff: m.kickoff, status: m.status, minute: m.minute, home: team(m.homeId), away: team(m.awayId), score: m.score })) };
    },
  };
}
