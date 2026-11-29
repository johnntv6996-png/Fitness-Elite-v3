// services/seed-service.js
// Рефакторинг vs v3:
// - bulkPut вместо N вызовов save — одна readwrite-транзакция на store.
// - Эмитит exercise:created/product:created для каждого пресета (согласованность
//   с тем, как если бы пользователь создал их вручную).

import { EXERCISE_PRESETS } from '../data/presets/exercise-presets.js';
import { PRODUCT_PRESETS } from '../data/presets/product-presets.js';
import { createId } from '../core/math.js';

export class SeedService {
  #exerciseRepository;
  #productRepository;
  #storage;
  #events;
  #diagnostics;

  constructor({
    exerciseRepository,
    productRepository,
    storage,
    events,
    diagnostics
  }) {
    if (!exerciseRepository) {
      throw new Error('SeedService: exerciseRepository is required');
    }
    if (!productRepository) {
      throw new Error('SeedService: productRepository is required');
    }
    if (!storage) throw new Error('SeedService: storage is required');
    if (!diagnostics) throw new Error('SeedService: diagnostics is required');

    this.#exerciseRepository = exerciseRepository;
    this.#productRepository = productRepository;
    this.#storage = storage;
    this.#events = events ?? null;
    this.#diagnostics = diagnostics;
  }

  async seedIfRequired() {
    const existingExercises = await this.#exerciseRepository.getAll();
    const existingProducts = await this.#productRepository.getAll();

    let exerciseCount = 0;
    let productCount = 0;

    if (existingExercises.length === 0) {
      exerciseCount = await this.#seedExercises();
    } else {
      // Миграция медиа: у упражнений, посеянных до появления videoUrl/imageUrl
      // в пресетах, этих полей нет — добавляем из пресета по id. Без этого
      // видео/фото-плеер в модалке упражнения остаётся пустым у старых записей.
      await this.#migrateExerciseMedia(existingExercises);
    }

    if (existingProducts.length === 0) {
      productCount = await this.#seedProducts();
    }

    if (exerciseCount > 0 || productCount > 0) {
      this.#storage.set('presets_seeded_v1', true);
      this.#diagnostics.info('seed', 'Presets seeded', {
        exercises: exerciseCount,
        products: productCount
      });
    }

    return { exercises: exerciseCount, products: productCount };
  }

  async #seedExercises() {
    const now = new Date().toISOString();

    // Авто-создание категорий из уникальных muscleGroup пресетов.
    // Раньше пресеты имели только текстовое поле muscleGroup («Грудь», «Спина»…),
    // а упражнение ссылается на категорию через categoryId — поэтому все 20
    // упражнений после сида оказывались в «Без категории», и фильтр по категориям
    // был бесполезен. Теперь создаём по одной категории на каждый уникальный
    // muscleGroup и проставляем упражнениям categoryId.
    const muscleGroups = [];
    const seen = new Set();
    for (const preset of EXERCISE_PRESETS) {
      const mg = String(preset.muscleGroup ?? '').trim();
      if (mg && !seen.has(mg)) {
        seen.add(mg);
        muscleGroups.push(mg);
      }
    }

    const categoryByMuscle = new Map();
    const categories = [];
    for (const mg of muscleGroups) {
      const id = createId('cat');
      categoryByMuscle.set(mg, id);
      categories.push({
        id,
        name: mg,
        parentId: null,
        createdAt: now,
        updatedAt: now
      });
    }
    if (categories.length > 0 && this.#storage) {
      this.#storage.set('categories', categories);
      this.#events?.emit('categories:updated', categories);
    }

    const items = EXERCISE_PRESETS.map((preset) => {
      const mg = String(preset.muscleGroup ?? '').trim();
      return {
        ...preset,
        categoryId: categoryByMuscle.get(mg) || null,
        createdAt: now,
        updatedAt: now
      };
    });

    const written = await this.#exerciseRepository.bulkPut(items);

    if (this.#events) {
      for (const ex of items) {
        this.#events.emit('exercise:created', ex);
      }
      this.#events.emit('exercises:seeded', { count: written });
    }
    return written;
  }

  // Доливает videoUrl/imageUrl в существующие preset-упражнения, у которых этих
  // полей ещё нет. Идёт по id пресета; пользовательские упражнения (без
  // совпадения id) не трогает.
  async #migrateExerciseMedia(existingExercises) {
    const presetById = new Map(EXERCISE_PRESETS.map((p) => [p.id, p]));
    const now = new Date().toISOString();
    const toUpdate = [];
    for (const ex of existingExercises) {
      const preset = presetById.get(ex.id);
      if (!preset) continue;
      const hasVideo = Boolean(ex.videoUrl);
      const hasImage = Boolean(ex.imageUrl);
      if (hasVideo && hasImage) continue;
      const patch = { ...ex };
      if (!hasVideo && preset.videoUrl) patch.videoUrl = preset.videoUrl;
      if (!hasImage && preset.imageUrl) patch.imageUrl = preset.imageUrl;
      if (patch.videoUrl === ex.videoUrl && patch.imageUrl === ex.imageUrl) continue;
      patch.updatedAt = now;
      toUpdate.push(patch);
    }
    if (toUpdate.length === 0) return 0;
    const written = await this.#exerciseRepository.bulkPut(toUpdate);
    if (this.#events) {
      for (const ex of toUpdate) {
        this.#events.emit('exercise:updated', ex);
      }
      this.#diagnostics.info('seed', 'Exercise media migrated', { count: written });
    }
    return written;
  }

  async #seedProducts() {
    const now = new Date().toISOString();
    const items = PRODUCT_PRESETS.map((preset) => ({
      ...preset,
      createdAt: now,
      updatedAt: now
    }));

    const written = await this.#productRepository.bulkPut(items);

    if (this.#events) {
      for (const p of items) {
        this.#events.emit('product:created', p);
      }
      this.#events.emit('products:seeded', { count: written });
    }
    return written;
  }
}
