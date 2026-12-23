import { createHmac, timingSafeEqual } from 'node:crypto';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { config } from '../config/env';
import db from '../utils/db';
import { ApiError } from '../utils/ApiError';
import { sendTicketEmail } from './resetEmail';

function sign(id: string) {
  return createHmac('sha256', config.jwtSecret).update('cinespot:ticket:v1:' + id).digest('base64url');
}

async function lookup(id: string, userId?: string) {
  const booking = await db.booking.findFirst({
    where: { id, userId },
    include: {
      user: { select: { email: true } },
      snapshots: { select: { label: true } },
      show: { include: { screen: true, movie: true } },
    },
  });
  if (!booking) throw new ApiError(404, 'Ticket not found');
  if (booking.status !== 'CONFIRMED' || booking.show.endTime.getTime() <= Date.now()) {
    throw new ApiError(409, 'Ticket is no longer valid');
  }
  const { show } = booking;
  const details = {
    movie: show.movie.title, screen: show.screen.name,
    seats: booking.snapshots.map(s => s.label),
    when: show.startTime.toLocaleString('en-IN', {
      timeZone: show.screen.timeZone, day: 'numeric', month: 'short', year: 'numeric',
      hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    }),
    amount: booking.totalAmount.toFixed(2),
  };
  return { details, email: booking.user.email };
}

export async function verifyPass(code: unknown) {
  if (typeof code !== 'string' || !/^[a-f0-9-]{36}\.[\w-]{43}$/.test(code)) throw new ApiError(400, 'Invalid ticket');
  const [id, signature] = code.split('.');
  if (!timingSafeEqual(Buffer.from(sign(id)), Buffer.from(signature))) throw new ApiError(400, 'Invalid ticket');
  return (await lookup(id)).details;
}

export async function issuePass(id: string, userId: string) {
  const { details, email } = await lookup(id, userId);
  const code = id + '.' + sign(id);
  const png = await QRCode.toBuffer(config.ticketOrigin + '/verify-ticket#' + code, { width: 420, margin: 4 });
  const doc = new PDFDocument({ size: 'A5', margin: 32 });
  const pdf = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });
  doc.rect(0, 0, 420, 595).fill('#211b17');
  doc.fillColor('#f0c088').fontSize(15).text('CineSpot   /   SIMULATED PAYMENT', 32, 32);
  doc.fillColor('#fff6e5').font('Times-Roman').fontSize(25)
    .text(details.movie, 32, 72, { height: 64, ellipsis: true });
  doc.font('Helvetica').fontSize(13).text(details.when, 32, 147)
    .text(details.screen, 32, 174, { height: 35, ellipsis: true })
    .text('Seats   ' + details.seats.join(', '), 32, 218)
    .text('Total   INR ' + details.amount, 32, 250);
  doc.image(png, 113, 288, { width: 194 });
  doc.fontSize(10).text('Scan for staff verification', 32, 500, { align: 'center' })
    .text(id, 32, 526, { align: 'center' });
  doc.end();
  return { code, png, pdf: await pdf, email, details };
}

export async function emailPass(id: string, userId: string) {
  const { email, pdf, details } = await issuePass(id, userId);
  await sendTicketEmail(email, id, pdf, [
    'Your CineSpot booking is confirmed (simulated payment).', details.movie, details.when, details.screen,
    'Seats: ' + details.seats.join(', '), 'Total: INR ' + details.amount, 'Your QR ticket is attached.',
  ].join('\n'));
}
