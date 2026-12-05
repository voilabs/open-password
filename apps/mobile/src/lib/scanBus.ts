/** QR tarama ekranından düzenleyiciye sonuç taşımak için basit tek seferlik kanal. */
let listener: ((v: string) => void) | null = null;
export const onScan = (fn: (v: string) => void) => {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
};
export const emitScan = (v: string) => listener?.(v);
