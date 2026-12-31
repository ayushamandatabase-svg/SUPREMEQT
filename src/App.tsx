import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Boxes,
  FilePlus2,
  FileSpreadsheet,
  FolderKanban,
  History,
  Home,
  ImagePlus,
  Loader2,
  Package,
  Settings,
} from 'lucide-react';
import {
  BOOTSTRAPPED_OWNER_EMAIL,
  auth,
  googleProvider,
  testConnection,
} from './lib/firebase';
import {
  fetchAdminRecord,
  listCategories,
  listImportLogs,
  listProductImages,
  listProducts,
  listQuotations,
  loadBusinessSettings,
  loadQuotationItems,
  seedDefaultCategories,
} from './lib/db';
import {
  DEFAULT_BUSINESS_SETTINGS,
  formatQuoteNumber,
  safeDocId,
  todayIsoDate,
} from './lib/constants';
import { recalcDraftItem } from './lib/calculations';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastBanner, type ToastMessage } from './components/ui/ConfirmDialog';
import { BrandMark } from './components/ui/BrandMark';
import {
  ItemDiscountModal,
  type ItemDiscountSelectionResult,
} from './components/ui/ItemDiscountModal';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/DashboardView';
import { CatalogueView } from './components/CatalogueView';
import { UploadPriceListView } from './components/UploadPriceListView';
import { ImageZipUploadView } from './components/ImageZipUploadView';
import { CategoriesView } from './components/CategoriesView';
import { ProductsManageView } from './components/ProductsManageView';
import {
  QuotationGeneratorView,
  type QuotationDraftState,
} from './components/QuotationGeneratorView';
import { SavedQuotationsView } from './components/SavedQuotationsView';
import { SettingsView } from './components/SettingsView';
import type {
  AppView,
  BusinessSettings,
  Category,
  ImportLog,
  Product,
  ProductImage,
  QuotationRecord,
} from './types';

function createEmptyDraft(settings: BusinessSettings): QuotationDraftState {
  return {
    editingId: null,
    quotationNumber: formatQuoteNumber(settings.quotePrefix || 'MDS/2026-27', settings.nextQuoteSeq || 1),
    quotationDate: todayIsoDate(),
    validity: settings.defaultValidity || '15 Days',
    reference: '',
    customerName: '',
    customerMobile: '',
    customerAddress: '',
    customerGstin: '',
    notes: '',
    terms: settings.defaultTerms || DEFAULT_BUSINESS_SETTINGS.defaultTerms,
    categoryDiscounts: {},
    items: [],
    gstApplicable: false,
    gstRate: 18,
    gstInclusive: false,
    gstType: 'intra',
    layout: 'detailed',
  };
}

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [view, setView] = useState<AppView>('dashboard');
  const [loadingData, setLoadingData] = useState(false);
  const [seedingCategories, setSeedingCategories] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [imagesById, setImagesById] = useState<Record<string, ProductImage>>({});
  const [quotations, setQuotations] = useState<QuotationRecord[]>([]);
  const [importLogs, setImportLogs] = useState<ImportLog[]>([]);
  const [settingsExists, setSettingsExists] = useState(false);
  const [settings, setSettings] = useState<BusinessSettings>({
    ...DEFAULT_BUSINESS_SETTINGS,
    ownerId: '',
  });

  const [draft, setDraft] = useState<QuotationDraftState>(() =>
    createEmptyDraft({ ...DEFAULT_BUSINESS_SETTINGS, ownerId: '' }),
  );

  const [askDiscountOnSelect, setAskDiscountOnSelect] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('mds_ask_discount_popup');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [popupProduct, setPopupProduct] = useState<Product | null>(null);

  const toggleAskDiscount = useCallback(() => {
    setAskDiscountOnSelect((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('mds_ask_discount_popup', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const notify = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = Date.now();
    setToast({ id, type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3800);
  }, []);

  // Boot connectivity check & auth listener
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError('');
      if (!nextUser) {
        setIsAuthorized(false);
        setIsAdminUser(false);
        setAuthReady(true);
        return;
      }

      const isOwner =
        nextUser.emailVerified &&
        nextUser.email?.toLowerCase() === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();

      if (isOwner) {
        setIsAuthorized(true);
        setIsAdminUser(true);
        setAuthReady(true);
        return;
      }

      const adminRec = await fetchAdminRecord(nextUser.uid);
      if (adminRec && nextUser.emailVerified) {
        setIsAuthorized(true);
        setIsAdminUser(adminRec.role === 'admin');
      } else {
        setIsAuthorized(false);
        setIsAdminUser(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadAllData = useCallback(async () => {
    if (!user || !isAuthorized) return;
    setLoadingData(true);
    try {
      const [cats, prods, imgs, quotes, logs, loadedSettings] = await Promise.all([
        listCategories(),
        listProducts(),
        listProductImages(),
        listQuotations(),
        listImportLogs(),
        loadBusinessSettings(),
      ]);
      setCategories(cats);
      setProducts(prods);
      setImagesById(imgs);
      setQuotations(quotes);
      setImportLogs(logs);
      if (loadedSettings) {
        setSettings(loadedSettings);
        setSettingsExists(true);
        setDraft((prev) =>
          prev.editingId || prev.items.length > 0 || prev.customerName
            ? prev
            : createEmptyDraft(loadedSettings),
        );
      } else {
        setSettingsExists(false);
        setSettings({ ...DEFAULT_BUSINESS_SETTINGS, ownerId: user.uid });
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load data.';
      notify('error', msg.includes('Quota') ? 'Daily database quota reached. Try again tomorrow.' : 'Could not load business data.');
    } finally {
      setLoadingData(false);
    }
  }, [user, isAuthorized, notify]);

  useEffect(() => {
    if (authReady && user && isAuthorized) {
      loadAllData();
    }
  }, [authReady, user, isAuthorized, loadAllData]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Sign-in cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setCategories([]);
    setProducts([]);
    setImagesById({});
    setQuotations([]);
    setView('dashboard');
  };

  const handleSeedCategories = async () => {
    if (!user) return;
    setSeedingCategories(true);
    try {
      const next = await seedDefaultCategories(user.uid, categories);
      setCategories(next);
      notify('success', 'Standard product categories are ready.');
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Failed to initialize categories.');
    } finally {
      setSeedingCategories(false);
    }
  };

  const commitProductToDraft = (product: Product, res?: ItemDiscountSelectionResult) => {
    setDraft((prev) => {
      const catObj = categories.find((c) => c.id === product.categoryId);
      const catDisc = prev.categoryDiscounts[product.categoryId] ?? catObj?.defaultDiscountPercent ?? 0;
      const idx = prev.items.findIndex((i) => i.productId === product.id);
      if (idx >= 0) {
        const nextItems = [...prev.items];
        if (res) {
          nextItems[idx] = recalcDraftItem({
            ...nextItems[idx],
            quantity: res.quantity,
            baseRate: res.baseRate,
            individualDiscountMode: res.individualDiscountMode,
            individualDiscountValue: res.individualDiscountValue,
            discountApplicationMode: res.discountApplicationMode,
          });
        } else {
          nextItems[idx] = recalcDraftItem({
            ...nextItems[idx],
            quantity: nextItems[idx].quantity + 1,
          });
        }
        return { ...prev, items: nextItems };
      }

      const newItem = recalcDraftItem({
        id: safeDocId('qi'),
        productId: product.id,
        productName: product.name,
        categoryId: product.categoryId,
        categoryName: product.categoryName || catObj?.name || 'Other Products',
        size: product.size,
        brand: product.brand,
        code: product.code,
        unit: product.unit || 'PCS',
        imageId: product.imageId,
        imageUrl: product.imageUrl,
        quantity: res ? res.quantity : 1,
        baseRate: res ? res.baseRate : product.sellingRate,
        categoryDiscountPercent: catDisc,
        individualDiscountMode: res ? res.individualDiscountMode : 'none',
        individualDiscountValue: res ? res.individualDiscountValue : 0,
        discountApplicationMode: res ? res.discountApplicationMode : 'category_only',
        effectiveDiscountPercent: 0,
        discountAmountPerUnit: 0,
        finalRate: res ? res.baseRate : product.sellingRate,
        grossLineTotal: (res ? res.baseRate : product.sellingRate) * (res ? res.quantity : 1),
        categoryDiscountLineTotal: 0,
        individualDiscountLineTotal: 0,
        discountLineTotal: 0,
        lineTotal: (res ? res.baseRate : product.sellingRate) * (res ? res.quantity : 1),
        sortOrder: prev.items.length,
      });
      return {
        ...prev,
        categoryDiscounts: { ...prev.categoryDiscounts, [product.categoryId]: catDisc },
        items: [...prev.items, newItem],
      };
    });
    notify('success', `${res ? 'Saved' : 'Added'} ${product.name} ${res && res.individualDiscountValue > 0 ? `(${res.individualDiscountMode === 'percent' ? `${res.individualDiscountValue}%` : `₹${res.individualDiscountValue}`} disc.)` : 'to quotation'}.`);
  };

  const handleQuickAddProduct = (product: Product) => {
    if (askDiscountOnSelect) {
      setPopupProduct(product);
      return;
    }
    commitProductToDraft(product);
  };

  const selectedProductCounts = useMemo(() => {
    const map: Record<string, number> = {};
    draft.items.forEach((it) => {
      map[it.productId] = (map[it.productId] || 0) + it.quantity;
    });
    return map;
  }, [draft.items]);

  const handleOpenQuotation = async (q: QuotationRecord, asDuplicate = false) => {
    try {
      const items = await loadQuotationItems(q.id);
      setDraft({
        editingId: asDuplicate ? null : q.id,
        quotationNumber: asDuplicate
          ? formatQuoteNumber(settings.quotePrefix || 'MDS/2026-27', settings.nextQuoteSeq || 1)
          : q.quotationNumber,
        quotationDate: asDuplicate ? todayIsoDate() : q.quotationDate,
        validity: q.validity || settings.defaultValidity,
        reference: q.reference || '',
        customerName: q.customerName || '',
        customerMobile: q.customerMobile || '',
        customerAddress: q.customerAddress || '',
        customerGstin: q.customerGstin || '',
        notes: q.notes || '',
        terms: q.terms || settings.defaultTerms,
        categoryDiscounts: q.categoryDiscounts || {},
        items: asDuplicate ? items.map((it) => ({ ...it, id: safeDocId('qi') })) : items,
        gstApplicable: q.gstApplicable,
        gstRate: q.gstRate || 18,
        gstInclusive: q.gstInclusive,
        gstType: q.gstType || 'intra',
        layout: q.layout || 'detailed',
      });
      setView('quotation');
      if (asDuplicate) {
        notify('info', 'Quotation duplicated with preserved rates. Review and save.');
      }
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Could not open quotation.');
    }
  };

  const handleStartNewQuotation = () => {
    setDraft(createEmptyDraft(settings));
    setView('quotation');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF8F8] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#6B1228]" />
      </div>
    );
  }

  if (!user || !isAuthorized) {
    return (
      <>
        <AuthGate
          user={user}
          authError={authError}
          signingIn={signingIn}
          unauthorized={Boolean(user && !isAuthorized)}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onCopyUid={(uid) => {
            navigator.clipboard?.writeText(uid);
            notify('success', 'User ID copied to clipboard.');
          }}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const desktopNav: Array<{ id: AppView; label: string; icon: typeof Home }> = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'quotation', label: 'New Quotation', icon: FilePlus2 },
    { id: 'catalogue', label: 'Catalogue', icon: Boxes },
    { id: 'upload', label: 'Upload Price List', icon: FileSpreadsheet },
    { id: 'images', label: 'Images (ZIP)', icon: ImagePlus },
    { id: 'saved', label: 'Saved Quotes', icon: History },
    { id: 'categories', label: 'Categories', icon: FolderKanban },
    { id: 'products', label: 'Manage Products', icon: Package },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const mobileTabs: Array<{ id: AppView; label: string; icon: typeof Home }> = [
    { id: 'dashboard', label: 'Home', icon: Home },
    { id: 'catalogue', label: 'Catalogue', icon: Boxes },
    { id: 'quotation', label: 'Quote', icon: FilePlus2 },
    { id: 'saved', label: 'Saved', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#FAF8F8] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 lg:w-72 md:shrink-0 bg-white border-r border-[#E5DFE0] md:sticky md:top-0 md:h-screen">
        <div className="px-5 py-5 border-b border-[#EFEAEA] flex items-center gap-3">
          <BrandMark size={38} />
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-[#1D1618] tracking-tight truncate">
              M D SALES
            </div>
            <div className="text-[11px] text-[#7C7073] truncate">
              Khurja · Catalogue
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {desktopNav.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#6B1228] text-white'
                    : 'text-[#584E51] hover:bg-[#FDF5F7] hover:text-[#6B1228]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
                {item.id === 'quotation' && draft.items.length > 0 && (
                  <span className={`ml-auto text-xs font-mono tabular-nums ${active ? 'text-[#F8D8DF]' : 'text-[#6B1228]'}`}>
                    {draft.items.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#EFEAEA] text-[11px] text-[#7C7073] space-y-0.5">
          <div className="font-semibold text-[#1D1618] truncate">{user.displayName || user.email}</div>
          <div className="truncate font-mono">{isAdminUser ? 'Admin' : 'Staff'}</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Mobile Top Bar */}
        <header className="md:hidden sticky top-0 z-30 h-14 px-4 bg-white/95 backdrop-blur-md border-b border-[#E5DFE0] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setView('dashboard')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <BrandMark size={30} />
            <span className="text-sm font-extrabold text-[#1D1618] truncate">
              M D SALES CORPORATION
            </span>
          </button>
          <button
            type="button"
            onClick={handleStartNewQuotation}
            className="min-h-[36px] px-3 rounded-lg bg-[#6B1228] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Quote
          </button>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 pb-24 md:pb-10">
          {loadingData && products.length === 0 && categories.length === 0 ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#7C7073]">
              <Loader2 className="w-7 h-7 animate-spin text-[#6B1228]" />
              <span className="text-sm">Loading M D Sales workspace...</span>
            </div>
          ) : (
            <>
              {view === 'dashboard' && (
                <DashboardView
                  categories={categories}
                  products={products}
                  quotations={quotations}
                  imageCount={Object.keys(imagesById).length}
                  seedingCategories={seedingCategories}
                  onNavigate={setView}
                  onStartNewQuotation={handleStartNewQuotation}
                  onOpenQuotation={(q) => handleOpenQuotation(q, false)}
                  onSeedCategories={handleSeedCategories}
                />
              )}
              {view === 'catalogue' && (
                <CatalogueView
                  categories={categories}
                  products={products}
                  imagesById={imagesById}
                  selectedProductCounts={selectedProductCounts}
                  totalSelectedItems={draft.items.length}
                  askDiscountOnSelect={askDiscountOnSelect}
                  onToggleAskDiscount={toggleAskDiscount}
                  onAddProduct={handleQuickAddProduct}
                  onGoToQuotation={() => setView('quotation')}
                  onNavigateUpload={() => setView('upload')}
                />
              )}
              {view === 'upload' && (
                <UploadPriceListView
                  categories={categories}
                  products={products}
                  importLogs={importLogs}
                  ownerId={user.uid}
                  userEmail={user.email || ''}
                  onCategoriesUpdated={setCategories}
                  onImportComplete={loadAllData}
                  onNotify={notify}
                />
              )}
              {view === 'images' && (
                <ImageZipUploadView
                  products={products}
                  imagesById={imagesById}
                  ownerId={user.uid}
                  onRefresh={loadAllData}
                  onNotify={notify}
                />
              )}
              {view === 'categories' && (
                <CategoriesView
                  categories={categories}
                  products={products}
                  ownerId={user.uid}
                  seeding={seedingCategories}
                  onSeedDefaults={handleSeedCategories}
                  onRefresh={loadAllData}
                  onNotify={notify}
                />
              )}
              {view === 'products' && (
                <ProductsManageView
                  categories={categories}
                  products={products}
                  imagesById={imagesById}
                  ownerId={user.uid}
                  userEmail={user.email || ''}
                  onRefresh={loadAllData}
                  onNotify={notify}
                />
              )}
              {view === 'quotation' && (
                <QuotationGeneratorView
                  draft={draft}
                  setDraft={setDraft}
                  categories={categories}
                  products={products}
                  imagesById={imagesById}
                  settings={settings}
                  ownerId={user.uid}
                  askDiscountOnSelect={askDiscountOnSelect}
                  onToggleAskDiscount={toggleAskDiscount}
                  onSaved={async () => {
                    await loadAllData();
                  }}
                  onNotify={notify}
                  onResetDraft={handleStartNewQuotation}
                />
              )}
              {view === 'saved' && (
                <SavedQuotationsView
                  quotations={quotations}
                  settings={settings}
                  imagesById={imagesById}
                  onEditQuotation={(q) => handleOpenQuotation(q, false)}
                  onDuplicateQuotation={(q) => handleOpenQuotation(q, true)}
                  onRefresh={loadAllData}
                  onNotify={notify}
                />
              )}
              {view === 'settings' && (
                <SettingsView
                  settings={settings}
                  settingsExists={settingsExists}
                  isAdminUser={isAdminUser}
                  currentUid={user.uid}
                  currentEmail={user.email || ''}
                  categories={categories}
                  products={products}
                  quotations={quotations}
                  onSettingsSaved={loadAllData}
                  onSignOut={handleSignOut}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Sticky Bottom Tab Bar (Thumb Zone) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E5DFE0] pb-safe">
        <div className="grid grid-cols-5 h-16 items-center">
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={`relative h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  active ? 'text-[#6B1228]' : 'text-[#7C7073]'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                <span className="text-[10px] font-semibold tracking-tight">{tab.label}</span>
                {tab.id === 'quotation' && draft.items.length > 0 && (
                  <span className="absolute top-1.5 right-[22%] min-w-[16px] h-4 px-1 rounded-full bg-[#6B1228] text-white text-[9px] font-mono font-bold flex items-center justify-center">
                    {draft.items.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      <ItemDiscountModal
        open={Boolean(popupProduct)}
        product={popupProduct}
        existingItem={
          popupProduct ? draft.items.find((i) => i.productId === popupProduct.id) || null : null
        }
        categoryDiscountPercent={
          popupProduct
            ? draft.categoryDiscounts[popupProduct.categoryId] ??
              categories.find((c) => c.id === popupProduct.categoryId)?.defaultDiscountPercent ??
              0
            : 0
        }
        imagesById={imagesById}
        onConfirm={(res) => {
          if (popupProduct) commitProductToDraft(popupProduct, res);
          setPopupProduct(null);
        }}
        onCancel={() => setPopupProduct(null)}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
