import React from 'react';
import { Sparkles, Trash2, X } from 'lucide-react';
import { CATEGORY_LABELS } from '@inroom/widget';
import type { StoreProduct } from '../data/catalog';

interface CartDrawerProps {
  isOpen: boolean;
  items: StoreProduct[];
  onClose: () => void;
  onRemove: (id: string) => void;
  onOpenAIWidget: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  items,
  onClose,
  onRemove,
  onOpenAIWidget,
}) => {
  if (!isOpen) return null;

  const total = items.reduce((acc, item) => acc + (item.price || 0), 0);

  return (
    <div
      className="drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="drawer-panel" role="dialog" aria-label="Корзина">
        <div className="drawer-head">
          <h3>Корзина ({items.length})</h3>
          <button type="button" className="btn-outline" onClick={onClose} style={{ padding: 6 }}>
            <X size={18} />
          </button>
        </div>

        <div className="drawer-items">
          {items.length === 0 ? (
            <p style={{ color: '#64748b', fontSize: 14 }}>
              Корзина пуста. Добавьте ламинат, обои, кресло или картину, чтобы примерить их в своей
              комнате.
            </p>
          ) : (
            items.map((item) => (
              <div key={item.id} className="cart-item">
                <img src={item.imageUrl} alt={item.name} />
                <div className="cart-item-info">
                  <div className="cart-item-name">{item.name}</div>
                  <div className="cart-item-meta">
                    {CATEGORY_LABELS[item.category]} · {(item.price || 0).toLocaleString('ru-RU')} ₽
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-outline"
                  style={{ padding: 6 }}
                  onClick={() => onRemove(item.id)}
                  aria-label={`Удалить ${item.name}`}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="drawer-foot">
          <div className="drawer-total">
            <span>Итого</span>
            <span>{total.toLocaleString('ru-RU')} ₽</span>
          </div>

          <button
            type="button"
            className="btn-ai"
            style={{ justifyContent: 'center', padding: '12px 16px', fontSize: 14 }}
            disabled={items.length === 0}
            onClick={() => {
              onClose();
              onOpenAIWidget();
            }}
          >
            <Sparkles size={17} />
            Примерить товары в своей комнате (AI)
          </button>
        </div>
      </aside>
    </div>
  );
};
