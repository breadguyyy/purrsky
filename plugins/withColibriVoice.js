const {withAndroidManifest} = require('@expo/config-plugins')

const PERMISSIONS = [
  'android.permission.RECORD_AUDIO',
  'android.permission.CAMERA',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION',
]

module.exports = function withColibriVoice(config) {
  return withAndroidManifest(config, next => {
    const manifest = next.modResults.manifest
    const existing = new Set(
      (manifest['uses-permission'] ?? []).map(
        entry => entry.$['android:name'],
      ),
    )
    manifest['uses-permission'] = [
      ...(manifest['uses-permission'] ?? []),
      ...PERMISSIONS.filter(permission => !existing.has(permission)).map(
        permission => ({$: {'android:name': permission}}),
      ),
    ]
    return next
  })
}
