import { createId, clampInt } from '../core/math.js';

export class ExerciseService {
  #repository;
  #storage;
  #events;
  #diagnostics;

  constructor({ repository, storage, events, diagnostics }) {
    if (!repository) throw new Error('ExerciseService: repository is required');
    if (!events) throw new Error('ExerciseService: events is required');
    if (!diagnostics) throw new Error('ExerciseService: diagnostics is required');

    this.#repository = repository;
    this.#storage = storage || null;
    this.#events = events;
    this.#diagnostics = diagnostics;
  }

  async getAll() {
    return this.#repository.getAll();
  }

  async getById(id) {
    return this.#repository.getById(id);
  }

  getCategories() {
    if (!this.#storage) return [];
    const list = this.#storage.get('categories');
    return Array.isArray(list) ? list : [];
  }

  createCategory({ name, parentId = null } = {}) {
    if (!this.#storage) throw new Error('ExerciseService: storage is required for categories');
    const cleanName = String(name ?? '').trim();
    if (!cleanName) throw new Error('Название категории обязательно');

    const categories = this.getCategories();
    const cat = {
      id: createId('cat'),
      name: cleanName,
      parentId: parentId || null,
      createdAt: new Date().toISOString()
    };

    categories.push(cat);
    this.#storage.set('categories', categories);
    this.#events.emit('categories:updated', categories);
    return cat;
  }

  renameCategory(id, name) {
    if (!this.#storage) throw new Error('ExerciseService: storage is required');
    const cleanName = String(name ?? '').trim();
    if (!cleanName) throw new Error('Название категории обязательно');

    const categories = this.getCategories();
    const next = categories.map((c) => (c.id === id ? { ...c, name: cleanName } : c));
    this.#storage.set('categories', next);
    this.#events.emit('categories:updated', next);
    return true;
  }

  async deleteCategory(id) {
    if (!this.#storage) return false;
    const categories = this.getCategories();
    const target = categories.find((c) => c.id === id);
    if (!target) return false;

    const parentId = target.parentId || null;
    const nextCats = categories
      .filter((c) => c.id !== id)
      .map((c) => (c.parentId === id ? { ...c, parentId } : c));

    this.#storage.set('categories', nextCats);

    const all = await this.getAll();
    for (const ex of all) {
      if (ex.categoryId === id) {
        await this.update(ex.id, { categoryId: parentId });
      }
    }

    this.#events.emit('categories:updated', nextCats);
    return true;
  }

  async toggleFavorite(id) {
    const existing = await this.#repository.getById(id);
    if (!existing) return null;
    return this.update(id, { favorite: !existing.favorite });
  }

  async create(input = {}) {
    const now = new Date().toISOString();
    const exercise = this.#normalize({
      ...input,
      id: createId('ex'),
      createdAt: now,
      updatedAt: now
    });

    if (!exercise.name) throw new Error('Название упражнения обязательно');

    const saved = await this.#repository.save(exercise);
    this.#events.emit('exercise:created', saved);
    return saved;
  }

  async update(id, changes = {}) {
    const existing = await this.#repository.getById(id);
    if (!existing) throw new Error(`ExerciseService: exercise "${id}" not found`);

    const updated = this.#normalize({
      ...existing,
      ...changes,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString()
    });

    if (!updated.name) throw new Error('Название упражнения обязательно');

    const saved = await this.#repository.save(updated);
    this.#events.emit('exercise:updated', saved);
    return saved;
  }

  async delete(id) {
    const existing = await this.#repository.getById(id);
    if (!existing) return false;

    await this.#repository.delete(id);
    this.#events.emit('exercise:deleted', { id });
    return true;
  }

  #normalize(raw) {
    return {
      id: String(raw.id || createId('ex')),
      name: String(raw.name ?? '').trim(),
      categoryId: raw.categoryId || null,
      muscleGroup: String(raw.muscleGroup ?? '').trim(),
      muscles: String(raw.muscles ?? '').trim(),
      type: String(raw.type ?? 'strength').trim() || 'strength',
      description: String(raw.description ?? '').trim(),
      notes: String(raw.notes ?? '').trim(),
      inventory: String(raw.inventory ?? '').trim(),
      imageUrl: String(raw.imageUrl ?? '').trim(),
      videoUrl: String(raw.videoUrl ?? '').trim(),
      favorite: Boolean(raw.favorite),
      difficulty: clampInt(raw.difficulty, 1, 5, 2),
      effectiveness: clampInt(raw.effectiveness, 1, 5, 4),
      timer: clampInt(raw.timer, 0, 3600, 0),
      restTimer: clampInt(raw.restTimer, 0, 3600, 60),
      createdAt: raw.createdAt || new Date().toISOString(),
      updatedAt: raw.updatedAt || new Date().toISOString()
    };
  }
}
