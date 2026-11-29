// ui/primitives/timer-ring.js
// Итерация 2. SVG-кольцо таймера для workout-flow (отдых/выполнение).
// Перенос из reference/modules/workout-flow.js, где ring считался inline в renderModal.
// Здесь — чистый примитив: получает value/total, рендерит, имеет setValue().

const RADIUS = 84;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Создать SVG-кольцо таймера.
 * @param {{value:number, total:number, tone?:'work'|'rest'}} opts
 * @returns {{element:HTMLElement, setValue:(v:number)=>void, setTotal:(t:number)=>void, getTextEl:()=>HTMLElement}}
 */
export function createTimerRing({ value = 0, total = 1, tone = 'work' } = {}) {
  const wrap = document.createElement('div');
  wrap.className = `wf-timer-ring${tone === 'rest' ? ' rest' : ''}`;

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 200 200');

  const bg = document.createElementNS(svgNS, 'circle');
  bg.setAttribute('class', 'wf-timer-bg');
  bg.setAttribute('cx', '100');
  bg.setAttribute('cy', '100');
  bg.setAttribute('r', String(RADIUS));
  svg.append(bg);

  const fill = document.createElementNS(svgNS, 'circle');
  fill.setAttribute('class', 'wf-timer-fill');
  fill.setAttribute('cx', '100');
  fill.setAttribute('cy', '100');
  fill.setAttribute('r', String(RADIUS));
  fill.setAttribute('stroke-dasharray', String(CIRCUMFERENCE));
  svg.append(fill);

  const textWrap = document.createElement('div');
  textWrap.className = 'wf-timer-text';

  const valEl = document.createElement('div');
  valEl.className = `val${tone === 'rest' ? ' rest' : ''}`;
  valEl.textContent = String(value);

  const lblEl = document.createElement('div');
  lblEl.className = 'lbl';
  lblEl.textContent = 'сек';

  textWrap.append(valEl, lblEl);
  wrap.append(svg, textWrap);

  let currentTotal = Math.max(1, Number(total) || 1);

  const applyOffset = (v) => {
    const safe = Math.max(0, Math.min(currentTotal, Number(v) || 0));
    const offset = CIRCUMFERENCE * (1 - safe / currentTotal);
    fill.style.strokeDashoffset = String(offset);
    valEl.textContent = String(Math.round(safe));
  };

  applyOffset(value);

  return {
    element: wrap,
    setValue(v) {
      applyOffset(v);
    },
    setTotal(t) {
      currentTotal = Math.max(1, Number(t) || 1);
      applyOffset(valEl.textContent);
    },
    getTextEl() {
      return valEl;
    }
  };
}
