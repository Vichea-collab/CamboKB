import { BOT_COMMANDS, langSchema, type Lang } from '@cambo/shared';
import type { PrismaClient } from '@prisma/client';

type BotCommand = (typeof BOT_COMMANDS)[number]['command'];

const en = {
  askContact: 'Share your phone number to continue.',
  shareButton: '📱 Share my phone number',
  expired: 'Link expired. Start again on the website.',
  ownNumber: 'Use the button to share your own phone number.',
  alreadyRegistered:
    'This number already has an account. To sign in, choose “Continue with Telegram” on the website.',
  welcomeNew:
    'Welcome to Cambo Keyboard Supply! 👋\n\nShare your phone number to sign up. We’ll send you a sign-in link.',
  cannotVerify: "Couldn't verify your account. Check your number and try again on the website.",
  phoneInUse: 'Another account uses this phone number.',
  verified: '✅ Number verified. Return to the website.',
  numberConfirmed: '✅ Number verified.',
  verifiedOpenLink: '✅ Number verified. Tap below to sign in.',
  loginDone: '✅ Sign-in confirmed. Return to the website.',
  loginBackToShop:
    '✅ Confirmed. Return to the shop tab or tap below to open it in Telegram.',
  loginAskConfirm: 'Tap “Sign in” on the message above.',
  loginDeclined: 'Sign-in cancelled.',
  loginExpired: 'Sign-in expired. Start again on the website.',
  loginNotYours: 'This sign-in is for another Telegram account.',
  loginAskPhone: 'Share your phone number to sign in or sign up.',
  phoneLinkedElsewhere: 'This number is linked to another Telegram account. Contact the shop.',
  logInButton: '✅ Sign in',
  notMeButton: '🚫 Not me',
  unknownMessage: "Thanks for your message! I'm an automatic bot, so I can't answer questions.",
  useCommands:
    'Use /shop to open the store, /orders for your latest orders, /profile for your account, /language to switch language, or /help.',
  messageUsButton: '💬 Message us',
  invalidPhone: 'Invalid phone number.',
  askLocation:
    "Tap the button below to share where we should deliver. You can also send any other spot from the 📎 menu → Location. (Telegram on a computer can't send a location: use your phone, or tap “Use my location” on the checkout page.)",
  locationUnsupported:
    "Your Telegram app can't send a location (Telegram on a computer can't). Open Telegram on your phone, or go back to checkout and tap “Use my location” or drag the pin on the map.",
  shareLocationButton: '📍 Share my location',
  locationSaved: '✅ Got your location! Go back to checkout: your delivery fee is updated.',
  backToCheckout: 'Tap the button to go back to checkout. Your location is already there.',
  backToCheckoutButton: '🛒 Back to checkout',
  locationNotYours:
    'This link is for a different Cambo Keyboard Supply account. Open checkout on the website and try again.',
  noLocationRequest:
    'Open checkout on the Cambo Keyboard Supply website and tap “Share location in Telegram” first.',

  openShopButton: '🛒 Open Cambo Keyboard Supply',
  backToShopButton: '🛒 Back to shop',
  helpTitle: 'Cambo Keyboard Supply bot',
  helpFooter: 'We message you here when your order is confirmed, on the way and delivered.',
  haveQuestion: 'Have a question?',
  contactMessageUs: (handle: string) => `💬 Message us: @${handle}`,
  contactCall: (phone: string) => `📞 Call: ${phone}`,
  welcomeBack: (name: string) => `Welcome back, ${name}! 👋`,
  shopPrompt: 'Tap below to open the store.',
  shopLink: (url: string) => `Shop at ${url}`,
  profile: (name: string, telegramUserId: number, deliveredOrders: number) =>
    `Your Cambo Keyboard Supply profile\n\nName: ${name}\nTelegram user ID: ${telegramUserId}\nTotal delivered orders: ${deliveredOrders}`,
  profileNoAccount: 'No active shop profile. New customers can use /start to sign up.',
  ordersNoAccount: (signupUrl: string) => `Sign up to see your orders.\n${signupUrl}`,
  ordersEmpty: (shopUrl: string) => `You haven't ordered anything yet. Start here: ${shopUrl}`,
  ordersTapPrompt: 'Your latest orders. Tap one to open it:',
  ordersHeader: 'Your latest orders:',
  ordersDetails: (url: string) => `Details: ${url}`,
  loginTitle: (name: string) => `Sign in to Cambo Keyboard Supply as ${name}?`,
  loginOnlyIfYou: 'Confirm only if you started this sign-in.',
  loginContext: (browser: string, time: string, code: string) =>
    `Started from ${browser} at ${time} (Cambodia time).\n\n<b>Code: ${code}</b>`,
  defaultBrowser: 'a browser',
  defaultCustomer: 'Customer',

  languagePicker: (current: Lang) =>
    `Current language: ${current === 'km' ? 'ខ្មែរ' : 'English'}\nChoose your language:`,
  languageSet: '✅ Language set to English.',
  langEnglishButton: '🇬🇧 English',
  langKhmerButton: '🇰🇭 ខ្មែរ',

  commandDescriptions: {
    shop: 'Open the store',
    orders: 'See my latest orders',
    profile: 'See my profile and delivered order count',
    language: 'Switch language (English / ខ្មែរ)',
    help: 'What this bot can do',
  } satisfies Record<BotCommand, string>,
  statusLabels: {
    PENDING: 'Pending',
    CONFIRMED: 'Confirmed',
    PACKED: 'Packed',
    SHIPPING: 'On the way',
    DELIVERED: 'Delivered',
    CANCELLED: 'Cancelled',
  } satisfies Record<string, string>,
};

const km: typeof en = {
  askContact: 'ចែករំលែកលេខទូរស័ព្ទរបស់អ្នកដើម្បីបន្ត។',
  shareButton: '📱 ចែករំលែកលេខទូរស័ព្ទរបស់ខ្ញុំ',
  expired: 'តំណផុតកំណត់ហើយ។ សូមចាប់ផ្ដើមម្ដងទៀតនៅលើគេហទំព័រ។',
  ownNumber: 'ប្រើប៊ូតុងដើម្បីចែករំលែកលេខទូរស័ព្ទផ្ទាល់ខ្លួនរបស់អ្នក។',
  alreadyRegistered:
    'លេខនេះមានគណនីរួចហើយ។ ចុច «បន្តជាមួយ Telegram» នៅលើគេហទំព័រដើម្បីចូល។',
  welcomeNew:
    'ស្វាគមន៍មកកាន់ Cambo Keyboard Supply! 👋\n\nចែករំលែកលេខទូរស័ព្ទដើម្បីបង្កើតគណនី។ យើងនឹងផ្ញើតំណចូលគណនីឱ្យអ្នក។',
  cannotVerify:
    'មិនអាចផ្ទៀងផ្ទាត់គណនីបានទេ។ ពិនិត្យលេខរបស់អ្នក ហើយព្យាយាមម្ដងទៀតនៅលើគេហទំព័រ។',
  phoneInUse: 'គណនីផ្សេងកំពុងប្រើលេខនេះ។',
  verified: '✅ បានផ្ទៀងផ្ទាត់លេខ។ សូមត្រឡប់ទៅគេហទំព័រ។',
  numberConfirmed: '✅ បានផ្ទៀងផ្ទាត់លេខ។',
  verifiedOpenLink: '✅ បានផ្ទៀងផ្ទាត់លេខ។ ចុចខាងក្រោមដើម្បីចូលគណនី។',
  loginDone: '✅ បានបញ្ជាក់ការចូលគណនី។ សូមត្រឡប់ទៅគេហទំព័រ។',
  loginBackToShop:
    '✅ បានបញ្ជាក់។ ត្រឡប់ទៅផ្ទាំងហាង ឬចុចខាងក្រោមដើម្បីបើកហាងក្នុង Telegram។',
  loginAskConfirm: 'ចុច «ចូលគណនី» នៅលើសារខាងលើ។',
  loginDeclined: 'បានបោះបង់ការចូលគណនី។',
  loginExpired: 'សំណើចូលគណនីផុតកំណត់ហើយ។ សូមចាប់ផ្ដើមម្ដងទៀតនៅលើគេហទំព័រ។',
  loginNotYours: 'សំណើនេះសម្រាប់គណនី Telegram ផ្សេង។',
  loginAskPhone: 'ចែករំលែកលេខទូរស័ព្ទដើម្បីចូលគណនី ឬបង្កើតគណនី។',
  phoneLinkedElsewhere:
    'លេខនេះភ្ជាប់នឹងគណនី Telegram ផ្សេង។ សូមទាក់ទងហាង។',
  logInButton: '✅ ចូលគណនី',
  notMeButton: '🚫 មិនមែនខ្ញុំទេ',
  unknownMessage: 'សូមអរគុណសម្រាប់សាររបស់អ្នក! ខ្ញុំជាបូតស្វ័យប្រវត្តិ ដូច្នេះមិនអាចឆ្លើយសំណួរបានទេ។',
  useCommands:
    'ប្រើ /shop ដើម្បីបើកហាង, /orders សម្រាប់ការបញ្ជាទិញចុងក្រោយ, /profile សម្រាប់គណនីរបស់អ្នក, /language ដើម្បីប្ដូរភាសា ឬ /help។',
  messageUsButton: '💬 ផ្ញើសារមកយើង',
  invalidPhone: 'លេខទូរស័ព្ទមិនត្រឹមត្រូវ។',
  askLocation:
    'សូមចុចប៊ូតុងខាងក្រោម ដើម្បីចែករំលែកទីតាំងដឹកជញ្ជូន។ អ្នកក៏អាចផ្ញើទីតាំងផ្សេងទៀតពីម៉ឺនុយ 📎 → Location។ (Telegram លើកុំព្យូទ័រមិនអាចផ្ញើទីតាំងបានទេ៖ សូមប្រើទូរស័ព្ទ ឬចុច “ប្រើទីតាំងរបស់ខ្ញុំ” នៅទំព័រទូទាត់។)',
  locationUnsupported:
    'កម្មវិធី Telegram របស់អ្នកមិនអាចផ្ញើទីតាំងបានទេ (Telegram លើកុំព្យូទ័រមិនអាចផ្ញើបាន)។ សូមបើក Telegram លើទូរស័ព្ទ ឬត្រឡប់ទៅទំព័រទូទាត់ ហើយចុច “ប្រើទីតាំងរបស់ខ្ញុំ” ឬអូសម្ជុលលើផែនទី។',
  shareLocationButton: '📍 ចែករំលែកទីតាំងរបស់ខ្ញុំ',
  locationSaved: '✅ ទទួលបានទីតាំងរបស់អ្នកហើយ! សូមត្រឡប់ទៅទំព័រទូទាត់៖ ថ្លៃដឹកជញ្ជូនត្រូវបានធ្វើបច្ចុប្បន្នភាព។',
  backToCheckout: 'សូមចុចប៊ូតុងដើម្បីត្រឡប់ទៅទំព័រទូទាត់។ ទីតាំងរបស់អ្នកនៅទីនោះរួចហើយ។',
  backToCheckoutButton: '🛒 ត្រឡប់ទៅទូទាត់',
  locationNotYours:
    'តំណនេះសម្រាប់គណនី Cambo Keyboard Supply ផ្សេងទៀត។ សូមបើកទំព័រទូទាត់លើគេហទំព័រ ហើយព្យាយាមម្ដងទៀត។',
  noLocationRequest:
    'សូមបើកទំព័រទូទាត់លើគេហទំព័រ Cambo Keyboard Supply ហើយចុច “ចែករំលែកទីតាំងក្នុង Telegram” ជាមុនសិន។',

  openShopButton: '🛒 បើក Cambo Keyboard Supply',
  backToShopButton: '🛒 ត្រឡប់ទៅហាង',
  helpTitle: 'បូត Cambo Keyboard Supply',
  helpFooter: 'យើងនឹងផ្ញើសារមកទីនេះ ពេលការបញ្ជាទិញរបស់អ្នកត្រូវបានបញ្ជាក់ កំពុងដឹកជញ្ជូន និងបានដឹកដល់។',
  haveQuestion: 'មានសំណួរមែនទេ?',
  contactMessageUs: (handle: string) => `💬 ផ្ញើសារមកយើង៖ @${handle}`,
  contactCall: (phone: string) => `📞 ទូរស័ព្ទ៖ ${phone}`,
  welcomeBack: (name: string) => `សូមស្វាគមន៍ការត្រឡប់មកវិញ, ${name}! 👋`,
  shopPrompt: 'សូមចុចខាងក្រោមដើម្បីបើកហាង។',
  shopLink: (url: string) => `ទិញទំនិញនៅ ${url}`,
  profile: (name: string, telegramUserId: number, deliveredOrders: number) =>
    `ប្រវត្តិរូប Cambo Keyboard Supply របស់អ្នក\n\nឈ្មោះ៖ ${name}\nលេខសម្គាល់អ្នកប្រើ Telegram៖ ${telegramUserId}\nការបញ្ជាទិញដែលបានដឹកដល់សរុប៖ ${deliveredOrders}`,
  profileNoAccount:
    'មិនមានប្រវត្តិរូបហាងទេ។ អតិថិជនថ្មីអាចប្រើ /start ដើម្បីបង្កើតគណនី។',
  ordersNoAccount: (signupUrl: string) => `បង្កើតគណនីដើម្បីមើលការបញ្ជាទិញ។\n${signupUrl}`,
  ordersEmpty: (shopUrl: string) => `អ្នកមិនទាន់បានបញ្ជាទិញអ្វីនៅឡើយទេ។ ចាប់ផ្ដើមនៅទីនេះ៖ ${shopUrl}`,
  ordersTapPrompt: 'ការបញ្ជាទិញចុងក្រោយរបស់អ្នក។ ចុចមួយដើម្បីបើក៖',
  ordersHeader: 'ការបញ្ជាទិញចុងក្រោយរបស់អ្នក៖',
  ordersDetails: (url: string) => `ព័ត៌មានលម្អិត៖ ${url}`,
  loginTitle: (name: string) => `ចូលគណនី Cambo Keyboard Supply ជា ${name}?`,
  loginOnlyIfYou: 'បញ្ជាក់តែបើអ្នកបានចាប់ផ្ដើមចូលគណនីនេះ។',
  loginContext: (browser: string, time: string, code: string) =>
    `បានចាប់ផ្ដើមពី ${browser} នៅម៉ោង ${time} (ម៉ោងកម្ពុជា)។\n\n<b>លេខកូដ៖ ${code}</b>`,
  defaultBrowser: 'កម្មវិធីរុករក',
  defaultCustomer: 'អតិថិជន',

  languagePicker: (current: Lang) =>
    `ភាសាបច្ចុប្បន្ន៖ ${current === 'km' ? 'ខ្មែរ' : 'English'}\nសូមជ្រើសរើសភាសារបស់អ្នក៖`,
  languageSet: '✅ បានប្ដូរភាសាទៅជា ខ្មែរ រួចរាល់។',
  langEnglishButton: '🇬🇧 English',
  langKhmerButton: '🇰🇭 ខ្មែរ',

  commandDescriptions: {
    shop: 'បើកហាង',
    orders: 'មើលការបញ្ជាទិញចុងក្រោយរបស់ខ្ញុំ',
    profile: 'មើលប្រវត្តិរូប និងចំនួនការបញ្ជាទិញដែលបានដឹកដល់',
    language: 'ប្ដូរភាសា (English / ខ្មែរ)',
    help: 'អ្វីដែលបូតនេះអាចធ្វើបាន',
  },
  statusLabels: {
    PENDING: 'កំពុងរង់ចាំ',
    CONFIRMED: 'បានបញ្ជាក់',
    PACKED: 'បានវេចខ្ចប់',
    SHIPPING: 'កំពុងដឹកជញ្ជូន',
    DELIVERED: 'បានដឹកដល់',
    CANCELLED: 'បានបោះបង់',
  },
};

export const BOT_TEXT = en;

export const botStrings = (lang: Lang) => (lang === 'km' ? km : en);

export const shareLocationLabels: readonly string[] = [en.shareLocationButton, km.shareLocationButton];

export function parseLangArg(raw?: string): Lang | null {
  const s = raw?.trim().toLowerCase();
  if (!s) return null;
  if (s === 'en' || s === 'eng' || s === 'english') return 'en';
  if (s === 'km' || s === 'kh' || s === 'khmer' || s === 'ខ្មែរ') return 'km';
  return null;
}

export async function getTelegramLang(prisma: PrismaClient, telegramUserId: number): Promise<Lang> {
  const row = await prisma.telegramPreference.findUnique({
    where: { telegramUserId: BigInt(telegramUserId) },
    select: { lang: true },
  });
  const parsed = langSchema.safeParse(row?.lang);
  return parsed.success ? parsed.data : 'en';
}

export async function setTelegramLang(
  prisma: PrismaClient,
  telegramUserId: number,
  lang: Lang,
): Promise<Lang> {
  await prisma.telegramPreference.upsert({
    where: { telegramUserId: BigInt(telegramUserId) },
    create: { telegramUserId: BigInt(telegramUserId), lang },
    update: { lang },
  });
  return lang;
}

export function commandLines(lang: Lang): string[] {
  const s = botStrings(lang);
  return BOT_COMMANDS.map((c) => `/${c.command} — ${s.commandDescriptions[c.command]}`);
}

export function languageKeyboard(current: Lang) {
  return {
    inline_keyboard: [
      [
        { text: `${current === 'en' ? '✓ ' : ''}${en.langEnglishButton}`, callback_data: 'lang:en' },
        { text: `${current === 'km' ? '✓ ' : ''}${en.langKhmerButton}`, callback_data: 'lang:km' },
      ],
    ],
  };
}
