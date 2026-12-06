// Records the test environment alongside every benchmark result, so numbers
// are never separated from the machine/browser/settings that produced them.
//
// Browsers deliberately hide most hardware details. The CPU model is not
// available at all, and RAM (navigator.deviceMemory, Chromium only) is
// rounded and capped at 8 GB. Fields the browser cannot provide are marked
// so they can be filled in by hand in NUMBERS.md.

export interface EnvironmentInfo {
  browser: string;
  os: string;
  userAgent: string;
  logicalCpuCores: number | 'unknown';
  /** Approximate GB, Chromium only (rounded, max 8). */
  deviceMemoryGb: number | 'unknown';
  viewport: string;
  devicePixelRatio: number;
  canvasBackingStore: string;
  build: 'development' | 'production';
}

function detectBrowser(ua: string): string {
  const patterns: Array<[string, RegExp]> = [
    ['Chrome (headless)', /HeadlessChrome\/([\d.]+)/], // automated runs: label them clearly
    ['Edge', /Edg\/([\d.]+)/],
    ['Firefox', /Firefox\/([\d.]+)/],
    ['Chrome', /Chrome\/([\d.]+)/],
    ['Safari', /Version\/([\d.]+).*Safari/],
  ];
  for (const [name, regex] of patterns) {
    const match = ua.match(regex);
    if (match) return `${name} ${match[1]}`;
  }
  return 'unknown';
}

function detectOs(ua: string): string {
  if (/Windows NT/.test(ua)) return 'Windows';
  if (/Mac OS X/.test(ua)) return 'macOS';
  if (/Android/.test(ua)) return 'Android';
  if (/iPhone|iPad/.test(ua)) return 'iOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'unknown';
}

export function collectEnvironment(canvas: HTMLCanvasElement): EnvironmentInfo {
  const ua = navigator.userAgent;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return {
    browser: detectBrowser(ua),
    os: detectOs(ua),
    userAgent: ua,
    logicalCpuCores: navigator.hardwareConcurrency || 'unknown',
    deviceMemoryGb: memory ?? 'unknown',
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    devicePixelRatio: window.devicePixelRatio,
    canvasBackingStore: `${canvas.width}x${canvas.height}`,
    build: import.meta.env.PROD ? 'production' : 'development',
  };
}

/**
 * JS heap size in MB, or null. performance.memory is non-standard
 * (Chromium only) and coarse, so it is supporting evidence only. The
 * plan says to use DevTools Memory tools for real memory analysis.
 */
export function heapUsedMb(): number | null {
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  return memory ? Math.round((memory.usedJSHeapSize / 1048576) * 10) / 10 : null;
}
