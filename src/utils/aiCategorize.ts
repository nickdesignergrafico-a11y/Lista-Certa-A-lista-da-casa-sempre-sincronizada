import { classifyProductsLocally } from './localCategorize';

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

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return classifyProductsLocally(items);
  }

  const results: CategorizeProductResult[] = [];
  const CHUNK_SIZE = 100;

  for (let offset = 0; offset < items.length; offset += CHUNK_SIZE) {
    const chunk = items.slice(offset, offset + CHUNK_SIZE);

    try {
      const response = await fetch('/api/categorize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ items: chunk }),
      });

      const contentType = response.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');

      const data = isJson
        ? ((await response.json().catch(() => null)) as
            | {
                results?: Array<{ index: number; category: string; unitType?: string }>;
                error?: string;
              }
            | null)
        : null;

      if (!response.ok || !isJson || !Array.isArray(data?.results)) {
        const localFallback = classifyProductsLocally(chunk);
        for (const entry of localFallback) {
          results.push({
            index: offset + entry.index,
            category: entry.category,
            unitType: entry.unitType,
          });
        }
        continue;
      }

      for (const entry of data.results) {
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
    } catch {
      const localFallback = classifyProductsLocally(chunk);
      for (const entry of localFallback) {
        results.push({
          index: offset + entry.index,
          category: entry.category,
          unitType: entry.unitType,
        });
      }
    }
  }

  return results;
}
