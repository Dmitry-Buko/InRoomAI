import React, { useState } from 'react';
import { Check, Code2, Copy, Server, X } from 'lucide-react';

interface EmbedCodeModalProps {
  isOpen: boolean;
  apiEndpoint: string;
  supabaseAnonKey: string;
  onSaveConfig: (endpoint: string, anonKey: string) => void;
  onClose: () => void;
}

export const EmbedCodeModal: React.FC<EmbedCodeModalProps> = ({
  isOpen,
  apiEndpoint,
  supabaseAnonKey,
  onSaveConfig,
  onClose,
}) => {
  const [endpointDraft, setEndpointDraft] = useState(apiEndpoint);
  const [anonKeyDraft, setAnonKeyDraft] = useState(supabaseAnonKey);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const snippet = `<!-- 1. Подключите собранный standalone-скрипт виджета InRoomAI -->
<script src="https://cdn.example.com/inroom-widget.iife.js"></script>

<!-- 2. Вызовите из кнопки в корзине вашего интернет-магазина -->
<script>
  window.InRoomAI.open({
    apiEndpoint: '${endpointDraft}',${
      anonKeyDraft ? `\n    supabaseAnonKey: '${anonKeyDraft}',` : ''
    }
    storeName: 'Ваш Интернет-Магазин',
    items: [
      {
        id: 'lam-01',
        name: 'Ламинат Дуб Натуральный',
        category: 'flooring',
        imageUrl: 'https://your-store.ru/media/laminate-oak.jpg'
      },
      {
        id: 'wall-01',
        name: 'Обои Шалфей',
        category: 'wall_covering',
        imageUrl: 'https://your-store.ru/media/wallpaper-sage.jpg'
      }
    ]
  });
</script>`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      className="dev-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dev-modal" role="dialog" aria-label="Настройки сервера и код встраивания">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
            <Server size={18} />
            Подключение сервера (Supabase / Local) и код встраивания
          </h3>
          <button type="button" className="btn-outline" onClick={onClose} style={{ padding: 6 }}>
            <X size={16} />
          </button>
        </div>

        <p style={{ fontSize: 13, color: '#64748b', marginTop: 0 }}>
          Вы можете переключать эндпоинт «на лету» между локальным прокси и вашей задеплоенной
          Supabase Edge Function (Free Tier).
        </p>

        <div className="dev-field">
          <label htmlFor="ir-endpoint">API Endpoint (Local Proxy или Supabase Edge Function)</label>
          <input
            id="ir-endpoint"
            className="dev-input"
            value={endpointDraft}
            onChange={(e) => setEndpointDraft(e.target.value)}
            placeholder="https://<project-ref>.supabase.co/functions/v1/visualize"
          />
        </div>

        <div className="dev-field">
          <label htmlFor="ir-anon-key">Supabase Public Anon Key (опционально)</label>
          <input
            id="ir-anon-key"
            className="dev-input"
            value={anonKeyDraft}
            onChange={(e) => setAnonKeyDraft(e.target.value)}
            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
          />
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          <button
            type="button"
            className="btn-ai"
            onClick={() => {
              onSaveConfig(endpointDraft.trim(), anonKeyDraft.trim());
              onClose();
            }}
          >
            Сохранить эндпоинт
          </button>
          <button
            type="button"
            className="btn-outline"
            onClick={() => {
              setEndpointDraft('http://localhost:3001/api/visualize');
              setAnonKeyDraft('');
            }}
          >
            Сбросить на локальный прокси
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 8,
          }}
        >
          <strong style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Code2 size={15} />
            Встраивание на любой сайт (Bitrix / WordPress / Tilda)
          </strong>
          <button type="button" className="btn-outline" onClick={() => void handleCopy()}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Скопировано' : 'Копировать код'}
          </button>
        </div>

        <pre className="code-block">{snippet}</pre>
      </div>
    </div>
  );
};
