export const capCategories = [
  { key: 'large', label: 'Large', color: 'text-blue-400' },
  { key: 'mid', label: 'Mid', color: 'text-yellow-400' },
  { key: 'small', label: 'Small', color: 'text-green-400' },
  { key: 'micro', label: 'Micro', color: 'text-purple-400' },
  { key: 'nano', label: 'Nano', color: 'text-[#ff785b]' },
] as const;

export function getCapCategory(category?: string | null) {
  const key = category?.trim().toLowerCase().replace(/ cap$/, '');
  return capCategories.find(item => item.key === key);
}
