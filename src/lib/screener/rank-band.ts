export const WARNING_MAX_RANK = 65;

export function rankBand(rank: number) {
  if (rank <= 50) return 'hold';
  return rank <= WARNING_MAX_RANK ? 'warning' : 'exit';
}
