import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  Trash2, 
  Pencil, 
  Store, 
  X,
  Calendar,
  Wallet,
  AlertTriangle,
  CheckCircle2
} from 'lucide-react';

interface ShoppingItem {
  id: string;
  name: string;
  brand?: string;
  price: number;
  quantity: number;
  packageSize: number;
  unitType: 'unit' | 'kg';
  category: string;
  completed: boolean;
}

interface ShoppingList {
  id: string;
  name: string;
  items: ShoppingItem[];
  supermarketName?: string;
  createdAt?: string;
  budget?: number;
}

interface ListsDashboardProps {
  lists: ShoppingList[];
  activeListId: string;
  setActiveListId: (id: string) => void;
  setViewState: (state: 'dashboard' | 'items') => void;
  setShowNewListModal: (show: boolean) => void;
  setRenameListId: (id: string) => void;
  setRenameListName: (name: string) => void;
  setShowRenameModal: (show: boolean) => void;
  deleteList: (id: string) => void;
  onUpdateListBudget: (id: string, budget?: number) => void;
  formatCurrency: (val: number) => string;
}

export const ListsDashboard: React.FC<ListsDashboardProps> = ({
  lists,
  activeListId,
  setActiveListId,
  setViewState,
  setShowNewListModal,
  setRenameListId,
  setRenameListName,
  setShowRenameModal,
  deleteList,
  onUpdateListBudget,
  formatCurrency
}) => {
  const [listSearchQuery, setListSearchQuery] = useState('');
  const [budgetModalList, setBudgetModalList] = useState<ShoppingList | null>(null);
  const [budgetInputValue, setBudgetInputValue] = useState('');

  const openBudgetModal = (list: ShoppingList) => {
    setBudgetModalList(list);
    setBudgetInputValue(list.budget && list.budget > 0 ? list.budget.toFixed(2).replace('.', ',') : '');
  };

  const handleSaveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!budgetModalList) return;
    const normalized = budgetInputValue.replace(',', '.').replace(/[^0-9.]/g, '');
    const parsed = parseFloat(normalized);
    onUpdateListBudget(budgetModalList.id, !isNaN(parsed) && parsed > 0 ? parsed : undefined);
    setBudgetModalList(null);
    setBudgetInputValue('');
  };

  const handleRemoveBudget = () => {
    if (!budgetModalList) return;
    onUpdateListBudget(budgetModalList.id, undefined);
    setBudgetModalList(null);
    setBudgetInputValue('');
  };

  // Global aggregate stats
  const stats = useMemo(() => {
    const totalLists = lists.length;
    let totalItems = 0;
    let completedItems = 0;
    let totalValue = 0;
    let totalBudget = 0;
    let overBudgetCount = 0;
    let nearBudgetCount = 0;

    lists.forEach(list => {
      totalItems += list.items.length;
      completedItems += list.items.filter(i => i.completed).length;
      let thisListTotal = 0;
      list.items.forEach(item => {
        const multiplier = item.unitType === 'kg' ? 1 : (item.packageSize || 1);
        const qty = Math.max(0, item.quantity || 0);
        thisListTotal += (item.price * qty * multiplier);
      });
      totalValue += thisListTotal;
      if (list.budget && list.budget > 0) {
        totalBudget += list.budget;
        const ratio = thisListTotal / list.budget;
        if (ratio > 1) overBudgetCount++;
        else if (ratio >= 0.8) nearBudgetCount++;
      }
    });

    return {
      totalLists,
      totalItems,
      completedItems,
      totalValue,
      totalBudget,
      overBudgetCount,
      nearBudgetCount
    };
  }, [lists]);

  // List searches
  const filteredLists = useMemo(() => {
    if (!listSearchQuery.trim()) return lists;
    const query = listSearchQuery.toLowerCase();
    return lists.filter(list => 
      list.name.toLowerCase().includes(query) || 
      (list.supermarketName && list.supermarketName.toLowerCase().includes(query))
    );
  }, [lists, listSearchQuery]);

  const formatDate = (isoString?: string) => {
    if (!isoString) return 'Data não disponível';
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return 'Formatado recentemente';
    return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  return (
    <div className="space-y-8 animate-fadeIn" id="lists-dashboard-main-container">
      {/* Overview Cards Panel */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4" id="lists-kpis-grid">
        <div className="bg-white p-5 rounded-2xl border border-neutral-100 shadow-sm" id="kpi-total-lists">
          <div className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider">Total de Listas</div>
          <div className="text-xl md:text-2xl font-black text-neutral-800 mt-1">{stats.totalLists}</div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-neutral-100 shadow-sm" id="kpi-total-items">
          <div className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider">Itens Salvos</div>
          <div className="text-xl md:text-2xl font-black text-neutral-800 mt-1">
            {stats.completedItems}/{stats.totalItems}
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-neutral-100 shadow-sm col-span-2" id="kpi-estimated-budget">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider">Total Acumulado de todas as Listas</div>
            {(stats.overBudgetCount > 0 || stats.nearBudgetCount > 0) && (
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                stats.overBudgetCount > 0
                  ? 'bg-red-100 text-red-700'
                  : 'bg-amber-100 text-amber-700'
              }`}>
                <AlertTriangle size={10} />
                {stats.overBudgetCount > 0
                  ? `${stats.overBudgetCount} acima do orçamento`
                  : `${stats.nearBudgetCount} perto do limite`}
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-2 mt-1 flex-wrap">
            <div className="text-xl md:text-2xl font-black text-orange-600">{formatCurrency(stats.totalValue)}</div>
            {stats.totalBudget > 0 && (
              <div className="text-xs font-bold text-neutral-400">
                / Orçamentos: {formatCurrency(stats.totalBudget)}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Control Actions & Searching */}
      <div className="flex flex-col sm:flex-row gap-4 items-center justify-between" id="dashboard-controls">
        <div className="relative w-full sm:max-w-xs" id="dashboard-search-container">
          <input
            type="text"
            placeholder="Buscar listas por nome ou mercado..."
            value={listSearchQuery}
            onChange={(e) => setListSearchQuery(e.target.value)}
            className="w-full pl-4 pr-10 py-3 bg-white border border-neutral-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all text-sm font-semibold text-neutral-800 shadow-sm"
            id="input-busca-listas"
          />
          {listSearchQuery && (
            <button 
              onClick={() => setListSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
              id="btn-clear-search-listas"
              type="button"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setShowNewListModal(true);
          }}
          className="w-full sm:w-auto bg-orange-500 text-white hover:bg-orange-600 active:scale-[0.98] font-bold px-6 py-3.5 rounded-2xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-orange-100"
          id="btn-novalista-dashboard"
        >
          <Plus size={18} /> Criar Nova Lista
        </button>
      </div>

      {/* Grid displaying different lists */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" id="lists-cards-grid">
        <AnimatePresence mode="popLayout">
          {filteredLists.map((list) => {
            const itemCount = list.items.length;
            const completedCount = list.items.filter(i => i.completed).length;
            
            // Calculate total for this specific list
            const listTotal = list.items.reduce((sum, item) => {
              const multiplier = item.unitType === 'kg' ? 1 : (item.packageSize || 1);
              const qty = Math.max(0, item.quantity || 0);
              return sum + (item.price * qty * multiplier);
            }, 0);

            // Progress percentage
            const pct = itemCount > 0 ? (completedCount / itemCount) * 100 : 0;

            const isSelectedActive = list.id === activeListId;
            const hasBudget = Boolean(list.budget && list.budget > 0);
            const budgetValue = list.budget || 0;
            const budgetRatio = hasBudget ? listTotal / budgetValue : 0;
            const budgetPct = hasBudget ? Math.min(100, Math.round(budgetRatio * 100)) : 0;
            const isOverBudget = hasBudget && listTotal > budgetValue;
            const isNearBudget = hasBudget && !isOverBudget && budgetRatio >= 0.8;
            const budgetRemaining = budgetValue - listTotal;

            return (
              <motion.div
                key={list.id}
                layoutId={`list-card-${list.id}`}
                onClick={() => {
                  setActiveListId(list.id);
                  setViewState('items');
                }}
                className={`group bg-white rounded-3xl border shadow-xs hover:shadow-md transition-all p-6 relative cursor-pointer flex flex-col justify-between min-h-[220px] ${
                  isOverBudget
                    ? 'border-red-300 hover:border-red-400 bg-gradient-to-br from-white to-red-50/30'
                    : isNearBudget
                      ? 'border-amber-300 hover:border-amber-400 bg-gradient-to-br from-white to-amber-50/30'
                      : isSelectedActive 
                        ? 'border-orange-200/90 hover:border-orange-300 bg-gradient-to-br from-white to-orange-50/5' 
                        : 'border-neutral-100/90 hover:border-orange-100'
                }`}
                id={`card-list-${list.id}`}
              >
                {/* Visual selected or alert highlight bar */}
                {(isOverBudget || isNearBudget || isSelectedActive) && (
                  <div className={`absolute top-0 left-0 right-0 h-1.5 rounded-t-3xl ${
                    isOverBudget
                      ? 'bg-red-500'
                      : isNearBudget
                        ? 'bg-amber-500'
                        : 'bg-orange-500'
                  }`} />
                )}

                <div>
                  {/* Title & Operations */}
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h4 className="font-extrabold text-neutral-800 text-base group-hover:text-orange-600 transition-colors uppercase tracking-tight line-clamp-1" title={list.name}>
                      {list.name}
                    </h4>
                    
                    <div 
                      className="flex items-center gap-0.5 opacity-90 sm:opacity-60 group-hover:opacity-100 transition-opacity" 
                      onClick={(e) => e.stopPropagation()}
                      id={`actions-list-dash-${list.id}`}
                    >
                      <button
                        type="button"
                        onClick={() => openBudgetModal(list)}
                        className={`p-1.5 rounded-lg transition-all ${
                          hasBudget
                            ? isOverBudget
                              ? 'text-red-500 hover:bg-red-50'
                              : isNearBudget
                                ? 'text-amber-500 hover:bg-amber-50'
                                : 'text-emerald-600 hover:bg-emerald-50'
                            : 'text-neutral-400 hover:text-orange-500 hover:bg-orange-50'
                        }`}
                        title="Definir Orçamento"
                        id={`btn-budget-list-dash-${list.id}`}
                      >
                        <Wallet size={14} />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setRenameListId(list.id);
                          setRenameListName(list.name);
                          setShowRenameModal(true);
                        }}
                        className="p-1.5 text-neutral-400 hover:text-orange-500 hover:bg-orange-50 rounded-lg transition-all"
                        title="Editar Nome da Lista"
                        id={`btn-renomear-list-dash-${list.id}`}
                      >
                        <Pencil size={14} />
                      </button>
                      
                      <button
                        type="button"
                        onClick={() => deleteList(list.id)}
                        className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                        title="Excluir Lista"
                        id={`btn-excluir-list-dash-${list.id}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Store Name displaying standard supermarket */}
                  {list.supermarketName ? (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-500 mb-4" id={`supermarket-label-dash-${list.id}`}>
                      <Store size={13} className="text-neutral-400 flex-shrink-0" />
                      <span className="truncate">{list.supermarketName}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-xs text-neutral-300 italic mb-4" id={`supermarket-empty-label-dash-${list.id}`}>
                      <Store size={13} className="text-neutral-300 flex-shrink-0" />
                      <span>Sem mercado definido</span>
                    </div>
                  )}
                </div>

                <div className="space-y-3.5">
                  {/* Items progress section */}
                  <div className="space-y-1 w-full" id={`progress-section-${list.id}`}>
                    <div className="flex justify-between items-center text-[10px] font-black text-neutral-400 tracking-wider">
                      <span>PROGRESSO</span>
                      <span>{completedCount}/{itemCount} {itemCount === 1 ? 'ITEM' : 'ITENS'}</span>
                    </div>
                    <div className="w-full h-2 bg-neutral-100 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all duration-300 ${
                          pct === 100 ? 'bg-green-500' : 'bg-orange-500'
                        }`} 
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Budget Progress & Alert section */}
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      openBudgetModal(list);
                    }}
                    className="w-full"
                    id={`budget-section-${list.id}`}
                  >
                    {hasBudget ? (
                      <div className={`p-2.5 rounded-2xl border transition-all hover:shadow-xs ${
                        isOverBudget
                          ? 'bg-red-50/80 border-red-200'
                          : isNearBudget
                            ? 'bg-amber-50/80 border-amber-200'
                            : 'bg-emerald-50/60 border-emerald-200/80'
                      }`}>
                        <div className="flex justify-between items-center text-[10px] font-black tracking-wider mb-1.5 gap-1">
                          <span className={`flex items-center gap-1 ${
                            isOverBudget
                              ? 'text-red-700'
                              : isNearBudget
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}>
                            {isOverBudget ? (
                              <>
                                <AlertTriangle size={11} /> ORÇAMENTO ESTOURADO
                              </>
                            ) : isNearBudget ? (
                              <>
                                <AlertTriangle size={11} /> PRÓXIMO DO LIMITE ({Math.round(budgetRatio * 100)}%)
                              </>
                            ) : (
                              <>
                                <CheckCircle2 size={11} /> ORÇAMENTO ({Math.round(budgetRatio * 100)}%)
                              </>
                            )}
                          </span>
                          <span className="text-neutral-600 font-bold flex-shrink-0">
                            {formatCurrency(budgetValue)}
                          </span>
                        </div>
                        <div className="w-full h-2 bg-white/80 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isOverBudget
                                ? 'bg-red-500'
                                : isNearBudget
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                            }`}
                            style={{ width: `${budgetPct}%` }}
                          />
                        </div>
                        <div className={`text-[11px] font-bold mt-1.5 flex items-center justify-between ${
                          isOverBudget
                            ? 'text-red-700'
                            : isNearBudget
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}>
                          <span>
                            {isOverBudget
                              ? `Excedeu ${formatCurrency(Math.abs(budgetRemaining))}`
                              : `Restam ${formatCurrency(budgetRemaining)}`}
                          </span>
                          <span className="text-[10px] underline opacity-75">Editar</span>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openBudgetModal(list);
                        }}
                        className="w-full py-2 px-3 rounded-xl border border-dashed border-neutral-200 hover:border-orange-300 bg-neutral-50/70 hover:bg-orange-50/60 text-neutral-500 hover:text-orange-600 text-[11px] font-bold transition-all flex items-center justify-center gap-1.5"
                        id={`btn-set-budget-${list.id}`}
                      >
                        <Wallet size={12} /> Definir Orçamento
                      </button>
                    )}
                  </div>

                  {/* Foot total overview */}
                  <div className="flex justify-between items-center pt-2.5 border-t border-neutral-100/70" id={`card-footer-dash-${list.id}`}>
                    <div className="flex items-center gap-1 text-[11px] font-bold text-neutral-400">
                      <Calendar size={11} className="text-neutral-400" />
                      <span>{formatDate(list.createdAt)}</span>
                    </div>
                    <div className={`font-extrabold text-base ${
                      isOverBudget ? 'text-red-600' : isNearBudget ? 'text-amber-600' : 'text-neutral-800'
                    }`}>
                      {formatCurrency(listTotal)}
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {/* Create new list action trigger box */}
        <motion.div
          onClick={() => {
            setShowNewListModal(true);
          }}
          className="group bg-white/75 backdrop-blur-sm rounded-3xl border-2 border-dashed border-neutral-300 hover:border-orange-300 hover:bg-white cursor-pointer transition-all p-6 flex flex-col items-center justify-center text-center space-y-3 min-h-[220px]"
          id="btn-novalista-card-dashed"
        >
          <div className="p-3 bg-white border border-neutral-200 text-neutral-400 group-hover:bg-orange-50 group-hover:text-orange-500 group-hover:border-orange-100 rounded-full transition-all shadow-xs">
            <Plus size={24} />
          </div>
          <div>
            <h4 className="font-bold text-sm text-neutral-700 group-hover:text-orange-600 transition-colors">Criar Nova Lista</h4>
            <p className="text-xs text-neutral-500 mt-1 max-w-[200px]">Crie listas exclusivas para lojas, supermercados ou eventos</p>
          </div>
        </motion.div>
      </div>

      {/* Budget Modal */}
      <AnimatePresence>
        {budgetModalList && (
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={() => setBudgetModalList(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-7 max-w-sm w-full shadow-2xl relative"
              id="modal-orcamento-lista"
            >
              <button
                type="button"
                onClick={() => setBudgetModalList(null)}
                className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-600"
                id="btn-close-orcamento"
              >
                <X size={22} />
              </button>

              <div className="text-center mb-5">
                <div className="w-14 h-14 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center mx-auto mb-3">
                  <Wallet size={28} />
                </div>
                <h2 className="text-xl font-bold text-neutral-900">Orçamento da Lista</h2>
                <p className="text-neutral-500 text-xs mt-1">
                  Defina o limite máximo de gastos para <span className="font-bold text-neutral-700">"{budgetModalList.name}"</span>
                </p>
              </div>

              <form onSubmit={handleSaveBudget} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block ml-1">
                    Valor Máximo (R$)
                  </label>
                  <div className="flex items-center gap-2 px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl focus-within:ring-2 focus-within:ring-orange-500/20 focus-within:border-orange-500">
                    <span className="text-sm font-bold text-neutral-400">R$</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      placeholder="Ex: 350,00"
                      value={budgetInputValue}
                      onChange={(e) => setBudgetInputValue(e.target.value)}
                      className="flex-1 bg-transparent text-base font-bold text-neutral-900 focus:outline-none"
                      id="input-valor-orcamento"
                    />
                  </div>
                </div>

                {/* Quick budget presets */}
                <div className="flex flex-wrap gap-1.5">
                  {[100, 200, 350, 500, 800].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBudgetInputValue(preset.toFixed(2).replace('.', ','))}
                      className="px-2.5 py-1 bg-neutral-100 hover:bg-orange-50 text-neutral-600 hover:text-orange-600 rounded-lg text-xs font-bold transition-all"
                    >
                      R$ {preset}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setBudgetModalList(null)}
                      className="flex-1 py-3 bg-neutral-100 text-neutral-600 font-bold rounded-xl hover:bg-neutral-200 transition-all text-sm"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="flex-1 py-3 bg-neutral-900 text-white font-bold rounded-xl hover:bg-neutral-800 transition-all text-sm"
                      id="btn-salvar-orcamento"
                    >
                      Salvar
                    </button>
                  </div>
                  {budgetModalList.budget && budgetModalList.budget > 0 && (
                    <button
                      type="button"
                      onClick={handleRemoveBudget}
                      className="w-full py-2.5 text-red-600 hover:bg-red-50 font-bold rounded-xl transition-all text-xs"
                      id="btn-remover-orcamento"
                    >
                      Remover Orçamento
                    </button>
                  )}
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
