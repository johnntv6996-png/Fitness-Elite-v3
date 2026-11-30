// ui/primitives/progress-bar.js
// Итерация 2. Прогресс-бар для онбординга (шаг 1/4) и любых индикаторов прогресса.
// Чистый примитив: ничего не знает про бизнес-логику, принимает value/max и рендерит.

const DEFAULT_TONE = 'accent'; // accent | gold | success | warning

/**
 * Создать прогресс-бар.
 * @param {{value:number, max?:number, tone?:string, label?:string, showFraction?:boolean}} opts
 * @returns {{element:HTMLElement, setValue:(v:number,max?:number)=>void}}
 */
export function createProgressBar({
  value = 0,
  max = 100,
  tone = DEFAULT_TONE,
  label = '',
  showFraction = false
} = {}) {
  const wrap = document.createElement('div');
  wrap.className = `fe-progress fe-progress--${tone}`;

  if (label || showFraction) {
    const head = document.createElement('div');
    head.className = 'fe-progress__head';

    const lbl = document.createElement('span');
    lbl.className = 'fe-progress__label';
    lbl.textContent = String(label || '');

    const frac = document.createElement('span');
    frac.className = 'fe-progress__fraction';

    head.append(lbl, frac);
    wrap.append(head);
    if (!label) lbl.style.display = 'none';
    if (!showFraction) frac.style.display = 'none';

    wrap.__fractionEl = frac;
  }

  const track = document.createElement('div');
  track.className = 'fe-progress__track';

  const fill = document.createElement('div');
  fill.className = 'fe-progress__fill';
  track.append(fill);
  wrap.append(track);

  const setBar = (v, m) => {
    const safeMax = Math.max(1, Number(m) || 1);
    const pct = Math.max(0, Math.min(100, (Number(v) || 0) / safeMax * 100));
    fill.style.width = `${pct}%`;
    if (wrap.__fractionEl) {
      wrap.__fractionEl.textContent = `${Math.round(Number(v) || 0)}/${Math.round(safeMax)}`;
    }
  };

  setBar(value, max);

  return {
    element: wrap,
    setValue(v, m) {
      setBar(v, m ?? max);
    }
  };
}
