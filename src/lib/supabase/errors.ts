/** Зрозумілі українською повідомлення для типових помилок Supabase Auth. */
export function authErrorMessage(err: { code?: string; message?: string } | null | undefined): string {
  if (!err) return "Щось пішло не так. Спробуйте ще раз.";
  switch (err.code) {
    case "invalid_credentials":
      return "Невірний email або пароль.";
    case "email_not_confirmed":
      return "Пошту ще не підтверджено. Відкрийте лист від нас і натисніть «Підтвердити пошту».";
    case "user_already_exists":
    case "email_exists":
      return "Цей email уже зареєстровано — увійдіть.";
    case "weak_password":
      return "Пароль заслабкий: щонайменше 8 символів.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Забагато спроб. Зачекайте хвилину й спробуйте знову.";
    case "email_address_invalid":
      return "Перевірте адресу пошти.";
    case "same_password":
      return "Новий пароль має відрізнятися від старого.";
    case "recovery_other_device":
      return "Відкрийте посилання для нового пароля в тому ж браузері, де натискали «Забули пароль?», або запросіть лист ще раз.";
    case "access_denied":
    case "otp_expired":
      return "Посилання застаріло або вже використане. Запросіть новий лист.";
    default:
      return err.message || "Щось пішло не так. Спробуйте ще раз.";
  }
}
