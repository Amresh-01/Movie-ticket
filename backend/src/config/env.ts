import dotenv from 'dotenv';
dotenv.config();

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const corsOrigins = required('CORS_ALLOWED_ORIGINS').split(',').map((value) => {
  const origin = value.trim();
  const url = URL.canParse(origin) ? new URL(origin) : null;
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
    throw new Error('CORS_ALLOWED_ORIGINS must contain comma-separated HTTP(S) origins');
  }
  return origin;
});

const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? '0');
if (!Number.isSafeInteger(trustProxyHops) || trustProxyHops < 0) {
  throw new Error('TRUST_PROXY_HOPS must be a non-negative integer');
}

export const config = {
  ticketOrigin: process.env.TICKET_ORIGIN || corsOrigins[0],
  ticketEmailEnabled: process.env.TICKET_EMAIL_ENABLED === 'true',
  passwordResetEnabled: process.env.PASSWORD_RESET_ENABLED === 'true',
  resetOtpSecret: process.env.RESET_OTP_SECRET || '',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleRefreshToken: process.env.GOOGLE_REFRESH_TOKEN || '',
  emailFromAddress: process.env.EMAIL_FROM_ADDRESS || '',
  emailFromName: process.env.EMAIL_FROM_NAME || 'CineSpot',
  port: parseInt(process.env.PORT || '5000', 10),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  databaseUrl: required('DATABASE_URL'),
  corsOrigins,
  trustProxyHops,
  nodeEnv: process.env.NODE_ENV || 'development',
  cloudinaryUrl: process.env.CLOUDINARY_URL || '',
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || '',
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || '',
};

if (config.passwordResetEnabled && (!config.googleClientId || !config.googleClientSecret || !config.googleRefreshToken ||
  !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(config.emailFromAddress) || config.resetOtpSecret.length < 32)) {
  throw new Error('Password reset requires Gmail OAuth credentials, EMAIL_FROM_ADDRESS and RESET_OTP_SECRET (at least 32 characters)');
}

if (!corsOrigins.includes(config.ticketOrigin)) throw new Error('TICKET_ORIGIN must be an allowed frontend origin');
if (config.ticketEmailEnabled && (!config.googleClientId || !config.googleClientSecret || !config.googleRefreshToken ||
  !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(config.emailFromAddress))) {
  throw new Error('Ticket email requires Gmail OAuth credentials and EMAIL_FROM_ADDRESS');
}
