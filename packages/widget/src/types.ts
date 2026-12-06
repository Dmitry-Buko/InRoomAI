export type PlacementCategory =
  | 'flooring'
  | 'wall_covering'
  | 'furniture'
  | 'wall_art'
  | 'rug'
  | 'lighting'
  | 'decor';

export type GeminiModelPreset = 'flash' | 'pro';

export interface InRoomProductItem {
  id: string;
  name: string;
  imageUrl: string;
  /** Опционально: отдельное фото текстуры/свотча материала (если есть, в Gemini пойдёт именно оно) */
  materialSwatchUrl?: string;
  category: PlacementCategory;
  price?: number;
  currency?: string;
  dimensions?: string;
  description?: string;
}

export interface SampleRoomOption {
  id: string;
  label: string;
  subtitle?: string;
  imageUrl: string;
}

export interface InRoomWidgetConfig {
  /** URL эндпоинта (локальный прокси или Supabase Edge Function /functions/v1/visualize) */
  apiEndpoint: string;
  /** Опционально: Supabase Public Anon Key (передаётся в заголовках apikey и Authorization) */
  supabaseAnonKey?: string;
  /** Товары из корзины интернет-магазина */
  items: InRoomProductItem[];
  storeName?: string;
  accentColor?: string;
  sampleRooms?: SampleRoomOption[];
  onCheckoutClick?: (selectedItems: InRoomProductItem[]) => void;
  onClose?: () => void;
}

export interface VisualizationVersion {
  id: string;
  label: string;
  imageDataUrl: string;
  modelUsed?: string;
  promptNote?: string;
  createdAt: number;
  selectedItemIds: string[];
}

export const CATEGORY_LABELS: Record<PlacementCategory, string> = {
  flooring: 'На пол',
  wall_covering: 'На стены',
  furniture: 'Мебель',
  wall_art: 'На стену (декор)',
  rug: 'Ковёр на пол',
  lighting: 'Освещение',
  decor: 'Декор',
};
