const numberFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const countFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

export function formatNumber(value) {
  const number = Number(value);
  return numberFormatter.format(Number.isFinite(number) ? number : 0);
}

export function formatCount(value) {
  const number = Number(value);
  return countFormatter.format(Number.isFinite(number) ? number : 0);
}
