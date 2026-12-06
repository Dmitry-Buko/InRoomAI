import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { InRoomModal } from './components/InRoomModal';
import type { InRoomProductItem, InRoomWidgetConfig } from './types';
import widgetStyles from './styles/widget.css?inline';

const ELEMENT_TAG = 'inroom-ai-widget';

export class InRoomAIElement extends HTMLElement {
  private shadow: ShadowRoot;
  private mountPoint: HTMLDivElement;
  private reactRoot: Root | null = null;
  private isOpen = false;
  private config: InRoomWidgetConfig = {
    apiEndpoint: 'http://localhost:3001/api/visualize',
    items: [],
  };

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });

    const styleEl = document.createElement('style');
    styleEl.textContent = widgetStyles;
    this.shadow.appendChild(styleEl);

    this.mountPoint = document.createElement('div');
    this.shadow.appendChild(this.mountPoint);
  }

  connectedCallback(): void {
    if (!this.reactRoot) {
      this.reactRoot = createRoot(this.mountPoint);
    }
    this.renderWidget();
  }

  disconnectedCallback(): void {
    const rootToUnmount = this.reactRoot;
    this.reactRoot = null;
    if (rootToUnmount) {
      queueMicrotask(() => {
        rootToUnmount.unmount();
      });
    }
  }

  public setConfig(partial: Partial<InRoomWidgetConfig>): void {
    this.config = { ...this.config, ...partial };
    this.renderWidget();
  }

  public setOpen(open: boolean): void {
    this.isOpen = open;
    this.renderWidget();
  }

  private renderWidget(): void {
    if (!this.reactRoot) return;
    this.reactRoot.render(
      <React.StrictMode>
        <InRoomModal
          isOpen={this.isOpen}
          config={this.config}
          onClose={() => {
            this.isOpen = false;
            this.renderWidget();
            this.config.onClose?.();
          }}
        />
      </React.StrictMode>
    );
  }
}

export function registerInRoomElement(): void {
  if (typeof window === 'undefined' || !window.customElements) return;
  if (!window.customElements.get(ELEMENT_TAG)) {
    window.customElements.define(ELEMENT_TAG, InRoomAIElement);
  }
}

let singletonEl: InRoomAIElement | null = null;

function ensureSingleton(): InRoomAIElement {
  registerInRoomElement();
  if (!singletonEl || !document.body.contains(singletonEl)) {
    const existing = document.querySelector(ELEMENT_TAG) as InRoomAIElement | null;
    if (existing) {
      singletonEl = existing;
    } else {
      singletonEl = document.createElement(ELEMENT_TAG) as InRoomAIElement;
      document.body.appendChild(singletonEl);
    }
  }
  return singletonEl;
}

export interface InRoomGlobalSDK {
  init: (config: Partial<InRoomWidgetConfig>) => void;
  open: (override?: Partial<InRoomWidgetConfig>) => void;
  close: () => void;
  updateItems: (items: InRoomProductItem[]) => void;
}

export const InRoomSDK: InRoomGlobalSDK = {
  init(config) {
    const el = ensureSingleton();
    el.setConfig(config);
  },
  open(override) {
    const el = ensureSingleton();
    if (override) {
      el.setConfig(override);
    }
    el.setOpen(true);
  },
  close() {
    const el = ensureSingleton();
    el.setOpen(false);
  },
  updateItems(items) {
    const el = ensureSingleton();
    el.setConfig({ items });
  },
};

declare global {
  interface Window {
    InRoomAI?: InRoomGlobalSDK;
  }
}

if (typeof window !== 'undefined') {
  registerInRoomElement();
  window.InRoomAI = InRoomSDK;
}
