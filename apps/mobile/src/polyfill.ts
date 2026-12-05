// Web Crypto (crypto.subtle + getRandomValues): dev build'de native (react-native-quick-crypto),
// Expo Go'da native modül olmadığından saf JS yedeği (yavaş ama aynı format).
import { installJsCrypto } from './lib/jsCrypto';

export let cryptoBackend: 'native' | 'js' = 'native';
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('react-native-quick-crypto').install();
} catch {
  cryptoBackend = 'js';
  installJsCrypto();
}
