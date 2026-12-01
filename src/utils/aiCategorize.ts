export type CategoryId =
  | 'mercearia'
  | 'hortifruti'
  | 'limpeza'
  | 'higiene'
  | 'carnes'
  | 'bebidas'
  | 'outros';

export type UnitType = 'unit' | 'kg';

export const VALID_CATEGORY_IDS: readonly CategoryId[] = [
  'mercearia',
  'hortifruti',
  'limpeza',
  'higiene',
  'carnes',
  'bebidas',
  'outros',
];

const VALID_CATEGORY_SET = new Set<string>(VALID_CATEGORY_IDS);

export interface CategorizeProductRequest {
  name: string;
  brand?: string;
  barcode?: string;
  rawCategory?: string;
}

export interface CategorizeProductResult {
  index: number;
  category: CategoryId;
  unitType: UnitType;
}

export async function categorizeProductsWithAI(
  items: CategorizeProductRequest[]
): Promise<CategorizeProductResult[]> {
  if (!items.length) return [];

  const results: CategorizeProductResult[] = [];
  const CHUNK_SIZE = 100;

  for (let offset = 0; offset < items.length; offset += CHUNK_SIZE) {
    const chunk = items.slice(offset, offset + CHUNK_SIZE);
    const response = await fetch('/api/categorize', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ items: chunk }),
    });

    const data = (await response.json().catch(() => null)) as
      | {
          results?: Array<{ index: number; category: string; unitType?: string }>;
          error?: string;
        }
      | null;

    if (!response.ok) {
      throw new Error(
        data?.error || 'Não foi possível classificar os produtos com a IA.'
      );
    }

    const chunkResults = Array.isArray(data?.results) ? data.results : [];
    for (const entry of chunkResults) {
      const cat =
        typeof entry?.category === 'string' && VALID_CATEGORY_SET.has(entry.category)
          ? (entry.category as CategoryId)
          : 'outros';
      const unitType: UnitType =
        typeof entry?.unitType === 'string' && entry.unitType.trim().toLowerCase() === 'kg'
          ? 'kg'
          : 'unit';
      results.push({
        index: offset + entry.index,
        category: cat,
        unitType,
      });
    }
  }

  return results;
}
