import { z } from 'zod';
import { ORDER_STATUSES } from './status';
import { DELIVERY_SERVICES, PAYMENT_METHODS, PAYMENT_STATUSES, REGIONS } from './types';

/**
 * What the services say to each other. The api writes these into its outbox and delivers them to
 * `POST /internal/events` on the target service; the receivers parse them with the same schemas.
 * Changing a schema is a change to every service that uses it.
 */

/** The whole order at one moment. Safe to apply twice; newest `emittedAt` wins. */
export const orderSnapshotSchema = z.object({
  id: z.uuid(),
  number: z.string().min(1).max(30),
  status: z.enum(ORDER_STATUSES),
  createdAt: z.iso.datetime(),
  contactName: z.string(),
  contactPhone: z.string(),
  region: z.enum(REGIONS),
  deliveryService: z.enum(DELIVERY_SERVICES),
  addressLine: z.string(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  distanceKm: z.number().nullable(),
  note: z.string().nullable(),
  subtotalCents: z.number().int(),
  deliveryFeeCents: z.number().int(),
  discountCents: z.number().int(),
  totalCents: z.number().int(),
  promoCode: z.string().nullable(),
  /** The carrier's tracking code once the shop has handed the parcel over. Older queued events lack it. */
  trackingNumber: z.string().nullable().default(null),
  payment: z
    .object({ method: z.enum(PAYMENT_METHODS), status: z.enum(PAYMENT_STATUSES) })
    .nullable(),
  items: z.array(
    z.object({
      productId: z.uuid(),
      name: z.string(),
      quantity: z.number().int().positive(),
      priceCents: z.number().int(),
      lineTotalCents: z.number().int(),
    }),
  ),
});
export type OrderSnapshot = z.infer<typeof orderSnapshotSchema>;

/** Telegram chat of the customer, or null when they have none or the account is disabled. */
const chat = z
  .string()
  .regex(/^-?\d+$/)
  .nullable();

/** Supported customer languages (website and Telegram bot). */
export const langSchema = z.enum(['en', 'km']);
export type Lang = z.infer<typeof langSchema>;

export const eventDataSchemas = {
  // -> report
  'order.snapshot': orderSnapshotSchema,
  // -> notification
  'order.placed': z.object({
    order: orderSnapshotSchema,
    customerChatId: chat,
    customerLang: langSchema.default('en'),
    adminAlerts: z.boolean(),
    holdMinutes: z.number().int().positive(),
  }),
  'order.status_changed': z.object({
    order: orderSnapshotSchema,
    customerChatId: chat,
    customerLang: langSchema.default('en'),
    /** Whether the owner's group is told (a cancellation). Older queued events lack it. */
    adminAlerts: z.boolean().default(false),
  }),
  'order.tracking_set': z.object({
    order: orderSnapshotSchema,
    customerChatId: chat,
    customerLang: langSchema.default('en'),
  }),
  'payment.confirmed': z.object({
    order: orderSnapshotSchema,
    customerChatId: chat,
    customerLang: langSchema.default('en'),
    adminAlerts: z.boolean(),
  }),
  /** The shop sent a paid-then-cancelled order's money back (marked refunded by hand). */
  'payment.refunded': z.object({
    order: orderSnapshotSchema,
    customerChatId: chat,
    customerLang: langSchema.default('en'),
    adminAlerts: z.boolean().default(false),
  }),
  'payment.reminder': z.object({
    order: orderSnapshotSchema,
    customerChatId: chat,
    customerLang: langSchema.default('en'),
    /** Whole minutes left to pay, at least 1. */
    minutesLeft: z.number().int().min(1).max(60),
  }),
  'payment.expired': z.object({
    order: orderSnapshotSchema,
    customerChatId: chat,
    customerLang: langSchema.default('en'),
    holdMinutes: z.number().int().positive(),
  }),
  /** Yesterday's numbers and what waits to be done, sent to the owner each morning. */
  'shop.daily_summary': z.object({
    /** The day, in Phnom Penh. */
    date: z.iso.date(),
    orders: z.number().int().min(0),
    revenueCents: z.number().int().min(0),
    cancelled: z.number().int().min(0),
    newCustomers: z.number().int().min(0),
    pending: z.number().int().min(0),
    lowStock: z.number().int().min(0),
    refundsDue: z.number().int().min(0),
    adminAlerts: z.boolean(),
  }),
  'product.low_stock': z.object({
    productId: z.uuid(),
    name: z.string().min(1).max(200),
    /** What is left: 0 means sold out. */
    stock: z.number().int().min(0),
    adminAlerts: z.boolean(),
  }),
  'customer.signed_up': z.object({
    name: z.string().min(1).max(100),
    phone: z.string(),
    telegramUsername: z.string().nullable(),
    adminAlerts: z.boolean(),
  }),
  'admin.alert': z.object({
    text: z.string().min(1).max(3500),
    adminAlerts: z.boolean().default(true),
  }),
} as const;

export type EventType = keyof typeof eventDataSchemas;
export type EventData<T extends EventType> = z.infer<(typeof eventDataSchemas)[T]>;

/** Which service each event goes to. */
export const EVENT_TARGETS = {
  'order.snapshot': 'report',
  'order.placed': 'notification',
  'order.status_changed': 'notification',
  'order.tracking_set': 'notification',
  'payment.confirmed': 'notification',
  'payment.expired': 'notification',
  'payment.refunded': 'notification',
  'payment.reminder': 'notification',
  'product.low_stock': 'notification',
  'customer.signed_up': 'notification',
  'shop.daily_summary': 'notification',
  'admin.alert': 'notification',
} as const satisfies Record<EventType, 'report' | 'notification'>;
export type EventTarget = (typeof EVENT_TARGETS)[EventType];

export const eventEnvelopeSchema = z.object({
  id: z.uuid(),
  type: z.string(),
  emittedAt: z.iso.datetime(),
  requestId: z.string().max(100).optional(),
  /** Stops the same event being applied twice (e.g. `order:<id>:customer:CONFIRMED`). */
  dedupeKey: z.string().max(200).optional(),
  data: z.unknown(),
});
export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;

/** Parse an envelope and its data for a known type. Throws a ZodError when the contract is broken. */
export function parseEvent<T extends EventType>(
  type: T,
  raw: unknown,
): { envelope: EventEnvelope; data: EventData<T> } {
  const envelope = eventEnvelopeSchema.parse(raw);
  return { envelope, data: eventDataSchemas[type].parse(envelope.data) as EventData<T> };
}

// ---------------------------------------------------------------------------
// notification -> api

/** A Telegram update, trimmed to what the shop reads. */
export const telegramUpdateSchema = z.object({
  update_id: z.number(),
  message: z
    .object({
      message_id: z.number(),
      from: z
        .object({
          id: z.number(),
          is_bot: z.boolean().optional(),
          first_name: z.string().optional(),
          last_name: z.string().optional(),
          username: z.string().optional(),
        })
        .optional(),
      chat: z.object({ id: z.number(), type: z.string() }),
      text: z.string().optional(),
      contact: z
        .object({
          phone_number: z.string(),
          first_name: z.string().optional(),
          user_id: z.number().optional(),
        })
        .optional(),
      /** A location the customer shared with the bot (the "Share my location" button). */
      location: z
        .object({
          latitude: z.number().min(-90).max(90),
          longitude: z.number().min(-180).max(180),
        })
        .optional(),
    })
    .optional(),
});
export type TelegramUpdateInput = z.infer<typeof telegramUpdateSchema>;

/** What the api asks the notification service to do in answer to a chat message. */
export const botActionSchema = z.object({
  type: z.literal('send'),
  chatId: z.number(),
  text: z.string(),
  parseMode: z.literal('HTML').optional(),
  replyMarkup: z.unknown().optional(),
});
export type BotAction = z.infer<typeof botActionSchema>;
export const botReplySchema = z.object({ actions: z.array(botActionSchema) });

/** Owner pressed an order button in Telegram. */
export const orderButtonRequestSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  telegramUserId: z.number(),
  /** True in a group chat: the person must also be a linked admin account. */
  requireLinkedAdmin: z.boolean(),
});
export type OrderButtonRequest = z.infer<typeof orderButtonRequestSchema>;

/** Someone tapped "Sign in" or "Not me" under the sign-in confirmation in Telegram. */
export const loginConfirmRequestSchema = z.object({
  requestId: z.uuid(),
  /** Telegram's own id for whoever pressed the button (callback_query.from.id). */
  telegramUserId: z.number(),
  decision: z.enum(['y', 'n']),
});
export type LoginConfirmRequest = z.infer<typeof loginConfirmRequestSchema>;
export const loginConfirmReplySchema = z.object({
  outcome: z.enum(['confirmed', 'declined', 'expired', 'not_yours']),
  text: z.string(),
  returnUrl: z.url().optional(),
  /** The return button's text, in the customer's language. */
  returnLabel: z.string().optional(),
});
export type LoginConfirmReply = z.infer<typeof loginConfirmReplySchema>;

/** Someone tapped a language button in Telegram. */
export const telegramLanguageRequestSchema = z.object({
  telegramUserId: z.number(),
  lang: langSchema,
});
export type TelegramLanguageRequest = z.infer<typeof telegramLanguageRequestSchema>;
export const telegramLanguageReplySchema = z.object({
  lang: langSchema,
  text: z.string(),
});
export type TelegramLanguageReply = z.infer<typeof telegramLanguageReplySchema>;

/** The "/" menu of the bot. The api writes the /help text from it; the notification service registers it with Telegram. */
export const BOT_COMMANDS = [
  { command: 'shop', description: 'Open the store' },
  { command: 'orders', description: 'See my latest orders' },
  { command: 'profile', description: 'See my profile and delivered order count' },
  { command: 'language', description: 'Switch language (English / ខ្មែរ)' },
  { command: 'help', description: 'What this bot can do' },
] as const;
