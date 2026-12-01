import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

export interface ShoppingItem {
  id: string;
  name: string;
  brand?: string;
  price: number;
  quantity: number;
  packageSize: number;
  unitType: 'unit' | 'kg';
  completed: boolean;
  category?: string;
  barcode?: string;
  createdAtMs?: number;
}

export interface ShoppingList {
  id: string;
  name: string;
  createdAt: string;
  items: ShoppingItem[];
  supermarketName?: string;
  budget?: number;
}

export interface ComparisonMarket {
  id: string;
  name: string;
  price: number;
}

export interface ComparisonItem {
  id: string;
  name: string;
  markets: ComparisonMarket[];
}

export interface CatalogEntry {
  name: string;
  brand?: string;
  category: string;
  lastPrice?: number;
  unitType?: 'unit' | 'kg';
  packageSize?: number;
  imageUrl?: string;
  updatedAt: string;
}

const VALID_CATEGORIES = new Set([
  'mercearia',
  'hortifruti',
  'limpeza',
  'higiene',
  'carnes',
  'bebidas',
  'outros',
]);

export function sanitizeId(raw: string, maxLength = 128): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, maxLength);
  return cleaned || crypto.randomUUID();
}

function clampString(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

function clampNumber(val: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function sanitizeCategory(cat?: string): string {
  return cat && VALID_CATEGORIES.has(cat) ? cat : 'mercearia';
}

function sanitizeUnitType(unit?: string): 'unit' | 'kg' {
  return unit === 'kg' ? 'kg' : 'unit';
}

function timestampToIso(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  if (typeof ts === 'string' && ts) return ts;
  return new Date().toISOString();
}

function timestampToMs(ts: unknown): number {
  if (ts instanceof Timestamp) {
    return ts.toMillis();
  }
  return Date.now();
}

export async function ensureUserProfile(user: User): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  const path = `users/${user.uid}`;
  const displayName = clampString(user.displayName || user.email?.split('@')[0] || 'Usuário', 100) || 'Usuário';

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.displayName !== displayName) {
      await updateDoc(userRef, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function migrateLocalDataIfCloudEmpty(
  uid: string,
  localLists: ShoppingList[],
  localComparisons: ComparisonItem[],
  localCatalog: Record<string, CatalogEntry>
): Promise<boolean> {
  const listsPath = `users/${uid}/lists`;
  try {
    const existingListsSnap = await getDocs(
      query(collection(db, 'users', uid, 'lists'), where('ownerId', '==', uid))
    );
    if (!existingListsSnap.empty) {
      return false;
    }

    const hasMeaningfulLocalData =
      localLists.some((l) => l.items.length > 0 || l.name !== 'Minha Lista' || Boolean(l.budget) || Boolean(l.supermarketName)) ||
      localComparisons.length > 0 ||
      Object.keys(localCatalog).length > 0;

    if (!hasMeaningfulLocalData) {
      return false;
    }

    const operations: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    for (const list of localLists) {
      const listId = sanitizeId(list.id || crypto.randomUUID());
      const listRef = doc(db, 'users', uid, 'lists', listId);
      const listPayload: Record<string, unknown> = {
        id: listId,
        ownerId: uid,
        name: clampString(list.name, 100) || 'Minha Lista',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const market = clampString(list.supermarketName, 100);
      if (market) listPayload.supermarketName = market;
      if (typeof list.budget === 'number' && Number.isFinite(list.budget) && list.budget > 0) {
        listPayload.budget = clampNumber(list.budget, 0, 10000000, 0);
      }
      operations.push((b) => b.set(listRef, listPayload));

      for (const item of list.items) {
        const itemId = sanitizeId(item.id || crypto.randomUUID());
        const itemRef = doc(db, 'users', uid, 'lists', listId, 'items', itemId);
        const unitType = sanitizeUnitType(item.unitType);
        const itemPayload: Record<string, unknown> = {
          id: itemId,
          listId,
          ownerId: uid,
          name: clampString(item.name, 160) || 'Produto',
          price: clampNumber(item.price, 0, 1000000, 0),
          quantity: clampNumber(item.quantity, 0, 100000, unitType === 'kg' ? 0 : 1),
          packageSize: unitType === 'kg' ? 1 : Math.round(clampNumber(item.packageSize, 1, 10000, 1)),
          unitType,
          completed: Boolean(item.completed),
          category: sanitizeCategory(item.category),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const brand = clampString(item.brand, 80);
        if (brand) itemPayload.brand = brand;
        const barcode = clampString(item.barcode, 40);
        if (barcode) itemPayload.barcode = barcode;
        operations.push((b) => b.set(itemRef, itemPayload));
      }
    }

    for (const comp of localComparisons) {
      const compId = sanitizeId(comp.id || crypto.randomUUID());
      const compRef = doc(db, 'users', uid, 'comparisons', compId);
      operations.push((b) =>
        b.set(compRef, {
          id: compId,
          ownerId: uid,
          name: clampString(comp.name, 160) || 'Produto',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      for (const market of comp.markets) {
        const marketId = sanitizeId(market.id || crypto.randomUUID());
        const marketRef = doc(db, 'users', uid, 'comparisons', compId, 'markets', marketId);
        operations.push((b) =>
          b.set(marketRef, {
            id: marketId,
            comparisonId: compId,
            ownerId: uid,
            name: clampString(market.name, 100) || 'Mercado',
            price: clampNumber(market.price, 0, 1000000, 0),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    for (const [rawCode, entry] of Object.entries(localCatalog)) {
      if (!entry || !entry.name) continue;
      const barcode = sanitizeId(rawCode, 40);
      const catRef = doc(db, 'users', uid, 'barcodeCatalog', barcode);
      const unitType = sanitizeUnitType(entry.unitType);
      const payload: Record<string, unknown> = {
        barcode,
        ownerId: uid,
        name: clampString(entry.name, 160),
        category: sanitizeCategory(entry.category),
        unitType,
        packageSize: unitType === 'kg' ? 1 : Math.round(clampNumber(entry.packageSize, 1, 10000, 1)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const brand = clampString(entry.brand, 80);
      if (brand) payload.brand = brand;
      if (typeof entry.lastPrice === 'number' && entry.lastPrice >= 0) {
        payload.lastPrice = clampNumber(entry.lastPrice, 0, 1000000, 0);
      }
      const imageUrl = clampString(entry.imageUrl, 500);
      if (imageUrl) payload.imageUrl = imageUrl;
      operations.push((b) => b.set(catRef, payload));
    }

    for (let i = 0; i < operations.length; i += 400) {
      const batch = writeBatch(db);
      const chunk = operations.slice(i, i + 400);
      chunk.forEach((applyOp) => applyOp(batch));
      await batch.commit();
    }

    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, listsPath);
  }
}

export function subscribeShoppingLists(
  uid: string,
  onListsUpdate: (lists: Omit<ShoppingList, 'items'>[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/lists`;
  const q = query(collection(db, 'users', uid, 'lists'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const lists = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: typeof d.name === 'string' ? d.name : 'Minha Lista',
          supermarketName: typeof d.supermarketName === 'string' ? d.supermarketName : undefined,
          budget: typeof d.budget === 'number' ? d.budget : undefined,
          createdAt: timestampToIso(d.createdAt),
        };
      });
      lists.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onListsUpdate(lists);
    },
    (error) => {
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeListItems(
  uid: string,
  listId: string,
  onItemsUpdate: (items: ShoppingItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeListId = sanitizeId(listId);
  const path = `users/${uid}/lists/${safeListId}/items`;
  const q = query(
    collection(db, 'users', uid, 'lists', safeListId, 'items'),
    where('ownerId', '==', uid)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ShoppingItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: typeof d.name === 'string' ? d.name : '',
          brand: typeof d.brand === 'string' ? d.brand : undefined,
          price: typeof d.price === 'number' ? d.price : 0,
          quantity: typeof d.quantity === 'number' ? d.quantity : 0,
          packageSize: typeof d.packageSize === 'number' ? d.packageSize : 1,
          unitType: d.unitType === 'kg' ? 'kg' : 'unit',
          completed: Boolean(d.completed),
          category: typeof d.category === 'string' ? d.category : 'mercearia',
          barcode: typeof d.barcode === 'string' ? d.barcode : undefined,
          createdAtMs: timestampToMs(d.createdAt),
        };
      });
      items.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onItemsUpdate(items);
    },
    (error) => {
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeComparisons(
  uid: string,
  onUpdate: (comparisons: Array<{ id: string; name: string; createdAtMs: number }>) => void
): Unsubscribe {
  const path = `users/${uid}/comparisons`;
  const q = query(collection(db, 'users', uid, 'comparisons'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: typeof d.name === 'string' ? d.name : '',
          createdAtMs: timestampToMs(d.createdAt),
        };
      });
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeComparisonMarkets(
  uid: string,
  comparisonId: string,
  onUpdate: (markets: ComparisonMarket[]) => void
): Unsubscribe {
  const safeId = sanitizeId(comparisonId);
  const path = `users/${uid}/comparisons/${safeId}/markets`;
  const q = query(
    collection(db, 'users', uid, 'comparisons', safeId, 'markets'),
    where('ownerId', '==', uid)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const markets = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: typeof d.name === 'string' ? d.name : '',
          price: typeof d.price === 'number' ? d.price : 0,
          createdAtMs: timestampToMs(d.createdAt),
        };
      });
      markets.sort((a, b) => a.createdAtMs - b.createdAtMs);
      onUpdate(markets.map(({ id, name, price }) => ({ id, name, price })));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeBarcodeCatalog(
  uid: string,
  onUpdate: (catalog: Record<string, CatalogEntry>) => void
): Unsubscribe {
  const path = `users/${uid}/barcodeCatalog`;
  const q = query(collection(db, 'users', uid, 'barcodeCatalog'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const catalog: Record<string, CatalogEntry> = {};
      snapshot.docs.forEach((docSnap) => {
        const d = docSnap.data();
        catalog[docSnap.id] = {
          name: typeof d.name === 'string' ? d.name : '',
          brand: typeof d.brand === 'string' ? d.brand : undefined,
          category: typeof d.category === 'string' ? d.category : 'mercearia',
          lastPrice: typeof d.lastPrice === 'number' ? d.lastPrice : undefined,
          unitType: d.unitType === 'kg' ? 'kg' : 'unit',
          packageSize: typeof d.packageSize === 'number' ? d.packageSize : 1,
          imageUrl: typeof d.imageUrl === 'string' ? d.imageUrl : undefined,
          updatedAt: timestampToIso(d.updatedAt),
        };
      });
      onUpdate(catalog);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createShoppingListDoc(
  uid: string,
  listId: string,
  name: string,
  budget?: number
): Promise<void> {
  const safeListId = sanitizeId(listId);
  const path = `users/${uid}/lists/${safeListId}`;
  const payload: Record<string, unknown> = {
    id: safeListId,
    ownerId: uid,
    name: clampString(name, 100) || 'Minha Lista',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof budget === 'number' && Number.isFinite(budget) && budget > 0) {
    payload.budget = clampNumber(budget, 0, 10000000, 0);
  }
  try {
    await setDoc(doc(db, 'users', uid, 'lists', safeListId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameShoppingListDoc(
  uid: string,
  listId: string,
  name: string
): Promise<void> {
  const safeListId = sanitizeId(listId);
  const path = `users/${uid}/lists/${safeListId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'lists', safeListId), {
      name: clampString(name, 100) || 'Minha Lista',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateListSupermarketDoc(
  uid: string,
  listId: string,
  supermarketName: string
): Promise<void> {
  const safeListId = sanitizeId(listId);
  const path = `users/${uid}/lists/${safeListId}`;
  const cleaned = clampString(supermarketName, 100);
  try {
    await updateDoc(doc(db, 'users', uid, 'lists', safeListId), {
      supermarketName: cleaned ? cleaned : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateListBudgetDoc(
  uid: string,
  listId: string,
  budget?: number
): Promise<void> {
  const safeListId = sanitizeId(listId);
  const path = `users/${uid}/lists/${safeListId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'lists', safeListId), {
      budget:
        typeof budget === 'number' && Number.isFinite(budget) && budget > 0
          ? clampNumber(budget, 0, 10000000, 0)
          : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteShoppingListDoc(
  uid: string,
  listId: string
): Promise<void> {
  const safeListId = sanitizeId(listId);
  const path = `users/${uid}/lists/${safeListId}`;
  try {
    const itemsSnap = await getDocs(
      query(collection(db, 'users', uid, 'lists', safeListId, 'items'), where('ownerId', '==', uid))
    );
    const docsToDelete = itemsSnap.docs.map((d) => d.ref);
    for (let i = 0; i < docsToDelete.length; i += 400) {
      const batch = writeBatch(db);
      docsToDelete.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', uid, 'lists', safeListId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addShoppingItemsDocs(
  uid: string,
  listId: string,
  items: ShoppingItem[]
): Promise<void> {
  if (!items.length) return;
  const safeListId = sanitizeId(listId);
  const path = `users/${uid}/lists/${safeListId}/items`;
  try {
    for (let i = 0; i < items.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of items.slice(i, i + 400)) {
        const itemId = sanitizeId(item.id);
        const unitType = sanitizeUnitType(item.unitType);
        const payload: Record<string, unknown> = {
          id: itemId,
          listId: safeListId,
          ownerId: uid,
          name: clampString(item.name, 160) || 'Produto',
          price: clampNumber(item.price, 0, 1000000, 0),
          quantity: clampNumber(item.quantity, 0, 100000, unitType === 'kg' ? 0 : 1),
          packageSize: unitType === 'kg' ? 1 : Math.round(clampNumber(item.packageSize, 1, 10000, 1)),
          unitType,
          completed: Boolean(item.completed),
          category: sanitizeCategory(item.category),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const brand = clampString(item.brand, 80);
        if (brand) payload.brand = brand;
        const barcode = clampString(item.barcode, 40);
        if (barcode) payload.barcode = barcode;
        batch.set(doc(db, 'users', uid, 'lists', safeListId, 'items', itemId), payload);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateShoppingItemFields(
  uid: string,
  listId: string,
  itemId: string,
  fields: Record<string, unknown>
): Promise<void> {
  const safeListId = sanitizeId(listId);
  const safeItemId = sanitizeId(itemId);
  const path = `users/${uid}/lists/${safeListId}/items/${safeItemId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'lists', safeListId, 'items', safeItemId), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchUpdateItemsCategorization(
  uid: string,
  listId: string,
  updates: Array<{
    itemId: string;
    category: string;
    unitType: 'unit' | 'kg';
    quantity: number;
    packageSize: number;
  }>
): Promise<void> {
  if (!updates.length) return;
  const safeListId = sanitizeId(listId);
  const path = `users/${uid}/lists/${safeListId}/items`;
  try {
    for (let i = 0; i < updates.length; i += 400) {
      const batch = writeBatch(db);
      for (const u of updates.slice(i, i + 400)) {
        const safeItemId = sanitizeId(u.itemId);
        const unitType = sanitizeUnitType(u.unitType);
        batch.update(doc(db, 'users', uid, 'lists', safeListId, 'items', safeItemId), {
          category: sanitizeCategory(u.category),
          unitType,
          quantity: clampNumber(u.quantity, 0, 100000, unitType === 'kg' ? 0 : 1),
          packageSize: unitType === 'kg' ? 1 : Math.round(clampNumber(u.packageSize, 1, 10000, 1)),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteShoppingItemDoc(
  uid: string,
  listId: string,
  itemId: string
): Promise<void> {
  const safeListId = sanitizeId(listId);
  const safeItemId = sanitizeId(itemId);
  const path = `users/${uid}/lists/${safeListId}/items/${safeItemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'lists', safeListId, 'items', safeItemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearShoppingListItemsDocs(
  uid: string,
  listId: string,
  itemIds: string[]
): Promise<void> {
  if (!itemIds.length) return;
  const safeListId = sanitizeId(listId);
  const path = `users/${uid}/lists/${safeListId}/items`;
  try {
    for (let i = 0; i < itemIds.length; i += 400) {
      const batch = writeBatch(db);
      for (const id of itemIds.slice(i, i + 400)) {
        batch.delete(doc(db, 'users', uid, 'lists', safeListId, 'items', sanitizeId(id)));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createComparisonDoc(
  uid: string,
  compId: string,
  name: string
): Promise<void> {
  const safeId = sanitizeId(compId);
  const path = `users/${uid}/comparisons/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'comparisons', safeId), {
      id: safeId,
      ownerId: uid,
      name: clampString(name, 160) || 'Produto',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteComparisonDoc(uid: string, compId: string): Promise<void> {
  const safeId = sanitizeId(compId);
  const path = `users/${uid}/comparisons/${safeId}`;
  try {
    const marketsSnap = await getDocs(
      query(collection(db, 'users', uid, 'comparisons', safeId, 'markets'), where('ownerId', '==', uid))
    );
    if (!marketsSnap.empty) {
      const batch = writeBatch(db);
      marketsSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', uid, 'comparisons', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addComparisonMarketDoc(
  uid: string,
  compId: string,
  marketId: string,
  name: string,
  price: number
): Promise<void> {
  const safeCompId = sanitizeId(compId);
  const safeMarketId = sanitizeId(marketId);
  const path = `users/${uid}/comparisons/${safeCompId}/markets/${safeMarketId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'comparisons', safeCompId, 'markets', safeMarketId), {
      id: safeMarketId,
      comparisonId: safeCompId,
      ownerId: uid,
      name: clampString(name, 100) || 'Mercado',
      price: clampNumber(price, 0, 1000000, 0),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteComparisonMarketDoc(
  uid: string,
  compId: string,
  marketId: string
): Promise<void> {
  const safeCompId = sanitizeId(compId);
  const safeMarketId = sanitizeId(marketId);
  const path = `users/${uid}/comparisons/${safeCompId}/markets/${safeMarketId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'comparisons', safeCompId, 'markets', safeMarketId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertBarcodeCatalogDoc(
  uid: string,
  rawBarcode: string,
  entry: Omit<CatalogEntry, 'updatedAt'>
): Promise<void> {
  const barcode = sanitizeId(rawBarcode, 40);
  const path = `users/${uid}/barcodeCatalog/${barcode}`;
  const ref = doc(db, 'users', uid, 'barcodeCatalog', barcode);
  const unitType = sanitizeUnitType(entry.unitType);
  const brand = clampString(entry.brand, 80);
  const imageUrl = clampString(entry.imageUrl, 500);
  const hasLastPrice = typeof entry.lastPrice === 'number' && Number.isFinite(entry.lastPrice) && entry.lastPrice >= 0;

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      const payload: Record<string, unknown> = {
        barcode,
        ownerId: uid,
        name: clampString(entry.name, 160) || 'Produto',
        category: sanitizeCategory(entry.category),
        unitType,
        packageSize: unitType === 'kg' ? 1 : Math.round(clampNumber(entry.packageSize, 1, 10000, 1)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (brand) payload.brand = brand;
      if (hasLastPrice) payload.lastPrice = clampNumber(entry.lastPrice, 0, 1000000, 0);
      if (imageUrl) payload.imageUrl = imageUrl;
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        name: clampString(entry.name, 160) || 'Produto',
        brand: brand ? brand : deleteField(),
        category: sanitizeCategory(entry.category),
        lastPrice: hasLastPrice ? clampNumber(entry.lastPrice, 0, 1000000, 0) : deleteField(),
        unitType,
        packageSize: unitType === 'kg' ? 1 : Math.round(clampNumber(entry.packageSize, 1, 10000, 1)),
        imageUrl: imageUrl ? imageUrl : deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateBarcodeCatalogPriceDoc(
  uid: string,
  rawBarcode: string,
  lastPrice: number
): Promise<void> {
  const barcode = sanitizeId(rawBarcode, 40);
  const path = `users/${uid}/barcodeCatalog/${barcode}`;
  const ref = doc(db, 'users', uid, 'barcodeCatalog', barcode);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        lastPrice: clampNumber(lastPrice, 0, 1000000, 0),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
