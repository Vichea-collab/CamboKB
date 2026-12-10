import type { LoginConfirmReply, LoginConfirmRequest } from '@cambo/shared';
import type { AppDeps } from '../../http/app';
import { botStrings, getTelegramLang } from './i18n';
import { loginReturnUrl } from './updates';

/**
 * Someone tapped "Sign in" or "Not me" under the sign-in message in Telegram. The notification service passes on
 * Telegram's own id of whoever pressed the button; only the Telegram account this request was opened by may answer,
 * and only while it is still waiting. Nothing else makes a login request VERIFIED for a linked account.
 */
export async function confirmLogin(
  deps: AppDeps,
  input: LoginConfirmRequest,
): Promise<LoginConfirmReply> {
  const { prisma } = deps;
  const s = botStrings(await getTelegramLang(prisma, input.telegramUserId));
  const reply = (outcome: LoginConfirmReply['outcome'], text: string) => ({ outcome, text });
  const request = await prisma.telegramAuthRequest.findUnique({ where: { id: input.requestId } });
  if (!request || request.purpose !== 'LOGIN') return reply('expired', s.loginExpired);
  const who = BigInt(input.telegramUserId);
  if (request.telegramUserId === null || request.telegramUserId !== who) {
    return reply('not_yours', s.loginNotYours);
  }
  const waiting = { id: request.id, purpose: 'LOGIN' as const, status: 'PENDING' as const, telegramUserId: who };

  if (input.decision === 'n') {
    await prisma.telegramAuthRequest.updateMany({ where: waiting, data: { status: 'EXPIRED' } });
    return reply('declined', s.loginDeclined);
  }

  // The account must still exist, be enabled, and still be linked to this very Telegram account.
  const user = request.userId ? await prisma.user.findUnique({ where: { id: request.userId } }) : null;
  if (!user || user.disabledAt || user.telegramUserId !== who) {
    await prisma.telegramAuthRequest.updateMany({ where: waiting, data: { status: 'EXPIRED' } });
    return reply('expired', s.cannotVerify);
  }
  const { count } = await prisma.telegramAuthRequest.updateMany({
    where: { ...waiting, expiresAt: { gt: new Date() } },
    data: { status: 'VERIFIED', verifiedAt: new Date() },
  });
  if (count !== 1) return reply('expired', s.loginExpired);
  const returnUrl = loginReturnUrl(deps);
  return {
    ...reply('confirmed', returnUrl ? s.loginBackToShop : s.loginDone),
    returnUrl,
    ...(returnUrl ? { returnLabel: s.backToShopButton } : {}),
  };
}
