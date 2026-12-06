import React, { useEffect, useRef } from 'react';
import { InRoomAIElement, registerInRoomElement } from './embed';
import type { InRoomWidgetConfig } from './types';

export interface InRoomWidgetProps extends InRoomWidgetConfig {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * React-обёртка над изолированным Web Component <inroom-ai-widget>.
 * Монтирует виджет внутрь собственного ShadowRoot, полностью изолируя CSS от стилей магазина.
 */
export const InRoomWidget: React.FC<InRoomWidgetProps> = ({
  isOpen,
  onClose,
  apiEndpoint,
  supabaseAnonKey,
  items,
  storeName,
  accentColor,
  sampleRooms,
  onCheckoutClick,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const elementRef = useRef<InRoomAIElement | null>(null);

  useEffect(() => {
    registerInRoomElement();
    const host = hostRef.current;
    if (!host) return;

    const widgetEl = document.createElement('inroom-ai-widget') as InRoomAIElement;
    host.appendChild(widgetEl);
    elementRef.current = widgetEl;

    return () => {
      widgetEl.remove();
      elementRef.current = null;
    };
  }, []);

  useEffect(() => {
    const el = elementRef.current;
    if (!el) return;
    el.setConfig({
      apiEndpoint,
      supabaseAnonKey,
      items,
      storeName,
      accentColor,
      sampleRooms,
      onCheckoutClick,
      onClose,
    });
    el.setOpen(isOpen);
  }, [
    isOpen,
    apiEndpoint,
    supabaseAnonKey,
    items,
    storeName,
    accentColor,
    sampleRooms,
    onCheckoutClick,
    onClose,
  ]);

  return <div ref={hostRef} data-inroom-widget-host="true" />;
};
