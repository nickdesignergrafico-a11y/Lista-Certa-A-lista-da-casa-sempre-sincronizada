/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, FormEvent, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { deleteField } from 'firebase/firestore';
import { ListsDashboard } from './components/ListsDashboard';
import { BarcodeScannerModal, ScannedProductInput } from './components/BarcodeScannerModal';
import { SplashScreen } from './components/SplashScreen';
import { AuthScreen } from './components/AuthScreen';
import { 
  Plus, 
  Trash2, 
  ShoppingCart, 
  RotateCcw, 
  Package, 
  DollarSign, 
  Hash,
  CheckCircle2,
  X,
  Store,
  ArrowLeftRight,
  TrendingDown,
  Award,
  ListChecks,
  Share2,
  Copy,
  Check,
  WifiOff,
  Tag,
  Pencil,
  ArrowLeft,
  ScanBarcode,
  Wallet,
  AlertTriangle,
  Sparkles,
  Loader2,
  Cloud,
  LogOut,
  ShieldCheck
} from 'lucide-react';
import { categorizeProductsWithAI } from './utils/aiCategorize';
import { auth, signOutUser } from './firebase';
import {
  type CatalogEntry,
  ensureUserProfile,
  migrateLocalDataIfCloudEmpty,
  subscribeShoppingLists,
  subscribeListItems,
  subscribeComparisons,
  subscribeComparisonMarkets,
  subscribeBarcodeCatalog,
  createShoppingListDoc,
  renameShoppingListDoc,
  updateListSupermarketDoc,
  updateListBudgetDoc,
  deleteShoppingListDoc,
  addShoppingItemsDocs,
  updateShoppingItemFields,
  batchUpdateItemsCategorization,
  deleteShoppingItemDoc,
  clearShoppingListItemsDocs,
  createComparisonDoc,
  deleteComparisonDoc,
  addComparisonMarketDoc,
  deleteComparisonMarketDoc,
  upsertBarcodeCatalogDoc,
  updateBarcodeCatalogPriceDoc,
} from './services/firestoreSync';

interface ShoppingItem {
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
}

interface ShoppingList {
  id: string;
  name: string;
  createdAt: string;
  items: ShoppingItem[];
  supermarketName?: string;
  budget?: number;
}

interface ComparisonMarket {
  id: string;
  name: string;
  price: number;
}

interface ComparisonItem {
  id: string;
  name: string;
  markets: ComparisonMarket[];
}

const CATEGORIES = [
  { id: 'mercearia', name: 'Mercearia', dotColor: 'bg-blue-500' },
  { id: 'hortifruti', name: 'Hortifruti', dotColor: 'bg-green-500' },
  { id: 'limpeza', name: 'Limpeza', dotColor: 'bg-purple-500' },
  { id: 'higiene', name: 'Higiene Pessoal', dotColor: 'bg-pink-500' },
  { id: 'carnes', name: 'Carnes e Frios', dotColor: 'bg-red-500' },
  { id: 'bebidas', name: 'Bebidas', dotColor: 'bg-amber-500' },
  { id: 'outros', name: 'Outros', dotColor: 'bg-neutral-500' },
];

function QuickPriceInput({
  price,
  itemName,
  id,
  onChangePrice,
}: {
  price: number;
  itemName: string;
  id: string;
  onChangePrice: (raw: string) => void;
}) {
  const [text, setText] = useState(price > 0 ? price.toFixed(2).replace('.', ',') : '');
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(price > 0 ? price.toFixed(2).replace('.', ',') : '');
    }
  }, [price, focused]);

  return (
    <div className="flex items-center gap-1 bg-neutral-50 border border-neutral-200 rounded-xl px-2.5 py-1.5 focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/20">
      <span className="text-xs font-bold text-neutral-400">R$</span>
      <input
        type="text"
        inputMode="decimal"
        placeholder="0,00"
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onChangePrice(text);
        }}
        onChange={(e) => {
          const val = e.target.value;
          setText(val);
          onChangePrice(val);
        }}
        className="w-20 bg-transparent text-right text-sm font-bold text-neutral-900 focus:outline-none"
        aria-label={`Preço de ${itemName}`}
        id={id}
      />
    </div>
  );
}

function QuickWeightInput({
  quantity,
  itemName,
  id,
  onChangeWeight,
}: {
  quantity: number;
  itemName: string;
  id: string;
  onChangeWeight: (raw: string) => void;
}) {
  const formatWeightText = (val: number) =>
    val > 0 ? val.toString().replace('.', ',') : '';
  const [text, setText] = useState(formatWeightText(quantity));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(formatWeightText(quantity));
    }
  }, [quantity, focused]);

  return (
    <div className="flex items-center gap-1 bg-emerald-50/70 border border-emerald-200 rounded-xl px-2 py-1.5 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20">
      <input
        type="text"
        inputMode="decimal"
        placeholder="0,000"
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onChangeWeight(text);
        }}
        onChange={(e) => {
          const val = e.target.value;
          setText(val);
          onChangeWeight(val);
        }}
        className="w-14 bg-transparent text-right text-sm font-bold text-emerald-900 focus:outline-none"
        aria-label={`Peso em kg de ${itemName}`}
        id={id}
      />
      <span className="text-[11px] font-bold text-emerald-600">kg</span>
    </div>
  );
}

interface LegacyBrowserBackup {
  lists: ShoppingList[];
  comparisons: ComparisonItem[];
  catalog: Record<string, CatalogEntry>;
  itemCount: number;
}

function readLegacyBrowserBackup(): LegacyBrowserBackup | null {
  try {
    let lists: ShoppingList[] = [];
    const saved = localStorage.getItem('shopping-lists-data');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) lists = parsed;
    } else {
      const savedItems = localStorage.getItem('shopping-list-items');
      const oldSupermarket = localStorage.getItem('shopping-list-supermarket') || '';
      if (savedItems) {
        const legacyItems = JSON.parse(savedItems);
        if (Array.isArray(legacyItems) && legacyItems.length > 0) {
          lists = [{
            id: 'default',
            name: 'Minha Lista',
            items: legacyItems,
            supermarketName: oldSupermarket,
            createdAt: new Date().toISOString(),
          }];
        }
      }
    }

    let comparisons: ComparisonItem[] = [];
    const savedComps = localStorage.getItem('shopping-list-comparisons');
    if (savedComps) {
      const parsed = JSON.parse(savedComps);
      if (Array.isArray(parsed)) comparisons = parsed;
    }

    let catalog: Record<string, CatalogEntry> = {};
    const savedCatalog = localStorage.getItem('shopping-barcode-catalog');
    if (savedCatalog) {
      const parsed = JSON.parse(savedCatalog);
      if (parsed && typeof parsed === 'object') catalog = parsed;
    }

    const itemCount = lists.reduce((sum, l) => sum + (Array.isArray(l.items) ? l.items.length : 0), 0);
    const hasMeaningfulData =
      lists.some(
        (l) =>
          (Array.isArray(l.items) && l.items.length > 0) ||
          (l.name && l.name !== 'Minha Lista') ||
          Boolean(l.budget) ||
          Boolean(l.supermarketName)
      ) ||
      comparisons.length > 0 ||
      Object.keys(catalog).length > 0;

    if (!hasMeaningfulData) return null;
    return { lists, comparisons, catalog, itemCount };
  } catch {
    return null;
  }
}

function clearLegacyBrowserBackup() {
  try {
    localStorage.removeItem('shopping-lists-data');
    localStorage.removeItem('shopping-list-items');
    localStorage.removeItem('shopping-list-supermarket');
    localStorage.removeItem('shopping-list-comparisons');
    localStorage.removeItem('shopping-barcode-catalog');
    localStorage.removeItem('shopping-active-list-id');
    localStorage.removeItem('shopping-view-state');
  } catch {
    // ignore storage errors
  }
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const handleSplashFinish = useCallback(() => setShowSplash(false), []);
  const [activeTab, setActiveTab] = useState<'list' | 'compare'>('list');

  // Firebase Auth & Cloud Firestore states
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authVerified, setAuthVerified] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authVerifyBump, setAuthVerifyBump] = useState(0);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced'>('idle');
  const [legacyBackup, setLegacyBackup] = useState<LegacyBrowserBackup | null>(null);
  const [isImportingLegacy, setIsImportingLegacy] = useState(false);

  const [cloudListsMeta, setCloudListsMeta] = useState<Omit<ShoppingList, 'items'>[]>([]);
  const [cloudItemsByList, setCloudItemsByList] = useState<Record<string, ShoppingItem[]>>({});
  const [cloudCompMeta, setCloudCompMeta] = useState<Array<{ id: string; name: string; createdAtMs: number }>>([]);
  const [cloudCompMarkets, setCloudCompMarkets] = useState<Record<string, ComparisonMarket[]>>({});
  const [cloudCatalog, setCloudCatalog] = useState<Record<string, CatalogEntry>>({});

  const lists = useMemo<ShoppingList[]>(() => {
    return cloudListsMeta.map((meta) => ({
      ...meta,
      items: cloudItemsByList[meta.id] || [],
    }));
  }, [cloudListsMeta, cloudItemsByList]);

  const comparisonItems = useMemo<ComparisonItem[]>(() => {
    return cloudCompMeta.map((meta) => ({
      id: meta.id,
      name: meta.name,
      markets: cloudCompMarkets[meta.id] || [],
    }));
  }, [cloudCompMeta, cloudCompMarkets]);

  const authUserRef = useRef<User | null>(authUser);
  authUserRef.current = authUser;
  const priceDebounceRef = useRef<Record<string, number>>({});
  const weightDebounceRef = useRef<Record<string, number>>({});
  const marketDebounceRef = useRef<Record<string, number>>({});

  const [activeListId, setActiveListId] = useState<string>('');

  useEffect(() => {
    if (lists.length > 0 && !lists.some((l) => l.id === activeListId)) {
      setActiveListId(lists[0].id);
    }
  }, [lists, activeListId]);

  const activeList = useMemo(() => {
    const found = lists.find(l => l.id === activeListId);
    return found || lists[0] || { id: '', name: 'Minha Lista', items: [], supermarketName: '' };
  }, [lists, activeListId]);

  const items = activeList.items;

  const updateItemsForList = useCallback(
    (targetListId: string, newItemsOrFn: ShoppingItem[] | ((prev: ShoppingItem[]) => ShoppingItem[])) => {
      if (!targetListId) return;
      setCloudItemsByList((prevMap) => {
        const current = prevMap[targetListId] || [];
        const next = typeof newItemsOrFn === 'function' ? newItemsOrFn(current) : newItemsOrFn;
        return { ...prevMap, [targetListId]: next };
      });
    },
    []
  );

  const setItems = (newItemsOrFn: ShoppingItem[] | ((prev: ShoppingItem[]) => ShoppingItem[])) => {
    updateItemsForList(activeList.id, newItemsOrFn);
  };

  const supermarketName = activeList.supermarketName || '';
  const setSupermarketName = (name: string) => {
    const targetListId = activeList.id;
    if (!authUser || !targetListId) return;
    setCloudListsMeta((prev) =>
      prev.map((list) => (list.id === targetListId ? { ...list, supermarketName: name } : list))
    );
    if (marketDebounceRef.current[targetListId]) {
      window.clearTimeout(marketDebounceRef.current[targetListId]);
    }
    const uid = authUser.uid;
    marketDebounceRef.current[targetListId] = window.setTimeout(() => {
      delete marketDebounceRef.current[targetListId];
      void updateListSupermarketDoc(uid, targetListId, name);
    }, 450);
  };

  // Modal and custom list states
  const [showNewListModal, setShowNewListModal] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListBudget, setNewListBudget] = useState('');
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [renameListName, setRenameListName] = useState('');
  const [renameListId, setRenameListId] = useState('');
  const [listToDelete, setListToDelete] = useState<ShoppingList | null>(null);
  const [showClearListModal, setShowClearListModal] = useState(false);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);

  // View state (Dashboard of lists vs Active items lists)
  const [viewState, setViewState] = useState<'dashboard' | 'items'>('dashboard');

  const [listSearchQuery, setListSearchQuery] = useState('');

  const dashboardStats = useMemo(() => {
    const totalLists = lists.length;
    let totalItems = 0;
    let completedItems = 0;
    let totalValue = 0;

    lists.forEach(list => {
      totalItems += list.items.length;
      completedItems += list.items.filter(i => i.completed).length;
      list.items.forEach(item => {
        const multiplier = item.unitType === 'kg' ? 1 : (item.packageSize || 1);
        const qty = Math.max(0, item.quantity || 0);
        totalValue += (item.price * qty * multiplier);
      });
    });

    return {
      totalLists,
      totalItems,
      completedItems,
      totalValue
    };
  }, [lists]);

  const filteredLists = useMemo(() => {
    if (!listSearchQuery.trim()) return lists;
    const query = listSearchQuery.toLowerCase();
    return lists.filter(list => 
      list.name.toLowerCase().includes(query) || 
      (list.supermarketName && list.supermarketName.toLowerCase().includes(query))
    );
  }, [lists, listSearchQuery]);

  // Item editing states
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemName, setEditItemName] = useState('');
  const [editItemBrand, setEditItemBrand] = useState('');
  const [editItemPrice, setEditItemPrice] = useState('');
  const [editItemQuantity, setEditItemQuantity] = useState('1');
  const [editItemPackageSize, setEditItemPackageSize] = useState('1');
  const [editItemUnitType, setEditItemUnitType] = useState<'unit' | 'kg'>('unit');
  const [editItemCategory, setEditItemCategory] = useState('mercearia');

  const [newItemName, setNewItemName] = useState('');
  const [newItemBrand, setNewItemBrand] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newItemQuantity, setNewItemQuantity] = useState('1');
  const [newItemPackageSize, setNewItemPackageSize] = useState('1');
  const [newItemUnitType, setNewItemUnitType] = useState<'unit' | 'kg'>('unit');
  const [newItemCategory, setNewItemCategory] = useState('mercearia');

  // Product-first & later pricing workflow states
  const [entryMode, setEntryMode] = useState<'quick' | 'batch' | 'detailed'>(() => {
    const saved = localStorage.getItem('shopping-entry-mode');
    return (saved === 'quick' || saved === 'batch' || saved === 'detailed') ? saved : 'quick';
  });
  const [batchItemsText, setBatchItemsText] = useState('');
  const [fillPricesMode, setFillPricesMode] = useState(false);
  const [inlinePriceEditId, setInlinePriceEditId] = useState<string | null>(null);
  const [inlinePriceValue, setInlinePriceValue] = useState('');
  const [inlineWeightEditId, setInlineWeightEditId] = useState<string | null>(null);
  const [inlineWeightValue, setInlineWeightValue] = useState('');
  const quickInputRef = useRef<HTMLInputElement | null>(null);

  // AI auto-categorization states
  const [autoCategorizeAI, setAutoCategorizeAI] = useState<boolean>(() => {
    const saved = localStorage.getItem('shopping-auto-categorize');
    return saved === null ? true : saved === 'true';
  });
  const [aiError, setAiError] = useState<string | null>(null);
  const [isOrganizingList, setIsOrganizingList] = useState(false);
  const [categorizingIds, setCategorizingIds] = useState<Record<string, boolean>>({});
  const [pendingAiIds, setPendingAiIds] = useState<Record<string, boolean>>({});
  const [userPickedUnitType, setUserPickedUnitType] = useState(false);
  const [userEditedQuantity, setUserEditedQuantity] = useState(false);
  const pendingAiQueueRef = useRef<
    Array<{ listId: string; item: ShoppingItem; manualUnitType?: boolean; manualQuantity?: boolean }>
  >([]);
  const pendingAiTimerRef = useRef<number | null>(null);

  // Comparison states
  const [newCompItemName, setNewCompItemName] = useState('');
  const [showShareModal, setShowShareModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  
  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let unsubLists: (() => void) | null = null;
    let unsubComps: (() => void) | null = null;
    let unsubCatalog: (() => void) | null = null;
    const itemUnsubs = new Map<string, () => void>();
    const marketUnsubs = new Map<string, () => void>();

    const cleanupSubscriptions = () => {
      if (unsubLists) { unsubLists(); unsubLists = null; }
      if (unsubComps) { unsubComps(); unsubComps = null; }
      if (unsubCatalog) { unsubCatalog(); unsubCatalog = null; }
      itemUnsubs.forEach((unsub) => unsub());
      itemUnsubs.clear();
      marketUnsubs.forEach((unsub) => unsub());
      marketUnsubs.clear();
    };

    const resetSessionState = () => {
      setCloudListsMeta([]);
      setCloudItemsByList({});
      setCloudCompMeta([]);
      setCloudCompMarkets({});
      setCloudCatalog({});
      setActiveListId('');
      setViewState('dashboard');
      setActiveTab('list');
      setEditingItemId(null);
      setListToDelete(null);
      setShowNewListModal(false);
      setShowRenameModal(false);
      setShowClearListModal(false);
      setShowBarcodeScanner(false);
      setLegacyBackup(null);
      pendingAiQueueRef.current = [];
      if (pendingAiTimerRef.current !== null) {
        window.clearTimeout(pendingAiTimerRef.current);
        pendingAiTimerRef.current = null;
      }
      Object.keys(priceDebounceRef.current).forEach((k) => window.clearTimeout(priceDebounceRef.current[k]));
      Object.keys(weightDebounceRef.current).forEach((k) => window.clearTimeout(weightDebounceRef.current[k]));
      Object.keys(marketDebounceRef.current).forEach((k) => window.clearTimeout(marketDebounceRef.current[k]));
      priceDebounceRef.current = {};
      weightDebounceRef.current = {};
      marketDebounceRef.current = {};
    };

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      cleanupSubscriptions();

      if (!active) return;

      if (!user) {
        setAuthUser(null);
        setAuthVerified(false);
        setAuthReady(true);
        setSyncStatus('idle');
        resetSessionState();
        return;
      }

      if (!user.emailVerified) {
        setAuthUser(user);
        setAuthVerified(false);
        setAuthReady(true);
        setSyncStatus('idle');
        resetSessionState();
        return;
      }

      setAuthUser(user);
      setAuthVerified(true);
      setAuthReady(true);
      setAuthError(null);
      setSyncStatus('syncing');

      // Restore UI state scoped exclusively to this authenticated user
      const savedActive = localStorage.getItem(`shopping-active-list-id:${user.uid}`);
      const savedView = localStorage.getItem(`shopping-view-state:${user.uid}`);
      setActiveListId(savedActive || '');
      setViewState(savedView === 'items' && savedActive ? 'items' : 'dashboard');
      setLegacyBackup(readLegacyBrowserBackup());

      try {
        await ensureUserProfile(user);
      } catch (err) {
        if (active) {
          console.error('Auth profile setup error:', err);
          setAuthError('Não foi possível sincronizar sua conta com a nuvem. Verifique sua conexão e tente novamente.');
          setSyncStatus('idle');
        }
        return;
      }

      if (!active) return;

      unsubLists = subscribeShoppingLists(user.uid, (metas) => {
        setCloudListsMeta(metas);
        setSyncStatus('synced');

        const nextIds = new Set(metas.map((m) => m.id));
        for (const [lid, unsub] of itemUnsubs.entries()) {
          if (!nextIds.has(lid)) {
            unsub();
            itemUnsubs.delete(lid);
            setCloudItemsByList((prev) => {
              const copy = { ...prev };
              delete copy[lid];
              return copy;
            });
          }
        }
        for (const meta of metas) {
          if (!itemUnsubs.has(meta.id)) {
            const unsub = subscribeListItems(user.uid, meta.id, (listItems) => {
              setCloudItemsByList((prev) => ({ ...prev, [meta.id]: listItems }));
            });
            itemUnsubs.set(meta.id, unsub);
          }
        }
      });

      unsubComps = subscribeComparisons(user.uid, (comps) => {
        setCloudCompMeta(comps);
        const nextIds = new Set(comps.map((c) => c.id));
        for (const [cid, unsub] of marketUnsubs.entries()) {
          if (!nextIds.has(cid)) {
            unsub();
            marketUnsubs.delete(cid);
            setCloudCompMarkets((prev) => {
              const copy = { ...prev };
              delete copy[cid];
              return copy;
            });
          }
        }
        for (const comp of comps) {
          if (!marketUnsubs.has(comp.id)) {
            const unsub = subscribeComparisonMarkets(user.uid, comp.id, (markets) => {
              setCloudCompMarkets((prev) => ({ ...prev, [comp.id]: markets }));
            });
            marketUnsubs.set(comp.id, unsub);
          }
        }
      });

      unsubCatalog = subscribeBarcodeCatalog(user.uid, (catalog) => {
        setCloudCatalog(catalog);
      });
    });

    return () => {
      active = false;
      unsubAuth();
      cleanupSubscriptions();
      Object.keys(priceDebounceRef.current).forEach((k) => window.clearTimeout(priceDebounceRef.current[k]));
      Object.keys(weightDebounceRef.current).forEach((k) => window.clearTimeout(weightDebounceRef.current[k]));
      Object.keys(marketDebounceRef.current).forEach((k) => window.clearTimeout(marketDebounceRef.current[k]));
    };
  }, [authVerifyBump]);

  const handleImportLegacyBackup = async () => {
    if (!authUser || !legacyBackup || isImportingLegacy) return;
    setIsImportingLegacy(true);
    try {
      await migrateLocalDataIfCloudEmpty(
        authUser.uid,
        legacyBackup.lists,
        legacyBackup.comparisons,
        legacyBackup.catalog
      );
      clearLegacyBrowserBackup();
      setLegacyBackup(null);
    } catch (err) {
      console.error('Legacy import error:', err);
      setAuthError('Não foi possível importar os dados locais agora.');
    } finally {
      setIsImportingLegacy(false);
    }
  };

  const handleDiscardLegacyBackup = () => {
    clearLegacyBrowserBackup();
    setLegacyBackup(null);
  };

  const handleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutUser();
    } catch {
      setAuthError('Erro ao sair da conta.');
    }
  };

  useEffect(() => {
    if (authUser && authVerified && activeListId) {
      localStorage.setItem(`shopping-active-list-id:${authUser.uid}`, activeListId);
    }
  }, [authUser, authVerified, activeListId]);

  useEffect(() => {
    if (authUser && authVerified) {
      localStorage.setItem(`shopping-view-state:${authUser.uid}`, viewState);
    }
  }, [authUser, authVerified, viewState]);

  useEffect(() => {
    localStorage.setItem('shopping-entry-mode', entryMode);
  }, [entryMode]);

  useEffect(() => {
    localStorage.setItem('shopping-auto-categorize', String(autoCategorizeAI));
  }, [autoCategorizeAI]);

  const createList = (name: string, budgetRaw?: string) => {
    if (!name.trim() || !authUser) return;
    const normalized = (budgetRaw || '').replace(',', '.').replace(/[^0-9.]/g, '');
    const parsedBudget = parseFloat(normalized);
    const validBudget = !isNaN(parsedBudget) && parsedBudget > 0 ? parsedBudget : undefined;
    const newListId = crypto.randomUUID();
    const trimmedName = name.trim();
    const createdAt = new Date().toISOString();

    setCloudListsMeta((prev) => [
      ...prev,
      { id: newListId, name: trimmedName, createdAt, budget: validBudget },
    ]);
    setCloudItemsByList((prev) => ({ ...prev, [newListId]: [] }));
    void createShoppingListDoc(authUser.uid, newListId, trimmedName, validBudget);

    setActiveListId(newListId);
    setViewState('items');
    setNewListName('');
    setNewListBudget('');
    setShowNewListModal(false);
  };

  const updateListBudget = (id: string, budget?: number) => {
    if (!authUser) return;
    const validBudget = budget && budget > 0 ? budget : undefined;
    setCloudListsMeta((prev) =>
      prev.map((list) => (list.id === id ? { ...list, budget: validBudget } : list))
    );
    void updateListBudgetDoc(authUser.uid, id, validBudget);
  };

  const deleteList = (id: string) => {
    const target = lists.find(l => l.id === id);
    if (target) {
      setListToDelete(target);
    }
  };

  const confirmDeleteList = () => {
    if (!listToDelete || !authUser) return;
    const targetId = listToDelete.id;
    const nextLists = lists.filter(l => l.id !== targetId);

    setCloudListsMeta((prev) => prev.filter((l) => l.id !== targetId));
    void deleteShoppingListDoc(authUser.uid, targetId);

    if (activeListId === targetId) {
      setActiveListId(nextLists[0]?.id || '');
    }
    if (viewState === 'items' && (activeListId === targetId || nextLists.length === 0)) {
      setViewState('dashboard');
    }
    setListToDelete(null);
  };

  const renameList = (id: string, newName: string) => {
    if (!newName.trim() || !authUser) return;
    const trimmed = newName.trim();
    setCloudListsMeta((prev) =>
      prev.map((list) => (list.id === id ? { ...list, name: trimmed } : list))
    );
    void renameShoppingListDoc(authUser.uid, id, trimmed);
    setShowRenameModal(false);
  };

  const startEditingItem = (item: ShoppingItem) => {
    setEditingItemId(item.id);
    setEditItemName(item.name);
    setEditItemBrand(item.brand || '');
    setEditItemPrice(item.price ? item.price.toString() : '');
    setEditItemQuantity(
      item.unitType === 'kg'
        ? (item.quantity > 0 ? item.quantity.toString() : '')
        : (item.quantity ? item.quantity.toString() : '1')
    );
    setEditItemPackageSize(item.packageSize ? item.packageSize.toString() : '1');
    setEditItemUnitType(item.unitType || 'unit');
    setEditItemCategory(item.category || 'mercearia');
  };

  const saveEditedItem = (id: string) => {
    if (!editItemName.trim()) return;
    
    const price = parseFloat(editItemPrice.replace(',', '.')) || 0;
    const parsedQuantity = parseFloat(editItemQuantity.replace(',', '.'));
    const quantity = editItemUnitType === 'kg'
      ? (!isNaN(parsedQuantity) && parsedQuantity > 0 ? parsedQuantity : 0)
      : (!isNaN(parsedQuantity) && parsedQuantity >= 1 ? parsedQuantity : 1);
    const packageSize = parseInt(editItemPackageSize) || 1;
    const finalPackageSize = editItemUnitType === 'kg' ? 1 : packageSize;
    const trimmedName = editItemName.trim();
    const trimmedBrand = editItemBrand.trim();

    setItems(prevItems => prevItems.map(item => {
      if (item.id === id) {
        return {
          ...item,
          name: trimmedName,
          brand: trimmedBrand || undefined,
          price,
          quantity,
          packageSize: finalPackageSize,
          unitType: editItemUnitType,
          category: editItemCategory
        };
      }
      return item;
    }));

    if (authUser) {
      void updateShoppingItemFields(authUser.uid, activeList.id, id, {
        name: trimmedName.slice(0, 160),
        brand: trimmedBrand ? trimmedBrand.slice(0, 80) : deleteField(),
        price,
        quantity,
        packageSize: finalPackageSize,
        unitType: editItemUnitType,
        category: editItemCategory,
      });
    }

    setEditingItemId(null);
  };

  const cancelEditing = () => {
    setEditingItemId(null);
  };

  const flushAiQueue = useCallback(async () => {
    const batch = pendingAiQueueRef.current.splice(0);
    if (batch.length === 0) return;

    const byList = new Map<
      string,
      Array<{ item: ShoppingItem; manualUnitType?: boolean; manualQuantity?: boolean }>
    >();
    batch.forEach(({ listId, item, manualUnitType, manualQuantity }) => {
      const existing = byList.get(listId);
      if (existing) {
        existing.push({ item, manualUnitType, manualQuantity });
      } else {
        byList.set(listId, [{ item, manualUnitType, manualQuantity }]);
      }
    });

    for (const [targetListId, entries] of byList.entries()) {
      const queuedIds = entries.map((e) => e.item.id);
      try {
        const results = await categorizeProductsWithAI(
          entries.map(({ item }) => ({
            name: item.name,
            brand: item.brand,
            barcode: item.barcode,
          }))
        );
        const resolvedById = new Map<
          string,
          { category: string; unitType: 'unit' | 'kg'; manualUnitType?: boolean; manualQuantity?: boolean }
        >();
        results.forEach((r) => {
          const target = entries[r.index];
          if (target) {
            resolvedById.set(target.item.id, {
              category: r.category,
              unitType: r.unitType,
              manualUnitType: target.manualUnitType,
              manualQuantity: target.manualQuantity,
            });
          }
        });
        if (resolvedById.size > 0) {
          const cloudUpdates: Array<{
            itemId: string;
            category: string;
            unitType: 'unit' | 'kg';
            quantity: number;
            packageSize: number;
          }> = [];

          entries.forEach(({ item }) => {
            const resolved = resolvedById.get(item.id);
            if (!resolved) return;
            const nextUnitType = resolved.manualUnitType ? item.unitType : resolved.unitType;
            const nextQuantity =
              nextUnitType === 'kg'
                ? (resolved.manualQuantity ? item.quantity : 0)
                : (item.quantity > 0 ? item.quantity : 1);
            cloudUpdates.push({
              itemId: item.id,
              category: resolved.category,
              unitType: nextUnitType,
              quantity: nextQuantity,
              packageSize: nextUnitType === 'kg' ? 1 : item.packageSize,
            });
          });

          updateItemsForList(targetListId, (prev) =>
            prev.map((item) => {
              const resolved = resolvedById.get(item.id);
              if (!resolved) return item;
              const nextUnitType = resolved.manualUnitType ? item.unitType : resolved.unitType;
              const nextQuantity =
                nextUnitType === 'kg'
                  ? (resolved.manualQuantity ? item.quantity : 0)
                  : (item.quantity > 0 ? item.quantity : 1);
              return {
                ...item,
                category: resolved.category,
                unitType: nextUnitType,
                quantity: nextQuantity,
                packageSize: nextUnitType === 'kg' ? 1 : item.packageSize,
              };
            })
          );

          if (authUserRef.current && cloudUpdates.length > 0) {
            void batchUpdateItemsCategorization(authUserRef.current.uid, targetListId, cloudUpdates);
          }
        }
      } catch (err) {
        setAiError(
          err instanceof Error
            ? err.message
            : 'Erro ao organizar produto automaticamente com IA.'
        );
      } finally {
        setCategorizingIds((prev) => {
          const next = { ...prev };
          queuedIds.forEach((id) => {
            delete next[id];
          });
          return next;
        });
        setPendingAiIds((prev) => {
          const next = { ...prev };
          queuedIds.forEach((id) => {
            delete next[id];
          });
          return next;
        });
      }
    }
  }, [updateItemsForList]);

  useEffect(() => {
    return () => {
      if (pendingAiTimerRef.current !== null) {
        window.clearTimeout(pendingAiTimerRef.current);
      }
    };
  }, []);

  const enqueueItemsForAI = useCallback(
    (
      targetListId: string,
      newItems: ShoppingItem[],
      manualUnitType = false,
      manualQuantity = false
    ) => {
      if (newItems.length === 0) return;
      const ids = newItems.map((i) => i.id);
      setCategorizingIds((prev) => {
        const next = { ...prev };
        ids.forEach((id) => {
          next[id] = true;
        });
        return next;
      });
      setPendingAiIds((prev) => {
        const next = { ...prev };
        ids.forEach((id) => {
          next[id] = true;
        });
        return next;
      });

      newItems.forEach((item) => {
        pendingAiQueueRef.current.push({
          listId: targetListId,
          item,
          manualUnitType,
          manualQuantity,
        });
      });

      if (pendingAiTimerRef.current !== null) {
        window.clearTimeout(pendingAiTimerRef.current);
      }
      pendingAiTimerRef.current = window.setTimeout(() => {
        pendingAiTimerRef.current = null;
        void flushAiQueue();
      }, 320);
    },
    [flushAiQueue]
  );

  const addItem = (e: FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) return;

    const price = parseFloat(newItemPrice.replace(',', '.')) || 0;
    const parsedQty = parseFloat(newItemQuantity.replace(',', '.'));
    const quantity = newItemUnitType === 'kg'
      ? (!isNaN(parsedQty) && parsedQty > 0 && userEditedQuantity ? parsedQty : 0)
      : (!isNaN(parsedQty) && parsedQty >= 1 ? parsedQty : 1);
    const packageSize = parseInt(newItemPackageSize) || 1;
    const targetListId = activeList.id;
    const shouldAutoCategorize = autoCategorizeAI;
    const manualUnitType = userPickedUnitType;
    const manualQuantity = userEditedQuantity;

    const newItem: ShoppingItem = {
      id: crypto.randomUUID(),
      name: newItemName.trim(),
      brand: newItemBrand.trim() || undefined,
      price,
      quantity,
      packageSize: newItemUnitType === 'kg' ? 1 : packageSize,
      unitType: newItemUnitType,
      completed: false,
      category: newItemCategory,
    };

    updateItemsForList(targetListId, (prev) => [newItem, ...prev]);
    if (authUser) {
      void addShoppingItemsDocs(authUser.uid, targetListId, [newItem]);
    }

    setNewItemName('');
    setNewItemBrand('');
    setNewItemPrice('');
    setNewItemQuantity('1');
    setNewItemPackageSize('1');
    setNewItemUnitType('unit');
    setUserPickedUnitType(false);
    setUserEditedQuantity(false);
    setAiError(null);
    // Mantém a categoria selecionada para que não mude sozinha quando estiver no modo manual.
    if (entryMode === 'quick') {
      window.setTimeout(() => quickInputRef.current?.focus(), 20);
    }

    if (shouldAutoCategorize) {
      enqueueItemsForAI(targetListId, [newItem], manualUnitType, manualQuantity);
    }
  };

  const parsedBatchLines = useMemo(() => {
    return batchItemsText
      .split(/[\n,;]+/)
      .map(line => line.trim())
      .filter(Boolean);
  }, [batchItemsText]);

  const addBatchItems = (e: FormEvent) => {
    e.preventDefault();
    if (parsedBatchLines.length === 0) return;

    const targetListId = activeList.id;
    const shouldAutoCategorize = autoCategorizeAI;

    const created: ShoppingItem[] = parsedBatchLines.map(name => ({
      id: crypto.randomUUID(),
      name,
      price: 0,
      quantity: 1,
      packageSize: 1,
      unitType: 'unit',
      completed: false,
      category: newItemCategory,
    }));

    updateItemsForList(targetListId, (prev) => [...created.slice().reverse(), ...prev]);
    if (authUser) {
      void addShoppingItemsDocs(authUser.uid, targetListId, created);
    }
    setBatchItemsText('');
    setAiError(null);

    if (shouldAutoCategorize) {
      enqueueItemsForAI(targetListId, created, false, false);
    }
  };

  const organizeListWithAI = async () => {
    if (items.length === 0 || isOrganizingList) return;

    const targetListId = activeList.id;
    const snapshot = items;
    const snapshotIds = snapshot.map(i => i.id);

    setIsOrganizingList(true);
    setAiError(null);
    setCategorizingIds(prev => {
      const next = { ...prev };
      snapshotIds.forEach(id => { next[id] = true; });
      return next;
    });

    try {
      const results = await categorizeProductsWithAI(
        snapshot.map(item => ({
          name: item.name,
          brand: item.brand,
          barcode: item.barcode,
        }))
      );
      const resolvedById = new Map<string, { category: string; unitType: 'unit' | 'kg' }>();
      results.forEach((r) => {
        const target = snapshot[r.index];
        if (target) {
          resolvedById.set(target.id, { category: r.category, unitType: r.unitType });
        }
      });

      if (resolvedById.size > 0) {
        const cloudUpdates: Array<{
          itemId: string;
          category: string;
          unitType: 'unit' | 'kg';
          quantity: number;
          packageSize: number;
        }> = [];

        snapshot.forEach((item) => {
          const resolved = resolvedById.get(item.id);
          if (!resolved) return;
          const convertedToKg = resolved.unitType === 'kg' && item.unitType !== 'kg';
          const convertedToUnit = resolved.unitType === 'unit' && item.unitType !== 'unit';
          const nextQuantity = convertedToKg && item.quantity === 1
            ? 0
            : convertedToUnit && item.quantity <= 0
              ? 1
              : item.quantity;
          cloudUpdates.push({
            itemId: item.id,
            category: resolved.category,
            unitType: resolved.unitType,
            quantity: nextQuantity,
            packageSize: resolved.unitType === 'kg' ? 1 : item.packageSize,
          });
        });

        updateItemsForList(targetListId, (prev) =>
          prev.map((item) => {
            const resolved = resolvedById.get(item.id);
            if (!resolved) return item;
            const convertedToKg = resolved.unitType === 'kg' && item.unitType !== 'kg';
            const convertedToUnit = resolved.unitType === 'unit' && item.unitType !== 'unit';
            const nextQuantity = convertedToKg && item.quantity === 1
              ? 0
              : convertedToUnit && item.quantity <= 0
                ? 1
                : item.quantity;
            return {
              ...item,
              category: resolved.category,
              unitType: resolved.unitType,
              quantity: nextQuantity,
              packageSize: resolved.unitType === 'kg' ? 1 : item.packageSize,
            };
          })
        );

        if (authUserRef.current && cloudUpdates.length > 0) {
          void batchUpdateItemsCategorization(authUserRef.current.uid, targetListId, cloudUpdates);
        }
      }
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Não foi possível organizar os itens com a IA.'
      );
    } finally {
      setIsOrganizingList(false);
      setCategorizingIds(prev => {
        const next = { ...prev };
        snapshotIds.forEach(id => { delete next[id]; });
        return next;
      });
    }
  };

  const updateItemPrice = (id: string, rawPrice: string) => {
    const normalized = rawPrice.replace(',', '.').replace(/[^0-9.]/g, '');
    const parsed = parseFloat(normalized);
    const nextPrice = !isNaN(parsed) && parsed >= 0 ? parsed : 0;
    const targetListId = activeList.id;
    const targetItem = items.find((i) => i.id === id);

    setItems(prevItems => prevItems.map(item => {
      if (item.id === id) {
        if (!authUser && item.barcode && nextPrice > 0) {
          try {
            const rawCatalog = localStorage.getItem('shopping-barcode-catalog');
            const catalog = rawCatalog ? JSON.parse(rawCatalog) : {};
            if (catalog[item.barcode]) {
              catalog[item.barcode].lastPrice = nextPrice;
              catalog[item.barcode].updatedAt = new Date().toISOString();
              localStorage.setItem('shopping-barcode-catalog', JSON.stringify(catalog));
            }
          } catch {
            // ignore storage errors
          }
        }
        return { ...item, price: nextPrice };
      }
      return item;
    }));

    if (authUser) {
      const debounceKey = `${targetListId}:${id}`;
      if (priceDebounceRef.current[debounceKey]) {
        window.clearTimeout(priceDebounceRef.current[debounceKey]);
      }
      const uid = authUser.uid;
      const barcode = targetItem?.barcode;
      priceDebounceRef.current[debounceKey] = window.setTimeout(() => {
        delete priceDebounceRef.current[debounceKey];
        void updateShoppingItemFields(uid, targetListId, id, { price: nextPrice });
        if (barcode && nextPrice > 0) {
          void updateBarcodeCatalogPriceDoc(uid, barcode, nextPrice);
        }
      }, 450);
    }
  };

  const startInlinePriceEdit = (item: ShoppingItem) => {
    setInlineWeightEditId(null);
    setInlinePriceEditId(item.id);
    setInlinePriceValue(item.price > 0 ? item.price.toFixed(2).replace('.', ',') : '');
  };

  const commitInlinePriceEdit = (id: string) => {
    updateItemPrice(id, inlinePriceValue);
    setInlinePriceEditId(null);
    setInlinePriceValue('');
  };

  const cancelInlinePriceEdit = () => {
    setInlinePriceEditId(null);
    setInlinePriceValue('');
  };

  const updateItemWeight = (id: string, rawWeight: string) => {
    const normalized = rawWeight.replace(',', '.').replace(/[^0-9.]/g, '');
    const parsed = parseFloat(normalized);
    const nextWeight = !isNaN(parsed) && parsed > 0 ? parsed : 0;
    const targetListId = activeList.id;

    setItems(prevItems => prevItems.map(item =>
      item.id === id ? { ...item, quantity: nextWeight } : item
    ));

    if (authUser) {
      const debounceKey = `${targetListId}:${id}`;
      if (weightDebounceRef.current[debounceKey]) {
        window.clearTimeout(weightDebounceRef.current[debounceKey]);
      }
      const uid = authUser.uid;
      weightDebounceRef.current[debounceKey] = window.setTimeout(() => {
        delete weightDebounceRef.current[debounceKey];
        void updateShoppingItemFields(uid, targetListId, id, { quantity: nextWeight });
      }, 450);
    }
  };

  const startInlineWeightEdit = (item: ShoppingItem) => {
    setInlinePriceEditId(null);
    setInlineWeightEditId(item.id);
    setInlineWeightValue(item.quantity > 0 ? item.quantity.toString().replace('.', ',') : '');
  };

  const commitInlineWeightEdit = (id: string) => {
    updateItemWeight(id, inlineWeightValue);
    setInlineWeightEditId(null);
    setInlineWeightValue('');
  };

  const cancelInlineWeightEdit = () => {
    setInlineWeightEditId(null);
    setInlineWeightValue('');
  };

  const removeItem = (id: string) => {
    const targetListId = activeList.id;
    const debounceKey = `${targetListId}:${id}`;
    if (priceDebounceRef.current[debounceKey]) {
      window.clearTimeout(priceDebounceRef.current[debounceKey]);
      delete priceDebounceRef.current[debounceKey];
    }
    if (weightDebounceRef.current[debounceKey]) {
      window.clearTimeout(weightDebounceRef.current[debounceKey]);
      delete weightDebounceRef.current[debounceKey];
    }

    setItems(items.filter(item => item.id !== id));
    if (authUser) {
      void deleteShoppingItemDoc(authUser.uid, targetListId, id);
    }
  };

  const toggleComplete = (id: string) => {
    const target = items.find(i => i.id === id);
    if (!target) return;
    const nextCompleted = !target.completed;
    setItems(items.map(item => 
      item.id === id ? { ...item, completed: nextCompleted } : item
    ));
    if (authUser) {
      void updateShoppingItemFields(authUser.uid, activeList.id, id, { completed: nextCompleted });
    }
  };

  const toggleItemUnitType = (id: string) => {
    const target = items.find(i => i.id === id);
    if (!target) return;
    const nextUnitType: 'unit' | 'kg' = target.unitType === 'kg' ? 'unit' : 'kg';
    const nextQuantity = nextUnitType === 'kg'
      ? (target.quantity === 1 ? 0 : target.quantity)
      : (target.quantity > 0 ? target.quantity : 1);
    const nextPackageSize = nextUnitType === 'kg' ? 1 : (target.packageSize || 1);

    setItems(prev => prev.map(item => {
      if (item.id !== id) return item;
      return {
        ...item,
        unitType: nextUnitType,
        quantity: nextQuantity,
        packageSize: nextPackageSize,
      };
    }));

    if (authUser) {
      void updateShoppingItemFields(authUser.uid, activeList.id, id, {
        unitType: nextUnitType,
        quantity: nextQuantity,
        packageSize: nextPackageSize,
      });
    }
  };

  const addScannedItem = (scanned: ScannedProductInput) => {
    const newItem: ShoppingItem = {
      id: crypto.randomUUID(),
      name: scanned.name,
      brand: scanned.brand,
      price: scanned.price,
      quantity: scanned.quantity,
      packageSize: scanned.packageSize,
      unitType: scanned.unitType,
      completed: false,
      category: scanned.category,
      barcode: scanned.barcode,
    };
    setItems(prevItems => [newItem, ...prevItems]);
    if (authUser) {
      void addShoppingItemsDocs(authUser.uid, activeList.id, [newItem]);
    }
  };

  const clearList = () => {
    setShowClearListModal(true);
  };

  const confirmClearList = () => {
    const idsToClear = items.map(i => i.id);
    setItems([]);
    setShowClearListModal(false);
    if (authUser && idsToClear.length > 0) {
      void clearShoppingListItemsDocs(authUser.uid, activeList.id, idsToClear);
    }
  };

  const grandTotal = useMemo(() => {
    return items.reduce((sum, item) => {
      const multiplier = item.unitType === 'kg' ? 1 : (item.packageSize || 1);
      const qty = Math.max(0, item.quantity || 0);
      return sum + (item.price * qty * multiplier);
    }, 0);
  }, [items]);

  const unpricedCount = useMemo(() => {
    return items.filter(item => !item.price || item.price <= 0).length;
  }, [items]);

  const unweightedKgWithPriceCount = useMemo(() => {
    return items.filter(item => item.unitType === 'kg' && item.price > 0 && (!item.quantity || item.quantity <= 0)).length;
  }, [items]);

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
  };

  const groupedItems = useMemo(() => {
    const groups: { [key: string]: ShoppingItem[] } = {};
    const pendingItems: ShoppingItem[] = [];

    CATEGORIES.forEach(cat => {
      groups[cat.id] = [];
    });

    items.forEach(item => {
      if (pendingAiIds[item.id]) {
        pendingItems.push(item);
        return;
      }
      const cat = item.category || 'outros';
      if (!groups[cat]) {
        groups[cat] = [];
      }
      groups[cat].push(item);
    });

    const sortByUnitAndName = (list: ShoppingItem[]) =>
      list.slice().sort((a, b) => {
        if (a.unitType !== b.unitType) {
          return a.unitType === 'kg' ? -1 : 1;
        }
        return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
      });

    const result = CATEGORIES.map(cat => ({
      ...cat,
      items: sortByUnitAndName(groups[cat.id] || [])
    })).filter(g => g.items.length > 0);

    if (pendingItems.length > 0) {
      result.unshift({
        id: 'pending-ai',
        name: 'Organizando com IA...',
        dotColor: 'bg-purple-500 animate-pulse',
        items: pendingItems,
      });
    }

    return result;
  }, [items, pendingAiIds]);

  const chartData = useMemo(() => {
    const data: { name: string; value: number; color: string }[] = [];
    
    groupedItems.forEach(group => {
      if (group.id === 'pending-ai') return;
      const categoryTotal = group.items.reduce((sum, item) => {
        const multiplier = item.unitType === 'kg' ? 1 : (item.packageSize || 1);
        const qty = Math.max(0, item.quantity || 0);
        return sum + (item.price * qty * multiplier);
      }, 0);
      
      if (categoryTotal > 0) {
        let color = '#737373';
        switch (group.id) {
          case 'mercearia': color = '#3b82f6'; break;
          case 'hortifruti': color = '#22c55e'; break;
          case 'limpeza': color = '#a855f7'; break;
          case 'higiene': color = '#ec4899'; break;
          case 'carnes': color = '#ef4444'; break;
          case 'bebidas': color = '#f59e0b'; break;
          default: color = '#737373';
        }
        
        data.push({
          name: group.name,
          value: parseFloat(categoryTotal.toFixed(2)),
          color
        });
      }
    });
    
    return data;
  }, [groupedItems]);

  const copyToClipboard = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const addComparisonItem = (e: FormEvent) => {
    e.preventDefault();
    if (!newCompItemName.trim() || !authUser) return;
    
    const newItem: ComparisonItem = {
      id: crypto.randomUUID(),
      name: newCompItemName.trim(),
      markets: []
    };
    
    setCloudCompMeta((prev) => [{ id: newItem.id, name: newItem.name, createdAtMs: Date.now() }, ...prev]);
    setCloudCompMarkets((prev) => ({ ...prev, [newItem.id]: [] }));
    void createComparisonDoc(authUser.uid, newItem.id, newItem.name);
    setNewCompItemName('');
  };

  const addMarketToComparison = (itemId: string, marketName: string, price: number) => {
    if (!marketName.trim() || isNaN(price) || !authUser) return;
    const newMarket: ComparisonMarket = {
      id: crypto.randomUUID(),
      name: marketName.trim(),
      price,
    };

    setCloudCompMarkets((prev) => ({
      ...prev,
      [itemId]: [...(prev[itemId] || []), newMarket],
    }));
    void addComparisonMarketDoc(authUser.uid, itemId, newMarket.id, newMarket.name, newMarket.price);
  };

  const removeMarketFromComparison = (itemId: string, marketId: string) => {
    if (!authUser) return;
    setCloudCompMarkets((prev) => ({
      ...prev,
      [itemId]: (prev[itemId] || []).filter((m) => m.id !== marketId),
    }));
    void deleteComparisonMarketDoc(authUser.uid, itemId, marketId);
  };

  const removeComparisonItem = (id: string) => {
    if (!authUser) return;
    setCloudCompMeta((prev) => prev.filter((item) => item.id !== id));
    void deleteComparisonDoc(authUser.uid, id);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen relative text-neutral-900 font-sans flex items-center justify-center p-4">
        <div className="fixed inset-0 z-0 pointer-events-none">
          <img
            src="/assets/aistudio/790432af-dcca-4bcf-b62a-dc73a80b54f9_ce80c479.png"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-white/80 via-white/70 to-amber-50/80 backdrop-blur-[3px]" />
        </div>
        <AnimatePresence>
          {showSplash && <SplashScreen durationMs={5000} onFinish={handleSplashFinish} />}
        </AnimatePresence>
        <div className="relative z-10 flex flex-col items-center gap-3 bg-white/90 px-6 py-5 rounded-3xl shadow-lg border border-neutral-100">
          <Loader2 size={24} className="animate-spin text-orange-500" />
          <p className="text-sm font-semibold text-neutral-700">Verificando sua conta...</p>
        </div>
      </div>
    );
  }

  if (!authUser || !authVerified) {
    return (
      <>
        <AnimatePresence>
          {showSplash && <SplashScreen durationMs={5000} onFinish={handleSplashFinish} />}
        </AnimatePresence>
        <AuthScreen
          unverifiedUser={authUser && !authVerified ? authUser : null}
          onVerificationConfirmed={() => setAuthVerifyBump((n) => n + 1)}
          externalError={authError}
          onClearExternalError={() => setAuthError(null)}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen relative text-neutral-900 font-sans selection:bg-orange-100 pb-32">
      {/* Background do aplicativo */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src="/assets/aistudio/790432af-dcca-4bcf-b62a-dc73a80b54f9_ce80c479.png"
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-white/75 via-white/60 to-amber-50/70 backdrop-blur-[2px]" />
      </div>

      <AnimatePresence>
        {showSplash && <SplashScreen durationMs={5000} onFinish={handleSplashFinish} />}
      </AnimatePresence>
      <div className="max-w-2xl mx-auto px-4 py-12 relative z-10">
        {/* Header */}
        <header className="mb-8 text-center">
          <AnimatePresence>
            {isOffline && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="bg-amber-500 text-white text-[10px] font-bold py-1 px-4 rounded-full inline-flex items-center gap-1.5 mb-4 uppercase tracking-widest shadow-sm"
              >
                <WifiOff size={12} /> Modo Offline Ativado
              </motion.div>
            )}
          </AnimatePresence>
          <motion.div 
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="inline-flex items-center justify-center w-16 h-16 bg-orange-500 text-white rounded-2xl mb-4 shadow-lg shadow-orange-200"
          >
            <ShoppingCart size={32} />
          </motion.div>
          <h1 className="text-4xl font-bold tracking-tight mb-2">Lista de Compras</h1>

          {/* Individual Account Bar */}
          <div className="mt-4 flex flex-col items-center gap-2">
            <div className="inline-flex flex-wrap items-center justify-center gap-2.5 bg-white/95 backdrop-blur-md border border-emerald-200 rounded-2xl px-4 py-2 shadow-xs">
              <ShieldCheck size={15} className="text-emerald-600 flex-shrink-0" />
              <span className="text-xs font-bold text-neutral-800 max-w-[190px] truncate">
                {authUser.displayName || authUser.email || 'Minha Conta'}
              </span>
              <span className="text-neutral-300" aria-hidden="true">·</span>
              <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                <Cloud size={13} />
                {syncStatus === 'syncing' ? 'Sincronizando...' : 'Lista individual'}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="ml-1 min-h-[36px] inline-flex items-center gap-1 text-xs font-bold text-neutral-600 hover:text-red-600 bg-neutral-100 hover:bg-red-50 px-3 py-1 rounded-xl transition-all"
                id="btn-sign-out"
                title="Sair da conta"
              >
                <LogOut size={13} /> Sair
              </button>
            </div>

            {authError && (
              <div className="max-w-md bg-red-50 border border-red-200 text-red-700 rounded-2xl px-3.5 py-2 text-xs font-semibold flex items-center gap-2 shadow-xs">
                <AlertTriangle size={14} className="text-red-500 flex-shrink-0" />
                <span className="text-left">{authError}</span>
                <button
                  type="button"
                  onClick={() => setAuthError(null)}
                  className="text-red-400 hover:text-red-700 ml-1"
                  aria-label="Fechar erro de autenticação"
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
          
          {viewState === 'items' && lists.length > 0 && (
            <div className="max-w-xs mx-auto mt-5 relative">
              <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-neutral-400">
                <Store size={18} />
              </div>
              <input
                type="text"
                placeholder="Nome do Supermercado"
                value={supermarketName}
                onChange={(e) => setSupermarketName(e.target.value)}
                className="w-full pl-10 pr-12 py-2 bg-white border border-neutral-200 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all text-center font-medium shadow-sm"
              />
              <button 
                onClick={() => setShowShareModal(true)}
                className="absolute inset-y-0 right-2 flex items-center px-2 text-neutral-400 hover:text-orange-500 transition-colors"
                title="Compartilhar"
              >
                <Share2 size={18} />
              </button>
            </div>
          )}
        </header>

        {/* Share Modal */}
        <AnimatePresence>
          {showShareModal && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl relative"
              >
                <button 
                  onClick={() => setShowShareModal(false)}
                  className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-600"
                >
                  <X size={24} />
                </button>
                
                <div className="text-center mb-6">
                  <div className="w-16 h-16 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Share2 size={32} />
                  </div>
                  <h2 className="text-2xl font-bold">Compartilhar App</h2>
                  <p className="text-neutral-500 text-sm mt-2">
                    Copie o link abaixo para acessar ou instalar o app em outro dispositivo. Cada conta possui sua própria lista individual.
                  </p>
                </div>

                <div className="flex items-center gap-2 p-2 bg-neutral-100 rounded-2xl border border-neutral-200 mb-6">
                  <input 
                    type="text" 
                    readOnly 
                    value={window.location.href}
                    className="flex-1 bg-transparent border-none text-xs text-neutral-500 px-2 focus:outline-none"
                  />
                  <button 
                    onClick={copyToClipboard}
                    className={`p-3 rounded-xl transition-all ${copied ? 'bg-green-500 text-white' : 'bg-neutral-900 text-white hover:bg-neutral-800'}`}
                  >
                    {copied ? <Check size={18} /> : <Copy size={18} />}
                  </button>
                </div>

                <button 
                  onClick={() => setShowShareModal(false)}
                  className="w-full py-4 bg-neutral-100 text-neutral-600 font-bold rounded-2xl hover:bg-neutral-200 transition-all"
                >
                  Fechar
                </button>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Nova Lista Modal */}
        <AnimatePresence>
          {showNewListModal && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl relative"
                id="modal-nova-lista"
              >
                <button 
                  onClick={() => setShowNewListModal(false)}
                  className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-600"
                  id="btn-close-nova-lista"
                >
                  <X size={24} />
                </button>
                
                <div className="text-center mb-6">
                  <div className="w-16 h-16 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <ListChecks size={32} />
                  </div>
                  <h2 className="text-2xl font-bold text-neutral-900">Criar Nova Lista</h2>
                  <p className="text-neutral-500 text-sm mt-2">Dê um nome para a sua nova lista de preferência.</p>
                </div>

                <form onSubmit={(e) => { e.preventDefault(); createList(newListName, newListBudget); }} className="space-y-4">
                  <div className="space-y-3">
                    <input 
                      type="text" 
                      placeholder="Ex: Almoço de Domingo, Feira Geral..."
                      value={newListName}
                      onChange={(e) => setNewListName(e.target.value)}
                      required
                      className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all font-semibold text-neutral-850 text-sm"
                      id="input-name-nova-lista"
                    />
                    <div className="flex items-center gap-2 px-4 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl focus-within:ring-2 focus-within:ring-orange-500/20 focus-within:border-orange-500">
                      <Wallet size={16} className="text-neutral-400 flex-shrink-0" />
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="Orçamento máximo em R$ (opcional)"
                        value={newListBudget}
                        onChange={(e) => setNewListBudget(e.target.value)}
                        className="flex-1 bg-transparent text-sm font-semibold text-neutral-800 focus:outline-none"
                        id="input-budget-nova-lista"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button 
                      type="button"
                      onClick={() => setShowNewListModal(false)}
                      className="flex-1 py-3 bg-neutral-100 text-neutral-600 font-bold rounded-xl hover:bg-neutral-200 transition-all text-sm"
                      id="btn-cancelar-nova-lista"
                    >
                      Cancelar
                    </button>
                    <button 
                      type="submit"
                      className="flex-1 py-3 bg-neutral-900 text-white font-bold rounded-xl hover:bg-neutral-800 transition-all text-sm"
                      id="btn-criar-nova-lista"
                    >
                      Criar
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Editar Nome da Lista Modal */}
        <AnimatePresence>
          {showRenameModal && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl relative"
                id="modal-editar-lista"
              >
                <button 
                  onClick={() => setShowRenameModal(false)}
                  className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-600"
                  id="btn-close-editar-lista"
                >
                  <X size={24} />
                </button>
                
                <div className="text-center mb-6">
                  <div className="w-16 h-16 bg-neutral-100 text-neutral-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Pencil size={32} />
                  </div>
                  <h2 className="text-2xl font-bold text-neutral-900 font-sans">Renomear Lista</h2>
                  <p className="text-neutral-500 text-sm mt-2">Deseja alterar o nome desta lista?</p>
                </div>

                <form onSubmit={(e) => { e.preventDefault(); renameList(renameListId, renameListName); }} className="space-y-4">
                  <div>
                    <input 
                      type="text" 
                      placeholder="Nome da lista"
                      value={renameListName}
                      onChange={(e) => setRenameListName(e.target.value)}
                      required
                      className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all font-semibold text-neutral-850 text-sm"
                      id="input-name-editar-lista"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button 
                      type="button"
                      onClick={() => setShowRenameModal(false)}
                      className="flex-1 py-3 bg-neutral-100 text-neutral-600 font-bold rounded-xl hover:bg-neutral-200 transition-all text-sm"
                      id="btn-cancelar-editar-lista"
                    >
                      Cancelar
                    </button>
                    <button 
                      type="submit"
                      className="flex-1 py-3 bg-neutral-900 text-white font-bold rounded-xl hover:bg-neutral-800 transition-all text-sm"
                      id="btn-salvar-editar-lista"
                    >
                      Salvar
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Excluir Lista Modal */}
        <AnimatePresence>
          {listToDelete && (
            <div className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl relative"
                id="modal-excluir-lista"
              >
                <button
                  type="button"
                  onClick={() => setListToDelete(null)}
                  className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-600"
                  id="btn-close-excluir-lista"
                >
                  <X size={24} />
                </button>

                <div className="text-center mb-6">
                  <div className="w-16 h-16 bg-red-100 text-red-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Trash2 size={30} />
                  </div>
                  <h2 className="text-2xl font-bold text-neutral-900">Excluir Lista</h2>
                  <p className="text-neutral-500 text-sm mt-2">
                    Tem certeza que deseja excluir <span className="font-bold text-neutral-800">"{listToDelete.name}"</span>
                    {listToDelete.items.length > 0
                      ? ` e todos os seus ${listToDelete.items.length} ${listToDelete.items.length === 1 ? 'item' : 'itens'}?`
                      : '?'}
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setListToDelete(null)}
                    className="flex-1 py-3 bg-neutral-100 text-neutral-600 font-bold rounded-xl hover:bg-neutral-200 transition-all text-sm"
                    id="btn-cancelar-excluir-lista"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={confirmDeleteList}
                    className="flex-1 py-3 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-all text-sm shadow-md shadow-red-100"
                    id="btn-confirmar-excluir-lista"
                  >
                    Excluir
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Limpar Itens da Lista Modal */}
        <AnimatePresence>
          {showClearListModal && (
            <div className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl relative"
                id="modal-limpar-lista"
              >
                <button
                  type="button"
                  onClick={() => setShowClearListModal(false)}
                  className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-600"
                >
                  <X size={24} />
                </button>

                <div className="text-center mb-6">
                  <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <RotateCcw size={30} />
                  </div>
                  <h2 className="text-2xl font-bold text-neutral-900">Limpar Lista</h2>
                  <p className="text-neutral-500 text-sm mt-2">
                    Tem certeza que deseja remover todos os itens desta lista?
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowClearListModal(false)}
                    className="flex-1 py-3 bg-neutral-100 text-neutral-600 font-bold rounded-xl hover:bg-neutral-200 transition-all text-sm"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={confirmClearList}
                    className="flex-1 py-3 bg-neutral-900 text-white font-bold rounded-xl hover:bg-neutral-800 transition-all text-sm"
                  >
                    Limpar Tudo
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Barcode Scanner Modal */}
        <BarcodeScannerModal
          isOpen={showBarcodeScanner}
          onClose={() => setShowBarcodeScanner(false)}
          categories={CATEGORIES}
          defaultCategory={newItemCategory}
          autoCategorizeAI={autoCategorizeAI}
          cloudCatalog={authUser ? cloudCatalog : undefined}
          onSaveCatalogEntry={(barcode, entry) => {
            if (authUser) {
              void upsertBarcodeCatalogDoc(authUser.uid, barcode, entry);
            }
          }}
          onAddItem={addScannedItem}
        />

        {/* Tabs */}
        <div className="flex bg-neutral-200/50 p-1 rounded-2xl mb-8 max-w-sm mx-auto">
          <button
            onClick={() => setActiveTab('list')}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${
              activeTab === 'list' 
                ? 'bg-white text-neutral-900 shadow-sm' 
                : 'text-neutral-500 hover:text-neutral-700'
            }`}
          >
            <ListChecks size={18} /> Lista
          </button>
          <button
            onClick={() => setActiveTab('compare')}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${
              activeTab === 'compare' 
                ? 'bg-white text-neutral-900 shadow-sm' 
                : 'text-neutral-500 hover:text-neutral-700'
            }`}
          >
            <ArrowLeftRight size={18} /> Comparar
          </button>
        </div>

        {activeTab === 'list' ? (
          viewState === 'dashboard' || lists.length === 0 ? (
            <div className="space-y-6">
              {legacyBackup && syncStatus === 'synced' && cloudListsMeta.length === 0 && (
                <div className="bg-white rounded-3xl border border-orange-200 shadow-sm p-5 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center flex-shrink-0">
                      <Cloud size={20} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-neutral-900">
                        Lista salva anteriormente neste navegador
                      </h3>
                      <p className="text-xs text-neutral-600 mt-0.5 leading-relaxed">
                        Encontramos {legacyBackup.lists.length}{' '}
                        {legacyBackup.lists.length === 1 ? 'lista' : 'listas'} ({legacyBackup.itemCount}{' '}
                        {legacyBackup.itemCount === 1 ? 'produto' : 'produtos'}) salva localmente antes do cadastro. Deseja trazer para a sua conta ou descartar para manter apenas suas listas novas?
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleImportLegacyBackup}
                      disabled={isImportingLegacy}
                      className="min-h-[42px] px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {isImportingLegacy && <Loader2 size={14} className="animate-spin" />}
                      Importar para minha conta
                    </button>
                    <button
                      type="button"
                      onClick={handleDiscardLegacyBackup}
                      disabled={isImportingLegacy}
                      className="min-h-[42px] px-4 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-xs font-bold rounded-xl transition-all"
                    >
                      Descartar dados do navegador
                    </button>
                  </div>
                </div>
              )}

              <ListsDashboard
                lists={lists}
                activeListId={activeListId}
                setActiveListId={setActiveListId}
                setViewState={setViewState}
                setShowNewListModal={setShowNewListModal}
                setRenameListId={setRenameListId}
                setRenameListName={setRenameListName}
                setShowRenameModal={setShowRenameModal}
                deleteList={deleteList}
                onUpdateListBudget={updateListBudget}
                formatCurrency={formatCurrency}
              />
            </div>
          ) : (
            <>
              {/* Back button container with horizontal chips also available as subheader */}
              <div className="flex flex-col md:flex-row md:items-center gap-4 justify-between bg-white p-5 rounded-3xl border border-neutral-100 shadow-xs mb-8" id="quick-items-nav-bar animate-fadeIn">
                <button
                  type="button"
                  onClick={() => setViewState('dashboard')}
                  className="flex items-center gap-2 text-sm font-extrabold text-neutral-600 hover:text-orange-500 transition-all self-start"
                  id="btn-back-to-lists"
                >
                  <ArrowLeft size={16} className="text-neutral-500" /> Voltar para Minhas Listas
                </button>

                <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none max-w-full md:max-w-[65%]" id="quick-switch-tabs">
                  <span className="text-[10px] font-black text-neutral-400 uppercase tracking-wider flex-shrink-0 border-r pr-2 border-neutral-200 mr-1">Rápida Alternação:</span>
                  {lists.map((list) => {
                    const isActive = list.id === activeListId;
                    return (
                      <button
                        key={list.id}
                        type="button"
                        onClick={() => setActiveListId(list.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex-shrink-0 ${
                          isActive
                            ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                            : 'bg-neutral-50 text-neutral-500 border-neutral-200 hover:border-neutral-300'
                        }`}
                        id={`switch-to-list-${list.id}`}
                      >
                        {list.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Seletor de Listas (Condensed Row above active block) */}
              <section className="bg-white rounded-3xl p-6 shadow-sm border border-neutral-100 mb-8" id="section-listas">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2 animate-fadeIn">
                    <ListChecks size={20} className="text-orange-500" />
                    <h3 className="font-extrabold text-neutral-800 text-lg uppercase tracking-tight">
                      {activeList.name}
                    </h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRenameListId(activeList.id);
                        setRenameListName(activeList.name);
                        setShowRenameModal(true);
                      }}
                      className="bg-neutral-50 text-neutral-600 hover:bg-neutral-100 text-xs font-bold px-3 py-2 rounded-xl transition-all flex items-center gap-1 border border-neutral-200"
                      id="btn-rename-active-list"
                    >
                      <Pencil size={13} /> Renomear
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteList(activeList.id)}
                      className="bg-red-50 text-red-600 hover:bg-red-100 text-xs font-bold px-3 py-2 rounded-xl transition-all flex items-center gap-1 border border-red-100"
                      id="btn-delete-active-list"
                    >
                      <Trash2 size={13} /> Excluir
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewListName('');
                        setShowNewListModal(true);
                      }}
                      className="bg-orange-50 text-orange-600 hover:bg-orange-100 text-xs font-bold px-3 py-2 rounded-xl transition-all flex items-center gap-1 border border-orange-100"
                      id="btn-trigger-nova-lista-active-view"
                    >
                      <Plus size={14} /> Nova Lista
                    </button>
                  </div>
                </div>

                {/* Market Name / Supermarket definition */}
                <div className="flex items-center gap-2 mt-4 max-w-sm">
                  <Store size={16} className="text-neutral-400" />
                  <input
                    type="text"
                    placeholder="Nome do Supermercado (ex: Carrefour, Guanabara)"
                    value={supermarketName}
                    onChange={(e) => setSupermarketName(e.target.value)}
                    className="flex-1 text-sm bg-neutral-50/50 px-3 py-2 rounded-xl border border-neutral-200 focus:outline-none focus:ring-1 focus:ring-orange-500 font-semibold text-neutral-700"
                    id="input-nome-supermercado"
                  />
                </div>

                {/* Active List Budget Progress Bar */}
                {activeList.budget && activeList.budget > 0 && (() => {
                  const ratio = grandTotal / activeList.budget;
                  const pct = Math.min(100, Math.round(ratio * 100));
                  const isOver = grandTotal > activeList.budget;
                  const isNear = !isOver && ratio >= 0.8;
                  const diff = activeList.budget - grandTotal;
                  return (
                    <div className={`mt-4 p-3.5 rounded-2xl border ${
                      isOver
                        ? 'bg-red-50 border-red-200'
                        : isNear
                          ? 'bg-amber-50 border-amber-200'
                          : 'bg-emerald-50/70 border-emerald-200'
                    }`} id="active-list-budget-banner">
                      <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                        <span className={`flex items-center gap-1.5 ${
                          isOver ? 'text-red-700' : isNear ? 'text-amber-700' : 'text-emerald-700'
                        }`}>
                          {isOver || isNear ? <AlertTriangle size={14} /> : <Wallet size={14} />}
                          {isOver
                            ? `Orçamento estourado em ${formatCurrency(Math.abs(diff))}`
                            : isNear
                              ? `Atenção: ${Math.round(ratio * 100)}% do orçamento (restam ${formatCurrency(diff)})`
                              : `Dentro do orçamento (restam ${formatCurrency(diff)})`}
                        </span>
                        <span className="text-neutral-600">{formatCurrency(activeList.budget)}</span>
                      </div>
                      <div className="w-full h-2 bg-white/80 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isOver ? 'bg-red-500' : isNear ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })()}
              </section>

            {/* Add Item Form */}
            <section className="bg-white rounded-3xl p-6 shadow-sm border border-neutral-100 mb-8">
              <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4 pb-4 border-b border-neutral-100">
                <span className="text-xs font-extrabold uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                  <Plus size={14} className="text-orange-500" /> Adicionar Produtos
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoCategorizeAI(prev => !prev)}
                    className={`text-xs font-bold px-3 py-2 rounded-xl transition-all flex items-center gap-1.5 border ${
                      autoCategorizeAI
                        ? 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100'
                        : 'bg-neutral-50 text-neutral-500 border-neutral-200 hover:bg-neutral-100'
                    }`}
                    id="btn-toggle-auto-ai"
                    title="Quando ativado, a IA coloca cada produto digitado ou escaneado na categoria certa automaticamente"
                  >
                    <Sparkles size={14} className={autoCategorizeAI ? 'text-purple-600' : 'text-neutral-400'} />
                    IA Automática: {autoCategorizeAI ? 'Ativa' : 'Manual'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBarcodeScanner(true)}
                    className="bg-orange-500 hover:bg-orange-600 active:scale-[0.98] text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-all flex items-center gap-2 shadow-sm shadow-orange-200"
                    id="btn-open-barcode-scanner"
                  >
                    <ScanBarcode size={16} /> Ler Código de Barras
                  </button>
                </div>
              </div>

              {/* Entry Mode Tabs */}
              <div className="flex bg-neutral-100 p-1 rounded-xl gap-1 mb-5" id="entry-mode-tabs">
                <button
                  type="button"
                  onClick={() => setEntryMode('quick')}
                  className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                    entryMode === 'quick'
                      ? 'bg-white text-neutral-900 shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-700'
                  }`}
                  id="btn-mode-quick"
                >
                  Só Produtos
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('batch')}
                  className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                    entryMode === 'batch'
                      ? 'bg-white text-neutral-900 shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-700'
                  }`}
                  id="btn-mode-batch"
                >
                  Vários Itens
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('detailed')}
                  className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                    entryMode === 'detailed'
                      ? 'bg-white text-neutral-900 shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-700'
                  }`}
                  id="btn-mode-detailed"
                >
                  Com Preço
                </button>
              </div>

              {entryMode === 'quick' && (
                <form onSubmit={addItem} className="space-y-4" id="form-add-quick">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                        <Package size={12} /> Nome do Produto
                      </label>
                      <input
                        ref={quickInputRef}
                        type="text"
                        placeholder="Ex: Arroz, Leite, Sabonete..."
                        value={newItemName}
                        onChange={(e) => setNewItemName(e.target.value)}
                        className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all font-medium"
                        required
                        id="input-quick-item-name"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                          <Tag size={12} /> Categoria
                        </label>
                        {autoCategorizeAI ? (
                          <div className="w-full px-3 py-3 bg-purple-50/70 border border-purple-200 rounded-xl text-purple-700 font-bold text-xs flex items-center justify-between gap-1.5">
                            <span className="flex items-center gap-1.5 truncate">
                              <Sparkles size={13} className="flex-shrink-0" /> Automática (IA)
                            </span>
                            <button
                              type="button"
                              onClick={() => setAutoCategorizeAI(false)}
                              className="text-[10px] underline text-purple-600 hover:text-purple-900 flex-shrink-0"
                            >
                              Manual
                            </button>
                          </div>
                        ) : (
                          <select
                            value={newItemCategory}
                            onChange={(e) => setNewItemCategory(e.target.value)}
                            className="w-full px-3 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all text-neutral-700 font-medium cursor-pointer text-sm"
                          >
                            {CATEGORIES.map(cat => (
                              <option key={cat.id} value={cat.id}>{cat.name}</option>
                            ))}
                          </select>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                          <ShoppingCart size={12} /> {newItemUnitType === 'kg' ? 'Peso (kg)' : 'Qtd.'}
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="number"
                            step={newItemUnitType === 'kg' ? '0.001' : '1'}
                            min={newItemUnitType === 'kg' ? '0' : '1'}
                            placeholder={newItemUnitType === 'kg' ? '0,000' : '1'}
                            value={newItemQuantity}
                            onChange={(e) => {
                              setNewItemQuantity(e.target.value);
                              setUserEditedQuantity(true);
                            }}
                            className="w-full px-3 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all text-sm font-medium"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextType = newItemUnitType === 'unit' ? 'kg' : 'unit';
                              setNewItemUnitType(nextType);
                              setUserPickedUnitType(true);
                              if (!userEditedQuantity) {
                                setNewItemQuantity(nextType === 'kg' ? '' : '1');
                              }
                            }}
                            className={`px-2.5 rounded-xl text-xs font-bold transition-all flex-shrink-0 ${
                              autoCategorizeAI && !userPickedUnitType
                                ? 'bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200'
                                : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-600'
                            }`}
                            title={
                              autoCategorizeAI && !userPickedUnitType
                                ? 'Medida automática pela IA (clique para fixar un/kg)'
                                : 'Alternar entre Unidade e Kg'
                            }
                          >
                            {autoCategorizeAI && !userPickedUnitType
                              ? 'IA'
                              : newItemUnitType === 'unit'
                                ? 'un'
                                : 'kg'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-neutral-900 text-white font-semibold py-3.5 rounded-xl hover:bg-neutral-800 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-lg shadow-neutral-200"
                    id="btn-submit-quick-item"
                  >
                    <Plus size={18} /> Adicionar Produto (definir valor depois)
                  </button>
                </form>
              )}

              {entryMode === 'batch' && (
                <form onSubmit={addBatchItems} className="space-y-4" id="form-add-batch">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between ml-1">
                      <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                        <ListChecks size={12} /> Lista de Produtos (um por linha ou separados por vírgula)
                      </label>
                      {parsedBatchLines.length > 0 && (
                        <span className="text-[11px] font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-full">
                          {parsedBatchLines.length} {parsedBatchLines.length === 1 ? 'produto' : 'produtos'}
                        </span>
                      )}
                    </div>
                    <textarea
                      rows={4}
                      placeholder={"Arroz\nFeijão\nLeite\nCafé\nDetergente"}
                      value={batchItemsText}
                      onChange={(e) => setBatchItemsText(e.target.value)}
                      className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all font-medium text-sm resize-y"
                      required
                      id="textarea-batch-items"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                        <Tag size={12} /> Categoria
                      </label>
                      {autoCategorizeAI ? (
                        <div className="w-full px-4 py-3 bg-purple-50/70 border border-purple-200 rounded-xl text-purple-700 font-bold text-xs flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5">
                            <Sparkles size={14} /> A IA separa cada item na categoria certa
                          </span>
                          <button
                            type="button"
                            onClick={() => setAutoCategorizeAI(false)}
                            className="text-[11px] underline text-purple-600 hover:text-purple-900 flex-shrink-0"
                          >
                            Manual
                          </button>
                        </div>
                      ) : (
                        <select
                          value={newItemCategory}
                          onChange={(e) => setNewItemCategory(e.target.value)}
                          className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all text-neutral-700 font-medium cursor-pointer text-sm"
                        >
                          {CATEGORIES.map(cat => (
                            <option key={cat.id} value={cat.id}>{cat.name}</option>
                          ))}
                        </select>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={parsedBatchLines.length === 0}
                      className="w-full bg-neutral-900 text-white font-semibold py-3.5 px-4 rounded-xl hover:bg-neutral-800 disabled:opacity-50 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-lg shadow-neutral-200 text-sm"
                      id="btn-submit-batch-items"
                    >
                      <Plus size={18} /> Adicionar {parsedBatchLines.length > 0 ? `${parsedBatchLines.length} ` : ''}Produtos
                    </button>
                  </div>
                </form>
              )}

              {entryMode === 'detailed' && (
                <form onSubmit={addItem} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                        <Package size={12} /> Item
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: Arroz, Sabonete, Alface..."
                        value={newItemName}
                        onChange={(e) => setNewItemName(e.target.value)}
                        className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all font-medium"
                        required
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                          <Award size={12} /> Marca / Tipo
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: Albany, Tio João..."
                          value={newItemBrand}
                          onChange={(e) => setNewItemBrand(e.target.value)}
                          className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all font-medium"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                          <Tag size={12} /> Categoria
                        </label>
                        {autoCategorizeAI ? (
                          <div className="w-full px-3.5 py-3 bg-purple-50/70 border border-purple-200 rounded-xl text-purple-700 font-bold text-xs flex items-center justify-between gap-1.5">
                            <span className="flex items-center gap-1.5 truncate">
                              <Sparkles size={13} className="flex-shrink-0" /> Automática (IA)
                            </span>
                            <button
                              type="button"
                              onClick={() => setAutoCategorizeAI(false)}
                              className="text-[10px] underline text-purple-600 hover:text-purple-900 flex-shrink-0"
                            >
                              Manual
                            </button>
                          </div>
                        ) : (
                          <select
                            value={newItemCategory}
                            onChange={(e) => setNewItemCategory(e.target.value)}
                            className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all text-neutral-700 font-medium cursor-pointer"
                          >
                            {CATEGORIES.map(cat => (
                              <option key={cat.id} value={cat.id}>{cat.name}</option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Unit Type Selector */}
                  <div className="flex bg-neutral-100 p-1 rounded-xl gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setNewItemUnitType('unit');
                        setUserPickedUnitType(true);
                        if (!userEditedQuantity || !newItemQuantity) {
                          setNewItemQuantity('1');
                        }
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${
                        newItemUnitType === 'unit' 
                          ? 'bg-white text-neutral-900 shadow-sm' 
                          : 'text-neutral-400 hover:text-neutral-600'
                      }`}
                    >
                      Unidade / Pacote
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewItemUnitType('kg');
                        setUserPickedUnitType(true);
                        if (!userEditedQuantity) {
                          setNewItemQuantity('');
                        }
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${
                        newItemUnitType === 'kg' 
                          ? 'bg-white text-neutral-900 shadow-sm' 
                          : 'text-neutral-400 hover:text-neutral-600'
                      }`}
                    >
                      Peso (Quilo/kg)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                        <DollarSign size={12} /> {newItemUnitType === 'unit' ? 'Preço Unit.' : 'Preço p/ kg'}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="0,00"
                        value={newItemPrice}
                        onChange={(e) => setNewItemPrice(e.target.value)}
                        className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                      />
                    </div>
                    
                    {newItemUnitType === 'unit' ? (
                      <>
                        <div className="space-y-1.5">
                          <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                            <Hash size={12} /> Itens por Pacote
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={newItemPackageSize}
                            onChange={(e) => setNewItemPackageSize(e.target.value)}
                            className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                            <ShoppingCart size={12} /> Qtd. Pacotes
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={newItemQuantity}
                            onChange={(e) => {
                              setNewItemQuantity(e.target.value);
                              setUserEditedQuantity(true);
                            }}
                            className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                          />
                        </div>
                      </>
                    ) : (
                      <div className="sm:col-span-2 space-y-1.5">
                        <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                          <TrendingDown size={12} /> Peso Total (kg) — opcional
                        </label>
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          placeholder="Ex: 0.500 (só soma ao total após informar o kg)"
                          value={newItemQuantity}
                          onChange={(e) => {
                            setNewItemQuantity(e.target.value);
                            setUserEditedQuantity(true);
                          }}
                          className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                        />
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-neutral-900 text-white font-semibold py-4 rounded-xl hover:bg-neutral-800 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-lg shadow-neutral-200"
                  >
                    <Plus size={20} /> Adicionar à Lista
                  </button>
                </form>
              )}
            </section>

            {/* AI Error Alert */}
            {aiError && (
              <div
                className="mb-6 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs font-semibold shadow-xs"
                id="ai-error-banner"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle size={16} className="text-red-500 flex-shrink-0" />
                  <span>{aiError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setAiError(null)}
                  className="p-1 text-red-400 hover:text-red-700 rounded-lg"
                  aria-label="Fechar aviso"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            {/* List Actions */}
            {items.length > 0 && (
              <div className="space-y-3 mb-6">
                <div className="flex flex-wrap justify-between items-center gap-2 px-4 py-2.5 bg-white/85 backdrop-blur-md rounded-2xl border border-white/80 shadow-xs">
                  <h2 className="font-bold text-neutral-700 flex items-center gap-2 text-sm">
                    Seus Itens <span className="bg-neutral-200/80 text-neutral-700 px-2 py-0.5 rounded-full text-xs">{items.length}</span>
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={organizeListWithAI}
                      disabled={isOrganizingList}
                      className="text-xs font-bold px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 border bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100 disabled:opacity-60"
                      id="btn-organize-ai"
                      title="Organizar todos os itens da lista nas categorias certas usando IA"
                    >
                      {isOrganizingList ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Sparkles size={13} />
                      )}
                      {isOrganizingList ? 'Organizando...' : 'Organizar com IA'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFillPricesMode(prev => !prev)}
                      className={`text-xs font-bold px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 border ${
                        fillPricesMode
                          ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                          : unpricedCount > 0
                            ? 'bg-orange-50 text-orange-600 border-orange-200 hover:bg-orange-100'
                            : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                      }`}
                      id="btn-toggle-fill-prices"
                    >
                      <DollarSign size={13} />
                      {fillPricesMode
                        ? 'Concluir Valores'
                        : unpricedCount > 0
                          ? `Colocar Valores (${unpricedCount})`
                          : 'Editar Valores'}
                    </button>
                    <button 
                      onClick={clearList}
                      className="text-sm text-neutral-400 hover:text-red-500 transition-colors flex items-center gap-1.5"
                    >
                      <RotateCcw size={14} /> Limpar
                    </button>
                  </div>
                </div>

                {fillPricesMode && (
                  <div className="bg-orange-50 border border-orange-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-orange-800">
                    <span className="font-semibold">
                      Digite o valor unitário ou por kg abaixo. Itens por kg só entram no total após informar o peso.
                    </span>
                    <button
                      type="button"
                      onClick={() => setFillPricesMode(false)}
                      className="font-bold text-orange-700 hover:text-orange-900 bg-white px-2.5 py-1 rounded-lg border border-orange-200 flex-shrink-0"
                    >
                      OK
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Items List (Grouped by Category) */}
            <div className="space-y-6 animate-fadeIn pb-16">
              {groupedItems.map((group) => {
                const categoryTotal = group.items.reduce((sum, item) => {
                  const multiplier = item.unitType === 'kg' ? 1 : (item.packageSize || 1);
                  const qty = Math.max(0, item.quantity || 0);
                  return sum + (item.price * qty * multiplier);
                }, 0);

                return (
                  <div key={group.id} className="space-y-3">
                    {/* Category Header */}
                    <div className="flex items-center justify-between px-3.5 py-2 bg-white/80 backdrop-blur-md rounded-xl border border-white/70 shadow-2xs">
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${group.dotColor}`} />
                        <h3 className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                          {group.name}
                        </h3>
                        <span className="bg-neutral-200/80 text-neutral-700 px-2 py-0.5 rounded-full text-[10px] font-bold">
                          {group.items.length}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-neutral-500">
                        Subtotal: <span className="text-neutral-800">{formatCurrency(categoryTotal)}</span>
                      </span>
                    </div>

                    {/* Category Items */}
                    <div className="space-y-3">
                      <AnimatePresence mode="popLayout">
                        {group.items.map((item) => {
                          const isEditing = editingItemId === item.id;
                          return (
                            <motion.div
                              key={item.id}
                              layout
                              initial={{ opacity: 0, y: 15, scale: 0.97 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.15 } }}
                              className={`group overflow-hidden rounded-2xl border transition-all ${
                                isEditing 
                                  ? 'bg-orange-50/50 border-orange-200 shadow-md p-0.5' 
                                  : `bg-white p-4 border-neutral-100 shadow-sm flex items-center gap-4 ${item.completed ? 'opacity-60 bg-neutral-50/50' : ''}`
                              }`}
                            >
                              {isEditing ? (
                                <form 
                                  onSubmit={(e) => { e.preventDefault(); saveEditedItem(item.id); }} 
                                  className="w-full bg-orange-50/20 p-5 rounded-2xl space-y-4"
                                  id={`edit-form-${item.id}`}
                                >
                                  <div className="text-xs font-bold text-orange-600 uppercase tracking-widest flex items-center gap-1.5 border-b border-orange-100/50 pb-2 mb-2">
                                    <Pencil size={13} /> Editando Item
                                  </div>
                                  
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                      <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Nome do Item</label>
                                      <input 
                                        type="text"
                                        value={editItemName}
                                        onChange={(e) => setEditItemName(e.target.value)}
                                        required
                                        className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl focus:ring-1 focus:ring-orange-500 text-sm font-semibold text-neutral-850 focus:outline-none"
                                      />
                                    </div>

                                    <div className="space-y-1">
                                      <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Marca / Tipo</label>
                                      <input 
                                        type="text"
                                        value={editItemBrand}
                                        onChange={(e) => setEditItemBrand(e.target.value)}
                                        placeholder="Ex: Tio João, Albany..."
                                        className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl focus:ring-1 focus:ring-orange-500 text-sm font-semibold text-neutral-850 focus:outline-none"
                                      />
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                                    <div className="space-y-1">
                                      <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Tipo de Medida</label>
                                      <div className="flex bg-neutral-100 p-0.5 rounded-xl gap-0.5">
                                        <button
                                          type="button"
                                          onClick={() => setEditItemUnitType('unit')}
                                          className={`flex-1 py-1 px-2 rounded-lg text-[10px] font-extrabold transition-all ${
                                            editItemUnitType === 'unit' 
                                              ? 'bg-white text-neutral-900 shadow-xs' 
                                              : 'text-neutral-500 hover:text-neutral-700'
                                          }`}
                                        >
                                          Unidade / Pct
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditItemUnitType('kg')}
                                          className={`flex-1 py-1 px-2 rounded-lg text-[10px] font-extrabold transition-all ${
                                            editItemUnitType === 'kg' 
                                              ? 'bg-white text-neutral-900 shadow-xs' 
                                              : 'text-neutral-500 hover:text-neutral-700'
                                          }`}
                                        >
                                          Peso (kg)
                                        </button>
                                      </div>
                                    </div>

                                    <div className="space-y-1">
                                      <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Categoria</label>
                                      <select
                                        value={editItemCategory}
                                        onChange={(e) => setEditItemCategory(e.target.value)}
                                        className="w-full px-3 py-1.5 bg-white border border-neutral-200 rounded-xl focus:ring-1 focus:ring-orange-500 text-xs font-semibold text-neutral-700 cursor-pointer focus:outline-none"
                                      >
                                        {CATEGORIES.map(cat => (
                                          <option key={cat.id} value={cat.id}>{cat.name}</option>
                                        ))}
                                      </select>
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="space-y-1">
                                      <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                                        {editItemUnitType === 'unit' ? 'Preço do Pct/Un.' : 'Preço por kg'}
                                      </label>
                                      <input 
                                        type="number"
                                        step="0.01"
                                        placeholder="0,00"
                                        value={editItemPrice}
                                        onChange={(e) => setEditItemPrice(e.target.value)}
                                        className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl focus:ring-1 focus:ring-orange-500 text-sm font-semibold text-neutral-850 focus:outline-none"
                                      />
                                    </div>

                                    {editItemUnitType === 'unit' ? (
                                      <>
                                        <div className="space-y-1">
                                          <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Itens por Pacote</label>
                                          <input 
                                            type="number"
                                            min="1"
                                            value={editItemPackageSize}
                                            onChange={(e) => setEditItemPackageSize(e.target.value)}
                                            className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl focus:ring-1 focus:ring-orange-500 text-sm font-semibold text-neutral-850 focus:outline-none"
                                          />
                                        </div>

                                        <div className="space-y-1">
                                          <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Qtd. Pacotes</label>
                                          <input 
                                            type="number"
                                            min="1"
                                            value={editItemQuantity}
                                            onChange={(e) => setEditItemQuantity(e.target.value)}
                                            className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl focus:ring-1 focus:ring-orange-500 text-sm font-semibold text-neutral-850 focus:outline-none"
                                          />
                                        </div>
                                      </>
                                    ) : (
                                      <div className="sm:col-span-2 space-y-1">
                                        <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Peso Total (kg) — opcional</label>
                                        <input 
                                          type="number"
                                          step="0.001"
                                          min="0"
                                          placeholder="Ex: 0.500"
                                          value={editItemQuantity}
                                          onChange={(e) => setEditItemQuantity(e.target.value)}
                                          className="w-full px-3 py-2 bg-white border border-neutral-200 rounded-xl focus:ring-1 focus:ring-orange-500 text-sm font-semibold text-neutral-850 focus:outline-none"
                                        />
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex gap-2 justify-end pt-2 border-t border-orange-100/50">
                                    <button
                                      type="button"
                                      onClick={cancelEditing}
                                      className="px-4 py-2 bg-neutral-100 text-neutral-600 font-bold rounded-xl hover:bg-neutral-200 transition-all text-xs"
                                      id={`btn-cancel-edit-item-${item.id}`}
                                    >
                                      Cancelar
                                    </button>
                                    <button
                                      type="submit"
                                      className="px-5 py-2 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-xl transition-all text-xs shadow-md shadow-orange-100"
                                      id={`btn-save-edit-item-${item.id}`}
                                    >
                                      Salvar
                                    </button>
                                  </div>
                                </form>
                              ) : (
                                <>
                                  <button 
                                    onClick={() => toggleComplete(item.id)}
                                    className={`flex-shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                                      item.completed 
                                        ? 'bg-green-500 border-green-500 text-white' 
                                        : 'border-neutral-200 hover:border-orange-500'
                                    }`}
                                  >
                                    {item.completed && <CheckCircle2 size={14} />}
                                  </button>

                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center flex-wrap gap-2">
                                      <h4 className={`font-bold truncate text-sm sm:text-base ${item.completed ? 'line-through text-neutral-400 font-medium' : 'text-neutral-800'}`}>
                                        {item.name}
                                      </h4>
                                      {item.brand && (
                                        <span className="text-[10px] font-bold px-1.5 py-0.5 bg-neutral-100 text-neutral-500 rounded-full uppercase tracking-wider">
                                          {item.brand}
                                        </span>
                                      )}
                                      {item.barcode && (
                                        <span
                                          className="text-[10px] font-mono text-neutral-400 bg-neutral-100/80 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1"
                                          title={`Código de barras: ${item.barcode}`}
                                        >
                                          <ScanBarcode size={10} /> {item.barcode}
                                        </span>
                                      )}
                                      {categorizingIds[item.id] && (
                                        <span className="text-[10px] font-bold text-purple-600 bg-purple-50 border border-purple-100 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1">
                                          <Loader2 size={10} className="animate-spin" /> IA...
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-400 mt-0.5">
                                      <button
                                        type="button"
                                        onClick={() => toggleItemUnitType(item.id)}
                                        className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md border transition-all ${
                                          item.unitType === 'kg'
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                            : 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'
                                        }`}
                                        title="Clique para alternar entre KG e UN"
                                      >
                                        {item.unitType === 'kg' ? 'KG' : 'UN'}
                                      </button>
                                      {item.unitType === 'kg' ? (
                                        inlineWeightEditId === item.id ? (
                                          <form
                                            onSubmit={(e) => {
                                              e.preventDefault();
                                              commitInlineWeightEdit(item.id);
                                            }}
                                            className="inline-flex items-center gap-1"
                                          >
                                            <div className="inline-flex items-center gap-1 bg-emerald-50 border border-emerald-300 rounded-lg px-1.5 py-0.5">
                                              <input
                                                type="text"
                                                inputMode="decimal"
                                                autoFocus
                                                placeholder="0,500"
                                                value={inlineWeightValue}
                                                onChange={(e) => setInlineWeightValue(e.target.value)}
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Escape') cancelInlineWeightEdit();
                                                }}
                                                className="w-14 bg-transparent text-right text-xs font-bold text-emerald-900 focus:outline-none"
                                                id={`input-inline-weight-${item.id}`}
                                              />
                                              <span className="text-[10px] font-bold text-emerald-600">kg</span>
                                            </div>
                                            <button
                                              type="submit"
                                              className="p-1 bg-emerald-600 text-white rounded-md hover:bg-emerald-700 transition-all"
                                              title="Salvar peso"
                                              id={`btn-save-inline-weight-${item.id}`}
                                            >
                                              <Check size={12} />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={cancelInlineWeightEdit}
                                              className="p-1 text-neutral-400 hover:text-neutral-600 rounded-md transition-all"
                                              title="Cancelar"
                                            >
                                              <X size={12} />
                                            </button>
                                          </form>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => startInlineWeightEdit(item)}
                                            className={`font-semibold transition-colors ${
                                              item.quantity > 0
                                                ? 'text-neutral-600 hover:text-emerald-700 underline decoration-dotted underline-offset-2'
                                                : 'text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-md border border-emerald-200 hover:bg-emerald-100'
                                            }`}
                                            title="Clique para informar ou alterar o peso em kg"
                                          >
                                            {item.quantity > 0
                                              ? `${item.quantity.toString().replace('.', ',')} kg`
                                              : 'Definir kg'}
                                          </button>
                                        )
                                      ) : (
                                        <span className="font-semibold text-neutral-500">
                                          {item.packageSize > 1
                                            ? `${item.quantity} ${item.quantity > 1 ? 'pacotes' : 'pacote'}`
                                            : `${item.quantity} un.`}
                                        </span>
                                      )}
                                      {item.unitType === 'unit' && item.packageSize > 1 && (
                                        <>
                                          <span>•</span>
                                          <span>c/ {item.packageSize} un.</span>
                                        </>
                                      )}
                                      <span>•</span>
                                      {item.price > 0 ? (
                                        <button
                                          type="button"
                                          onClick={() => startInlinePriceEdit(item)}
                                          className="hover:text-orange-600 transition-colors font-medium"
                                          title="Clique para alterar o valor"
                                        >
                                          {formatCurrency(item.price)}/{item.unitType === 'kg' ? 'kg' : 'un.'}
                                        </button>
                                      ) : (
                                        <span className="text-amber-600 font-semibold">Sem valor</span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="text-right flex-shrink-0">
                                    {fillPricesMode ? (
                                      <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5">
                                        {item.unitType === 'kg' && (
                                          <QuickWeightInput
                                            quantity={item.quantity}
                                            itemName={item.name}
                                            id={`input-fill-weight-${item.id}`}
                                            onChangeWeight={(val) => updateItemWeight(item.id, val)}
                                          />
                                        )}
                                        <QuickPriceInput
                                          price={item.price}
                                          itemName={item.name}
                                          id={`input-fill-price-${item.id}`}
                                          onChangePrice={(val) => updateItemPrice(item.id, val)}
                                        />
                                      </div>
                                    ) : inlinePriceEditId === item.id ? (
                                      <form
                                        onSubmit={(e) => {
                                          e.preventDefault();
                                          commitInlinePriceEdit(item.id);
                                        }}
                                        className="flex items-center gap-1"
                                      >
                                        <div className="flex items-center gap-1 bg-orange-50/70 border border-orange-300 rounded-xl px-2 py-1">
                                          <span className="text-[11px] font-bold text-orange-600">R$</span>
                                          <input
                                            type="text"
                                            inputMode="decimal"
                                            autoFocus
                                            placeholder="0,00"
                                            value={inlinePriceValue}
                                            onChange={(e) => setInlinePriceValue(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Escape') cancelInlinePriceEdit();
                                            }}
                                            className="w-16 bg-transparent text-right text-sm font-bold text-neutral-900 focus:outline-none"
                                            id={`input-inline-price-${item.id}`}
                                          />
                                        </div>
                                        <button
                                          type="submit"
                                          className="p-1.5 bg-orange-500 text-white rounded-lg hover:bg-orange-600 transition-all"
                                          title="Salvar valor"
                                          id={`btn-save-inline-price-${item.id}`}
                                        >
                                          <Check size={14} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={cancelInlinePriceEdit}
                                          className="p-1.5 text-neutral-400 hover:text-neutral-600 rounded-lg transition-all"
                                          title="Cancelar"
                                        >
                                          <X size={14} />
                                        </button>
                                      </form>
                                    ) : item.price > 0 ? (
                                      item.unitType === 'kg' && item.quantity <= 0 ? (
                                        <button
                                          type="button"
                                          onClick={() => startInlineWeightEdit(item)}
                                          className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1"
                                          title="Informe o peso em kg para contabilizar no total"
                                          id={`btn-add-inline-weight-${item.id}`}
                                        >
                                          <Plus size={12} /> Peso (kg)
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => startInlinePriceEdit(item)}
                                          className="text-right group/price hover:bg-orange-50/70 px-2 py-1 -my-1 rounded-xl transition-all"
                                          title="Clique para alterar o valor"
                                        >
                                          <div className={`font-bold text-sm sm:text-base ${item.completed ? 'text-neutral-400 line-through font-medium' : 'text-neutral-900 group-hover/price:text-orange-600'}`}>
                                            {formatCurrency(item.price * item.quantity * (item.unitType === 'kg' ? 1 : (item.packageSize || 1)))}
                                          </div>
                                          {item.unitType === 'unit' && item.packageSize > 1 && (
                                            <div className="text-[10px] text-neutral-400 font-medium">
                                              {formatCurrency(item.price * item.packageSize)}/pacote
                                            </div>
                                          )}
                                        </button>
                                      )
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => startInlinePriceEdit(item)}
                                        className="px-3 py-1.5 bg-orange-50 hover:bg-orange-100 text-orange-600 border border-orange-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1"
                                        id={`btn-add-inline-price-${item.id}`}
                                      >
                                        <Plus size={12} /> Valor
                                      </button>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-0.5 ml-1 flex-shrink-0">
                                    <button 
                                      onClick={() => startEditingItem(item)}
                                      className="p-1.5 text-neutral-350 hover:text-orange-500 hover:bg-orange-50 rounded-lg transition-all md:opacity-0 md:group-hover:opacity-100"
                                      aria-label="Editar item"
                                      title="Editar item"
                                      id={`btn-trigger-edit-item-${item.id}`}
                                    >
                                      <Pencil size={15} />
                                    </button>
                                    <button 
                                      onClick={() => removeItem(item.id)}
                                      className="p-1.5 text-neutral-350 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all md:opacity-0 md:group-hover:opacity-100"
                                      aria-label="Remover item"
                                      title="Excluir item"
                                      id={`btn-delete-item-${item.id}`}
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </div>
                                </>
                              )}
                            </motion.div>
                          );
                        })}
                      </AnimatePresence>
                    </div>
                  </div>
                );
              })}

              {items.length === 0 && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="text-center py-20 bg-white/85 backdrop-blur-md rounded-3xl border-2 border-dashed border-neutral-200/90 shadow-xs"
                >
                  <div className="text-neutral-300 mb-4 flex justify-center">
                    <ShoppingCart size={48} />
                  </div>
                  <p className="text-neutral-600 font-semibold">Sua lista está vazia.</p>
                  <p className="text-neutral-400 text-sm">Adicione itens para começar.</p>
                </motion.div>
              )}
            </div>

            {/* Resumo Gráfico por Categorias */}
            {items.length > 0 && chartData.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white p-6 rounded-3xl border border-neutral-100 shadow-sm mt-8 mb-24 animate-fadeIn"
              >
                <div className="flex items-center gap-2 mb-6">
                  <TrendingDown size={20} className="text-orange-500" />
                  <h3 className="font-bold text-neutral-800 text-lg">
                    Gastos por Categoria
                  </h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                  <div className="relative h-56 w-full flex items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={chartData}
                          cx="50%"
                          cy="50%"
                          innerRadius={65}
                          outerRadius={85}
                          paddingAngle={3}
                          dataKey="value"
                        >
                          {chartData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value: number) => [formatCurrency(value), 'Total']}
                          contentStyle={{
                            backgroundColor: '#fff',
                            border: '1px solid #e5e5e5',
                            borderRadius: '12px',
                            fontFamily: 'sans-serif',
                            fontSize: '12px',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.05)'
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider">Total</span>
                      <span className="text-lg font-black text-neutral-800">
                        {formatCurrency(grandTotal)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {chartData.map((entry, index) => {
                      const pct = ((entry.value / grandTotal) * 100).toFixed(1);
                      return (
                        <div key={index} className="flex items-center justify-between p-2.5 bg-neutral-50 border border-neutral-100 rounded-xl">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: entry.color }} />
                            <span className="text-xs font-bold text-neutral-600 truncate">{entry.name}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-black text-neutral-800">{formatCurrency(entry.value)}</span>
                            <span className="text-[10px] font-bold text-neutral-400 bg-neutral-200/40 px-1.5 py-0.5 rounded-md min-w-[42px] text-center">
                              {pct}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}
            </>
          )
        ) : (
          <div className="space-y-8">
            {/* Comparison Form */}
            <section className="bg-white rounded-3xl p-6 shadow-sm border border-neutral-100">
              <form onSubmit={addComparisonItem} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5 ml-1">
                    <TrendingDown size={12} /> Produto para Comparar
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Ex: Leite, Sabão em pó..."
                      value={newCompItemName}
                      onChange={(e) => setNewCompItemName(e.target.value)}
                      className="flex-1 px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                    />
                    <button
                      type="submit"
                      className="bg-neutral-900 text-white p-3 rounded-xl hover:bg-neutral-800 transition-all"
                    >
                      <Plus size={24} />
                    </button>
                  </div>
                </div>
              </form>
            </section>

            {/* Comparison List */}
            <div className="space-y-6">
              <AnimatePresence mode="popLayout">
                {comparisonItems.map((item) => {
                  const cheapestMarket = item.markets.length > 0 
                    ? [...item.markets].sort((a, b) => a.price - b.price)[0]
                    : null;

                  return (
                    <motion.div
                      key={item.id}
                      layout
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="bg-white rounded-3xl border border-neutral-100 shadow-sm overflow-hidden"
                    >
                      <div className="p-5 border-b border-neutral-50 flex justify-between items-center bg-neutral-50/50">
                        <h3 className="font-bold text-lg flex items-center gap-2">
                          <Package size={20} className="text-orange-500" />
                          {item.name}
                        </h3>
                        <button 
                          onClick={() => removeComparisonItem(item.id)}
                          className="text-neutral-300 hover:text-red-500 transition-colors"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>

                      <div className="p-5 space-y-4">
                        {/* Markets List */}
                        <div className="space-y-2">
                          {item.markets.map((market) => (
                            <div 
                              key={market.id} 
                              className={`flex items-center justify-between p-3 rounded-xl border transition-all ${
                                cheapestMarket?.id === market.id 
                                  ? 'bg-green-50 border-green-200' 
                                  : 'bg-neutral-50 border-neutral-100'
                              }`}
                            >
                              <div className="flex items-center gap-3">
                                <Store size={16} className="text-neutral-400" />
                                <span className="font-medium">{market.name}</span>
                                {cheapestMarket?.id === market.id && (
                                  <span className="bg-green-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full flex items-center gap-1 uppercase tracking-tighter">
                                    <Award size={10} /> Melhor Preço
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-4">
                                <span className={`font-bold ${cheapestMarket?.id === market.id ? 'text-green-600' : 'text-neutral-900'}`}>
                                  {formatCurrency(market.price)}
                                </span>
                                <button 
                                  onClick={() => removeMarketFromComparison(item.id, market.id)}
                                  className="text-neutral-300 hover:text-red-500"
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Add Market Form */}
                        <div className="pt-2">
                          <form 
                            onSubmit={(e) => {
                              e.preventDefault();
                              const form = e.currentTarget;
                              const name = (form.elements.namedItem('marketName') as HTMLInputElement).value;
                              const price = parseFloat((form.elements.namedItem('marketPrice') as HTMLInputElement).value);
                              addMarketToComparison(item.id, name, price);
                              form.reset();
                            }}
                            className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                          >
                            <input
                              name="marketName"
                              type="text"
                              placeholder="Mercado"
                              required
                              className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-lg text-sm focus:outline-none focus:border-orange-500"
                            />
                            <input
                              name="marketPrice"
                              type="number"
                              step="0.01"
                              placeholder="Preço"
                              required
                              className="px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-lg text-sm focus:outline-none focus:border-orange-500"
                            />
                            <button
                              type="submit"
                              className="bg-neutral-100 text-neutral-600 font-semibold py-2 rounded-lg text-sm hover:bg-orange-500 hover:text-white transition-all flex items-center justify-center gap-1"
                            >
                              <Plus size={14} /> Adicionar
                            </button>
                          </form>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              {comparisonItems.length === 0 && (
                <div className="text-center py-12 bg-white/85 backdrop-blur-md rounded-3xl border border-white/80 shadow-xs text-neutral-500">
                  <ArrowLeftRight size={48} className="mx-auto mb-4 opacity-30" />
                  <p className="font-medium">Adicione produtos para comparar preços entre mercados.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Total Summary (Only in List Tab and when viewing items) */}
        {activeTab === 'list' && viewState === 'items' && items.length > 0 && (
          <motion.div 
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="fixed bottom-8 left-4 right-4 max-w-2xl mx-auto bg-neutral-900 text-white p-6 rounded-3xl shadow-2xl shadow-neutral-400 flex items-center justify-between z-50"
          >
            <div>
              <p className="text-neutral-400 text-xs font-semibold uppercase tracking-widest mb-1">Total da Compra</p>
              <p className={`text-3xl font-bold ${
                activeList.budget && activeList.budget > 0 && grandTotal > activeList.budget
                  ? 'text-red-400'
                  : activeList.budget && activeList.budget > 0 && grandTotal / activeList.budget >= 0.8
                    ? 'text-amber-400'
                    : 'text-white'
              }`}>{formatCurrency(grandTotal)}</p>
              {activeList.budget && activeList.budget > 0 && (
                <p className={`text-xs font-semibold mt-1 flex items-center gap-1 ${
                  grandTotal > activeList.budget
                    ? 'text-red-400'
                    : grandTotal / activeList.budget >= 0.8
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                }`}>
                  <Wallet size={12} />
                  {grandTotal > activeList.budget
                    ? `Acima do orçamento de ${formatCurrency(activeList.budget)}`
                    : `Orçamento: ${formatCurrency(activeList.budget)}`}
                </p>
              )}
              {unpricedCount > 0 && (
                <p className="text-orange-400 text-xs font-semibold mt-1">
                  {unpricedCount} {unpricedCount === 1 ? 'produto ainda sem valor' : 'produtos ainda sem valor'}
                </p>
              )}
              {unweightedKgWithPriceCount > 0 && (
                <p className="text-emerald-400 text-xs font-semibold mt-1">
                  {unweightedKgWithPriceCount} {unweightedKgWithPriceCount === 1 ? 'item em kg aguardando peso' : 'itens em kg aguardando peso'}
                </p>
              )}
            </div>
            {unpricedCount > 0 || unweightedKgWithPriceCount > 0 ? (
              <button
                type="button"
                onClick={() => setFillPricesMode(prev => !prev)}
                className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-3 rounded-2xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-lg"
              >
                <DollarSign size={16} />
                {fillPricesMode ? 'Concluir' : unpricedCount > 0 ? 'Colocar Valores' : 'Informar Pesos'}
              </button>
            ) : (
              <div className="bg-white/10 p-3 rounded-2xl">
                <ShoppingCart size={24} className="text-orange-400" />
              </div>
            )}
          </motion.div>
        )}
      </div>
    </div>
  );
}
