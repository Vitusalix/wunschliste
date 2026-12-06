// The message that goes with a personal link, for people who do not like technology. The link stays at the very end:
// whoever copies the whole message and pastes it into the sign-in field must not get the following words into the code.
import { t } from './i18n.js';

export function inviteText(name, link) {
  return `${t('Hallo {name}! Tippe unten auf den Link und danach auf den großen Knopf „App installieren“. Der Link ist nur für dich, bitte gib ihn nicht weiter.', { name })}\n\n${link}`;
}
