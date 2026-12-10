import { Prisma, type TelegramAuthRequest } from '@prisma/client';
import type { AppDeps } from '../../http/app';
import { sha256 } from '../auth/sessions';
import { issueLoginLink, telegramDisplayName } from '../auth/telegram-verification';
import { announceCustomerSignedUp } from '../events/snapshot';
import { kickEvents } from '../events/outbox';
import {
  EMPTY_STORE_INFO,
  formatUsd,
  normalizePhone,
  PHNOM_PENH_OFFSET_MS,
  storeInfoSchema,
  type BotAction,
  type Lang,
} from '@cambo/shared';
import type { TgMessage, TgUpdate } from '../../integrations/telegram/types';
import {
  BOT_TEXT,
  botStrings,
  commandLines,
  getTelegramLang,
  languageKeyboard,
  parseLangArg,
  setTelegramLang,
  shareLocationLabels,
} from './i18n';

export { BOT_TEXT };

const removeKeyboard = { remove_keyboard: true };

type SendOptions = { replyMarkup?: unknown; parseMode?: 'HTML' };
/** What to say back. The api never talks to Telegram: it returns these and the notification service sends them. */
type Say = (chatId: number, text: string, opts?: SendOptions) => void;

/**
 * A chat message the notification service forwarded. Returns the messages to send in answer.
 * (Order buttons and the owner's alerts are handled by the notification service itself.)
 */
export async function handleTelegramUpdate(deps: AppDeps, update: TgUpdate): Promise<BotAction[]> {
  const actions: BotAction[] = [];
  const say: Say = (chatId, text, opts = {}) => {
    actions.push({
      type: 'send',
      chatId,
      text,
      ...(opts.parseMode ? { parseMode: opts.parseMode } : {}),
      ...(opts.replyMarkup !== undefined ? { replyMarkup: opts.replyMarkup } : {}),
    });
  };
  const msg = update.message;
  if (!msg?.from || msg.from.is_bot || msg.chat.type !== 'private') return actions;
  const lang = await getTelegramLang(deps.prisma, msg.from.id);
  const s = botStrings(lang);

  if (msg.text?.startsWith('/start')) await handleStart(deps, msg, say, lang);
  else if (msg.contact) await handleContact(deps, msg, say, lang);
  else if (msg.location) await handleLocation(deps, msg, say, lang);
  // An app that can't send locations posts the button's label as an ordinary message instead.
  else if (msg.text && shareLocationLabels.includes(msg.text))
    say(msg.chat.id, s.locationUnsupported, { replyMarkup: removeKeyboard });
  else {
    const command = /^\/(\w+)(?:@\w+)?/.exec(msg.text ?? '')?.[1]?.toLowerCase();
    if (command === 'orders') await handleOrders(deps, msg, say, lang);
    else if (command === 'shop') handleShop(deps, msg, say, lang);
    else if (command === 'profile') await handleProfile(deps, msg, say, lang);
    else if (command === 'language' || command === 'lang') await handleLanguage(deps, msg, say, lang);
    else if (command === 'help') handleHelp(msg, say, lang);
    else await handleOther(deps, msg, say, lang);
  }
  return actions;
}

/** Bold and the like need HTML, so what people typed must not be read as tags. */
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** How to reach a person, as the shop filled it in (Admin → Settings). Only what is there. */
async function contactDetails(deps: AppDeps, lang: Lang) {
  const s = botStrings(lang);
  const row = await deps.prisma.storeSetting.findUnique({ where: { id: 1 } });
  const info = storeInfoSchema.catch(EMPTY_STORE_INFO).parse(row?.info ?? {});
  return {
    lines: [
      ...(info.telegram ? [s.contactMessageUs(info.telegram)] : []),
      ...(info.phone ? [s.contactCall(info.phone)] : []),
    ],
    button: info.telegram
      ? { inline_keyboard: [[{ text: s.messageUsButton, url: `https://t.me/${info.telegram}` }]] }
      : undefined,
  };
}

/**
 * Anything that isn't a command: usually a question. The bot can't answer it, so it says how to reach the shop.
 * Someone without an account can also sign up right there.
 */
async function handleOther(deps: AppDeps, msg: TgMessage, say: Say, lang: Lang) {
  const s = botStrings(lang);
  const user = await deps.prisma.user.findUnique({
    where: { telegramUserId: BigInt(msg.from!.id) },
    select: { id: true },
  });
  const { lines, button } = await contactDetails(deps, lang);
  const contact = lines.length ? ['', ...lines] : [];
  if (user) {
    say(msg.chat.id, [s.unknownMessage, ...contact, '', s.useCommands].join('\n'), { replyMarkup: button });
    return;
  }
  // Telegram can't carry both keyboards in one message: signing up is the button, reaching the shop is in the text.
  say(msg.chat.id, [s.welcomeNew, ...(lines.length ? ['', s.haveQuestion, ...lines] : [])].join('\n'), {
    replyMarkup: shareKeyboard(lang),
  });
}

const STATUS_ICON: Record<string, string> = {
  PENDING: '🆕',
  CONFIRMED: '✅',
  PACKED: '📦',
  SHIPPING: '🚚',
  DELIVERED: '🎉',
  CANCELLED: '❌',
};

const origin = (deps: AppDeps) => deps.config.webOrigin[0] ?? '';

/** Opening the shop as a fresh Mini App supplies its own signed Telegram launch data. */
export function loginReturnUrl(deps: AppDeps): string | undefined {
  const url = origin(deps);
  return url.startsWith('https://') ? new URL('/login', url).href : undefined;
}

const shareKeyboard = (lang: Lang) => ({
  keyboard: [[{ text: botStrings(lang).shareButton, request_contact: true }]],
  one_time_keyboard: true,
  resize_keyboard: true,
});

const locationKeyboard = (lang: Lang) => ({
  keyboard: [[{ text: botStrings(lang).shareLocationButton, request_location: true }]],
  one_time_keyboard: true,
  resize_keyboard: true,
});

/**
 * What someone sees when they open the bot by hand. A new person is asked for their phone number
 * right here (sign-up starts in the bot); a returning customer is welcomed back.
 */
async function sendWelcome(deps: AppDeps, msg: TgMessage, say: Say, lang: Lang) {
  const s = botStrings(lang);
  const user = await deps.prisma.user.findUnique({
    where: { telegramUserId: BigInt(msg.from!.id) },
  });
  if (!user) {
    say(msg.chat.id, s.welcomeNew, { replyMarkup: shareKeyboard(lang) });
    return;
  }
  const url = origin(deps);
  const secure = url.startsWith('https://');
  const text = [
    s.welcomeBack(user.name),
    '',
    ...commandLines(lang),
    ...(secure ? [] : ['', url]),
  ].join('\n');
  say(
    msg.chat.id,
    text,
    secure
      ? { replyMarkup: { inline_keyboard: [[{ text: s.openShopButton, web_app: { url } }]] } }
      : undefined,
  );
}

function handleHelp(msg: TgMessage, say: Say, lang: Lang) {
  const s = botStrings(lang);
  say(
    msg.chat.id,
    [s.helpTitle, '', ...commandLines(lang), '', s.helpFooter].join('\n'),
  );
}

async function handleLanguage(deps: AppDeps, msg: TgMessage, say: Say, current: Lang) {
  const arg = msg.text?.trim().split(/\s+/)[1];
  const target = parseLangArg(arg);
  if (target) {
    await setTelegramLang(deps.prisma, msg.from!.id, target);
    say(msg.chat.id, botStrings(target).languageSet);
    return;
  }
  say(msg.chat.id, botStrings(current).languagePicker(current), {
    replyMarkup: languageKeyboard(current),
  });
}

function handleShop(deps: AppDeps, msg: TgMessage, say: Say, lang: Lang) {
  const s = botStrings(lang);
  const url = origin(deps);
  // Telegram only opens Mini Apps from https links.
  if (url.startsWith('https://')) {
    say(msg.chat.id, s.shopPrompt, {
      replyMarkup: { inline_keyboard: [[{ text: s.openShopButton, web_app: { url } }]] },
    });
  } else {
    say(msg.chat.id, s.shopLink(url));
  }
}

async function handleProfile(deps: AppDeps, msg: TgMessage, say: Say, lang: Lang) {
  const s = botStrings(lang);
  const telegramUserId = msg.from!.id;
  const user = await deps.prisma.user.findUnique({
    where: { telegramUserId: BigInt(telegramUserId), disabledAt: null },
    select: {
      name: true,
      _count: { select: { orders: { where: { status: 'DELIVERED' } } } },
    },
  });
  say(msg.chat.id, user ? s.profile(user.name, telegramUserId, user._count.orders) : s.profileNoAccount);
}

async function handleOrders(deps: AppDeps, msg: TgMessage, say: Say, lang: Lang) {
  const s = botStrings(lang);
  const { prisma } = deps;
  const user = await prisma.user.findUnique({ where: { telegramUserId: BigInt(msg.from!.id) } });
  if (!user) {
    say(msg.chat.id, s.ordersNoAccount(`${origin(deps)}/signup`));
    return;
  }
  const orders = await prisma.order.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    take: 5,
  });
  if (!orders.length) {
    say(msg.chat.id, s.ordersEmpty(origin(deps)));
    return;
  }
  const lines = orders.map(
    (o) =>
      `${o.number} · ${s.statusLabels[o.status as keyof typeof s.statusLabels] ?? o.status} · ${formatUsd(o.totalCents)}`,
  );
  // Telegram only opens Mini Apps from https links.
  if (origin(deps).startsWith('https://')) {
    say(msg.chat.id, s.ordersTapPrompt, {
      replyMarkup: {
        inline_keyboard: orders.map((o, i) => [
          {
            text: `${STATUS_ICON[o.status] ?? '📌'} ${lines[i]}`,
            web_app: { url: `${origin(deps)}/account/orders/${encodeURIComponent(o.number)}` },
          },
        ]),
      },
    });
    return;
  }
  say(
    msg.chat.id,
    [s.ordersHeader, '', ...lines, '', s.ordersDetails(`${origin(deps)}/account/orders`)].join('\n'),
  );
}

async function handleStart(deps: AppDeps, msg: TgMessage, say: Say, lang: Lang) {
  const s = botStrings(lang);
  const { prisma } = deps;
  const token = msg.text!.split(/\s+/)[1];
  if (!token) {
    await sendWelcome(deps, msg, say, lang);
    return;
  }
  const from = msg.from!;
  const request = await prisma.telegramAuthRequest.findUnique({
    where: { tokenHash: sha256(token) },
  });
  const usable =
    request &&
    request.status === 'PENDING' &&
    request.expiresAt.getTime() > Date.now() &&
    (request.telegramUserId === null || request.telegramUserId === BigInt(from.id));
  if (!usable) {
    say(msg.chat.id, s.expired, { replyMarkup: removeKeyboard });
    return;
  }
  if (request.purpose === 'LOGIN') return void (await handleLoginStart(deps, msg, request, say, lang));
  // Sharing a delivery location: only the Telegram account linked to the customer who asked may answer.
  if (request.purpose === 'SHARE_LOCATION') {
    const owner = request.userId
      ? await prisma.user.findUnique({ where: { id: request.userId } })
      : null;
    if (!owner || owner.telegramUserId !== BigInt(from.id)) {
      say(msg.chat.id, s.locationNotYours, { replyMarkup: removeKeyboard });
      return;
    }
    await prisma.telegramAuthRequest.update({
      where: { id: request.id },
      data: { telegramUserId: BigInt(from.id), telegramChatId: BigInt(msg.chat.id) },
    });
    say(msg.chat.id, s.askLocation, { replyMarkup: locationKeyboard(lang) });
    return;
  }
  await prisma.telegramAuthRequest.update({
    where: { id: request.id },
    data: {
      telegramUserId: BigInt(from.id),
      telegramChatId: BigInt(msg.chat.id),
      telegramUsername: from.username ?? null,
      firstName: telegramDisplayName(from),
    },
  });
  say(msg.chat.id, s.askContact, { replyMarkup: shareKeyboard(lang) });
}

/** The customer tapped "Share my location": hand it to the checkout page that asked for it. */
async function handleLocation(deps: AppDeps, msg: TgMessage, say: Say, lang: Lang) {
  const s = botStrings(lang);
  const { prisma } = deps;
  const from = msg.from!;
  // Only a request this Telegram account opened (the /start link) can receive a location.
  const request = await prisma.telegramAuthRequest.findFirst({
    where: {
      telegramUserId: BigInt(from.id),
      purpose: 'SHARE_LOCATION',
      status: 'PENDING',
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
  });
  if (!request) {
    say(msg.chat.id, s.noLocationRequest, { replyMarkup: removeKeyboard });
    return;
  }
  const { latitude, longitude } = msg.location!;
  await prisma.telegramAuthRequest.update({
    where: { id: request.id },
    data: { status: 'VERIFIED', lat: latitude, lng: longitude, verifiedAt: new Date() },
  });
  say(msg.chat.id, s.locationSaved, { replyMarkup: removeKeyboard });
  // On https the customer can step straight back into the store as a Mini App (the page picks the location up).
  // Telegram can't carry two keyboards in one message, so the button comes in its own.
  const url = origin(deps);
  if (url.startsWith('https://')) {
    say(msg.chat.id, s.backToCheckout, {
      replyMarkup: {
        inline_keyboard: [
          [{ text: s.backToCheckoutButton, web_app: { url: `${url}/checkout` } }],
        ],
      },
    });
  }
}

async function handleContact(deps: AppDeps, msg: TgMessage, say: Say, lang: Lang) {
  const s = botStrings(lang);
  const { prisma } = deps;
  const from = msg.from!;
  const reply = (text: string, keep = false) =>
    say(msg.chat.id, text, keep ? undefined : { replyMarkup: removeKeyboard });

  const request = await prisma.telegramAuthRequest.findFirst({
    where: { telegramUserId: BigInt(from.id), status: 'PENDING', expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });

  // Only the sender's own contact proves they own the number (forwarded contacts carry someone else's user_id).
  if (msg.contact!.user_id !== from.id) return void reply(s.ownNumber, true);

  const phone = normalizePhone(msg.contact!.phone_number);
  if (!phone) return void reply(s.invalidPhone);

  const owner = await prisma.user.findUnique({ where: { phone } });

  // No login started on the website: this person started in the bot. Their number is verified, so create the
  // account (the name comes from their Telegram profile) and send a link that logs them in straight away.
  if (!request) {
    if (owner || (await prisma.user.findUnique({ where: { telegramUserId: BigInt(from.id) } })))
      return void reply(s.alreadyRegistered);
    let created;
    try {
      created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            phone,
            name: telegramDisplayName(from) ?? s.defaultCustomer,
            telegramUserId: BigInt(from.id),
            telegramChatId: BigInt(msg.chat.id),
            telegramUsername: from.username ?? null,
          },
        });
        await announceCustomerSignedUp(tx, user);
        return user;
      });
    } catch (err) {
      // Someone took this phone or Telegram account a moment ago.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
        return void reply(s.alreadyRegistered);
      throw err;
    }
    kickEvents(deps);
    const { url } = await issueLoginLink(deps, { from, chatId: msg.chat.id, phone, userId: created.id });
    if (url.startsWith('https://')) {
      say(msg.chat.id, s.verifiedOpenLink, {
        replyMarkup: { inline_keyboard: [[{ text: s.openShopButton, url }]] },
      });
    } else {
      say(msg.chat.id, `${s.verifiedOpenLink}\n${url}`, {
        replyMarkup: removeKeyboard,
      });
    }
    return;
  }

  if (request.purpose === 'LOGIN')
    return void (await handleLoginContact(deps, msg, request, phone, say, lang));

  // CHANGE_PHONE: the signed-in customer's own Telegram account must be the one sharing.
  {
    const user = request.userId
      ? await prisma.user.findUnique({ where: { id: request.userId } })
      : null;
    if (!user || user.telegramUserId !== BigInt(from.id)) return void reply(s.cannotVerify);
    if (owner && owner.id !== user.id) return void reply(s.phoneInUse);
  }

  await prisma.telegramAuthRequest.update({
    where: { id: request.id },
    data: { status: 'VERIFIED', phone, verifiedAt: new Date() },
  });
  reply(s.verified);
}

/** "Chrome on Android at 14:05 (Cambodia time)", and the code on its own line: lets the person recognise a login they started. HTML. */
function loginContext(request: TelegramAuthRequest, lang: Lang): string {
  const s = botStrings(lang);
  const time = new Date(request.createdAt.getTime() + PHNOM_PENH_OFFSET_MS).toISOString().slice(11, 16);
  return s.loginContext(escapeHtml(request.browser ?? s.defaultBrowser), time, request.matchCode ?? '--');
}

/**
 * The login link was opened. A linked account is asked to confirm (this tap is what stops someone else's
 * link from logging them in without their knowledge); an unlinked Telegram account is asked for its phone number.
 */
async function handleLoginStart(
  deps: AppDeps,
  msg: TgMessage,
  request: TelegramAuthRequest,
  say: Say,
  lang: Lang,
) {
  const s = botStrings(lang);
  const { prisma } = deps;
  const from = msg.from!;
  const linked = await prisma.user.findUnique({ where: { telegramUserId: BigInt(from.id) } });
  if (linked?.disabledAt) {
    await prisma.telegramAuthRequest.update({ where: { id: request.id }, data: { status: 'EXPIRED' } });
    return void say(msg.chat.id, s.cannotVerify, { replyMarkup: removeKeyboard });
  }
  const bound = await prisma.telegramAuthRequest.update({
    where: { id: request.id },
    data: {
      telegramUserId: BigInt(from.id),
      telegramChatId: BigInt(msg.chat.id),
      telegramUsername: from.username ?? null,
      firstName: telegramDisplayName(from),
      userId: linked?.id ?? null,
    },
  });
  if (!linked) {
    return void say(msg.chat.id, `${loginContext(bound, lang)}\n\n${s.loginAskPhone}`, {
      replyMarkup: shareKeyboard(lang),
      parseMode: 'HTML',
    });
  }
  askToConfirm(say, msg.chat.id, bound, linked.name, lang);
}

/**
 * The question every sign-in ends with. Only the "Sign in" tap verifies the request (see login-confirm.ts), so a
 * link someone else sent cannot sign them in just because the person who opened it went along with the bot.
 */
function askToConfirm(say: Say, chatId: number, request: TelegramAuthRequest, name: string, lang: Lang) {
  const s = botStrings(lang);
  say(chatId, [s.loginTitle(escapeHtml(name)), '', loginContext(request, lang), '', s.loginOnlyIfYou].join('\n'), {
    parseMode: 'HTML',
    replyMarkup: {
      inline_keyboard: [
        [
          { text: s.logInButton, callback_data: `login:${request.id}:y` },
          { text: s.notMeButton, callback_data: `login:${request.id}:n` },
        ],
      ],
    },
  });
}

/**
 * The person shared their own phone number for a login. An account with that number and no Telegram link is
 * linked to this Telegram account; with no account at all, one is created (so the same button signs up).
 * A number that belongs to an account linked to another Telegram account is refused.
 * Nobody is signed in yet: they are asked to confirm, like an account that was already linked.
 */
async function handleLoginContact(
  deps: AppDeps,
  msg: TgMessage,
  request: TelegramAuthRequest,
  phone: string,
  say: Say,
  lang: Lang,
) {
  const s = botStrings(lang);
  const { prisma } = deps;
  const from = msg.from!;
  const chatId = msg.chat.id;
  const refuse = async (text: string) => {
    await prisma.telegramAuthRequest.update({ where: { id: request.id }, data: { status: 'EXPIRED' } });
    say(chatId, text, { replyMarkup: removeKeyboard });
  };
  // Already identified (a linked account): the confirm button is the only way on, not sharing a number.
  if (request.userId) return void say(chatId, s.loginAskConfirm, { replyMarkup: removeKeyboard });
  if (await prisma.user.findUnique({ where: { telegramUserId: BigInt(from.id) } }))
    return void (await refuse(s.loginExpired));

  const owner = await prisma.user.findUnique({ where: { phone } });
  if (owner && (owner.telegramUserId !== null || owner.disabledAt)) {
    return void (await refuse(owner.disabledAt ? s.cannotVerify : s.phoneLinkedElsewhere));
  }
  const telegram = {
    telegramUserId: BigInt(from.id),
    telegramChatId: BigInt(chatId),
    telegramUsername: from.username ?? null,
  };
  let account;
  try {
    account = await prisma.$transaction(async (tx) => {
      const user = owner
        ? await tx.user.update({ where: { id: owner.id }, data: telegram })
        : await tx.user.create({
            data: { phone, name: telegramDisplayName(from) ?? s.defaultCustomer, ...telegram },
          });
      if (!owner) await announceCustomerSignedUp(tx, user);
      // Only a request that is still waiting and still ours may name an account.
      const { count } = await tx.telegramAuthRequest.updateMany({
        where: { id: request.id, status: 'PENDING', expiresAt: { gt: new Date() } },
        data: { phone, userId: user.id },
      });
      if (count !== 1) throw new LoginRequestGone();
      return user;
    });
  } catch (err) {
    if (err instanceof LoginRequestGone) return void say(chatId, s.loginExpired, { replyMarkup: removeKeyboard });
    // Someone linked this phone or Telegram account a moment ago.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return void (await refuse(s.cannotVerify));
    throw err;
  }
  if (!owner) kickEvents(deps);
  // Telegram can't carry two keyboards in one message: this one takes the phone button away.
  say(chatId, s.numberConfirmed, { replyMarkup: removeKeyboard });
  askToConfirm(say, chatId, request, account.name, lang);
}

class LoginRequestGone extends Error {}
