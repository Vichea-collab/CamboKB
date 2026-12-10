import { currentRequestId } from '@cambo/service-kit';
import { telegramUpdateSchema, type Lang, type OrderStatus } from '@cambo/shared';
import { ApiError, type ApiClient } from './api-client';
import {
  BUTTON_PATTERN,
  CODE_TO_STATUS,
  LETTER_TO_STATUS,
  orderKeyboard,
  plainLabel,
  statusLine,
} from './buttons';
import { withStatusLine } from './render';
import type { NotificationConfig } from './config';
import type { Logger } from './logger';
import type { Outbox } from './outbox';
import type { TelegramClient, TgCallbackQuery, TgUpdate } from './telegram';

export type BotDeps = {
  config: NotificationConfig;
  telegram: TelegramClient;
  api: ApiClient;
  outbox: Outbox;
  logger: Logger;
};

/**
 * One update from Telegram. Order buttons are handled here (they only need the api's order rules);
 * every chat message is forwarded to the api, which owns accounts and orders and answers with what to say.
 */
export async function handleUpdate(deps: BotDeps, update: TgUpdate): Promise<void> {
  if (update.callback_query) return handleButton(deps, update.callback_query);
  const parsed = telegramUpdateSchema.safeParse(update);
  if (!parsed.success || !parsed.data.message) return;
  const chatId = parsed.data.message.chat.id;
  try {
    const actions = await deps.api.forwardUpdate(parsed.data);
    for (const a of actions) {
      await deps.outbox.enqueue({
        chatId: a.chatId,
        text: a.text,
        parseMode: a.parseMode,
        replyMarkup: a.replyMarkup,
        requestId: currentRequestId(),
      });
    }
  } catch (err) {
    deps.logger.error(
      { err, chatId },
      'could not get an answer from the api for a Telegram message',
    );
    if (parsed.data.message.chat.type === 'private')
      await deps.outbox.enqueue({
        chatId,
        text: 'Sorry, something went wrong on our side. Please try again in a moment.',
      });
  }
}

/** A tap on an inline button. Always answers the tap, so the button never hangs. */
async function handleButton(deps: BotDeps, cq: TgCallbackQuery): Promise<void> {
  const { telegram, api, logger, config } = deps;
  const answer = (text?: string, alert = false) =>
    telegram
      .answerCallbackQuery(cq.id, text, alert)
      .catch((err) => logger.warn({ err }, 'answerCallbackQuery failed'));
  const login = LOGIN_BUTTON.exec(cq.data ?? '');
  if (login) return handleLoginButton(deps, cq, login[1]!, login[2] as 'y' | 'n', answer);
  const lang = LANG_BUTTON.exec(cq.data ?? '');
  if (lang) return handleLanguageButton(deps, cq, lang[1] as Lang, answer);
  const m = BUTTON_PATTERN.exec(cq.data ?? '');
  if (!m) return void (await answer());

  // Only the owner's chat may press these.
  const adminChat = config.telegram.adminChatId;
  if (!adminChat || !cq.message || String(cq.message.chat.id) !== adminChat) {
    logger.warn(
      { fromId: cq.from.id, chatId: cq.message?.chat.id },
      'Telegram order button pressed outside the admin chat',
    );
    return void (await answer('Only the shop admin can do this.', true));
  }
  // In the owner's private chat the chat id is the person's own id. In a group the api must also see a linked admin account.
  const requireLinkedAdmin = String(cq.from.id) !== adminChat;

  const orderId = m[1]!;
  const code = m[2]!;
  const known = m[3] ? LETTER_TO_STATUS[m[3]] : undefined;
  /** Swap the buttons, and (when the status really changed) the status line in the text, so the two always agree. */
  const show = (status: OrderStatus, askCancel = false, newStatus = false) => {
    const msg = cq.message;
    if (!msg) return Promise.resolve();
    const keyboard = orderKeyboard({ id: orderId, status }, askCancel, config.webOrigin);
    const edit =
      newStatus && msg.text
        ? (() => {
            const next = withStatusLine(msg.text, msg.entities, statusLine(status));
            return telegram.editText(msg.chat.id, msg.message_id, next.text, next.entities, keyboard);
          })()
        : telegram.editReplyMarkup(msg.chat.id, msg.message_id, keyboard);
    return edit.catch((err) => logger.debug({ err }, 'could not update the order message'));
  };

  try {
    if (code === 'x') {
      if (known) await show(known, true);
      return void (await answer('Cancel this order?'));
    }
    if (code === 'k') {
      if (known) await show(known);
      return void (await answer());
    }
    const target: OrderStatus = code === 'X' ? 'CANCELLED' : CODE_TO_STATUS[code]!;
    const done = await api.changeOrderStatus(orderId, {
      status: target,
      telegramUserId: cq.from.id,
      requireLinkedAdmin,
    });
    await show(done.status, false, true);
    await answer(`${done.number} → ${plainLabel(done.status)}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 403)
      return void (await answer('Only the shop admin can do this.', true));
    if (err instanceof ApiError && err.status === 409 && err.details?.status) {
      // Someone already moved this order (the website, or another tap). Show where it really is.
      await show(err.details.status, false, true);
      return void (await answer(
        `Order ${err.details.number ?? ''} is already ${plainLabel(err.details.status)}.`.replace(
          '  ',
          ' ',
        ),
        true,
      ));
    }
    if (err instanceof ApiError && err.code === 'PAYMENT_REQUIRED')
      return void (await answer(err.message, true));
    if (err instanceof ApiError && err.status === 404)
      return void (await answer('Order not found.', true));
    logger.error({ err, orderId, code }, 'Telegram order button failed');
    await answer(
      err instanceof ApiError && err.status === 0
        ? 'The shop is not reachable right now. Try again in a moment.'
        : 'Something went wrong. Try again from the website.',
      true,
    );
  }
}

/** "login:<requestId>:y|n", under the message the bot sends when someone opens a login link. */
const LOGIN_BUTTON = /^login:([0-9a-f-]{36}):([yn])$/;
/** "lang:en|km", under the /language picker message. */
const LANG_BUTTON = /^lang:(en|km)$/;

async function handleLanguageButton(
  deps: BotDeps,
  cq: TgCallbackQuery,
  lang: Lang,
  answer: (text?: string, alert?: boolean) => Promise<void>,
): Promise<void> {
  const { api, telegram, logger } = deps;
  try {
    const result = await api.setTelegramLanguage({ telegramUserId: cq.from.id, lang });
    if (cq.message)
      await telegram
        .editMessage(cq.message.chat.id, cq.message.message_id, result.text, {
          replyMarkup: { inline_keyboard: [] },
        })
        .catch((err) => logger.debug({ err }, 'could not update the language picker message'));
    await answer(result.text);
  } catch (err) {
    logger.error({ err, lang }, 'Telegram language button failed');
    await answer(
      err instanceof ApiError && err.status === 0
        ? 'The shop is not reachable right now. Try again in a moment.'
        : 'Something went wrong. Please try again.',
      true,
    );
  }
}

/**
 * A tap on Sign in / Not me. Anyone may tap in their own chat; the api checks that Telegram's id of the
 * person who tapped is the Telegram account the login was opened by, so a forwarded message cannot be used.
 */
async function handleLoginButton(
  deps: BotDeps,
  cq: TgCallbackQuery,
  requestId: string,
  decision: 'y' | 'n',
  answer: (text?: string, alert?: boolean) => Promise<void>,
): Promise<void> {
  const { api, telegram, logger, outbox } = deps;
  try {
    const result = await api.loginConfirm({ requestId, telegramUserId: cq.from.id, decision });
    if (result.outcome === 'not_yours') return void (await answer(result.text, true));
    // The buttons have done their job: take them away so they cannot be tapped twice.
    if (cq.message)
      await telegram
        .editReplyMarkup(cq.message.chat.id, cq.message.message_id, { inline_keyboard: [] })
        .catch((err) => logger.debug({ err }, 'could not remove the login buttons'));
    await answer(result.text);
    if (cq.message && result.outcome === 'confirmed')
      await outbox.enqueue({
        chatId: cq.message.chat.id,
        text: result.text,
        requestId: currentRequestId(),
        ...(result.returnUrl && {
          replyMarkup: {
            inline_keyboard: [[{ text: result.returnLabel ?? '🛒 Back to shop', web_app: { url: result.returnUrl } }]],
          },
        }),
      });
  } catch (err) {
    logger.error({ err, requestId }, 'Telegram login button failed');
    await answer(
      err instanceof ApiError && err.status === 0
        ? 'Couldn’t reach the shop. Try again shortly.'
        : 'Something went wrong. Start again from the website.',
      true,
    );
  }
}
