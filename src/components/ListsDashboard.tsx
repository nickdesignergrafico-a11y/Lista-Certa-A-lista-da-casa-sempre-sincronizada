import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  Trash2, 
  Pencil, 
  Store, 
  X,
  Calendar,
  ListChecks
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
  formatCurrency
}) => {
  const [listSearchQuery, setListSearchQuery] = useState('');

  // Global aggregate stats
  const stats = useMemo(() => {
    const totalLists = lists.length;
    let totalItems = 0;
    let completedItems = 0;
    let totalValue = 0;

    lists.forEach(list => {
      totalItems += list.items.length;
      completedItems += list.items.filter(i => i.completed).length;
      list.items.forEach(item => {
        const multiplier = item.unitType === 'kg' ? 1 : (item.packageSize || 1);
        totalValue += (item.price * item.quantity * multiplier);
      });
    });

    return {
      totalLists,
      totalItems,
      completedItems,
      totalValue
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
          <div className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider">Total Acumulado de todas as Listas</div>
          <div className="text-xl md:text-2xl font-black text-orange-600 mt-1">{formatCurrency(stats.totalValue)}</div>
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
              return sum + (item.price * item.quantity * multiplier);
            }, 0);

            // Progress percentage
            const pct = itemCount > 0 ? (completedCount / itemCount) * 100 : 0;

            const isSelectedActive = list.id === activeListId;

            return (
              <motion.div
                key={list.id}
                layoutId={`list-card-${list.id}`}
                onClick={() => {
                  setActiveListId(list.id);
                  setViewState('items');
                }}
                className={`group bg-white rounded-3xl border shadow-xs hover:shadow-md transition-all p-6 relative cursor-pointer flex flex-col justify-between min-h-[190px] ${
                  isSelectedActive 
                    ? 'border-orange-200/90 hover:border-orange-300 bg-gradient-to-br from-white to-orange-50/5' 
                    : 'border-neutral-100/90 hover:border-orange-100'
                }`}
                id={`card-list-${list.id}`}
              >
                {/* Visual selected highlight bar */}
                {isSelectedActive && (
                  <div className="absolute top-0 left-0 right-0 h-1.5 bg-orange-500 rounded-t-3xl" />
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

                <div className="space-y-4">
                  {/* Progress section */}
                  <div className="space-y-1 w-full" id={`progress-section-${list.id}`}>
                    <div className="flex justify-between items-center text-[10px] font-black text-neutral-400 tracking-wider">
                      <span>PROGRESSO</span>
                      <span>{completedCount}/{itemCount} {itemCount === 1 ? 'ITEM' : 'ITENS'}</span>
                    </div>
                    <div className="w-full h-2 bg-neutral-150/70 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all duration-300 ${
                          pct === 100 ? 'bg-green-500' : 'bg-orange-500'
                        }`} 
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Foot total overview */}
                  <div className="flex justify-between items-center pt-2.5 border-t border-neutral-100/70" id={`card-footer-dash-${list.id}`}>
                    <div className="flex items-center gap-1 text-[11px] font-bold text-neutral-400">
                      <Calendar size={11} className="text-neutral-400" />
                      <span>{formatDate(list.createdAt)}</span>
                    </div>
                    <div className="font-extrabold text-neutral-800 text-base">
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
          className="group bg-neutral-50/55 rounded-3xl border-2 border-dashed border-neutral-250 hover:border-orange-300 hover:bg-orange-50/10 cursor-pointer transition-all p-6 flex flex-col items-center justify-center text-center space-y-3 min-h-[190px]"
          id="btn-novalista-card-dashed"
        >
          <div className="p-3 bg-white border border-neutral-200 text-neutral-400 group-hover:bg-orange-50 group-hover:text-orange-500 group-hover:border-orange-100 rounded-full transition-all shadow-xs">
            <Plus size={24} />
          </div>
          <div>
            <h4 className="font-bold text-sm text-neutral-600 group-hover:text-orange-600 transition-colors">Criar Nova Lista</h4>
            <p className="text-xs text-neutral-400 mt-1 max-w-[200px]">Crie listas exclusivas para lojas, supermercados ou eventos</p>
          </div>
        </motion.div>
      </div>
    </div>
  );
};
