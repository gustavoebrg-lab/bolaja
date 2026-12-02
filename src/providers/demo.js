// Provedor de DEMONSTRAÇÃO: dados estáticos e fictícios (data/demo-base.json).
// Nada aqui muda com o tempo: não existe simulação de "tempo real".
import { readFileSync } from 'node:fs';
import { applyScore } from '../table.js';

const raw = JSON.parse(readFileSync(new URL('../../data/demo-base.json', import.meta.url), 'utf8'));
const teams = new Map(raw.teams.map((t) => [t.id, t]));
const generatedAt = new Date().toISOString();

const team = (id) => {
  const t = teams.get(id);
  return { id: t.id, name: t.name, short: t.short, tla: t.tla };
};

export function createDemoProvider() {
  return {
    id: 'demo',
    mode: 'demo',
    label: 'Dados de demonstração (fictícios)',
    delayed: false,
    fixedData: true,
    async fetchStandings() {
      // A tabela oficial conta apenas jogos encerrados — como numa API real.
      let rows = raw.standings.map((r) => ({ ...r, name: teams.get(r.teamId).name, short: teams.get(r.teamId).short, tla: teams.get(r.teamId).tla }));
      for (const m of raw.matches.filter((x) => x.status === 'finished')) {
        rows = applyScore(rows, m.homeId, m.awayId, m.score.home, m.score.away);
      }
      return { rows, currentRound: raw.round, season: 'Demonstração', fetchedAt: generatedAt };
    },
    async fetchMatches(round) {
      const list = round === raw.round ? raw.matches : [];
      return {
        round,
        fetchedAt: generatedAt,
        matches: list.map((m) => ({
          id: m.id, round: m.round, kickoff: m.kickoff, status: m.status, minute: m.minute,
          home: team(m.homeId), away: team(m.awayId), score: m.score,
        })),
      };
    },
  };
}
