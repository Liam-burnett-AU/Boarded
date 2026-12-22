export const clockIn = (timeZone: string, epochSeconds: number) =>
  new Intl.DateTimeFormat('en-AU', { timeZone, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' })
    .format(epochSeconds * 1000);
