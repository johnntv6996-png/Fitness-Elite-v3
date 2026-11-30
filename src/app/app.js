import { Database } from '../data/database.js';
import { ExerciseRepository } from '../data/repositories/exercise-repository.js';
import { WorkoutRepository } from '../data/repositories/workout-repository.js';
import { TrainingSetRepository } from '../data/repositories/training-set-repository.js';
import { ProductRepository } from '../data/repositories/product-repository.js';
import { FoodEntryRepository } from '../data/repositories/food-entry-repository.js';
import { ExerciseService } from '../services/exercise-service.js';
import { WorkoutService } from '../services/workout-service.js';
import { NutritionService } from '../services/nutrition-service.js';
import { StatsService } from '../services/stats-service.js';
import { SeedService } from '../services/seed-service.js';
import { SettingsService } from '../services/settings-service.js';
import { DataService } from '../services/data-service.js';
import { ThemeService } from '../services/theme-service.js';
import { GamificationService } from '../services/gamification-service.js';
import { PlanService } from '../services/plan-service.js';
import { OnboardingService } from '../services/onboarding-service.js';
import { WorkoutSessionService } from '../services/workout-session-service.js';
import { BugReportService } from '../services/bug-report-service.js';

export class App {
  #environment;
  #diagnostics;
  #events;
  #storage;
  #confirmation;
  #database;
  #exerciseRepository;
  #workoutRepository;
  #trainingSetRepository;
  #productRepository;
  #foodEntryRepository;
  #exerciseService;
  #workoutService;
  #nutritionService;
  #statsService;
  #seedService;
  #settingsService;
  #dataService;
  #themeService;
  #gamificationService;
  #planService;
  #onboardingService;
  #sessionService;
  #bugReportService;

  constructor({
    environment,
    diagnostics,
    events,
    storage,
    confirmation
  }) {
    this.#environment = environment;
    this.#diagnostics = diagnostics;
    this.#events = events;
    this.#storage = storage;
    this.#confirmation = confirmation;

    this.#database = new Database({ diagnostics });

    this.#exerciseRepository = new ExerciseRepository({ database: this.#database });
    this.#workoutRepository = new WorkoutRepository({ database: this.#database });
    this.#trainingSetRepository = new TrainingSetRepository({ database: this.#database });
    this.#productRepository = new ProductRepository({ database: this.#database });
    this.#foodEntryRepository = new FoodEntryRepository({ database: this.#database });

    this.#exerciseService = new ExerciseService({
      repository: this.#exerciseRepository,
      storage,
      events,
      diagnostics
    });

    this.#workoutService = new WorkoutService({
      workoutRepository: this.#workoutRepository,
      trainingSetRepository: this.#trainingSetRepository,
      events,
      diagnostics
    });

    this.#nutritionService = new NutritionService({
      productRepository: this.#productRepository,
      foodEntryRepository: this.#foodEntryRepository,
      events,
      diagnostics
    });

    this.#statsService = new StatsService({
      workoutService: this.#workoutService,
      exerciseService: this.#exerciseService,
      nutritionService: this.#nutritionService,
      events,
      diagnostics
    });

    this.#seedService = new SeedService({
      exerciseRepository: this.#exerciseRepository,
      productRepository: this.#productRepository,
      storage,
      events,
      diagnostics
    });

    this.#settingsService = new SettingsService({
      storage,
      events,
      diagnostics
    });

    this.#dataService = new DataService({
      database: this.#database,
      events,
      diagnostics
    });

    this.#themeService = new ThemeService({
      storage,
      events,
      diagnostics
    });

    this.#gamificationService = new GamificationService({
      storage,
      events,
      diagnostics
    });

    this.#planService = new PlanService({
      storage,
      events,
      diagnostics
    });

    // Итерация 2: OnboardingService идёт после PlanService (использует его в
    // complete() для генерации дефолтного недельного плана).
    this.#onboardingService = new OnboardingService({
      storage,
      events,
      diagnostics,
      planService: this.#planService
    });

    // Итерация 2: WorkoutSessionService — session-логика (history, XP за подходы,
    // завершение дня). Зависит от plan+exercise+gamification, идёт последним.
    this.#sessionService = new WorkoutSessionService({
      storage,
      events,
      diagnostics,
      planService: this.#planService,
      exerciseService: this.#exerciseService,
      gamificationService: this.#gamificationService
    });

    // Баг-репорты пользователя (перенос из архива app/bug-report.js).
    this.#bugReportService = new BugReportService({ storage, events, diagnostics });
  }

  get environment() { return this.#environment; }
  get diagnostics() { return this.#diagnostics; }
  get events() { return this.#events; }
  get storage() { return this.#storage; }
  get confirmation() { return this.#confirmation; }
  get database() { return this.#database; }
  get exerciseService() { return this.#exerciseService; }
  get workoutService() { return this.#workoutService; }
  get nutritionService() { return this.#nutritionService; }
  get statsService() { return this.#statsService; }
  get seedService() { return this.#seedService; }
  get settingsService() { return this.#settingsService; }
  get dataService() { return this.#dataService; }
  get themeService() { return this.#themeService; }
  get gamificationService() { return this.#gamificationService; }
  get planService() { return this.#planService; }
  get onboardingService() { return this.#onboardingService; }
  get sessionService() { return this.#sessionService; }
  get bugReportService() { return this.#bugReportService; }

  async start() {
    this.#themeService.applyTheme(this.#themeService.getCurrentTheme());

    await this.#database.open();
    await this.#seedService.seedIfRequired();

    this.#diagnostics.info('app', 'App started', {
      environment: this.#environment.current
    });

    this.#events.emit('app:started', {
      at: new Date().toISOString()
    });
  }

  /**
   * Корректная выгрузка: отписать сервисы с подписками, закрыть БД, очистить bus.
   * Необходимо для HMR/тестов/перезапуска — иначе дубликаты слушателей GamificationService
   * и утечка открытой IndexedDB-connection.
   */
  async destroy() {
    if (typeof this.#gamificationService?.destroy === 'function') {
      this.#gamificationService.destroy();
    }
    if (typeof this.#events?.clear === 'function') {
      this.#events.clear();
    }
    await this.#database?.close();
    this.#diagnostics.info('app', 'App destroyed', {});
  }
}
