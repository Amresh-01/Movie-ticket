export type BookingStep = 'movie' | 'show' | 'seats' | 'checkout' | 'confirmation';
interface Props { currentStep: BookingStep; movieTitle?: string; showTime?: string }
const steps: { key: BookingStep; label: string }[] = [
  { key: 'movie', label: 'Movie' }, { key: 'show', label: 'Showtime' },
  { key: 'seats', label: 'Seats' }, { key: 'checkout', label: 'Payment' }, { key: 'confirmation', label: 'Ticket' },
];
export function BookingProgressIndicator({ currentStep, movieTitle, showTime }: Props) {
  return <nav className="booking-progress" aria-label="Booking progress">
    <ol>{steps.map(step => <li key={step.key} aria-current={currentStep === step.key ? 'step' : undefined}>{step.label}</li>)}</ol>
    {movieTitle && <span>{movieTitle}{showTime ? ' · ' + showTime : ''}</span>}
  </nav>;
}
