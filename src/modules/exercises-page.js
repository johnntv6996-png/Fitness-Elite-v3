import { createModal } from '../ui/primitives/modal.js';
import { createMediaPreviewElement } from '../core/media.js';
import { showToast } from '../ui/primitives/toast.js';

export function createExercisesPage({
  exerciseService,
  events,
  diagnostics,
  confirmation,
  toastHost
} = {}) {
  if (!exerciseService) throw new Error('ExercisesPage: exerciseService is required');
  if (!events) throw new Error('ExercisesPage: events is required');
  if (!diagnostics) throw new Error('ExercisesPage: diagnostics is required');
  if (!confirmation) throw new Error('ExercisesPage: confirmation is required');
  if (!toastHost) throw new Error('ExercisesPage: toastHost is required');

  const root = document.createElement('section');
  root.className = 'exercises-page';
  root.style.position = 'relative';

  // 'all' | 'uncategorized' | categoryId
  let selectedFilter = 'all';
  let searchQuery = '';

  let rowsContainerEl = null;
  let addBtnEl = null;
  let listEl = null;
  let activeMenuEl = null;

  function closeRowMenu() {
    if (activeMenuEl) {
      activeMenuEl.remove();
      activeMenuEl = null;
    }
  }

  function renderStars(count) {
    const val = Math.max(0, Math.min(5, Number(count) || 0));
    let html = '';
    for (let i = 1; i <= 5; i++) {
      html += i <= val
        ? '<i class="ph-fill ph-star" style="color:var(--color-accent);font-size:0.8em"></i>'
        : '<i class="ph ph-star" style="opacity:0.25;font-size:0.8em"></i>';
    }
    return html;
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function collectDescendantIds(catId, allCategories) {
    const ids = [catId];
    const kids = allCategories.filter((c) => (c.parentId || null) === catId);
    for (const k of kids) {
      ids.push(...collectDescendantIds(k.id, allCategories));
    }
    return ids;
  }

  function countInSubtree(catId, allExercises, allCategories) {
    const ids = collectDescendantIds(catId, allCategories);
    return allExercises.filter((e) => ids.includes(e.categoryId || null)).length;
  }

  function getAncestorChain(catId, allCategories) {
    const chain = [];
    let cursor = allCategories.find((c) => c.id === catId);
    const guard = new Set();
    while (cursor && !guard.has(cursor.id)) {
      guard.add(cursor.id);
      chain.unshift(cursor);
      cursor = cursor.parentId ? allCategories.find((c) => c.id === cursor.parentId) : null;
    }
    return chain;
  }

  function buildRecursiveOptions(categories, parentId = null, depth = 0) {
    const items = categories.filter((c) => (c.parentId || null) === parentId);
    let out = [];
    for (const c of items) {
      const prefix = depth > 0 ? `${'— '.repeat(depth)}` : '';
      out.push({ id: c.id, label: `${prefix}${c.name}` });
      out = out.concat(buildRecursiveOptions(categories, c.id, depth + 1));
    }
    return out;
  }

  function attachHorizontalScroll(barEl) {
    let scrollTimer = null;
    function markScrolling() {
      barEl.classList.add('is-scrolling');
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => barEl.classList.remove('is-scrolling'), 750);
    }

    barEl.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        barEl.scrollLeft += e.deltaY;
        markScrolling();
      }
    }, { passive: false });

    barEl.addEventListener('scroll', markScrolling, { passive: true });
  }

  function makePill(html, isActive, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.cssText = isActive
      ? 'padding:7px 14px;border-radius:20px;border:1px solid var(--color-accent);background:var(--color-accent);color:var(--color-text-on-accent);font-size:0.82em;font-weight:700;white-space:nowrap;cursor:pointer;display:inline-flex;align-items:center;gap:6px;flex-shrink:0;transition:all 0.2s'
      : 'padding:7px 14px;border-radius:20px;border:1px solid var(--color-border);background:var(--color-bg);color:var(--color-text-secondary);font-size:0.82em;font-weight:600;white-space:nowrap;cursor:pointer;display:inline-flex;align-items:center;gap:6px;flex-shrink:0;transition:all 0.2s';
    btn.innerHTML = html;
    btn.addEventListener('click', onClick);
    return btn;
  }
  function openRowGearMenu(gearBtn, rowParentId, selectedInThisRow) {
    const alreadySame = activeMenuEl && activeMenuEl.dataset.anchor === String(rowParentId || 'root');
    closeRowMenu();
    if (alreadySame) return;

    const menu = document.createElement('div');
    menu.dataset.anchor = String(rowParentId || 'root');
    menu.style.cssText = 'position:absolute;right:0;top:38px;z-index:60;min-width:230px;background:var(--color-bg-secondary);border:1px solid var(--color-border-accent);border-radius:14px;padding:6px;box-shadow:0 12px 32px rgba(0,0,0,0.65)';

    const items = [
      {
        icon: 'ph-plus',
        label: rowParentId ? 'Создать категорию в этом уровне' : 'Создать корневую категорию',
        disabled: false,
        color: 'var(--color-text)',
        action: () => openCategoryPrompt('create-sibling', { parentId: rowParentId })
      },
      {
        icon: 'ph-folder-plus',
        label: selectedInThisRow ? `Создать подкатегорию в «${selectedInThisRow.name}»` : 'Создать подкатегорию',
        disabled: !selectedInThisRow,
        color: 'var(--color-text)',
        action: () => openCategoryPrompt('create-child', selectedInThisRow)
      },
      {
        icon: 'ph-pencil-simple',
        label: 'Редактировать',
        disabled: !selectedInThisRow,
        color: 'var(--color-text)',
        action: () => openCategoryPrompt('rename', selectedInThisRow)
      },
      {
        icon: 'ph-trash',
        label: 'Удалить',
        disabled: !selectedInThisRow,
        color: 'var(--color-danger)',
        action: () => handleDeleteCategory(selectedInThisRow)
      }
    ];

    for (const it of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = it.disabled;
      btn.style.cssText = `display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;border:none;border-radius:10px;background:${it.color === 'var(--color-danger)' && !it.disabled ? 'rgba(248,113,113,0.12)' : 'transparent'};color:${it.disabled ? 'var(--color-text-muted)' : it.color};font-size:0.84em;font-weight:600;text-align:left;cursor:${it.disabled ? 'not-allowed' : 'pointer'}`;
      btn.innerHTML = `<i class="ph ${it.icon}" style="font-size:1.1em;flex-shrink:0"></i><span>${it.label}</span>`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeRowMenu();
        it.action();
      });
      menu.append(btn);
    }

    gearBtn.parentElement.append(menu);
    activeMenuEl = menu;
  }

  function renderCategoryRows(allExercises, allCategories) {
    closeRowMenu();
    rowsContainerEl.innerHTML = '';

    let chain = [];
    if (selectedFilter !== 'all' && selectedFilter !== 'uncategorized') {
      chain = getAncestorChain(selectedFilter, allCategories);
      if (!chain.length) selectedFilter = 'all';
    }

    // Строим список уровней: уровень 0 (корень) + по одной строке на каждый узел цепочки (если у него есть дети)
    const levels = [{ parentId: null, selectedNode: chain.length ? chain[0] : null }];
    for (let i = 0; i < chain.length; i++) {
      const node = chain[i];
      const children = allCategories.filter((c) => (c.parentId || null) === node.id);
      if (children.length > 0) {
        levels.push({
          parentId: node.id,
          selectedNode: chain[i + 1] || null
        });
      }
    }

    for (let lvl = 0; lvl < levels.length; lvl++) {
      const { parentId, selectedNode } = levels[lvl];
      const row = document.createElement('div');
      row.className = 'ex-cat-row';

      const bar = document.createElement('div');
      bar.className = 'ex-cats-bar';
      attachHorizontalScroll(bar);

      if (lvl === 0) {
        const uncatCount = allExercises.filter((e) => !e.categoryId).length;
        bar.append(
          makePill(
            `<i class="ph ph-squares-four"></i><span>Все (${allExercises.length})</span>`,
            selectedFilter === 'all',
            () => { selectedFilter = 'all'; refresh(); }
          ),
          makePill(
            `<i class="ph ph-question"></i><span>Без категории (${uncatCount})</span>`,
            selectedFilter === 'uncategorized',
            () => { selectedFilter = 'uncategorized'; refresh(); }
          )
        );
      }

      const levelCats = allCategories.filter((c) => (c.parentId || null) === parentId);
      for (const cat of levelCats) {
        const cnt = countInSubtree(cat.id, allExercises, allCategories);
        const isSelected = selectedNode && selectedNode.id === cat.id;
        const hasKids = allCategories.some((c) => (c.parentId || null) === cat.id);
        const caret = hasKids
          ? `<i class="ph ${isSelected ? 'ph-caret-down' : 'ph-caret-right'}" style="font-size:0.85em"></i>`
          : '';
        bar.append(
          makePill(
            `${caret}<i class="ph ph-tag"></i><span>${cat.name} (${cnt})</span>`,
            isSelected,
            () => { selectedFilter = cat.id; refresh(); }
          )
        );
      }

      const gearBtn = document.createElement('button');
      gearBtn.type = 'button';
      gearBtn.className = 'ex-row-gear';
      gearBtn.title = 'Управление категориями этого уровня';
      gearBtn.innerHTML = '<i class="ph ph-gear"></i>';
      gearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openRowGearMenu(gearBtn, parentId, selectedNode);
      });

      row.append(bar, gearBtn);
      rowsContainerEl.append(row);
    }

    const activeCat = chain.length ? chain[chain.length - 1] : null;
    addBtnEl.innerHTML = activeCat
      ? `<i class="ph ph-plus-circle"></i><span>Добавить в «${activeCat.name}»</span>`
      : '<i class="ph ph-plus-circle"></i><span>Добавить упражнение</span>';
  }

  function buildShell() {
    const title = document.createElement('h2');
    title.className = 'page-title';
    title.innerHTML = '<i class="ph ph-books"></i> База упражнений';

    const panel = document.createElement('div');
    panel.className = 'home-card';

    const panelHead = document.createElement('div');
    panelHead.style.cssText = 'display:flex;align-items:center;gap:8px;font-weight:700;font-size:0.95em;margin-bottom:12px';
    panelHead.innerHTML = '<i class="ph ph-folder" style="color:var(--color-accent);font-size:1.15em"></i><span>Категории</span>';

    rowsContainerEl = document.createElement('div');

    const hint = document.createElement('div');
    hint.className = 'app-hint';
    hint.style.cssText = 'font-size:0.75em;color:var(--color-text-muted);display:flex;align-items:center;gap:6px;margin:6px 0 12px';
    hint.innerHTML = '<i class="ph ph-info"></i><span>Скролль мышкой или пальцем. Кликни на категорию.</span>';

    const searchInp = document.createElement('input');
    searchInp.type = 'text';
    searchInp.className = 'input';
    searchInp.style.marginBottom = '0';
    searchInp.placeholder = 'Поиск по названию, описанию...';
    searchInp.addEventListener('input', (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      refresh();
    });

    panel.append(panelHead, rowsContainerEl, hint, searchInp);

    addBtnEl = document.createElement('button');
    addBtnEl.type = 'button';
    addBtnEl.className = 'btn btn--primary';
    addBtnEl.style.cssText = 'width:100%;border-radius:14px;padding:13px 16px;font-size:0.98em;margin:6px 0 18px';
    addBtnEl.addEventListener('click', () => openExerciseFormModal(null));

    listEl = document.createElement('div');

    root.append(title, panel, addBtnEl, listEl);
  }
  function openCategoryPrompt(mode, target) {
    const isRename = mode === 'rename';
    const titleMap = {
      'create-sibling': target && target.parentId ? 'Новая категория в уровне' : 'Создать корневую категорию',
      'create-child': `Подкатегория в «${target ? target.name : ''}»`,
      rename: 'Переименовать категорию'
    };

    const form = document.createElement('form');
    form.style.cssText = 'display:flex;flex-direction:column;gap:10px;margin:12px 0';

    const inp = document.createElement('input');
    inp.className = 'input';
    inp.required = true;
    inp.placeholder = 'Название категории';
    inp.value = isRename && target ? target.name : '';

    const btn = document.createElement('button');
    btn.type = 'submit';
    btn.className = 'btn btn--primary';
    btn.textContent = isRename ? 'Сохранить' : 'Создать';

    form.append(inp, btn);

    const modal = createModal({ title: titleMap[mode], content: form });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        if (mode === 'create-sibling') {
          const created = exerciseService.createCategory({
            name: inp.value,
            parentId: target ? target.parentId : null
          });
          selectedFilter = created.id;
          showToast(toastHost, 'Категория создана');
        } else if (mode === 'create-child' && target) {
          const created = exerciseService.createCategory({
            name: inp.value,
            parentId: target.id
          });
          selectedFilter = created.id;
          showToast(toastHost, 'Подкатегория создана');
        } else if (isRename && target) {
          exerciseService.renameCategory(target.id, inp.value);
          showToast(toastHost, 'Категория обновлена');
        }
        modal.close();
      } catch (err) {
        showToast(toastHost, err.message, true);
      }
    });

    document.body.append(modal.element);
    inp.focus();
  }

  async function handleDeleteCategory(cat) {
    if (!cat) return;
    const ok = await confirmation.confirm({
      title: 'Удалить категорию',
      message: `Удалить категорию «${cat.name}»? Вложенные папки поднимутся на уровень выше.`
    });
    if (!ok) return;
    const fallback = cat.parentId || 'all';
    await exerciseService.deleteCategory(cat.id);
    selectedFilter = fallback;
    showToast(toastHost, 'Категория удалена');
  }

  function openViewModal(ex) {
    const box = document.createElement('div');
    box.style.cssText = 'display:flex;flex-direction:column;gap:10px;margin:12px 0';

    const media = createMediaPreviewElement(ex.imageUrl, ex.videoUrl);
    if (media) box.append(media);

    const badges = document.createElement('div');
    badges.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px';
    if (ex.muscles || ex.muscleGroup) {
      const b = document.createElement('span');
      b.className = 'ex-badge';
      b.innerHTML = '<i class="ph ph-person-arms-spread"></i> ';
      b.append(ex.muscles || ex.muscleGroup);
      badges.append(b);
    }
    if (ex.inventory) {
      const b = document.createElement('span');
      b.className = 'ex-badge';
      b.innerHTML = '<i class="ph ph-barbell"></i> ';
      b.append(ex.inventory);
      badges.append(b);
    }
    if (ex.timer > 0) {
      const b = document.createElement('span');
      b.className = 'ex-badge';
      b.innerHTML = `<i class="ph ph-timer"></i> Работа: ${ex.timer} с`;
      badges.append(b);
    }
    if (ex.restTimer > 0) {
      const b = document.createElement('span');
      b.className = 'ex-badge';
      b.innerHTML = `<i class="ph ph-hourglass"></i> Отдых: ${ex.restTimer} с`;
      badges.append(b);
    }

    const ratings = document.createElement('div');
    ratings.style.cssText = 'display:flex;gap:16px;font-size:0.85em;color:var(--color-text-secondary)';
    ratings.innerHTML = `
      <div>Сложность: ${renderStars(ex.difficulty)}</div>
      <div>Эффективность: ${renderStars(ex.effectiveness)}</div>
    `;

    box.append(badges, ratings);

    if (ex.description) {
      const section = document.createElement('div');
      section.className = 'ex-view-section';
      const h3 = document.createElement('h3');
      h3.innerHTML = '<i class="ph ph-text-aa"></i> Описание';
      const desc = document.createElement('p');
      desc.style.cssText = 'margin:0;color:var(--color-text);line-height:1.5;white-space:pre-wrap';
      desc.textContent = ex.description;
      section.append(h3, desc);
      box.append(section);
    }

    if (ex.notes) {
      const section = document.createElement('div');
      section.className = 'ex-view-section ex-view-section--notes';
      const h3 = document.createElement('h3');
      h3.innerHTML = '<i class="ph ph-notebook"></i> Заметки';
      const note = document.createElement('p');
      note.style.cssText = 'margin:0;font-size:0.9em;color:var(--color-text-secondary);white-space:pre-wrap';
      note.textContent = ex.notes;
      section.append(h3, note);
      box.append(section);
    }

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:8px;margin-top:8px';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn--secondary';
    editBtn.style.flex = '1';
    editBtn.innerHTML = '<i class="ph ph-pencil-simple"></i> Изменить';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn--danger';
    delBtn.style.flex = '1';
    delBtn.innerHTML = '<i class="ph ph-trash"></i> Удалить';

    actions.append(editBtn, delBtn);
    box.append(actions);

    const modal = createModal({ title: ex.name, content: box });

    editBtn.addEventListener('click', () => {
      modal.close();
      openExerciseFormModal(ex);
    });

    delBtn.addEventListener('click', async () => {
      const ok = await confirmation.confirm({
        title: 'Удаление упражнения',
        message: `Удалить «${ex.name}» из базы?`
      });
      if (!ok) return;
      await exerciseService.delete(ex.id);
      modal.close();
      showToast(toastHost, 'Упражнение удалено');
    });

    document.body.append(modal.element);
  }

  function openExerciseFormModal(existingEx) {
    const isEdit = Boolean(existingEx);
    const categories = exerciseService.getCategories();
    const defaultCat = isEdit
      ? (existingEx.categoryId || '')
      : (selectedFilter !== 'all' && selectedFilter !== 'uncategorized' ? selectedFilter : '');

    const treeOpts = buildRecursiveOptions(categories);
    const catOptions = ['<option value="">Без категории</option>'].concat(
      treeOpts.map((o) => `<option value="${o.id}" ${o.id === defaultCat ? 'selected' : ''}>${o.label}</option>`)
    );

    const form = document.createElement('form');
    form.style.cssText = 'display:flex;flex-direction:column;gap:8px;margin:12px 0';
    form.innerHTML = `
      <label class="field-label">Название *</label>
      <input name="name" class="input" required placeholder="Например: Жим гантелей лёжа" value="${isEdit ? existingEx.name.replace(/"/g, '&quot;') : ''}">
      <label class="field-label">Категория</label>
      <select name="categoryId" class="input">${catOptions.join('')}</select>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <div><label class="field-label">Мышцы</label><input name="muscles" class="input" placeholder="Грудь, трицепс..." value="${isEdit ? (existingEx.muscles || existingEx.muscleGroup || '').replace(/"/g, '&quot;') : ''}"></div>
        <div><label class="field-label">Инвентарь</label><input name="inventory" class="input" placeholder="Гантели, Турник..." value="${isEdit ? (existingEx.inventory || '').replace(/"/g, '&quot;') : ''}"></div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">
        <div><label class="field-label">Сложн.</label><input name="difficulty" type="number" min="1" max="5" class="input" value="${isEdit ? existingEx.difficulty : 2}"></div>
        <div><label class="field-label">Эффект.</label><input name="effectiveness" type="number" min="1" max="5" class="input" value="${isEdit ? existingEx.effectiveness : 4}"></div>
        <div><label class="field-label">Таймер</label><input name="timer" type="number" min="0" class="input" value="${isEdit ? existingEx.timer : 0}"></div>
        <div><label class="field-label">Отдых</label><input name="restTimer" type="number" min="0" class="input" value="${isEdit ? existingEx.restTimer : 60}"></div>
      </div>
      <label class="field-label">Фото (URL)</label>
      <input name="imageUrl" class="input" placeholder="https://..." value="${isEdit ? (existingEx.imageUrl || '').replace(/"/g, '&quot;') : ''}">
      <label class="field-label">Видео (YouTube / Rutube / VK / MP4)</label>
      <input name="videoUrl" class="input" placeholder="https://..." value="${isEdit ? (existingEx.videoUrl || '').replace(/"/g, '&quot;') : ''}">
      <label class="field-label">Описание</label>
      <input name="description" class="input" placeholder="Техника выполнения" value="${isEdit ? (existingEx.description || '').replace(/"/g, '&quot;') : ''}">
      <label class="field-label">Заметка</label>
      <input name="notes" class="input" placeholder="Совет или противопоказания" value="${isEdit ? (existingEx.notes || '').replace(/"/g, '&quot;') : ''}">
      <button type="submit" class="btn btn--primary" style="margin-top:4px">${isEdit ? 'Сохранить изменения' : 'Добавить упражнение'}</button>
    `;

    const modal = createModal({
      title: isEdit ? 'Редактировать упражнение' : 'Новое упражнение',
      content: form
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const musclesVal = String(fd.get('muscles') || '').trim();
      const payload = {
        name: fd.get('name'),
        categoryId: fd.get('categoryId') || null,
        muscles: musclesVal,
        muscleGroup: musclesVal,
        inventory: fd.get('inventory'),
        difficulty: fd.get('difficulty'),
        effectiveness: fd.get('effectiveness'),
        timer: fd.get('timer'),
        restTimer: fd.get('restTimer'),
        imageUrl: fd.get('imageUrl'),
        videoUrl: fd.get('videoUrl'),
        description: fd.get('description'),
        notes: fd.get('notes')
      };

      try {
        if (isEdit) {
          await exerciseService.update(existingEx.id, payload);
          showToast(toastHost, 'Упражнение обновлено');
        } else {
          await exerciseService.create(payload);
          showToast(toastHost, 'Упражнение добавлено');
        }
        modal.close();
      } catch (err) {
        diagnostics.error('exercises-page', 'Save failed', { error: err });
        showToast(toastHost, err.message || 'Ошибка сохранения', true);
      }
    });

    document.body.append(modal.element);
  }

  async function refresh() {
    const allExercises = await exerciseService.getAll();
    const allCategories = exerciseService.getCategories();

    renderCategoryRows(allExercises, allCategories);

    const filtered = allExercises.filter((ex) => {
      if (searchQuery) {
        const hay = `${ex.name} ${ex.description || ''} ${ex.muscles || ''} ${ex.inventory || ''}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      if (selectedFilter === 'all') return true;
      if (selectedFilter === 'uncategorized') return !ex.categoryId;

      const allowedIds = collectDescendantIds(selectedFilter, allCategories);
      return allowedIds.includes(ex.categoryId || null);
    });

    filtered.sort((a, b) => a.name.localeCompare(b.name));
    listEl.innerHTML = '';

    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'text-align:center;padding:48px 16px;color:var(--color-text-secondary)';
      empty.innerHTML = `
        <i class="ph ph-books" style="font-size:3.2em;color:var(--color-accent);opacity:0.45;display:block;margin:0 auto 12px"></i>
        <div style="font-size:0.95em">Ничего не найдено. Добавь первое упражнение!</div>
      `;
      listEl.append(empty);
      return;
    }

    for (const ex of filtered) {
      const card = document.createElement('div');
      card.className = 'ex-card' + (ex.favorite ? ' favorite' : '');

      // Путь категории («Грудь / Подкатегория») — как в v2 getCategoryPath.
      const catPath = ex.categoryId
        ? getAncestorChain(ex.categoryId, allCategories).map((c) => c.name).join(' / ')
        : '';

      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:start">
          <div style="flex:1;min-width:0">
            <h4 style="margin:0 0 6px 0;color:var(--color-accent);font-size:1.05em;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span>${escapeHtml(ex.name)}</span>
              ${ex.videoUrl ? '<i class="ph ph-video-camera" style="color:var(--color-info)"></i>' : ''}
              ${ex.imageUrl ? '<i class="ph ph-image" style="color:var(--color-info)"></i>' : ''}
              ${ex.timer > 0 ? '<i class="ph ph-timer" style="color:var(--color-accent)"></i>' : ''}
            </h4>
            <div style="font-size:0.85em;opacity:0.7;margin-bottom:6px;display:flex;align-items:center;gap:6px">
              <i class="ph ph-tag"></i> ${escapeHtml(catPath || 'Без категории')}
            </div>
            <div style="font-size:0.8em;opacity:0.7;display:flex;gap:16px;flex-wrap:wrap">
              <span style="display:flex;align-items:center;gap:4px"><i class="ph ph-fire" style="color:var(--color-warning)"></i> ${renderStars(ex.difficulty)}</span>
              <span style="display:flex;align-items:center;gap:4px"><i class="ph ph-target" style="color:var(--color-success)"></i> ${renderStars(ex.effectiveness)}</span>
            </div>
          </div>
          <div style="display:flex;gap:6px;margin-left:10px;align-items:center;flex-shrink:0"></div>
        </div>
      `;

      const actionsBox = card.querySelector('div[style*="display:flex;gap:6px"]');

      // fav-btn — как в v2 .fav-btn (stopPropagation).
      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      favBtn.className = 'ex-fav-btn' + (ex.favorite ? ' is-active' : '');
      favBtn.title = ex.favorite ? 'Убрать из избранного' : 'В избранное';
      favBtn.setAttribute('aria-label', favBtn.title);
      favBtn.innerHTML = `<i class="${ex.favorite ? 'ph-fill' : 'ph'} ph-star"></i>`;
      favBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        try {
          await exerciseService.toggleFavorite(ex.id);
        } catch (err) {
          diagnostics.error('exercises-page', 'toggleFavorite failed', { error: err?.message });
          showToast(toastHost, 'Не удалось изменить избранное', { variant: 'error' });
        }
      });

      // edit / delete — как в v2 (мелкие кнопки с иконкой).
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn--secondary ex-card-action';
      editBtn.title = 'Изменить';
      editBtn.innerHTML = '<i class="ph ph-pencil-simple"></i>';
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openExerciseFormModal(ex);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn--danger ex-card-action';
      delBtn.title = 'Удалить';
      delBtn.innerHTML = '<i class="ph ph-trash"></i>';
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const ok = await confirmation.confirm({
          title: 'Удаление упражнения',
          message: `Удалить «${ex.name}» из базы?`
        });
        if (!ok) return;
        try {
          await exerciseService.delete(ex.id);
          showToast(toastHost, 'Упражнение удалено');
        } catch (err) {
          diagnostics.error('exercises-page', 'delete failed', { error: err?.message });
          showToast(toastHost, 'Не удалось удалить', { variant: 'error' });
        }
      });

      actionsBox.append(favBtn, editBtn, delBtn);
      card.addEventListener('click', () => openViewModal(ex));
      listEl.append(card);
    }
  }

  buildShell();
  document.addEventListener('click', closeRowMenu);

  const unsubCreated = events.on('exercise:created', refresh);
  const unsubUpdated = events.on('exercise:updated', refresh);
  const unsubDeleted = events.on('exercise:deleted', refresh);
  const unsubCats = events.on('categories:updated', refresh);

  refresh();

  return {
    element: root,
    destroy() {
      document.removeEventListener('click', closeRowMenu);
      unsubCreated();
      unsubUpdated();
      unsubDeleted();
      unsubCats();
      root.remove();
    }
  };
}
