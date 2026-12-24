import Phaser from 'phaser';
import { fileUrl } from './fileUrl';
import { onShutdown } from './ui';

export interface NameField { label: string; value: string; check(raw: string): string | null }
export interface NameForm { title: string; fields: NameField[]; ok: string; error: string }

// the kit's pictures, cut in nine by the browser as the game cuts them
const picture = (name: string) => `url("${fileUrl(`assets/ui-${name}.webp`)}")`;

const css = () => `
.rf-form{position:fixed;inset:0;z-index:30;display:flex;flex-direction:column;align-items:center;overflow-y:auto;overflow-x:hidden;
  padding:max(7vh,env(safe-area-inset-top)) 16px 16px;box-sizing:border-box;background:rgba(20,12,9,.82);font-family:Kanit,sans-serif;touch-action:manipulation}
.rf-form form{position:relative;width:100%;max-width:360px;box-sizing:border-box;padding:0 2px;background:#3a2418 ${picture('face-oak')} center / 352px border-box;border-radius:15px;
  border:30px solid transparent;border-image:${picture('wood')} 48 fill / 30px round;color:#f7ead2;text-shadow:0 2px 3px rgba(12,6,2,.85);
  filter:drop-shadow(0 12px 18px rgba(0,0,0,.55))}
.rf-form form::before,.rf-form form::after{content:'';position:absolute;bottom:calc(100% + 18px);width:20px;height:100vh;
  background:${picture('chain')} repeat-y bottom / 20px 40px}
.rf-form form::before{left:18px}
.rf-form form::after{right:18px}
.rf-form h2{margin:-4px 0 10px;text-align:center;font-size:24px;color:#f6d58a}
.rf-form label{display:block;margin:12px 0 4px;font-size:17px;font-weight:600}
.rf-form input{width:100%;box-sizing:border-box;min-height:56px;padding:0 4px;font:600 20px Kanit,sans-serif;color:#2a1a10;background:#f0dcb4 ${picture('face-parch')} center / 352px border-box;
  border:14px solid transparent;border-image:${picture('parch')} 48 fill / 14px round;border-radius:10px;outline:none;text-shadow:none;
  -webkit-user-select:text;user-select:text}
.rf-form input:focus{box-shadow:0 0 0 3px #ff8a2a,0 0 14px 4px rgba(255,138,42,.55)}
.rf-form p{min-height:22px;margin:8px 0;text-align:center;font-size:15px;font-weight:600;color:#ffad9c}
.rf-form button{display:block;width:100%;box-sizing:border-box;min-height:64px;padding:0;font:700 21px Kanit,sans-serif;color:#2a1a10;cursor:pointer;
  background:#e0a94a padding-box;border:solid transparent;border-width:20px 20px 24px;border-image:${picture('brass')} 40 40 48 fill / 20px 20px 24px;
  line-height:20px;text-shadow:0 1px 0 rgba(255,244,205,.75)}
.rf-form button:active{border-image-source:${picture('brass-down')};transform:translateY(2px)}
`;

/** Puts the form's look in place and fetches its pictures ahead of time, so that the form does not stall a frame. */
export function prepareNames(): void {
  if (document.getElementById('rf-form-css')) return;
  const style = document.createElement('style');
  style.id = 'rf-form-css';
  style.textContent = css();
  document.head.appendChild(style);
  for (const name of ['face-oak', 'wood', 'chain', 'face-parch', 'parch', 'brass', 'brass-down']) {
    const img = new Image();
    img.src = fileUrl(`assets/ui-${name}.webp`);
    void img.decode().catch(() => undefined);
  }
}

/** A real HTML form over the game, so the phone keyboard works. Gone when answered or when the scene closes. */
export function askNames(scene: Phaser.Scene, spec: NameForm, done: (values: string[]) => void): void {
  prepareNames();
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text = '') => {
    const el = parent.appendChild(document.createElement(tag));
    el.textContent = text;
    return el;
  };
  const root = make('div', document.body);
  root.className = 'rf-form';
  // the game listens on the window: taps on the form must not reach it
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'touchcancel']) {
    root.addEventListener(type, e => e.stopPropagation());
  }
  const form = make('form', root);
  // the form is in page pixels: grow it with the game on a big screen
  form.style.zoom = String(Math.max(1, scene.game.canvas.clientWidth / 390));
  make('h2', form, spec.title);
  const inputs = spec.fields.map((field, i) => {
    make('label', form, field.label).htmlFor = `rf-name-${i}`;
    const input = make('input', form);
    input.id = `rf-name-${i}`;
    input.value = field.value;
    input.autocomplete = 'off';
    input.maxLength = 48;
    input.enterKeyHint = i < spec.fields.length - 1 ? 'next' : 'done';
    return input;
  });
  const error = make('p', form);
  make('button', form, spec.ok).type = 'submit';
  form.addEventListener('submit', e => {
    e.preventDefault();
    const values = spec.fields.map((field, i) => field.check(inputs[i].value));
    const bad = values.indexOf(null);
    if (bad >= 0) {
      error.textContent = spec.error;
      inputs[bad].focus();
      return;
    }
    (document.activeElement as HTMLElement | null)?.blur();
    root.remove();
    done(values as string[]);
  });
  onShutdown(scene, () => root.remove());
}
