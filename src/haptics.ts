// Haptics: Android (and other browsers with the Vibration API) use navigator.vibrate.
// iOS Safari has no Vibration API, but toggling a native switch input plays the system
// "tick" haptic on iOS 18+, so a hidden switch is clicked during user gestures.

type Kind = 'tap' | 'soft' | 'chapter' | 'big';

const patterns: Record<Kind, number | number[]> = {
  soft: 4,
  tap: 8,
  chapter: 12,
  big: [14, 50, 22, 40, 10],
};

let label: HTMLLabelElement | null = null;
const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function initHaptics() {
  if (canVibrate || !isIOS) return;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.id = '__haptic';
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  label = document.createElement('label');
  label.htmlFor = '__haptic';
  label.setAttribute('aria-hidden', 'true');
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-10px;top:0';
  wrap.append(input, label);
  document.body.append(wrap);
}

export function haptic(kind: Kind = 'tap') {
  try {
    if (canVibrate) {
      navigator.vibrate(patterns[kind]);
    } else if (label) {
      label.click();
      if (kind === 'big') setTimeout(() => label?.click(), 90);
    }
  } catch {
    /* haptics are a nicety */
  }
}
