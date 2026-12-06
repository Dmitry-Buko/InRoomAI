import React, { useMemo, useState } from 'react';
import { Check, Code2, Plus, ShoppingCart, Sparkles } from 'lucide-react';
import { CATEGORY_LABELS, InRoomWidget, type PlacementCategory } from '@inroom/widget';
import { CartDrawer } from './components/CartDrawer';
import { EmbedCodeModal } from './components/EmbedCodeModal';
import { INITIAL_CART_IDS, SAMPLE_ROOMS, STORE_CATALOG } from './data/catalog';

const DEFAULT_ENDPOINT =
  import.meta.env.VITE_API_ENDPOINT || 'http://localhost:3001/api/visualize';
const DEFAULT_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

const FILTER_OPTIONS: Array<{ value: 'all' | PlacementCategory; label: string }> = [
  { value: 'all', label: 'Все товары' },
  { value: 'flooring', label: 'Ламинат и паркет' },
  { value: 'wall_covering', label: 'Обои' },
  { value: 'furniture', label: 'Мебель' },
  { value: 'wall_art', label: 'Картины' },
  { value: 'rug', label: 'Ковры' },
];

export const App: React.FC = () => {
  const [activeCategory, setActiveCategory] = useState<'all' | PlacementCategory>('all');
  const [cartIds, setCartIds] = useState<string[]>(INITIAL_CART_IDS);
  const [cartOpen, setCartOpen] = useState(false);
  const [widgetOpen, setWidgetOpen] = useState(false);
  const [devModalOpen, setDevModalOpen] = useState(false);

  const [apiEndpoint, setApiEndpoint] = useState(DEFAULT_ENDPOINT);
  const [supabaseAnonKey, setSupabaseAnonKey] = useState(DEFAULT_ANON_KEY);
  const [checkoutToast, setCheckoutToast] = useState<string | null>(null);

  const cartItems = useMemo(
    () => STORE_CATALOG.filter((item) => cartIds.includes(item.id)),
    [cartIds]
  );

  const filteredProducts = useMemo(() => {
    if (activeCategory === 'all') return STORE_CATALOG;
    return STORE_CATALOG.filter((item) => item.category === activeCategory);
  }, [activeCategory]);

  const toggleCartItem = (id: string) => {
    setCartIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const isSupabaseCloud = apiEndpoint.includes('supabase.co');

  return (
    <div>
      {/* Store Header */}
      <header className="store-header">
        <div className="store-header-inner">
          <a href="#top" className="store-logo" onClick={(e) => e.preventDefault()}>
            <div className="store-logo-mark">ДИ</div>
            <div>
              <div className="store-logo-title">ДомИдея</div>
              <div className="store-logo-sub">Моковый магазин ремонта и интерьера</div>
            </div>
          </a>

          <div className="store-header-actions">
            {import.meta.env.DEV && (
              <button type="button" className="btn-outline" onClick={() => setDevModalOpen(true)}>
                <Code2 size={15} />
                {isSupabaseCloud ? 'Supabase Cloud' : 'API / Код виджета'}
              </button>
            )}

            <button
              type="button"
              className="btn-ai"
              onClick={() => setWidgetOpen(true)}
              disabled={cartItems.length === 0}
            >
              <Sparkles size={15} />
              Примерить в комнате ({cartItems.length})
            </button>

            <button type="button" className="btn-cart" onClick={() => setCartOpen(true)}>
              <ShoppingCart size={15} />
              Корзина
              <span className="cart-badge">{cartItems.length}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="store-main">
        {/* Hero Banner */}
        <section className="hero-banner">
          <div className="hero-text">
            <div className="hero-pill">
              <Sparkles size={14} />
              Встроенный AI-виджет InRoomAI (Shadow DOM + Gemini Image)
            </div>
            <h1 className="hero-title">
              Примерьте ламинат, обои и мебель из корзины прямо на фото вашей комнаты
            </h1>
            <p className="hero-desc">
              В корзину уже добавлен тестовый комплект (ламинат + обои + кресло + картина). Вы
              можете изменить состав корзины ниже и открыть виджет — визуалы всех материалов
              передадутся в Gemini для реалистичной визуализации.
            </p>
          </div>

          <div className="hero-cta-box">
            <button type="button" className="hero-btn" onClick={() => setWidgetOpen(true)}>
              <Sparkles size={17} />
              Открыть AI-примерочную
            </button>
            <span className="hero-endpoint-tag">
              Сервер: {isSupabaseCloud ? 'Supabase Edge Function' : apiEndpoint}
            </span>
          </div>
        </section>

        {checkoutToast && (
          <div
            style={{
              marginBottom: 18,
              padding: '12px 16px',
              borderRadius: 12,
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#065f46',
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            {checkoutToast}
          </div>
        )}

        {/* Category Filters */}
        <div className="filter-bar">
          <div className="filter-tabs">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`filter-tab ${activeCategory === opt.value ? 'is-active' : ''}`}
                onClick={() => setActiveCategory(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <span style={{ fontSize: 13, color: '#64748b' }}>
            Товаров в каталоге: {filteredProducts.length}
          </span>
        </div>

        {/* Product Grid */}
        <div className="product-grid">
          {filteredProducts.map((product) => {
            const inCart = cartIds.includes(product.id);
            return (
              <article key={product.id} className="product-card">
                <div className="product-media">
                  <img src={product.imageUrl} alt={product.name} />
                  <span className="product-cat-pill">{CATEGORY_LABELS[product.category]}</span>
                  {product.badge && <span className="product-badge">{product.badge}</span>}
                </div>

                <div className="product-body">
                  <span className="product-sku">
                    Арт. {product.sku} · {product.dimensions}
                  </span>
                  <h2 className="product-name">{product.name}</h2>
                  <p className="product-desc">{product.description}</p>

                  <div className="product-footer">
                    <div>
                      <span className="product-price">
                        {(product.price || 0).toLocaleString('ru-RU')} {product.currency}
                      </span>
                      <span className="product-unit">{product.unitLabel}</span>
                    </div>

                    <button
                      type="button"
                      className={`btn-add ${inCart ? 'in-cart' : ''}`}
                      onClick={() => toggleCartItem(product.id)}
                    >
                      {inCart ? (
                        <>
                          <Check size={14} />В корзине
                        </>
                      ) : (
                        <>
                          <Plus size={14} />В корзину
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </main>

      {/* Floating Widget Trigger */}
      {cartItems.length > 0 && !widgetOpen && (
        <button
          type="button"
          className="floating-ai-btn"
          onClick={() => setWidgetOpen(true)}
        >
          <Sparkles size={17} />
          Примерить корзину ({cartItems.length}) в комнате
        </button>
      )}

      {/* Store Cart Drawer */}
      <CartDrawer
        isOpen={cartOpen}
        items={cartItems}
        onClose={() => setCartOpen(false)}
        onRemove={(id) => toggleCartItem(id)}
        onOpenAIWidget={() => setWidgetOpen(true)}
      />

      {/* Server & Embed Code Config Modal (dev only) */}
      {import.meta.env.DEV && (
        <EmbedCodeModal
          isOpen={devModalOpen}
          apiEndpoint={apiEndpoint}
          supabaseAnonKey={supabaseAnonKey}
          onSaveConfig={(ep, key) => {
            setApiEndpoint(ep || DEFAULT_ENDPOINT);
            setSupabaseAnonKey(key);
          }}
          onClose={() => setDevModalOpen(false)}
        />
      )}

      {/* Embedded Shadow DOM AI Widget */}
      <InRoomWidget
        isOpen={widgetOpen}
        onClose={() => setWidgetOpen(false)}
        apiEndpoint={apiEndpoint}
        supabaseAnonKey={supabaseAnonKey || undefined}
        items={cartItems}
        storeName="ДомИдея"
        accentColor="#1f6f5b"
        sampleRooms={SAMPLE_ROOMS}
        onCheckoutClick={(selected) => {
          setWidgetOpen(false);
          setCheckoutToast(
            `Переход к оформлению заказа: ${selected.length} товар(ов) выбрано после AI-примерки.`
          );
          setTimeout(() => setCheckoutToast(null), 5000);
        }}
      />
    </div>
  );
};
