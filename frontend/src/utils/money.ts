export function seatSubtotal(price: string, seats: number): string {
  const [rupees, fraction = ''] = price.split('.');
  const paise = BigInt(rupees + fraction.padEnd(2, '0')) * BigInt(seats);
  return (paise / 100n).toString() + '.' + (paise % 100n).toString().padStart(2, '0');
}
