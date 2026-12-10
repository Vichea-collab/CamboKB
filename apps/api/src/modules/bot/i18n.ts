import { BOT_COMMANDS, langSchema, type Lang } from '@cambo/shared';
import type { PrismaClient } from '@prisma/client';

type BotCommand = (typeof BOT_COMMANDS)[number]['command'];

const en = {
  askContact: 'Tap the button below to share your phone number with Cambo Keyboard Supply.',
  shareButton: '📱 Share my phone number',
  expired: 'This link has expired. Please start again on the website.',
  ownNumber: 'Please share your own phone number using the button.',
  alreadyRegistered:
    'This number already has an account. On the website, tap Continue with Telegram to log in.',
  welcomeNew:
    'Welcome to Cambo Keyboard Supply! 👋\n\nTo create your account, tap the button below to share your phone number. Then we send you a link that logs you in.',
  cannotVerify:
    "We couldn't verify this account. Please check the number and try again on the website.",
  phoneInUse: 'This number is already used by another account.',
  verified: '✅ Verified! Go back to the website to continue.',
  verifiedOpenLink: '✅ Verified! Tap the button to open Cambo Keyboard Supply. You will be logged in.',
  loginDone: '✅ Done! Go back to the website: you are logged in.',
  loginBackToShop:
    '✅ Confirmed. Return to the shop tab you started from, or tap below to open the shop in Telegram.',
  loginAskConfirm: 'Tap ✅ Log me in on the message above to continue.',
  loginDeclined: 'Okay, nobody was logged in. If this was not you, you can ignore it.',
  loginExpired: 'This login request has expired. Please start again on the website.',
  loginNotYours: 'This login request is for a different Telegram account.',
  loginAskPhone:
    'Share your phone number with the button below to link this Telegram to Cambo Keyboard Supply and log in.',
  phoneLinkedElsewhere:
    'That phone number belongs to an account linked to a different Telegram account. Please contact the shop.',
  logInButton: '✅ Log me in',
  notMeButton: '🚫 Not me',
  unknownMessage: "Thanks for your message! I'm an automatic bot, so I can't answer questions.",
  useCommands:
    'Use /shop to open the store, /orders for your latest orders, /profile for your account, /language to switch language, or /help.',
  messageUsButton: '💬 Message us',
  invalidPhone: "That phone number doesn't look valid.",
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
  profileNoAccount:
    'This Telegram account has no active Cambo Keyboard Supply profile. New customers can use /start to create an account.',
  ordersNoAccount: (signupUrl: string) =>
    `You don't have an account yet. Create one here: ${signupUrl}`,
  ordersEmpty: (shopUrl: string) => `You haven't ordered anything yet. Start here: ${shopUrl}`,
  ordersTapPrompt: 'Your latest orders. Tap one to open it:',
  ordersHeader: 'Your latest orders:',
  ordersDetails: (url: string) => `Details: ${url}`,
  loginTitle: (name: string) => `Log in to Cambo Keyboard Supply as ${name}?`,
  loginOnlyIfYou: 'Only tap if you are doing this right now.',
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
  askContact: 'សូមចុចប៊ូតុងខាងក្រោម ដើម្បីចែករំលែកលេខទូរស័ព្ទរបស់អ្នកជាមួយ Cambo Keyboard Supply។',
  shareButton: '📱 ចែករំលែកលេខទូរស័ព្ទរបស់ខ្ញុំ',
  expired: 'តំណនេះផុតកំណត់ហើយ។ សូមចាប់ផ្ដើមម្ដងទៀតនៅលើគេហទំព័រ។',
  ownNumber: 'សូមចែករំលែកលេខទូរស័ព្ទផ្ទាល់ខ្លួនរបស់អ្នកដោយប្រើប៊ូតុង។',
  alreadyRegistered:
    'លេខទូរស័ព្ទនេះមានគណនីរួចហើយ។ នៅលើគេហទំព័រ សូមចុច “បន្តជាមួយ Telegram” ដើម្បីចូល។',
  welcomeNew:
    'សូមស្វាគមន៍មកកាន់ Cambo Keyboard Supply! 👋\n\nដើម្បីបង្កើតគណនី សូមចុចប៊ូតុងខាងក្រោម ដើម្បីចែករំលែកលេខទូរស័ព្ទរបស់អ្នក។ បន្ទាប់មក យើងនឹងផ្ញើតំណសម្រាប់ចូលគណនីឱ្យអ្នក។',
  cannotVerify:
    'យើងមិនអាចផ្ទៀងផ្ទាត់គណនីនេះបានទេ។ សូមពិនិត្យលេខទូរស័ព្ទ ហើយព្យាយាមម្ដងទៀតនៅលើគេហទំព័រ។',
  phoneInUse: 'លេខទូរស័ព្ទនេះកំពុងត្រូវបានប្រើដោយគណនីផ្សេងទៀតរួចហើយ។',
  verified: '✅ បានផ្ទៀងផ្ទាត់! សូមត្រឡប់ទៅគេហទំព័រដើម្បីបន្ត។',
  verifiedOpenLink:
    '✅ បានផ្ទៀងផ្ទាត់! សូមចុចប៊ូតុងខាងក្រោម ដើម្បីបើក Cambo Keyboard Supply។ អ្នកនឹងត្រូវបានចូលគណនី។',
  loginDone: '✅ រួចរាល់! សូមត្រឡប់ទៅគេហទំព័រ៖ អ្នកបានចូលគណនីហើយ។',
  loginBackToShop:
    '✅ បានបញ្ជាក់។ សូមត្រឡប់ទៅផ្ទាំងហាងដែលអ្នកបានចាប់ផ្ដើម ឬចុចខាងក្រោមដើម្បីបើកហាងក្នុង Telegram។',
  loginAskConfirm: 'សូមចុច ✅ Log me in នៅលើសារខាងលើដើម្បីបន្ត។',
  loginDeclined: 'បាទ/ចាស មិនមាននរណាចូលគណនីទេ។ ប្រសិនបើមិនមែនជាអ្នក អ្នកអាចមិនអើពើបាន។',
  loginExpired: 'សំណើចូលគណនីនេះផុតកំណត់ហើយ។ សូមចាប់ផ្ដើមម្ដងទៀតនៅលើគេហទំព័រ។',
  loginNotYours: 'សំណើចូលគណនីនេះសម្រាប់គណនី Telegram ផ្សេងទៀត។',
  loginAskPhone:
    'សូមចែករំលែកលេខទូរស័ព្ទជាមួយប៊ូតុងខាងក្រោម ដើម្បីភ្ជាប់ Telegram នេះទៅ Cambo Keyboard Supply និងចូលគណនី។',
  phoneLinkedElsewhere:
    'លេខទូរស័ព្ទនោះជាកម្មសិទ្ធិរបស់គណនីដែលភ្ជាប់ទៅ Telegram ផ្សេងទៀត។ សូមទាក់ទងមកហាង។',
  logInButton: '✅ ចូលគណនី',
  notMeButton: '🚫 មិនមែនខ្ញុំទេ',
  unknownMessage: 'សូមអរគុណសម្រាប់សាររបស់អ្នក! ខ្ញុំជាបូតស្វ័យប្រវត្តិ ដូច្នេះមិនអាចឆ្លើយសំណួរបានទេ។',
  useCommands:
    'ប្រើ /shop ដើម្បីបើកហាង, /orders សម្រាប់ការបញ្ជាទិញចុងក្រោយ, /profile សម្រាប់គណនីរបស់អ្នក, /language ដើម្បីប្ដូរភាសា ឬ /help។',
  messageUsButton: '💬 ផ្ញើសារមកយើង',
  invalidPhone: 'លេខទូរស័ព្ទនោះមើលទៅមិនត្រឹមត្រូវទេ។',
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
    'គណនី Telegram នេះមិនមានប្រវត្តិរូប Cambo Keyboard Supply ដែលកំពុងប្រើប្រាស់ទេ។ អតិថិជនថ្មីអាចប្រើ /start ដើម្បីបង្កើតគណនី។',
  ordersNoAccount: (signupUrl: string) => `អ្នកមិនទាន់មានគណនីនៅឡើយទេ។ បង្កើតគណនីនៅទីនេះ៖ ${signupUrl}`,
  ordersEmpty: (shopUrl: string) => `អ្នកមិនទាន់បានបញ្ជាទិញអ្វីនៅឡើយទេ។ ចាប់ផ្ដើមនៅទីនេះ៖ ${shopUrl}`,
  ordersTapPrompt: 'ការបញ្ជាទិញចុងក្រោយរបស់អ្នក។ ចុចមួយដើម្បីបើក៖',
  ordersHeader: 'ការបញ្ជាទិញចុងក្រោយរបស់អ្នក៖',
  ordersDetails: (url: string) => `ព័ត៌មានលម្អិត៖ ${url}`,
  loginTitle: (name: string) => `ចូលគណនី Cambo Keyboard Supply ជា ${name}?`,
  loginOnlyIfYou: 'សូមចុចតែក្នុងករណីអ្នកកំពុងធ្វើរឿងនេះឥឡូវនេះប៉ុណ្ណោះ។',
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
