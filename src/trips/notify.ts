/** Notifications from the app itself. A phone only allows these while the app is running. */
export const canNotify = () => typeof Notification !== 'undefined' && 'serviceWorker' in navigator;

export const notifying = () => canNotify() && Notification.permission === 'granted';

export async function askToNotify(): Promise<boolean> {
  if (!canNotify()) return false;
  return (await Notification.requestPermission()) === 'granted';
}

/** tag stops the same message being shown twice */
export async function notify(title: string, body: string, tag: string): Promise<void> {
  if (!notifying() || localStorage.getItem(`boarded:told:${tag}`)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return;
    localStorage.setItem(`boarded:told:${tag}`, '1');
    await registration.showNotification(title, { body, tag, icon: './icons/icon-192.png' });
  } catch (error) {
    console.warn('Notification not shown', error);
  }
}
