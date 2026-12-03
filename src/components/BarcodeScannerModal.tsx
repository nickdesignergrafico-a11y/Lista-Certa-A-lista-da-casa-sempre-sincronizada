import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  X,
  ScanBarcode,
  Camera,
  Flashlight,
  SwitchCamera,
  ImagePlus,
  Search,
  Check,
  Loader2,
  Package,
  Award,
  Tag,
  DollarSign,
  Hash,
  ShoppingCart,
  TrendingDown,
  RotateCcw,
  Plus,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { categorizeProductsWithAI } from '../utils/aiCategorize';

export interface ScannedProductInput {
  name: string;
  brand?: string;
  price: number;
  quantity: number;
  packageSize: number;
  unitType: 'unit' | 'kg';
  category: string;
  barcode?: string;
}

interface CategoryOption {
  id: string;
  name: string;
  dotColor: string;
}

interface CatalogEntry {
  name: string;
  brand?: string;
  category: string;
  lastPrice?: number;
  unitType?: 'unit' | 'kg';
  packageSize?: number;
  imageUrl?: string;
  updatedAt: string;
}

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: CategoryOption[];
  defaultCategory: string;
  autoCategorizeAI?: boolean;
  cloudCatalog?: Record<string, CatalogEntry>;
  onSaveCatalogEntry?: (barcode: string, entry: CatalogEntry) => void;
  onAddItem: (item: ScannedProductInput) => void;
}

const CATALOG_STORAGE_KEY = 'shopping-barcode-catalog';

const loadCatalog = (): Record<string, CatalogEntry> => {
  try {
    const raw = localStorage.getItem(CATALOG_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const saveToCatalog = (barcode: string, entry: CatalogEntry) => {
  try {
    const catalog = loadCatalog();
    catalog[barcode] = entry;
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(catalog));
  } catch {
    // ignore storage quota errors
  }
};

const playScanBeep = () => {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1200, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    setTimeout(() => ctx.close().catch(() => {}), 200);
  } catch {
    // ignore audio errors
  }
};

const UMBRELLA_OFF_TAGS = new Set([
  'en:plant-based-foods-and-beverages',
  'en:plant-based-foods',
  'en:foods-and-beverages',
  'en:foods',
  'en:groceries',
]);

const inferCategory = (tags: string[] = [], name = '', fallback = 'mercearia'): string => {
  const filteredTags = tags.filter((t) => !UMBRELLA_OFF_TAGS.has(t.toLowerCase()));
  const haystack = `${filteredTags.join(' ')} ${name}`.toLowerCase();

  if (/(hygiene|higiene|cosmetic|shampoo|xampu|conditioner|condicionador|toothpaste|pasta de dente|creme dental|sabonete|soap|deodorant|desodorante|fralda|absorvente|papel higienico|papel higiênico)/.test(haystack)) {
    return 'higiene';
  }
  if (/(clean|limpeza|detergent|detergente|sabao|sabão|laundry|amaciante|desinfetante|disinfectant|agua sanitaria|água sanitária|esponja|alvejante|multiuso)/.test(haystack)) {
    return 'limpeza';
  }
  if (/(meat|carne|poultry|frango|beef|bovino|pork|suino|suíno|fish|peixe|seafood|sausage|linguiça|linguica|salsicha|ham|presunto|bacon|frios|charcuterie)/.test(haystack)) {
    return 'carnes';
  }
  if (/(fruit|fruta|vegetable|verdura|legume|hortifruti|produce|salad|alface|tomate|banana|maca|maçã|batata|cebola)/.test(haystack)) {
    return 'hortifruti';
  }
  if (/(oleo|óleo|azeite|cooking-oil|vegetable-oil|soybean-oil|olive-oil|arroz|rice|feijao|feijão|bean|macarrao|macarrão|pasta|bread|pao|pão|chocolate|cereal|flour|farinha|sugar|acucar|açúcar|molho|sauce|biscoito|bolacha)/.test(haystack)) {
    return 'mercearia';
  }
  if (/(\bbebida\b|\bbebidas\b|\brefrigerante\b|\brefrigerantes\b|\bsuco\b|\bsucos\b|\bjuice\b|\bwater\b|\bagua\b|\bágua\b|\bcerveja\b|\bbeer\b|\bwine\b|\bvinho\b|\benergetico\b|\benergético\b|\bsoda\b|\bsodas\b|\bsoft-drinks\b|\bleite\b|\bmilk\b|\bbeverages\b|\bdrinks\b)/.test(haystack)) {
    return 'bebidas';
  }
  if (/(food|alimento|grocery|mercearia|snack|cafe|café|coffee|tea|cha|chá)/.test(haystack)) {
    return 'mercearia';
  }

  return fallback || 'mercearia';
};

interface LookupResult {
  found: boolean;
  source: 'local' | 'online' | 'none';
  name: string;
  brand: string;
  category: string;
  rawTags?: string[];
  imageUrl?: string;
  lastPrice?: number;
  unitType?: 'unit' | 'kg';
  packageSize?: number;
}

const lookupBarcodeProduct = async (
  code: string,
  defaultCategory: string,
  cloudCatalog?: Record<string, CatalogEntry>
): Promise<LookupResult> => {
  const safeKey = code.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  const localHit = cloudCatalog !== undefined
    ? (cloudCatalog[safeKey] || cloudCatalog[code])
    : loadCatalog()[code];

  if (localHit && localHit.name) {
    return {
      found: true,
      source: 'local',
      name: localHit.name,
      brand: localHit.brand || '',
      category: localHit.category || defaultCategory,
      imageUrl: localHit.imageUrl,
      lastPrice: localHit.lastPrice,
      unitType: localHit.unitType || 'unit',
      packageSize: localHit.packageSize || 1,
    };
  }

  if (!navigator.onLine) {
    return {
      found: false,
      source: 'none',
      name: '',
      brand: '',
      category: defaultCategory,
    };
  }

  const endpoints = [
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_pt,generic_name,generic_name_pt,brands,categories_tags,quantity,image_front_small_url,image_url`,
    `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_pt,generic_name,generic_name_pt,brands,categories_tags,quantity,image_front_small_url,image_url`,
    `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_pt,generic_name,generic_name_pt,brands,categories_tags,quantity,image_front_small_url,image_url`,
  ];

  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, { signal: controller.signal });
      window.clearTimeout(timeoutId);

      if (!res.ok) continue;
      const data = await res.json();
      if (data && data.status === 1 && data.product) {
        const p = data.product;
        const rawName = (p.product_name_pt || p.product_name || p.generic_name_pt || p.generic_name || '').trim();
        const rawBrand = (p.brands || '').split(',')[0]?.trim() || '';
        const qtyLabel = (p.quantity || '').trim();
        const displayName = rawName && qtyLabel && !rawName.toLowerCase().includes(qtyLabel.toLowerCase())
          ? `${rawName} (${qtyLabel})`
          : rawName;

        const inferredCategory = url.includes('openbeautyfacts')
          ? 'higiene'
          : inferCategory(p.categories_tags || [], rawName, defaultCategory);

        if (displayName || rawBrand) {
          return {
            found: true,
            source: 'online',
            name: displayName || rawBrand,
            brand: rawBrand,
            category: inferredCategory,
            rawTags: Array.isArray(p.categories_tags) ? p.categories_tags.slice(0, 8) : undefined,
            imageUrl: p.image_front_small_url || p.image_url,
          };
        }
      }
    } catch {
      // try next endpoint
    }
  }

  return {
    found: false,
    source: 'none',
    name: '',
    brand: '',
    category: defaultCategory,
  };
};

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  categories,
  defaultCategory,
  autoCategorizeAI = true,
  cloudCatalog,
  onSaveCatalogEntry,
  onAddItem,
}) => {
  const [step, setStep] = useState<'scan' | 'loading' | 'review'>('scan');
  const [scannedCode, setScannedCode] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceIndex, setSelectedDeviceIndex] = useState(0);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Product review form fields
  const [lookupSource, setLookupSource] = useState<'local' | 'online' | 'none'>('none');
  const [productImage, setProductImage] = useState<string | undefined>(undefined);
  const [itemName, setItemName] = useState('');
  const [itemBrand, setItemBrand] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemQuantity, setItemQuantity] = useState('1');
  const [itemPackageSize, setItemPackageSize] = useState('1');
  const [itemUnitType, setItemUnitType] = useState<'unit' | 'kg'>('unit');
  const [itemCategory, setItemCategory] = useState(defaultCategory || 'mercearia');
  const [userPickedCategory, setUserPickedCategory] = useState(false);
  const [userPickedUnitType, setUserPickedUnitType] = useState(false);
  const [userEditedQuantity, setUserEditedQuantity] = useState(false);
  const [aiCategorized, setAiCategorized] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isClassifying, setIsClassifying] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const readerRef = useRef<BrowserMultiFormatReader | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const processingCodeRef = useRef(false);

  const stopCamera = useCallback(() => {
    try {
      controlsRef.current?.stop();
    } catch {
      // ignore
    }
    controlsRef.current = null;
    try {
      BrowserMultiFormatReader.releaseAllStreams();
    } catch {
      // ignore
    }
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const handleBarcodeDetected = useCallback(async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code || processingCodeRef.current) return;
    processingCodeRef.current = true;

    playScanBeep();
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(80);
      } catch {
        // ignore
      }
    }

    stopCamera();
    setScannedCode(code);
    setStep('loading');
    setAiCategorized(false);
    setAiError(null);
    setUserPickedCategory(false);
    setUserPickedUnitType(false);
    setUserEditedQuantity(false);

    const result = await lookupBarcodeProduct(code, defaultCategory || 'mercearia', cloudCatalog);

    let resolvedCategory = result.category || defaultCategory || 'mercearia';
    let resolvedUnitType: 'unit' | 'kg' = result.unitType || 'unit';
    let classifiedByAI = false;

    if (autoCategorizeAI && result.found && result.name) {
      try {
        const meaningfulTags = result.rawTags?.filter(
          (t) => !UMBRELLA_OFF_TAGS.has(t.toLowerCase())
        );
        const aiRes = await categorizeProductsWithAI([
          {
            name: result.name,
            brand: result.brand || undefined,
            barcode: code,
            rawCategory: meaningfulTags && meaningfulTags.length > 0 ? meaningfulTags.join(', ') : undefined,
          },
        ]);
        if (aiRes[0]?.category) {
          resolvedCategory = aiRes[0].category;
          if (result.source !== 'local') {
            resolvedUnitType = aiRes[0].unitType;
          }
          classifiedByAI = true;
        }
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'Erro ao organizar categoria com IA.');
      }
    }

    setLookupSource(result.source);
    setProductImage(result.imageUrl);
    setItemName(result.name);
    setItemBrand(result.brand);
    setItemCategory(resolvedCategory);
    setAiCategorized(classifiedByAI);
    setItemPrice(result.lastPrice && result.lastPrice > 0 ? result.lastPrice.toString() : '');
    setItemUnitType(resolvedUnitType);
    setItemPackageSize((result.packageSize || 1).toString());
    setItemQuantity(resolvedUnitType === 'kg' ? '' : '1');
    setStep('review');
    processingCodeRef.current = false;
  }, [autoCategorizeAI, cloudCatalog, defaultCategory, stopCamera]);

  const startCamera = useCallback(async (deviceId?: string) => {
    if (!isOpen || step !== 'scan') return;

    stopCamera();
    setCameraError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Seu navegador não suporta acesso direto à câmera neste contexto. Use a foto ou digite o código abaixo.');
      return;
    }

    try {
      const hints = new Map<DecodeHintType, unknown>();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.CODE_128,
        BarcodeFormat.CODE_39,
        BarcodeFormat.ITF,
        BarcodeFormat.QR_CODE,
      ]);
      hints.set(DecodeHintType.TRY_HARDER, true);

      const reader = new BrowserMultiFormatReader(hints, {
        delayBetweenScanAttempts: 180,
        delayBetweenScanSuccess: 800,
      });
      readerRef.current = reader;

      const constraints: MediaStreamConstraints = deviceId
        ? { video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } }
        : { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } };

      const videoEl = videoRef.current;
      if (!videoEl) return;

      const controls = await reader.decodeFromConstraints(constraints, videoEl, (result) => {
        if (result) {
          const text = result.getText();
          if (text) {
            handleBarcodeDetected(text);
          }
        }
      });

      controlsRef.current = controls;
      setCameraActive(true);

      // Check torch capability
      try {
        if (controls.streamVideoCapabilitiesGet) {
          const caps = controls.streamVideoCapabilitiesGet((track) => [track]);
          if (caps && 'torch' in caps && Boolean((caps as MediaTrackCapabilities & { torch?: boolean }).torch)) {
            setTorchSupported(true);
          }
        }
      } catch {
        // ignore torch check errors
      }

      // List available video devices for switching
      try {
        const videoDevices = await BrowserMultiFormatReader.listVideoInputDevices();
        setDevices(videoDevices);
      } catch {
        // ignore device enumeration errors
      }
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError('Permissão da câmera negada. Autorize a câmera no navegador ou use a opção de foto / digitação abaixo.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setCameraError('Nenhuma câmera encontrada neste dispositivo. Tire uma foto ou digite o código de barras abaixo.');
      } else {
        setCameraError('Não foi possível iniciar a câmera ao vivo. Você pode enviar uma foto do código ou digitá-lo abaixo.');
      }
      setCameraActive(false);
    }
  }, [isOpen, step, stopCamera, handleBarcodeDetected]);

  // Manage modal open/close & camera lifecycle
  useEffect(() => {
    if (isOpen) {
      processingCodeRef.current = false;
      setStep('scan');
      setScannedCode('');
      setManualCode('');
      setCameraError(null);
      setToastMessage(null);
      setAiError(null);
      setAiCategorized(false);
      setUserPickedCategory(false);
      setUserPickedUnitType(false);
      setUserEditedQuantity(false);
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, stopCamera]);

  useEffect(() => {
    if (isOpen && step === 'scan') {
      const timer = window.setTimeout(() => {
        const targetDeviceId = devices[selectedDeviceIndex]?.deviceId;
        startCamera(devices.length > 0 ? targetDeviceId : undefined);
      }, 150);
      return () => {
        window.clearTimeout(timer);
        stopCamera();
      };
    }
  }, [isOpen, step, selectedDeviceIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggleTorch = async () => {
    if (!controlsRef.current?.switchTorch) return;
    try {
      const next = !torchOn;
      await controlsRef.current.switchTorch(next);
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleSwitchCamera = () => {
    if (devices.length <= 1) return;
    setSelectedDeviceIndex((prev) => (prev + 1) % devices.length);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const imageUrl = URL.createObjectURL(file);
    try {
      const hints = new Map<DecodeHintType, unknown>();
      hints.set(DecodeHintType.TRY_HARDER, true);
      const reader = new BrowserMultiFormatReader(hints);
      const result = await reader.decodeFromImageUrl(imageUrl);
      if (result && result.getText()) {
        await handleBarcodeDetected(result.getText());
      } else {
        setCameraError('Nenhum código de barras foi identificado na imagem. Tente uma foto mais nítida ou digite o código.');
      }
    } catch {
      setCameraError('Não foi possível ler o código de barras nessa foto. Aproxime a câmera do código ou digite os números.');
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  };

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.replace(/\s+/g, '');
    if (!cleaned) return;
    handleBarcodeDetected(cleaned);
  };

  const handleClassifyCurrentName = async () => {
    if (!itemName.trim() || isClassifying) return;
    setIsClassifying(true);
    setAiError(null);
    try {
      const aiRes = await categorizeProductsWithAI([
        {
          name: itemName.trim(),
          brand: itemBrand.trim() || undefined,
          barcode: scannedCode || undefined,
        },
      ]);
      if (aiRes[0]?.category) {
        setItemCategory(aiRes[0].category);
        if (!userPickedUnitType) {
          setItemUnitType(aiRes[0].unitType);
          if (!userEditedQuantity) {
            setItemQuantity(aiRes[0].unitType === 'kg' ? '' : '1');
          }
        }
        setAiCategorized(true);
        setUserPickedCategory(false);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Erro ao organizar categoria com IA.');
    } finally {
      setIsClassifying(false);
    }
  };

  const commitItem = async (scanAnother: boolean) => {
    if (!itemName.trim() || isClassifying) return;

    let finalCategory = itemCategory;
    let finalUnitType: 'unit' | 'kg' = itemUnitType;

    if (autoCategorizeAI && !aiCategorized && !userPickedCategory) {
      setIsClassifying(true);
      setAiError(null);
      try {
        const aiRes = await categorizeProductsWithAI([
          {
            name: itemName.trim(),
            brand: itemBrand.trim() || undefined,
            barcode: scannedCode || undefined,
          },
        ]);
        if (aiRes[0]?.category) {
          finalCategory = aiRes[0].category;
          setItemCategory(finalCategory);
          if (!userPickedUnitType) {
            finalUnitType = aiRes[0].unitType;
            setItemUnitType(finalUnitType);
          }
          setAiCategorized(true);
        }
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'Erro ao classificar com IA.');
        setIsClassifying(false);
        return;
      }
      setIsClassifying(false);
    }

    const price = parseFloat(itemPrice.replace(',', '.')) || 0;
    const parsedQty = parseFloat(itemQuantity.replace(',', '.'));
    const quantity = finalUnitType === 'kg'
      ? (!isNaN(parsedQty) && parsedQty > 0 ? parsedQty : 0)
      : (!isNaN(parsedQty) && parsedQty >= 1 ? parsedQty : 1);
    const packageSize = parseInt(itemPackageSize) || 1;

    // Save to local & cloud barcode catalog for instant future scans & price recall
    if (scannedCode) {
      const catalogEntry: CatalogEntry = {
        name: itemName.trim(),
        brand: itemBrand.trim() || undefined,
        category: finalCategory,
        lastPrice: price > 0 ? price : undefined,
        unitType: finalUnitType,
        packageSize: finalUnitType === 'kg' ? 1 : packageSize,
        imageUrl: productImage,
        updatedAt: new Date().toISOString(),
      };
      if (onSaveCatalogEntry) {
        onSaveCatalogEntry(scannedCode, catalogEntry);
      } else {
        saveToCatalog(scannedCode, catalogEntry);
      }
    }

    onAddItem({
      name: itemName.trim(),
      brand: itemBrand.trim() || undefined,
      price,
      quantity,
      packageSize: finalUnitType === 'kg' ? 1 : packageSize,
      unitType: finalUnitType,
      category: finalCategory,
      barcode: scannedCode || undefined,
    });

    if (scanAnother) {
      setToastMessage(`"${itemName.trim()}" adicionado à lista!`);
      window.setTimeout(() => setToastMessage(null), 2600);
      setScannedCode('');
      setManualCode('');
      setItemName('');
      setItemBrand('');
      setItemPrice('');
      setItemQuantity('1');
      setItemPackageSize('1');
      setItemCategory(defaultCategory || 'mercearia');
      setItemUnitType('unit');
      setAiCategorized(false);
      setAiError(null);
      setUserPickedCategory(false);
      setUserPickedUnitType(false);
      setUserEditedQuantity(false);
      setStep('scan');
    } else {
      stopCamera();
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/65 backdrop-blur-sm">
        <motion.div
          initial={{ y: 40, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 40, opacity: 0, scale: 0.98 }}
          className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
          id="modal-barcode-scanner"
        >
          {/* Modal Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100 bg-white">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center">
                <ScanBarcode size={22} />
              </div>
              <div>
                <h2 className="font-bold text-neutral-900 text-base">Leitor de Código de Barras</h2>
                <p className="text-xs text-neutral-400">
                  {step === 'scan' && 'Aponte a câmera para o código do produto'}
                  {step === 'loading' && 'Buscando informações do produto...'}
                  {step === 'review' && 'Confira os dados e adicione à lista'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="p-2 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-xl transition-all"
              aria-label="Fechar leitor"
              id="btn-close-barcode-modal"
            >
              <X size={20} />
            </button>
          </div>

          {/* Toast feedback when scanning continuously */}
          <AnimatePresence>
            {toastMessage && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="mx-6 mt-3 px-4 py-2.5 bg-green-50 border border-green-200 text-green-700 rounded-2xl text-xs font-bold flex items-center gap-2"
              >
                <Check size={16} className="text-green-600 flex-shrink-0" />
                <span className="truncate">{toastMessage}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Modal Body */}
          <div className="p-6 overflow-y-auto space-y-5">
            {step === 'scan' && (
              <>
                {/* Camera Viewfinder */}
                <div className="relative w-full aspect-[4/3] bg-neutral-950 rounded-2xl overflow-hidden border border-neutral-800 shadow-inner flex items-center justify-center">
                  <video
                    ref={videoRef}
                    className={`w-full h-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
                    playsInline
                    muted
                    autoPlay
                  />

                  {/* Scanning Guide Overlay */}
                  {cameraActive && (
                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                      <div className="w-[78%] h-[46%] relative rounded-2xl border-2 border-white/40 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]">
                        <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-4 border-l-4 border-orange-500 rounded-tl-xl" />
                        <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-4 border-r-4 border-orange-500 rounded-tr-xl" />
                        <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-4 border-l-4 border-orange-500 rounded-bl-xl" />
                        <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-4 border-r-4 border-orange-500 rounded-br-xl" />
                        <motion.div
                          animate={{ y: ['10%', '85%', '10%'] }}
                          transition={{ repeat: Infinity, duration: 2.2, ease: 'easeInOut' }}
                          className="absolute left-3 right-3 h-0.5 bg-orange-500 shadow-[0_0_10px_#f97316]"
                        />
                      </div>
                    </div>
                  )}

                  {/* Top-right camera controls */}
                  {cameraActive && (
                    <div className="absolute top-3 right-3 flex items-center gap-2">
                      {torchSupported && (
                        <button
                          type="button"
                          onClick={handleToggleTorch}
                          className={`p-2.5 rounded-xl backdrop-blur-md transition-all ${
                            torchOn
                              ? 'bg-orange-500 text-white shadow-lg'
                              : 'bg-black/50 text-white hover:bg-black/70'
                          }`}
                          title="Lanterna"
                        >
                          <Flashlight size={18} />
                        </button>
                      )}
                      {devices.length > 1 && (
                        <button
                          type="button"
                          onClick={handleSwitchCamera}
                          className="p-2.5 rounded-xl bg-black/50 text-white hover:bg-black/70 backdrop-blur-md transition-all"
                          title="Trocar câmera"
                        >
                          <SwitchCamera size={18} />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Fallback / Initializing State */}
                  {!cameraActive && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white">
                      {cameraError ? (
                        <>
                          <div className="w-12 h-12 rounded-2xl bg-red-500/20 text-red-300 flex items-center justify-center mb-3">
                            <AlertCircle size={24} />
                          </div>
                          <p className="text-xs text-neutral-200 leading-relaxed max-w-xs mb-4">{cameraError}</p>
                          <button
                            type="button"
                            onClick={() => startCamera(devices[selectedDeviceIndex]?.deviceId)}
                            className="px-4 py-2 bg-white/15 hover:bg-white/25 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all"
                          >
                            <Camera size={14} /> Tentar Câmera Novamente
                          </button>
                        </>
                      ) : (
                        <>
                          <Loader2 size={28} className="animate-spin text-orange-400 mb-2" />
                          <p className="text-xs text-neutral-300 font-medium">Iniciando câmera...</p>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Alternative Image Capture / Upload */}
                <div className="flex items-center gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-3 px-4 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-2"
                    id="btn-upload-barcode-photo"
                  >
                    <ImagePlus size={16} className="text-orange-500" />
                    Ler de uma Foto / Câmera do Celular
                  </button>
                </div>

                {/* Manual Barcode Entry */}
                <form onSubmit={handleManualLookup} className="pt-2 border-t border-neutral-100 space-y-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                    Ou digite o código de barras
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Ex: 7891000100103"
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value)}
                      className="flex-1 px-4 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                      id="input-manual-barcode"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs rounded-xl transition-all flex items-center gap-1.5"
                      id="btn-search-manual-barcode"
                    >
                      <Search size={15} /> Buscar
                    </button>
                  </div>
                </form>
              </>
            )}

            {step === 'loading' && (
              <div className="py-14 flex flex-col items-center justify-center text-center space-y-3">
                <div className="w-16 h-16 bg-orange-50 text-orange-500 rounded-2xl flex items-center justify-center">
                  <Loader2 size={32} className="animate-spin" />
                </div>
                <p className="font-bold text-neutral-800">Consultando produto...</p>
                <span className="text-xs font-mono bg-neutral-100 text-neutral-500 px-3 py-1 rounded-full">
                  Código: {scannedCode}
                </span>
              </div>
            )}

            {step === 'review' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitItem(false);
                }}
                className="space-y-4"
                id="form-barcode-review"
              >
                {/* Product Found / Not Found Banner */}
                <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-neutral-50 border border-neutral-200/80">
                  {productImage ? (
                    <img
                      src={productImage}
                      alt={itemName || 'Produto'}
                      className="w-14 h-14 object-contain rounded-xl bg-white border border-neutral-100 p-1 flex-shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center flex-shrink-0">
                      <Package size={24} />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-mono font-bold bg-neutral-200/70 text-neutral-600 px-2 py-0.5 rounded-md">
                        {scannedCode}
                      </span>
                      {lookupSource === 'online' && (
                        <span className="text-[10px] font-bold bg-green-100 text-green-700 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <Sparkles size={10} /> Encontrado
                        </span>
                      )}
                      {lookupSource === 'local' && (
                        <span className="text-[10px] font-bold bg-blue-100 text-blue-700 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <Check size={10} /> Do seu histórico
                        </span>
                      )}
                      {lookupSource === 'none' && (
                        <span className="text-[10px] font-bold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-md">
                          Não catalogado — preencha abaixo
                        </span>
                      )}
                      {aiCategorized && (
                        <span className="text-[10px] font-bold bg-purple-100 text-purple-700 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <Sparkles size={10} /> Organizado por IA
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-500 mt-1 truncate">
                      {itemName ? itemName : 'Digite o nome do produto para salvar no seu histórico'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setStep('scan')}
                    className="p-2 text-neutral-400 hover:text-orange-500 hover:bg-orange-50 rounded-xl transition-all flex-shrink-0"
                    title="Ler outro código"
                  >
                    <RotateCcw size={16} />
                  </button>
                </div>

                {aiError && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle size={15} className="flex-shrink-0" />
                    <span className="flex-1">{aiError}</span>
                  </div>
                )}

                {/* Editable Fields */}
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1 ml-1">
                      <Package size={11} /> Nome do Produto
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus={!itemName}
                      placeholder="Ex: Leite Integral 1L"
                      value={itemName}
                      onChange={(e) => setItemName(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm font-semibold"
                      id="input-barcode-item-name"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1 ml-1">
                        <Award size={11} /> Marca
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: Nestlé, Italac..."
                        value={itemBrand}
                        onChange={(e) => setItemBrand(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm font-medium"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between ml-1">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1">
                          <Tag size={11} /> Categoria
                        </label>
                        {itemName.trim() && (
                          <button
                            type="button"
                            onClick={handleClassifyCurrentName}
                            disabled={isClassifying}
                            className="text-[10px] font-bold text-purple-600 hover:text-purple-800 flex items-center gap-1 disabled:opacity-50"
                            title="Identificar categoria automaticamente com IA"
                          >
                            {isClassifying ? (
                              <Loader2 size={10} className="animate-spin" />
                            ) : (
                              <Sparkles size={10} />
                            )}
                            Auto IA
                          </button>
                        )}
                      </div>
                      <select
                        value={itemCategory}
                        onChange={(e) => {
                          setItemCategory(e.target.value);
                          setUserPickedCategory(true);
                          setAiCategorized(false);
                        }}
                        className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm font-medium text-neutral-700 cursor-pointer"
                      >
                        {categories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Unit Type */}
                  <div className="flex bg-neutral-100 p-1 rounded-xl gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setItemUnitType('unit');
                        setUserPickedUnitType(true);
                        if (!userEditedQuantity || !itemQuantity) {
                          setItemQuantity('1');
                        }
                      }}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        itemUnitType === 'unit'
                          ? 'bg-white text-neutral-900 shadow-xs'
                          : 'text-neutral-400 hover:text-neutral-600'
                      }`}
                    >
                      Unidade / Pacote
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setItemUnitType('kg');
                        setUserPickedUnitType(true);
                        if (!userEditedQuantity) {
                          setItemQuantity('');
                        }
                      }}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        itemUnitType === 'kg'
                          ? 'bg-white text-neutral-900 shadow-xs'
                          : 'text-neutral-400 hover:text-neutral-600'
                      }`}
                    >
                      Peso (Quilo/kg)
                    </button>
                  </div>

                  {/* Price & Quantities */}
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1 ml-1">
                        <DollarSign size={11} /> {itemUnitType === 'unit' ? 'Preço (opc.)' : 'Preço/kg (opc.)'}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="0,00"
                        autoFocus={Boolean(itemName)}
                        value={itemPrice}
                        onChange={(e) => setItemPrice(e.target.value)}
                        className="w-full px-3 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm font-semibold"
                        id="input-barcode-item-price"
                      />
                    </div>

                    {itemUnitType === 'unit' ? (
                      <>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1 ml-1">
                            <Hash size={11} /> Itens/Pct
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={itemPackageSize}
                            onChange={(e) => setItemPackageSize(e.target.value)}
                            className="w-full px-3 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm font-semibold"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1 ml-1">
                            <ShoppingCart size={11} /> Qtd.
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={itemQuantity}
                            onChange={(e) => {
                              setItemQuantity(e.target.value);
                              setUserEditedQuantity(true);
                            }}
                            className="w-full px-3 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm font-semibold"
                          />
                        </div>
                      </>
                    ) : (
                      <div className="col-span-2 space-y-1">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1 ml-1">
                          <TrendingDown size={11} /> Peso Total (kg) — opc.
                        </label>
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          placeholder="0,000 (opcional)"
                          value={itemQuantity}
                          onChange={(e) => {
                            setItemQuantity(e.target.value);
                            setUserEditedQuantity(true);
                          }}
                          className="w-full px-3 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-sm font-semibold"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => commitItem(true)}
                    disabled={!itemName.trim() || isClassifying}
                    className="flex-1 py-3 px-4 bg-orange-50 hover:bg-orange-100 disabled:opacity-50 text-orange-600 font-bold text-xs rounded-xl border border-orange-200 transition-all flex items-center justify-center gap-1.5"
                    id="btn-barcode-add-and-continue"
                  >
                    {isClassifying ? <Loader2 size={16} className="animate-spin" /> : <ScanBarcode size={16} />} Adicionar e Ler Próximo
                  </button>
                  <button
                    type="submit"
                    disabled={!itemName.trim() || isClassifying}
                    className="flex-1 py-3 px-4 bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 shadow-md"
                    id="btn-barcode-add-close"
                  >
                    {isClassifying ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Adicionar à Lista
                  </button>
                </div>
              </form>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
