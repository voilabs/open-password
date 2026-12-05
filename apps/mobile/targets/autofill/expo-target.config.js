/**
 * iOS AutoFill Credential Provider uzantısı (@bacons/apple-targets).
 * Uygulamayla aynı App Group (şifreli anlık görüntü) ve aynı paylaşılan Keychain grubunu
 * (Secure Enclave anahtar blob'u) kullanır. Kimlikler app.json → ios.entitlements'tan gelir.
 */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'credentials-provider',
  name: 'OpenPasswordAutofill',
  displayName: 'Open Password',
  bundleIdentifier: '.autofill',
  deploymentTarget: '16.4',
  icon: '../../assets/icon.png',
  frameworks: ['AuthenticationServices', 'LocalAuthentication', 'CryptoKit', 'SwiftUI'],
  colors: { $accent: { color: '#6228E8', darkColor: '#8A60FF' } },
  entitlements: {
    'com.apple.developer.authentication-services.autofill-credential-provider': true,
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
    'keychain-access-groups': config.ios.entitlements['keychain-access-groups'],
  },
});
