// What may stand at the top of the overview, on the phone and on a wide screen: news, and below it at most one card that
// asks for something, so that the people stay in sight. The others wait until this one is answered.
import { newsBanner } from './news.js';
import { givenCard, givenOpen } from './given.js';
import { startCard, isBeginner } from './startcard.js';
import { yearCard } from './yearcheck.js';

export const greetsNew = () => !givenOpen() && isBeginner(); // "Willkommen" together with the first steps
export const homeCards = () => [newsBanner(), givenCard() || (greetsNew() ? startCard() : yearCard())];
