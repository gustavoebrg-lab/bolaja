// Faixas da tabela do Brasileirão (20 clubes). Ajuste aqui se o regulamento mudar.
// Confira sempre o regulamento oficial da CBF da temporada.
export const ZONES = {
  totalTeams: 20,
  totalRounds: 38,
  // Faixas exibidas na tabela (não se sobrepõem).
  bands: [
    { id: 'titulo', label: 'Título', short: 'TIT', from: 1, to: 1 },
    { id: 'lib-grupos', label: 'Libertadores (fase de grupos)', short: 'LIB', from: 2, to: 4 },
    { id: 'lib-previa', label: 'Libertadores (fase prévia)', short: 'PRÉ', from: 5, to: 6 },
    { id: 'sula', label: 'Sul-Americana', short: 'SUL', from: 7, to: 12 },
    { id: 'rebaixamento', label: 'Rebaixamento', short: 'REB', from: 17, to: 20 },
  ],
  // Regras usadas para explicar o impacto de um resultado.
  rules: {
    titulo: { from: 1, to: 1 },
    g4: { from: 1, to: 4 },
    libertadores: { from: 1, to: 6 },
    sulamericana: { from: 7, to: 12 },
    rebaixamento: { from: 17, to: 20 },
  },
};

export function bandOf(pos, zones = ZONES) {
  return zones.bands.find((b) => pos >= b.from && pos <= b.to)?.id ?? null;
}
