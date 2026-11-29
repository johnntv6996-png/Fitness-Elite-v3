// services/nutrition-service.js
// Рефакторинг vs v3:
// - #createId/#parseNumber/#round убраны, импорт из core/math.js.
// - Валидация mealType (breakfast/lunch/dinner/snack/other).
// - deleteProduct проверяет ссылочную целостность: если есть food-entries
//   с этим productId, кидает ошибку (раньше продукт удалялся, записи оставались).
// - дата через todayStr() из math.js.

import { createId, parseNumber, round, todayStr } from '../core/math.js';

const MEAL_TYPES = Object.freeze(['breakfast', 'lunch', 'dinner', 'snack', 'other']);
const SERVING_UNITS = Object.freeze(['г', 'мл', 'шт', 'банка']);

function normalizeMealType(value) {
  const v = String(value ?? 'other').trim().toLowerCase();
  return MEAL_TYPES.includes(v) ? v : 'other';
}

function normalizeServingUnit(value) {
  const v = String(value ?? 'г').trim();
  return SERVING_UNITS.includes(v) ? v : 'г';
}

export class NutritionService {
  #productRepository;
  #foodEntryRepository;
  #events;
  #diagnostics;

  constructor({
    productRepository,
    foodEntryRepository,
    events,
    diagnostics
  }) {
    if (!productRepository) {
      throw new Error('NutritionService: productRepository is required');
    }
    if (!foodEntryRepository) {
      throw new Error('NutritionService: foodEntryRepository is required');
    }
    if (!events) throw new Error('NutritionService: events is required');
    if (!diagnostics) throw new Error('NutritionService: diagnostics is required');

    this.#productRepository = productRepository;
    this.#foodEntryRepository = foodEntryRepository;
    this.#events = events;
    this.#diagnostics = diagnostics;
  }

  async getProducts() {
    const products = await this.#productRepository.getAll();
    return products.sort((a, b) => a.name.localeCompare(b.name));
  }

  async getProductById(id) {
    return this.#productRepository.getById(id);
  }

  async createProduct({
    name,
    calories,
    protein,
    fat,
    carbs,
    servingSize = 100,
    servingUnit = 'г'
  } = {}) {
    const productName = String(name ?? '').trim();
    if (!productName) {
      throw new Error('NutritionService: product name is required');
    }

    const product = {
      id: createId('product'),
      name: productName,
      calories: parseNumber(calories),
      protein: parseNumber(protein),
      fat: parseNumber(fat),
      carbs: parseNumber(carbs),
      servingSize: parseNumber(servingSize) || 100,
      servingUnit: normalizeServingUnit(servingUnit),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const saved = await this.#productRepository.save(product);
    this.#events.emit('product:created', saved);
    return saved;
  }

  async deleteProduct(id) {
    const product = await this.#productRepository.getById(id);
    if (!product) return false;

    const linkedEntries = await this.#foodEntryRepository.getByProductId(id);
    if (linkedEntries.length > 0) {
      throw new Error(
        `NutritionService: cannot delete product "${id}" — ${linkedEntries.length} food entries reference it`
      );
    }

    await this.#productRepository.delete(id);
    this.#events.emit('product:deleted', { id });
    return true;
  }

  /**
   * Обновить поля существующего продукта. Сохраняет id и createdAt,
   * обновляет updatedAt. Если поле не передано — берётся из existing.
   * Итерация 3: раньше продукт можно было только создать или удалить,
   * опечатку приходилось «лечить» через удаление + пересоздание (что
   * невозможно, пока на продукт ссылаются food-записи).
   *
   * ВАЖНО: обновление НЕ пересчитывает существующие food-записи — они
   * хранят снимок КБЖУ на момент добавления. Это сознательное решение:
   * дневник — историческая запись, а не живой расчёт.
   */
  async updateProduct(id, {
    name,
    calories,
    protein,
    fat,
    carbs,
    servingSize,
    servingUnit
  } = {}) {
    const existing = await this.#productRepository.getById(id);
    if (!existing) {
      throw new Error(`NutritionService: product "${id}" not found`);
    }

    const productName = String(name ?? existing.name).trim();
    if (!productName) {
      throw new Error('NutritionService: product name is required');
    }

    const updated = {
      ...existing,
      name: productName,
      calories: parseNumber(calories ?? existing.calories),
      protein: parseNumber(protein ?? existing.protein),
      fat: parseNumber(fat ?? existing.fat),
      carbs: parseNumber(carbs ?? existing.carbs),
      servingSize: parseNumber(servingSize ?? existing.servingSize) || existing.servingSize || 100,
      servingUnit: normalizeServingUnit(servingUnit ?? existing.servingUnit),
      updatedAt: new Date().toISOString()
    };

    const saved = await this.#productRepository.save(updated);
    this.#events.emit('product:updated', saved);
    return saved;
  }

  async getEntriesByDate(date) {
    const entries = await this.#foodEntryRepository.getByDate(date);
    return entries.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }

  async addFoodEntry({ productId, date, mealType, amount } = {}) {
    const product = await this.#productRepository.getById(productId);
    if (!product) {
      throw new Error(`NutritionService: product "${productId}" not found`);
    }

    const amountNumber = parseNumber(amount);
    if (amountNumber <= 0) {
      throw new Error('NutritionService: amount must be greater than zero');
    }

    const coefficient = amountNumber / (product.servingSize || 100);

    const foodEntry = {
      id: createId('food'),
      productId,
      date: date || todayStr(),
      mealType: normalizeMealType(mealType),
      amount: amountNumber,
      calories: round(product.calories * coefficient),
      protein: round(product.protein * coefficient),
      fat: round(product.fat * coefficient),
      carbs: round(product.carbs * coefficient),
      createdAt: new Date().toISOString()
    };

    const saved = await this.#foodEntryRepository.save(foodEntry);
    this.#events.emit('food-entry:created', saved);
    return saved;
  }

  async deleteFoodEntry(id) {
    const existing = await this.#foodEntryRepository.getById(id);
    if (!existing) return false;

    await this.#foodEntryRepository.delete(id);
    this.#events.emit('food-entry:deleted', { id });
    return true;
  }

  async getDailyTotals(date) {
    const entries = await this.getEntriesByDate(date);
    return entries.reduce(
      (totals, entry) => {
        totals.calories += entry.calories;
        totals.protein += entry.protein;
        totals.fat += entry.fat;
        totals.carbs += entry.carbs;
        return totals;
      },
      { calories: 0, protein: 0, fat: 0, carbs: 0 }
    );
  }

  /**
   * Итоги за день, сгруппированные по mealType.
   */
  async getDailyByMeal(date) {
    const entries = await this.getEntriesByDate(date);
    const byMeal = { breakfast: [], lunch: [], dinner: [], snack: [], other: [] };
    for (const e of entries) {
      const key = byMeal[e.mealType] ? e.mealType : 'other';
      byMeal[key].push(e);
    }
    return byMeal;
  }
}

export { MEAL_TYPES, SERVING_UNITS };
