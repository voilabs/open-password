// Web Crypto (crypto.subtle + getRandomValues): dev build'de native (react-native-quick-crypto),
// Expo Go'da native modül olmadığından saf JS yedeği (yavaş ama aynı format).
import { setArgon2idImpl } from '@core/crypto';
import { installJsCrypto } from './lib/jsCrypto';

export let cryptoBackend: 'native' | 'js' = 'native';
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const qc = require('react-native-quick-crypto');
  qc.install();
  // Argon2id: Hermes'te saf JS sürümü çok yavaş; native (OpenSSL) sürümü aynı RFC 9106 çıktısını verir.
  if (typeof qc.argon2 === 'function') {
    setArgon2idImpl(
      (password, salt, cost, dkLen) =>
        new Promise((resolve, reject) => {
          qc.argon2(
            'argon2id',
            {
              message: password,
              nonce: salt,
              parallelism: cost.parallelism,
              memory: cost.memory,
              passes: cost.iterations,
              tagLength: dkLen,
            },
            (err: Error | null, out: Uint8Array) => (err ? reject(err) : resolve(new Uint8Array(out))),
          );
        }),
    );
  }
} catch {
  cryptoBackend = 'js';
  installJsCrypto();
}
