Pod::Spec.new do |s|
  s.name           = 'OpAutofill'
  s.version        = '1.0.0'
  s.summary        = 'Open Password system autofill bridge'
  s.description    = 'Writes the encrypted autofill snapshot to the shared App Group and manages the Secure Enclave key.'
  s.license        = 'MIT'
  s.author         = 'Open Password'
  s.homepage       = 'https://github.com/'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
