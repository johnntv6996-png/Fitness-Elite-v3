// modules/onboarding-page.js
// Итерация 2. Перенос reference/modules/onboarding.js в DI-архитектуру v3.
//
// Отличия от reference:
// - 4 шага как в reference (goal → level → equipment → daysPerWeek), но с пятым
//   финальным шагом «Имя» — раньше имя спрашивалось только в settings, теперь
//   на онбординге (профиль становится полным сразу).
// - DOM-построение через createElement вместо строкового innerHTML (безопаснее
//   и согласовано с остальными модулями v3).
// - Прогресс-бар через ui/primitives/progress-bar.js.
// - Сохранение через OnboardingService.saveDraft() на каждом шаге,
//   complete() в конце (генерирует дефолтный план + редирект на home).
// - 5-й шаг (имя) — необязательный: можно «Пропустить».

import { createProgressBar } from '../ui/primitives/progress-bar.js';
import { showToast } from '../ui/primitives/toast.js';
import {
  ONBOARDING_GOALS,
  ONBOARDING_LEVELS,
  ONBOARDING_EQUIPMENT,
  ONBOARDING_FREQUENCY
} from '../services/onboarding-service.js';

const TOTAL_STEPS = 5;

export function createOnboardingPage({
  onboardingService,
  events,
  onNavigate,
  toastHost
} = {}) {
  if (!onboardingService) throw new Error('OnboardingPage: onboardingService is required');
  if (!events) throw new Error('OnboardingPage: events is required');

  const element = document.createElement('section');
  element.className = 'onboarding-page';

  const profile = onboardingService.getProfile();
  let currentStep = 0;
  const answers = {
    goal: profile.goal || '',
    level: profile.level || 'beginner',
    equipment: Array.isArray(profile.equipment) ? [...profile.equipment] : [],
    daysPerWeek: profile.daysPerWeek || 3,
    name: profile.name || ''
  };

  const progressBar = createProgressBar({
    value: 1,
    max: TOTAL_STEPS,
    tone: 'gold',
    showFraction: true
  });

  const contentWrap = document.createElement('div');
  contentWrap.className = 'onboarding-content';

  element.append(progressBar.element, contentWrap);

  function canContinue() {
    if (currentStep === 0) return Boolean(answers.goal);
    if (currentStep === 1) return Boolean(answers.level);
    if (currentStep === 2) return answers.equipment.length > 0;
    if (currentStep === 3) return Boolean(answers.daysPerWeek);
    if (currentStep === 4) return true; // имя необязательно
    return false;
  }

  function makeOption({ id, label, icon, description, isSelected, onSelect }) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `onboarding-option${isSelected ? ' is-selected' : ''}`;
    btn.dataset.optionId = String(id);

    if (icon) {
      const iconEl = document.createElement('i');
      iconEl.className = `ph ${icon}`;
      iconEl.style.fontSize = '1.3em';
      btn.append(iconEl);
    }

    const textWrap = document.createElement('div');
    textWrap.className = 'onboarding-option__text';

    const nameEl = document.createElement('div');
    nameEl.className = 'onboarding-option__name';
    nameEl.textContent = label;
    textWrap.append(nameEl);

    if (description) {
      const descEl = document.createElement('div');
      descEl.className = 'onboarding-option__desc';
      descEl.textContent = description;
      textWrap.append(descEl);
    }
    btn.append(textWrap);

    if (isSelected) {
      const checkEl = document.createElement('i');
      checkEl.className = 'ph ph-check-circle onboarding-option__check';
      btn.append(checkEl);
    }

    btn.addEventListener('click', onSelect);
    return btn;
  }

  function renderStep() {
    contentWrap.innerHTML = '';

    let title = '';
    let subtitle = '';
    const optionsWrap = document.createElement('div');
    optionsWrap.className = 'onboarding-options';

    if (currentStep === 0) {
      title = 'Какая у тебя цель?';
      subtitle = 'Это поможет подобрать подходящие тренировки.';
      for (const goal of ONBOARDING_GOALS) {
        optionsWrap.append(makeOption({
          id: goal.id,
          label: goal.label,
          icon: goal.icon,
          isSelected: answers.goal === goal.id,
          onSelect: () => {
            answers.goal = goal.id;
            onboardingService.saveDraft({ goal: goal.id });
            renderStep();
          }
        }));
      }
    } else if (currentStep === 1) {
      title = 'Твой уровень подготовки';
      subtitle = 'Позже можно изменить в профиле.';
      for (const level of ONBOARDING_LEVELS) {
        optionsWrap.append(makeOption({
          id: level.id,
          label: level.label,
          icon: 'ph-medal',
          description: level.description,
          isSelected: answers.level === level.id,
          onSelect: () => {
            answers.level = level.id;
            onboardingService.saveDraft({ level: level.id });
            renderStep();
          }
        }));
      }
    } else if (currentStep === 2) {
      title = 'Какое оборудование доступно?';
      subtitle = 'Можно выбрать несколько вариантов.';
      for (const item of ONBOARDING_EQUIPMENT) {
        const isSel = answers.equipment.includes(item.id);
        optionsWrap.append(makeOption({
          id: item.id,
          label: item.label,
          icon: item.icon,
          isSelected: isSel,
          onSelect: () => {
            const idx = answers.equipment.indexOf(item.id);
            if (idx === -1) answers.equipment.push(item.id);
            else answers.equipment.splice(idx, 1);
            onboardingService.saveDraft({ equipment: [...answers.equipment] });
            renderStep();
          }
        }));
      }
    } else if (currentStep === 3) {
      title = 'Сколько дней в неделю готов тренироваться?';
      subtitle = 'Это определит структуру первой программы.';
      for (const item of ONBOARDING_FREQUENCY) {
        optionsWrap.append(makeOption({
          id: String(item.id),
          label: item.label,
          icon: 'ph-calendar-check',
          isSelected: answers.daysPerWeek === item.id,
          onSelect: () => {
            answers.daysPerWeek = item.id;
            onboardingService.saveDraft({ daysPerWeek: item.id });
            renderStep();
          }
        }));
      }
    } else if (currentStep === 4) {
      title = 'Как тебя зовут?';
      subtitle = 'Необязательно — используем для приветствия.';

      const inputWrap = document.createElement('div');
      inputWrap.className = 'onboarding-name';

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'input';
      input.placeholder = 'Например, Алексей';
      input.value = answers.name;
      input.maxLength = 60;
      input.addEventListener('input', () => {
        answers.name = input.value;
      });
      inputWrap.append(input);
      optionsWrap.append(inputWrap);
    }

    const head = document.createElement('div');
    head.className = 'onboarding-head';

    const titleEl = document.createElement('h2');
    titleEl.className = 'onboarding-title';
    titleEl.textContent = title;

    const subtitleEl = document.createElement('p');
    subtitleEl.className = 'onboarding-subtitle';
    subtitleEl.textContent = subtitle;

    head.append(titleEl, subtitleEl);

    const actionsRow = document.createElement('div');
    actionsRow.className = 'onboarding-actions';

    if (currentStep > 0) {
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'btn btn--secondary onboarding-actions__back';
      backBtn.innerHTML = '<i class="ph ph-arrow-left"></i> Назад';
      backBtn.addEventListener('click', () => {
        currentStep -= 1;
        progressBar.setValue(currentStep + 1, TOTAL_STEPS);
        renderStep();
      });
      actionsRow.append(backBtn);
    }

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn--primary onboarding-actions__next';
    nextBtn.disabled = !canContinue();
    nextBtn.innerHTML = currentStep === TOTAL_STEPS - 1
      ? 'Завершить <i class="ph ph-check"></i>'
      : 'Далее <i class="ph ph-arrow-right"></i>';
    nextBtn.addEventListener('click', () => {
      if (!canContinue()) return;
      if (currentStep === TOTAL_STEPS - 1) {
        completeOnboarding();
        return;
      }
      currentStep += 1;
      progressBar.setValue(currentStep + 1, TOTAL_STEPS);
      renderStep();
    });
    actionsRow.append(nextBtn);

    contentWrap.append(head, optionsWrap, actionsRow);

    // автофокус на инпуте имени
    if (currentStep === 4) {
      requestAnimationFrame(() => {
        const input = contentWrap.querySelector('input');
        if (input) input.focus();
      });
    }
  }

  function completeOnboarding() {
    onboardingService.complete(answers);
    if (toastHost) showToast(toastHost, 'Профиль создан! План на неделю готов.');
    if (typeof onNavigate === 'function') onNavigate('home');
  }

  progressBar.setValue(1, TOTAL_STEPS);
  renderStep();

  return {
    element,
    destroy() {
      element.remove();
    }
  };
}
