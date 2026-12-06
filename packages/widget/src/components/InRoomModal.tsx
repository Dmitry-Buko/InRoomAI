import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  ImagePlus,
  Layers,
  Send,
  ShoppingBag,
  Sparkles,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  type GeminiModelPreset,
  type InRoomProductItem,
  type InRoomWidgetConfig,
  type PlacementCategory,
  type VisualizationVersion,
} from '../types';
import {
  compressRoomFile,
  prepareProductVisualPayload,
  urlToCompressedDataUrl,
} from '../utils/imageUtils';
import { BeforeAfterSlider } from './BeforeAfterSlider';

const QUICK_PROMPTS = [
  'Обои поклей только на центральную стену',
  'Кресло поставь ближе к окну',
  'Сохрани существующий диван и шторы',
  'Сделай мягкий тёплый дневной свет',
];

const ALL_CATEGORIES = Object.keys(CATEGORY_LABELS) as PlacementCategory[];

interface InRoomModalProps {
  isOpen: boolean;
  config: InRoomWidgetConfig;
  onClose: () => void;
}

export const InRoomModal: React.FC<InRoomModalProps> = ({ isOpen, config, onClose }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [roomImageDataUrl, setRoomImageDataUrl] = useState<string | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [categoryOverrides, setCategoryOverrides] = useState<Record<string, PlacementCategory>>({});
  const [userPrompt, setUserPrompt] = useState('');
  const [refinePrompt, setRefinePrompt] = useState('');
  const [modelPreset, setModelPreset] = useState<GeminiModelPreset>('flash');

  const [versions, setVersions] = useState<VisualizationVersion[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [loadingStep, setLoadingStep] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Синхронизируем выбор новых товаров из корзины (новые товары выбраны по умолчанию)
  useEffect(() => {
    setSelectedIds((prev) => {
      const next: Record<string, boolean> = {};
      for (const item of config.items) {
        next[item.id] = prev[item.id] !== undefined ? prev[item.id] : true;
      }
      return next;
    });
  }, [config.items]);

  // Закрытие по Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const selectedItems = useMemo(
    () =>
      config.items
        .filter((item) => selectedIds[item.id])
        .map((item) => ({
          ...item,
          category: categoryOverrides[item.id] ?? item.category,
        })),
    [config.items, selectedIds, categoryOverrides]
  );

  const activeVersion = useMemo(
    () => versions.find((v) => v.id === activeVersionId) ?? null,
    [versions, activeVersionId]
  );

  if (!isOpen) return null;

  const handleFileUpload = async (file: File) => {
    setErrorMsg(null);
    try {
      const compressed = await compressRoomFile(file, 1280, 0.86);
      setRoomImageDataUrl(compressed);
      setActiveSampleId(null);
      setVersions([]);
      setActiveVersionId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка чтения файла изображения.');
    }
  };

  const handleSelectSampleRoom = async (sampleId: string, imageUrl: string) => {
    setErrorMsg(null);
    try {
      const compressed = await urlToCompressedDataUrl(imageUrl, 1280, 0.86);
      setRoomImageDataUrl(compressed);
      setActiveSampleId(sampleId);
      setVersions([]);
      setActiveVersionId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось загрузить тестовую комнату.');
    }
  };

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const runVisualization = async (mode: 'initial' | 'refine') => {
    if (!roomImageDataUrl) {
      setErrorMsg('Сначала загрузите фото вашей комнаты или выберите тестовую комнату.');
      return;
    }
    if (selectedItems.length === 0) {
      setErrorMsg('Выберите хотя бы один товар из корзины для примерки.');
      return;
    }
    if (mode === 'refine' && !refinePrompt.trim()) {
      setErrorMsg('Опишите, что именно нужно изменить в текущем варианте.');
      return;
    }

    setErrorMsg(null);
    setIsGenerating(true);

    try {
      setLoadingStep(
        `Подготавливаем визуалы материалов (${selectedItems.length} шт.) для отправки в Gemini...`
      );

      // Каждый выбранный товар из корзины передаётся со своим визуалом материала/фото
      const preparedItems = await Promise.all(
        selectedItems.map(async (item) => {
          const visualSource = item.materialSwatchUrl || item.imageUrl;
          const visualPayload = await prepareProductVisualPayload(visualSource, 768);
          return {
            id: item.id,
            name: item.name,
            category: item.category,
            dimensions: item.dimensions,
            description: item.description,
            ...visualPayload,
          };
        })
      );

      const baseImage =
        mode === 'refine' && activeVersion ? activeVersion.imageDataUrl : roomImageDataUrl;

      setLoadingStep(
        mode === 'refine'
          ? 'Gemini дорабатывает расстановку и детали интерьера...'
          : 'Gemini укладывает материалы и расставляет товары по перспективе комнаты...'
      );

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (config.supabaseAnonKey) {
        headers['apikey'] = config.supabaseAnonKey;
        headers['Authorization'] = `Bearer ${config.supabaseAnonKey}`;
      }

      const response = await fetch(config.apiEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          roomImage: baseImage,
          originalRoomImage: mode === 'refine' ? roomImageDataUrl : undefined,
          items: preparedItems,
          userPrompt: mode === 'refine' ? refinePrompt.trim() : userPrompt.trim() || undefined,
          mode,
          modelPreset,
        }),
      });

      const data = (await response.json()) as {
        imageDataUrl?: string;
        textNote?: string;
        modelUsed?: string;
        error?: string;
      };

      if (!response.ok || !data.imageDataUrl) {
        throw new Error(data.error || `Ошибка сервера визуализации (HTTP ${response.status}).`);
      }

      const nextIndex = versions.length + 1;
      const newVersion: VisualizationVersion = {
        id: `v-${Date.now()}`,
        label: mode === 'refine' ? `Правка #${nextIndex}` : `Вариант #${nextIndex}`,
        imageDataUrl: data.imageDataUrl,
        modelUsed: data.modelUsed,
        promptNote: mode === 'refine' ? refinePrompt.trim() : userPrompt.trim() || undefined,
        createdAt: Date.now(),
        selectedItemIds: selectedItems.map((i) => i.id),
      };

      setVersions((prev) => [...prev, newVersion]);
      setActiveVersionId(newVersion.id);
      if (mode === 'refine') {
        setRefinePrompt('');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Не удалось выполнить генерацию. Проверьте соединение с сервером.'
      );
    } finally {
      setIsGenerating(false);
      setLoadingStep('');
    }
  };

  const handleDownload = () => {
    const targetSrc = activeVersion?.imageDataUrl || roomImageDataUrl;
    if (!targetSrc) return;
    const link = document.createElement('a');
    link.href = targetSrc;
    link.download = `inroom-ai-${activeVersion?.label || 'room'}.png`;
    link.click();
  };

  const accentStyle = config.accentColor
    ? ({ '--inroom-accent': config.accentColor } as React.CSSProperties)
    : undefined;

  return (
    <div
      className="ir-overlay"
      style={accentStyle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ir-modal" role="dialog" aria-modal="true" aria-label="InRoomAI Примерка">
        {/* Header */}
        <header className="ir-header">
          <div className="ir-brand">
            <div className="ir-brand-icon">
              <Sparkles size={19} />
            </div>
            <div>
              <h2 className="ir-title">
                InRoomAI — Примерка в вашей комнате
                {config.storeName ? ` · ${config.storeName}` : ''}
              </h2>
              <p className="ir-subtitle">
                Визуалы всех выбранных товаров и материалов из корзины передаются в Gemini
              </p>
            </div>
          </div>

          <div className="ir-header-right">
            <span className="ir-shadow-badge">Shadow DOM Widget</span>
            <button
              type="button"
              className="ir-close-btn"
              onClick={onClose}
              aria-label="Закрыть виджет"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Main 2-column body */}
        <div className="ir-body">
          {/* Left Sidebar */}
          <aside className="ir-sidebar">
            <div className="ir-sidebar-scroll">
              {/* 1. Room photo upload */}
              <section className="ir-section">
                <div className="ir-section-head">
                  <h3 className="ir-section-title">
                    <ImagePlus size={15} />
                    1. Фото вашей комнаты
                  </h3>
                  <span className="ir-section-meta">до 1280px</span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileUpload(file);
                    e.currentTarget.value = '';
                  }}
                />

                <div
                  className={`ir-dropzone ${isDragOver ? 'is-dragover' : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragOver(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void handleFileUpload(file);
                  }}
                >
                  <ImagePlus size={20} color="#1f6f5b" />
                  <span className="ir-dropzone-text">
                    {roomImageDataUrl ? 'Заменить фото комнаты' : 'Загрузить фото комнаты'}
                  </span>
                  <span className="ir-dropzone-hint">Перетащите файл или нажмите для выбора</span>
                </div>

                {config.sampleRooms && config.sampleRooms.length > 0 && (
                  <div className="ir-sample-rooms">
                    {config.sampleRooms.map((sample) => (
                      <button
                        key={sample.id}
                        type="button"
                        className={`ir-sample-card ${
                          activeSampleId === sample.id ? 'is-active' : ''
                        }`}
                        onClick={() => void handleSelectSampleRoom(sample.id, sample.imageUrl)}
                      >
                        <img src={sample.imageUrl} alt={sample.label} />
                        <div className="ir-sample-label">{sample.label}</div>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* 2. Cart items */}
              <section className="ir-section">
                <div className="ir-section-head">
                  <h3 className="ir-section-title">
                    <Layers size={15} />
                    2. Товары из корзины
                  </h3>
                  <span className="ir-section-meta">
                    Выбрано {selectedItems.length} из {config.items.length}
                  </span>
                </div>

                {config.items.length === 0 ? (
                  <p className="ir-dropzone-hint" style={{ margin: 0 }}>
                    Корзина пуста. Добавьте ламинат, обои или мебель в магазине.
                  </p>
                ) : (
                  <div className="ir-items-list">
                    {config.items.map((item) => {
                      const checked = Boolean(selectedIds[item.id]);
                      const effectiveCategory = categoryOverrides[item.id] ?? item.category;
                      return (
                        <div
                          key={item.id}
                          className={`ir-item-row ${checked ? 'is-selected' : ''}`}
                        >
                          <input
                            type="checkbox"
                            className="ir-item-check"
                            checked={checked}
                            onChange={() => toggleItem(item.id)}
                          />
                          <img
                            src={item.materialSwatchUrl || item.imageUrl}
                            alt={item.name}
                            className="ir-item-thumb"
                          />
                          <div className="ir-item-info">
                            <div className="ir-item-name" title={item.name}>
                              {item.name}
                            </div>
                            <div className="ir-item-controls">
                              <select
                                className="ir-role-select"
                                value={effectiveCategory}
                                onChange={(e) =>
                                  setCategoryOverrides((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value as PlacementCategory,
                                  }))
                                }
                              >
                                {ALL_CATEGORIES.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {CATEGORY_LABELS[cat]}
                                  </option>
                                ))}
                              </select>
                              {item.dimensions && (
                                <span className="ir-item-dim">{item.dimensions}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 3. Custom prompt */}
              <section className="ir-section">
                <div className="ir-section-head">
                  <h3 className="ir-section-title">
                    <Wand2 size={15} />
                    3. Пожелания по размещению
                  </h3>
                  <span className="ir-section-meta">опционально</span>
                </div>

                <textarea
                  className="ir-textarea"
                  placeholder="Например: поклей обои только на стену за диваном, а кресло поставь справа у окна..."
                  value={userPrompt}
                  onChange={(e) => setUserPrompt(e.target.value)}
                />

                <div className="ir-chips">
                  {QUICK_PROMPTS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="ir-chip"
                      onClick={() =>
                        setUserPrompt((prev) => (prev ? `${prev}. ${chip}` : chip))
                      }
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </section>

              {/* 4. Model selection */}
              <section className="ir-section">
                <div className="ir-section-head">
                  <h3 className="ir-section-title">
                    <Zap size={15} />
                    4. Модель Gemini
                  </h3>
                </div>
                <div className="ir-model-toggle">
                  <button
                    type="button"
                    className={`ir-model-btn ${modelPreset === 'flash' ? 'is-active' : ''}`}
                    onClick={() => setModelPreset('flash')}
                  >
                    <div className="ir-model-name">⚡ Flash Image</div>
                    <div className="ir-model-desc">Быстрая примерка (по умолчанию)</div>
                  </button>
                  <button
                    type="button"
                    className={`ir-model-btn ${modelPreset === 'pro' ? 'is-active' : ''}`}
                    onClick={() => setModelPreset('pro')}
                  >
                    <div className="ir-model-name">💎 Pro Image</div>
                    <div className="ir-model-desc">Макс. детализация и свет</div>
                  </button>
                </div>
              </section>
            </div>

            <div className="ir-sidebar-footer">
              <button
                type="button"
                className="ir-primary-btn"
                disabled={isGenerating || !roomImageDataUrl || selectedItems.length === 0}
                onClick={() => void runVisualization('initial')}
              >
                <Sparkles size={17} />
                {isGenerating
                  ? 'Генерация интерьера...'
                  : `Примерить в комнате (${selectedItems.length})`}
              </button>
            </div>
          </aside>

          {/* Right Stage */}
          <main className="ir-stage">
            <div className="ir-canvas-wrap">
              {!roomImageDataUrl ? (
                <div className="ir-empty-stage">
                  <div className="ir-empty-icon">
                    <ImagePlus size={28} />
                  </div>
                  <h3>Загрузите фото вашей комнаты</h3>
                  <p>
                    Сделайте снимок комнаты на телефон или выберите один из тестовых интерьеров
                    слева. Выбранные товары из корзины будут реалистично размещены на фото с учётом
                    перспективы, фактур и освещения.
                  </p>
                </div>
              ) : (
                <div className="ir-preview-frame">
                  {activeVersion ? (
                    <BeforeAfterSlider
                      beforeSrc={roomImageDataUrl}
                      afterSrc={activeVersion.imageDataUrl}
                    />
                  ) : (
                    <img
                      src={roomImageDataUrl}
                      alt="Исходное фото комнаты"
                      className="ir-preview-img"
                    />
                  )}

                  {isGenerating && (
                    <div className="ir-loading-overlay">
                      <div className="ir-spinner" />
                      <div className="ir-loading-title">Gemini создаёт визуализацию комнаты</div>
                      <div className="ir-loading-sub">{loadingStep}</div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="ir-error-banner" role="alert">
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Stage footer: version history + iterative refine + actions */}
            {roomImageDataUrl && (
              <div className="ir-stage-footer">
                {versions.length > 0 && (
                  <div className="ir-versions-row">
                    <button
                      type="button"
                      className={`ir-version-pill ${activeVersionId === null ? 'is-active' : ''}`}
                      onClick={() => setActiveVersionId(null)}
                    >
                      <img src={roomImageDataUrl} alt="Оригинал" />
                      <span>Оригинал</span>
                    </button>
                    {versions.map((ver) => (
                      <button
                        key={ver.id}
                        type="button"
                        className={`ir-version-pill ${
                          activeVersionId === ver.id ? 'is-active' : ''
                        }`}
                        onClick={() => setActiveVersionId(ver.id)}
                      >
                        <img src={ver.imageDataUrl} alt={ver.label} />
                        <span>{ver.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                {activeVersion && (
                  <form
                    className="ir-refine-bar"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runVisualization('refine');
                    }}
                  >
                    <input
                      type="text"
                      className="ir-refine-input"
                      placeholder="Доработать этот вариант: «передвинь кресло правее», «сделай обои светлее»..."
                      value={refinePrompt}
                      onChange={(e) => setRefinePrompt(e.target.value)}
                      disabled={isGenerating}
                    />
                    <button
                      type="submit"
                      className="ir-refine-submit"
                      disabled={isGenerating || !refinePrompt.trim()}
                    >
                      <Send size={14} />
                      Доработать
                    </button>
                  </form>
                )}

                <div className="ir-stage-actions">
                  <span className="ir-meta-note">
                    {activeVersion
                      ? `Модель: ${activeVersion.modelUsed || modelPreset} · Перетащите шторку для сравнения До / После`
                      : `Готово к генерации: выбрано товаров — ${selectedItems.length}`}
                  </span>

                  <div className="ir-actions-group">
                    {activeVersion && (
                      <button
                        type="button"
                        className="ir-secondary-btn"
                        onClick={handleDownload}
                      >
                        <Download size={14} />
                        Скачать фото
                      </button>
                    )}

                    {config.onCheckoutClick && (
                      <button
                        type="button"
                        className="ir-secondary-btn"
                        onClick={() => config.onCheckoutClick?.(selectedItems)}
                      >
                        <ShoppingBag size={14} />
                        К оформлению ({selectedItems.length})
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
