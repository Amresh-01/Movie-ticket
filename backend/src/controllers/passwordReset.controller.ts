import { randomInt, randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcrypt';
import db from '../utils/db';
import { config } from '../config/env';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { sendResetEmail } from '../services/resetEmail';

const minute = 60000;
function enabled() {
  if (!config.passwordResetEnabled) throw new ApiError(503, 'Password reset is temporarily unavailable', [], 'RESET_UNAVAILABLE');
}
export function resetDigest(userId: string, generation: string, code: string): string {
  return createHmac('sha256', config.resetOtpSecret).update(`password-reset:${userId}:${generation}:${code}`).digest('hex');
}

export const requestPasswordReset = asyncHandler(async (req, res) => {
  enabled();
  const email: string = req.body.email;
  const challenge = await db.$transaction(async tx => {
    const users = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "User" WHERE email=${email} FOR UPDATE`;
    if (!users.length) return null;
    const userId = users[0].id;
    const previous = await tx.passwordReset.findUnique({ where: { userId } });
    const now = new Date();
    if (previous && (now.getTime() - previous.lastSentAt.getTime() < minute ||
      (now.getTime() - previous.sendWindowStart.getTime() < 60 * minute && previous.sentCount >= 3))) return null;
    let code: string;
    do { code = randomInt(0, 1000000).toString().padStart(6, '0'); }
    while (previous && resetDigest(userId, previous.generation, code) === previous.codeDigest);
    const generation = randomUUID();
    const freshWindow = !previous || now.getTime() - previous.sendWindowStart.getTime() >= 60 * minute;
    const data = { codeDigest: resetDigest(userId, generation, code), generation, failedAttempts: 0,
      expiresAt: new Date(now.getTime() + 10 * minute), lastSentAt: now,
      sendWindowStart: freshWindow ? now : previous.sendWindowStart, sentCount: freshWindow ? 1 : previous.sentCount + 1 };
    await tx.passwordReset.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    return { userId, generation, code };
  });
  if (challenge) {
    try { await sendResetEmail(email, challenge.code, challenge.generation); }
    catch {
      await db.passwordReset.updateMany({ where: { userId: challenge.userId, generation: challenge.generation }, data: { expiresAt: new Date(0), codeDigest: '' } });
      console.error('Password reset delivery failed');
    }
  }
  // Same envelope for absent accounts, cooldown, sending cap and delivery failure.
  res.status(202).json(new ApiResponse(202, { retryAfterSeconds: 60 }, 'If an account exists and sending is permitted, a code will arrive. Check spam too.'));
});

export const resetPassword = asyncHandler(async (req, res) => {
  enabled();
  const { email, code, password } = req.body as { email: string; code: string; password: string };
  // Hash before taking the lock; all syntactically valid attempts do the same work.
  const passwordHash = await bcrypt.hash(password, 12);
  const accepted = await db.$transaction(async tx => {
    const users = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "User" WHERE email=${email} FOR UPDATE`;
    if (!users.length) return false;
    const userId = users[0].id;
    const challenge = await tx.passwordReset.findUnique({ where: { userId } });
    if (!challenge || challenge.failedAttempts >= 5 || challenge.expiresAt.getTime() <= Date.now()) return false;
    const actual = Buffer.from(resetDigest(userId, challenge.generation, code), 'hex');
    const expected = Buffer.from(challenge.codeDigest, 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(actual, expected)) {
      await tx.passwordReset.update({ where: { userId }, data: { failedAttempts: { increment: 1 } } });
      return false; // Commit the attempt counter before returning a 4xx.
    }
    await tx.user.update({ where: { id: userId }, data: { passwordHash, authVersion: { increment: 1 } } });
    // Keep the sending budget; invalidate the code atomically with the password.
    await tx.passwordReset.update({ where: { userId }, data: { codeDigest: '', expiresAt: new Date(0), failedAttempts: 5 } });
    return true;
  });
  if (!accepted) throw new ApiError(400, 'Code is invalid or expired. Request a new code.', [], 'RESET_CODE_INVALID');
  res.json(new ApiResponse(200, {}, 'Password changed. Sign in with your new password.'));
});
