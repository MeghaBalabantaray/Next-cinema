const DEVICE_ID_KEY = 'watchlist.deviceId';
const ONLINE_KEY = 'watchlist.mockOnline';
const FAIL_NEXT_KEY = 'watchlist.failNext';
const SERVER_KEY = 'watchlist.mockServer';

export function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export function isMockOnline(): boolean {
  return localStorage.getItem(ONLINE_KEY) !== 'false';
}

export function setMockOnline(value: boolean): void {
  localStorage.setItem(ONLINE_KEY, String(value));
}

export function shouldFailNext(): boolean {
  return localStorage.getItem(FAIL_NEXT_KEY) === 'true';
}

export function setFailNext(value: boolean): void {
  localStorage.setItem(FAIL_NEXT_KEY, String(value));
}

export function getServerSnapshot(): unknown {
  const raw = localStorage.getItem(SERVER_KEY);
  return raw ? JSON.parse(raw) : null;
}

export function setServerSnapshot(value: unknown): void {
  localStorage.setItem(SERVER_KEY, JSON.stringify(value));
}

export function resetLocalMeta(): void {
  localStorage.removeItem(SERVER_KEY);
  localStorage.removeItem(FAIL_NEXT_KEY);
  localStorage.setItem(ONLINE_KEY, 'true');
}
