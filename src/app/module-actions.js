// app/module-actions.js
// СГЕНЕРИРОВАНО scripts/gen_actions.py — таблица действий для ActionRegistry.
// Каждый модуль регистрирует методы, на которые ссылаются data-act="module.method"
// в HTML-строках и кросс-модульные вызовы (замена window.XxxModule из reference).

/**
 * Зарегистрировать действия всех модулей в реестре.
 * @param {ActionRegistry} registry
 * @param {Object} modules  { welcome: WelcomeModule-instance, ... }
 */
export function registerModuleActions(registry, modules) {
  const R = (path, fn) => registry.register(path, fn);

  // --- achievements ---
  R('achievements.checkAchievements', (...a) => modules.achievements.checkAchievements(...a));
  R('achievements.createAchievementsScreen', (...a) => modules.achievements.createAchievementsScreen(...a));

  // --- anatomy ---
  R('anatomy.getBodyParts', (...a) => modules.anatomy.getBodyParts(...a));
  R('anatomy.getMuscleById', (...a) => modules.anatomy.getMuscleById(...a));
  R('anatomy.getMusclesByPart', (...a) => modules.anatomy.getMusclesByPart(...a));
  R('anatomy.openMuscleCard', (...a) => modules.anatomy.openMuscleCard(...a));
  R('anatomy.createAnatomyScreen', (...a) => modules.anatomy.createAnatomyScreen(...a));

  // --- exercises ---
  R('exercises._filterMuscleList', (...a) => modules.exercises._filterMuscleList(...a));
  R('exercises._onMuscleCheck', (...a) => modules.exercises._onMuscleCheck(...a));
  R('exercises._openMuscleFromExercise', (...a) => modules.exercises._openMuscleFromExercise(...a));
  R('exercises._toggleMusclePart', (...a) => modules.exercises._toggleMusclePart(...a));
  R('exercises.clearMuscleFilter', (...a) => modules.exercises.clearMuscleFilter(...a));
  R('exercises.deleteCategory', (...a) => modules.exercises.deleteCategory(...a));
  R('exercises.deleteExercise', (...a) => modules.exercises.deleteExercise(...a));
  R('exercises.editExercise', (...a) => modules.exercises.editExercise(...a));
  R('exercises.getCategoryPath', (...a) => modules.exercises.getCategoryPath(...a));
  R('exercises.getDB', (...a) => modules.exercises.getDB(...a));
  R('exercises.getExercisesByMuscle', (...a) => modules.exercises.getExercisesByMuscle(...a));
  R('exercises.onSearchInput', (...a) => modules.exercises.onSearchInput(...a));
  R('exercises.openCategoryForm', (...a) => modules.exercises.openCategoryForm(...a));
  R('exercises.openExForm', (...a) => modules.exercises.openExForm(...a));
  R('exercises.saveCategory', (...a) => modules.exercises.saveCategory(...a));
  R('exercises.saveExercise', (...a) => modules.exercises.saveExercise(...a));
  R('exercises.setFilter', (...a) => modules.exercises.setFilter(...a));
  R('exercises.setMuscleFilter', (...a) => modules.exercises.setMuscleFilter(...a));
  R('exercises.setSort', (...a) => modules.exercises.setSort(...a));
  R('exercises.toggleActionsPanel', (...a) => modules.exercises.toggleActionsPanel(...a));
  R('exercises.toggleFavorite', (...a) => modules.exercises.toggleFavorite(...a));
  R('exercises.toggleSortDir', (...a) => modules.exercises.toggleSortDir(...a));
  R('exercises.viewExercise', (...a) => modules.exercises.viewExercise(...a));
  R('exercises.createExercisesScreen', (...a) => modules.exercises.createExercisesScreen(...a));

  // --- measurements ---
  R('measurements.deleteMeasurement', (...a) => modules.measurements.deleteMeasurement(...a));
  R('measurements.exportCsv', (...a) => modules.measurements.exportCsv(...a));
  R('measurements.openForm', (...a) => modules.measurements.openForm(...a));
  R('measurements.saveForm', (...a) => modules.measurements.saveForm(...a));
  R('measurements.createMeasurementsScreen', (...a) => modules.measurements.createMeasurementsScreen(...a));

  // --- nutrition ---
  R('nutrition._filterFoods', (...a) => modules.nutrition._filterFoods(...a));
  R('nutrition._selectFood', (...a) => modules.nutrition._selectFood(...a));
  R('nutrition.cancelEdit', (...a) => modules.nutrition.cancelEdit(...a));
  R('nutrition.changeDay', (...a) => modules.nutrition.changeDay(...a));
  R('nutrition.copyFromYesterday', (...a) => modules.nutrition.copyFromYesterday(...a));
  R('nutrition.deleteMeal', (...a) => modules.nutrition.deleteMeal(...a));
  R('nutrition.exportCsv', (...a) => modules.nutrition.exportCsv(...a));
  R('nutrition.openAddFood', (...a) => modules.nutrition.openAddFood(...a));
  R('nutrition.openCustomFood', (...a) => modules.nutrition.openCustomFood(...a));
  R('nutrition.openEditMeal', (...a) => modules.nutrition.openEditMeal(...a));
  R('nutrition.openGoalModal', (...a) => modules.nutrition.openGoalModal(...a));
  R('nutrition.saveEditMeal', (...a) => modules.nutrition.saveEditMeal(...a));
  R('nutrition.saveGoalFromModal', (...a) => modules.nutrition.saveGoalFromModal(...a));
  R('nutrition.saveMeal', (...a) => modules.nutrition.saveMeal(...a));
  R('nutrition.createNutritionScreen', (...a) => modules.nutrition.createNutritionScreen(...a));

  // --- plan ---
  R('plan.addExToPlan', (...a) => modules.plan.addExToPlan(...a));
  R('plan.clearDay', (...a) => modules.plan.clearDay(...a));
  R('plan.movePlanEx', (...a) => modules.plan.movePlanEx(...a));
  R('plan.onMuscleInput', (...a) => modules.plan.onMuscleInput(...a));
  R('plan.onSetsInput', (...a) => modules.plan.onSetsInput(...a));
  R('plan.openPickEx', (...a) => modules.plan.openPickEx(...a));
  R('plan.removePlanEx', (...a) => modules.plan.removePlanEx(...a));
  R('plan.renderPickList', (...a) => modules.plan.renderPickList(...a));
  R('plan.saveFromInputs', (...a) => modules.plan.saveFromInputs(...a));
  R('plan.toggleDay', (...a) => modules.plan.toggleDay(...a));
  R('plan.createPlanScreen', (...a) => modules.plan.createPlanScreen(...a));

  // --- settings ---
  R('settings.chooseIconAvatar', (...a) => modules.settings.chooseIconAvatar(...a));
  R('settings.exportData', (...a) => modules.settings.exportData(...a));
  R('settings.importData', (...a) => modules.settings.importData(...a));
  R('settings.removeAvatar', (...a) => modules.settings.removeAvatar(...a));
  R('settings.resetAll', (...a) => modules.settings.resetAll(...a));
  R('settings.resetUserData', (...a) => modules.settings.resetUserData(...a));
  R('settings.saveInterfaceSettings', (...a) => modules.settings.saveInterfaceSettings(...a));
  R('settings.saveProfile', (...a) => modules.settings.saveProfile(...a));
  R('settings.saveSurveySettings', (...a) => modules.settings.saveSurveySettings(...a));
  R('settings.uploadAvatar', (...a) => modules.settings.uploadAvatar(...a));
  R('settings.createSettingsScreen', (...a) => modules.settings.createSettingsScreen(...a));

  // --- stats ---
  R('stats.changeMonth', (...a) => modules.stats.changeMonth(...a));
  R('stats.drawChart', (...a) => modules.stats.drawChart(...a));
  R('stats.openCalendar', (...a) => modules.stats.openCalendar(...a));
  R('stats.resetZoom', (...a) => modules.stats.resetZoom(...a));
  R('stats.toggleMetricChip', (...a) => modules.stats.toggleMetricChip(...a));
  R('stats.createStatsScreen', (...a) => modules.stats.createStatsScreen(...a));

  // --- styles ---
  R('styles.applyStyle', (...a) => modules.styles.applyStyle(...a));
  R('styles.deleteStyle', (...a) => modules.styles.deleteStyle(...a));
  R('styles.exportStyle', (...a) => modules.styles.exportStyle(...a));
  R('styles.onFileSelected', (...a) => modules.styles.onFileSelected(...a));
  R('styles.toggleAcc', (...a) => modules.styles.toggleAcc(...a));
  R('styles.createStylesScreen', (...a) => modules.styles.createStylesScreen(...a));

  // --- survey ---
  R('survey.deleteQuestion', (...a) => modules.survey.deleteQuestion(...a));
  R('survey.editQuestion', (...a) => modules.survey.editQuestion(...a));
  R('survey.openAddQuestionModal', (...a) => modules.survey.openAddQuestionModal(...a));
  R('survey.resetToDefault', (...a) => modules.survey.resetToDefault(...a));
  R('survey.saveQuestion', (...a) => modules.survey.saveQuestion(...a));
  R('survey.testSurvey', (...a) => modules.survey.testSurvey(...a));
  R('survey.createSurveyScreen', (...a) => modules.survey.createSurveyScreen(...a));

  // --- welcome ---
  R('welcome.createWelcomeScreen', (...a) => modules.welcome.createWelcomeScreen(...a));
  R('welcome.goToPlan', (...a) => modules.welcome.goToPlan(...a));
  R('welcome.handleAnswer', (...a) => modules.welcome.handleAnswer(...a));
  R('welcome.createWelcomeScreen', (...a) => modules.welcome.createWelcomeScreen(...a));

  // --- workout ---
  R('workout.closeWorkoutModal', (...a) => modules.workout.closeWorkoutModal(...a));
  R('workout.openWorkoutModal', (...a) => modules.workout.openWorkoutModal(...a));

  // --- workoutFlow ---
  R('workoutFlow._answerSet', (...a) => modules.workoutFlow._answerSet(...a));
  R('workoutFlow._nextExercise', (...a) => modules.workoutFlow._nextExercise(...a));
  R('workoutFlow._skipRest', (...a) => modules.workoutFlow._skipRest(...a));
  R('workoutFlow._skipSetPrompt', (...a) => modules.workoutFlow._skipSetPrompt(...a));
  R('workoutFlow._startFrom', (...a) => modules.workoutFlow._startFrom(...a));
  R('workoutFlow._startSet', (...a) => modules.workoutFlow._startSet(...a));
  R('workoutFlow._stopRest', (...a) => modules.workoutFlow._stopRest(...a));
  R('workoutFlow._stopSetTimer', (...a) => modules.workoutFlow._stopSetTimer(...a));
  R('workoutFlow._togglePause', (...a) => modules.workoutFlow._togglePause(...a));
  R('workoutFlow.close', (...a) => modules.workoutFlow.close(...a));
  R('workoutFlow.saveSetting', (...a) => modules.workoutFlow.saveSetting(...a));
  R('workoutFlow.start', (...a) => modules.workoutFlow.start(...a));
}
