// All English texts in one object (js/i18n.js). Each area has its own file so that none grows past 400 lines;
// a German text belongs in exactly one of them (js/i18n.test.mjs checks that).
import common from './en-common.js';
import start from './en-start.js';
import lists from './en-lists.js';
import ideas from './en-ideas.js';
import home from './en-home.js';
import dates from './en-dates.js';
import chat from './en-chat.js';
import imports from './en-import.js';
import admin from './en-admin.js';
import help from './en-help.js';
import install from './en-install.js';
import feedback from './en-feedback.js';
import care from './en-care.js';
import news from './en-news.js';
import shopping from './en-shopping.js';

export const PARTS = { common, start, lists, ideas, home, dates, chat, import: imports, admin, help, install, feedback, care, news, shopping };
export const EN = Object.assign({}, ...Object.values(PARTS));
