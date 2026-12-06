import { useEffect, useRef, useState } from 'react';
interface Props { expiresAt: string; onExpire: () => void }
export function CountdownTimer({ expiresAt, onExpire }: Props) {
  const [now, setNow] = useState(Date.now);
  const notified = useRef(false);
  const callback = useRef(onExpire);
  callback.current = onExpire;
  useEffect(() => { notified.current = false; setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(timer); }, [expiresAt]);
  const remaining = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
  useEffect(() => {
    if (remaining === 0 && !notified.current) { notified.current = true; callback.current(); }
  }, [remaining]);
  return <span className="hold-clock" role="timer" aria-label="Time remaining on your hold">
    Hold ends in {Math.floor(remaining / 60).toString().padStart(2,'0')}:{(remaining % 60).toString().padStart(2,'0')}
  </span>;
}
