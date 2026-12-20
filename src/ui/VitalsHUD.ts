/**
 * Renders Survival Mode hearts, stamina/hunger bar, damage flash vignette,
 * and death/respawn screen.
 */
export class VitalsHUD {
  private readonly root: HTMLDivElement;
  private readonly barWrap: HTMLDivElement;
  private readonly heartsEl: HTMLDivElement;
  private readonly hungerEl: HTMLDivElement;
  private readonly flashEl: HTMLDivElement;
  private readonly deathScreenEl: HTMLDivElement;

  private flashTimer = 0;

  constructor(onRespawn: () => void) {
    this.root = document.createElement('div');
    this.root.id = 'vitals-hud';
    Object.assign(this.root.style, {
      position: 'fixed',
      inset: '0',
      pointerEvents: 'none',
      zIndex: '12',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    });

    // Red damage vignette flash
    this.flashEl = document.createElement('div');
    Object.assign(this.flashEl.style, {
      position: 'absolute',
      inset: '0',
      background: 'radial-gradient(circle, rgba(220,38,38,0) 45%, rgba(220,38,38,0.48) 100%)',
      opacity: '0',
      transition: 'opacity 0.18s ease',
    });
    this.root.appendChild(this.flashEl);

    // Hearts & stamina row above hotbar
    this.barWrap = document.createElement('div');
    Object.assign(this.barWrap.style, {
      position: 'absolute',
      bottom: '74px',
      left: '50%',
      transform: 'translateX(-50%)',
      width: '454px',
      maxWidth: 'calc(100vw - 24px)',
      display: 'none',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '0 4px',
    });

    this.heartsEl = document.createElement('div');
    Object.assign(this.heartsEl.style, {
      display: 'flex',
      gap: '3px',
      fontSize: '15px',
      filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.75))',
    });

    this.hungerEl = document.createElement('div');
    Object.assign(this.hungerEl.style, {
      display: 'flex',
      gap: '3px',
      fontSize: '14px',
      filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.75))',
    });

    this.barWrap.append(this.heartsEl, this.hungerEl);
    this.root.appendChild(this.barWrap);

    // Death / Respawn overlay
    this.deathScreenEl = document.createElement('div');
    Object.assign(this.deathScreenEl.style, {
      position: 'absolute',
      inset: '0',
      display: 'none',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '16px',
      background: 'rgba(127, 29, 29, 0.62)',
      pointerEvents: 'auto',
      color: '#fef2f2',
    });

    const title = document.createElement('div');
    title.textContent = 'You Died!';
    Object.assign(title.style, {
      fontSize: '36px',
      fontWeight: '800',
      letterSpacing: '0.04em',
      textShadow: '0 3px 10px rgba(0,0,0,0.55)',
    });

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Respawn';
    Object.assign(btn.style, {
      padding: '10px 24px',
      borderRadius: '8px',
      border: '2px solid rgba(255,255,255,0.65)',
      background: 'rgba(15, 23, 42, 0.85)',
      color: '#f8fafc',
      fontSize: '15px',
      fontWeight: '700',
      fontFamily: 'inherit',
      cursor: 'pointer',
    });
    btn.addEventListener('click', () => onRespawn());

    this.deathScreenEl.append(title, btn);
    this.root.appendChild(this.deathScreenEl);

    document.body.appendChild(this.root);
  }

  public setVisible(visible: boolean): void {
    this.barWrap.style.display = visible ? 'flex' : 'none';
    if (!visible) {
      this.deathScreenEl.style.display = 'none';
    }
  }

  public setDead(dead: boolean): void {
    this.deathScreenEl.style.display = dead ? 'flex' : 'none';
  }

  public flashDamage(): void {
    this.flashEl.style.opacity = '1';
    this.flashTimer = 0.25;
  }

  public update(dt: number, health: number, hunger: number): void {
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashEl.style.opacity = '0';
      }
    }

    const roundedHp = Math.ceil(health);
    let heartsHtml = '';
    for (let i = 0; i < 10; i++) {
      const value = roundedHp - i * 2;
      if (value >= 2) {
        heartsHtml += '<span style="color:#ef4444">❤</span>';
      } else if (value === 1) {
        heartsHtml += '<span style="color:#fb7185;opacity:0.75">❤</span>';
      } else {
        heartsHtml += '<span style="color:#1e293b;opacity:0.65">❤</span>';
      }
    }
    this.heartsEl.innerHTML = heartsHtml;

    const roundedHunger = Math.ceil(hunger);
    let hungerHtml = '';
    for (let i = 0; i < 10; i++) {
      const value = roundedHunger - i * 2;
      if (value >= 2) {
        hungerHtml += '<span style="color:#f59e0b">◆</span>';
      } else if (value === 1) {
        hungerHtml += '<span style="color:#fcd34d;opacity:0.75">◆</span>';
      } else {
        hungerHtml += '<span style="color:#1e293b;opacity:0.65">◆</span>';
      }
    }
    this.hungerEl.innerHTML = hungerHtml;
  }

  public dispose(): void {
    this.root.remove();
  }
}
