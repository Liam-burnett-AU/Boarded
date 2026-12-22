export interface Device {
  userAgent: string;
  maxTouchPoints: number;
  /** navigator.standalone, which only iOS sets */
  iosStandalone?: boolean;
  displayModeStandalone: boolean;
}

export function isStandalone(d: Device): boolean {
  return d.iosStandalone === true || d.displayModeStandalone;
}

export function isIOS(d: Device): boolean {
  if (/iPhone|iPad|iPod/.test(d.userAgent)) return true;
  // iPadOS reports itself as a Mac, but Macs have no touch screen
  return /Macintosh/.test(d.userAgent) && d.maxTouchPoints > 1;
}

/** The install guide is for iPhone and iPad browsers only, never the installed app. */
export function shouldShowInstallGuide(d: Device): boolean {
  return isIOS(d) && !isStandalone(d);
}

export function currentDevice(): Device {
  return {
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    iosStandalone: (navigator as Navigator & { standalone?: boolean }).standalone,
    displayModeStandalone: window.matchMedia('(display-mode: standalone)').matches,
  };
}
