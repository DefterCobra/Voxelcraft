interface ChatEntry {
  el: HTMLDivElement;
  createdAt: number;
}

export type ChatTone = 'system' | 'error' | 'chat';

/**
 * Toggleable in-game chat log, command input bar, and center-screen mode switch banner.
 */
export class ChatOverlay {
  private readonly root: HTMLDivElement;
  private readonly logEl: HTMLDivElement;
  private readonly inputWrap: HTMLDivElement;
  private readonly inputEl: HTMLInputElement;
  private readonly bannerEl: HTMLDivElement;
  private readonly entries: ChatEntry[] = [];

  private open = false;
  private bannerTimer = 0;

  private readonly onSubmit: (raw: string) => void;
  private readonly onClose: (shouldRelock: boolean) => void;

  constructor(
    onSubmit: (raw: string) => void,
    onClose: (shouldRelock: boolean) => void,
  ) {
    this.onSubmit = onSubmit;
    this.onClose = onClose;

    this.root = document.createElement('div');
    this.root.id = 'chat-overlay';
    Object.assign(this.root.style, {
      position: 'fixed',
      inset: '0',
      pointerEvents: 'none',
      zIndex: '25',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    });

    // Chat message log (bottom-left)
    this.logEl = document.createElement('div');
    Object.assign(this.logEl.style, {
      position: 'absolute',
      left: '14px',
      bottom: '84px',
      width: 'min(460px, calc(100vw - 28px))',
      maxHeight: '220px',
      overflowY: 'auto',
      display: 'flex',
      flexDirection: 'column',
      gap: '3px',
    });
    this.root.appendChild(this.logEl);

    // Input bar (hidden when chat closed)
    this.inputWrap = document.createElement('div');
    Object.assign(this.inputWrap.style, {
      position: 'absolute',
      left: '14px',
      bottom: '44px',
      width: 'min(460px, calc(100vw - 28px))',
      display: 'none',
      pointerEvents: 'auto',
    });

    this.inputEl = document.createElement('input');
    this.inputEl.type = 'text';
    this.inputEl.placeholder = 'Type a message or /help...';
    this.inputEl.maxLength = 160;
    Object.assign(this.inputEl.style, {
      width: '100%',
      padding: '7px 10px',
      borderRadius: '6px',
      border: '1px solid rgba(255,255,255,0.28)',
      background: 'rgba(15, 23, 42, 0.86)',
      color: '#f8fafc',
      fontSize: '13px',
      fontFamily: 'inherit',
      outline: 'none',
    });

    this.inputEl.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.code === 'Enter') {
        event.preventDefault();
        const value = this.inputEl.value;
        this.close(true);
        if (value.trim().length > 0) {
          this.onSubmit(value);
        }
      } else if (event.code === 'Escape') {
        event.preventDefault();
        this.close(true);
      }
    });

    this.inputWrap.appendChild(this.inputEl);
    this.root.appendChild(this.inputWrap);

    // Center-screen mode switch banner
    this.bannerEl = document.createElement('div');
    Object.assign(this.bannerEl.style, {
      position: 'absolute',
      top: '28%',
      left: '50%',
      transform: 'translateX(-50%)',
      padding: '8px 18px',
      borderRadius: '8px',
      background: 'rgba(15, 23, 42, 0.78)',
      color: '#f8fafc',
      fontSize: '18px',
      fontWeight: '700',
      letterSpacing: '0.03em',
      border: '1px solid rgba(255,255,255,0.22)',
      opacity: '0',
      transition: 'opacity 0.25s ease',
      textAlign: 'center',
    });
    this.root.appendChild(this.bannerEl);

    document.body.appendChild(this.root);
  }

  public get isOpen(): boolean {
    return this.open;
  }

  public openChat(initialText = ''): void {
    if (this.open) return;
    this.open = true;
    this.inputWrap.style.display = 'block';
    this.inputEl.value = initialText;
    this.logEl.style.pointerEvents = 'auto';

    // Show full recent history immediately
    for (const entry of this.entries) {
      entry.el.style.opacity = '1';
    }

    window.setTimeout(() => {
      this.inputEl.focus();
      const len = this.inputEl.value.length;
      this.inputEl.setSelectionRange(len, len);
    }, 0);
  }

  public close(shouldRelock: boolean): void {
    if (!this.open) return;
    this.open = false;
    this.inputEl.blur();
    this.inputEl.value = '';
    this.inputWrap.style.display = 'none';
    this.logEl.style.pointerEvents = 'none';
    this.onClose(shouldRelock);
  }

  public addMessage(text: string, tone: ChatTone = 'system'): void {
    const el = document.createElement('div');
    el.textContent = text;
    const color =
      tone === 'error' ? '#fca5a5' : tone === 'system' ? '#fde68a' : '#f8fafc';
    Object.assign(el.style, {
      padding: '4px 8px',
      borderRadius: '4px',
      background: 'rgba(15, 23, 42, 0.65)',
      color,
      fontSize: '12px',
      lineHeight: '1.4',
      wordBreak: 'break-word',
      transition: 'opacity 0.4s ease',
      opacity: '1',
    });

    this.logEl.appendChild(el);
    this.entries.push({ el, createdAt: performance.now() });

    while (this.entries.length > 40) {
      const oldest = this.entries.shift();
      oldest?.el.remove();
    }

    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  public showBanner(text: string): void {
    this.bannerEl.textContent = text;
    this.bannerEl.style.opacity = '1';
    this.bannerTimer = 2.0;
  }

  public update(dt: number): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.bannerEl.style.opacity = '0';
      }
    }

    if (!this.open) {
      const now = performance.now();
      for (const entry of this.entries) {
        const ageSec = (now - entry.createdAt) / 1000;
        entry.el.style.opacity = ageSec > 6.5 ? '0' : ageSec > 5.0 ? '0.45' : '1';
      }
    }
  }

  public dispose(): void {
    this.root.remove();
  }
}
