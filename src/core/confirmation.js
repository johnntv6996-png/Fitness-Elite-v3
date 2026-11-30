export class ConfirmationService {
  confirm({ title = 'Подтверждение', message = 'Вы уверены?', confirmText = 'Подтвердить', cancelText = 'Отмена' } = {}) {
    return window.confirm(`${title}\n\n${message}`)
      ? Promise.resolve(true)
      : Promise.resolve(false);
  }
}