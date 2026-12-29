import {Alert, Platform} from 'react-native'

export function confirmColibri(
  title: string,
  message: string,
  confirmLabel = 'Confirm',
): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(
      typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`),
    )
  }
  const {promise, resolve} = Promise.withResolvers<boolean>()
  Alert.alert(title, message, [
    {text: 'Cancel', style: 'cancel', onPress: () => resolve(false)},
    {
      text: confirmLabel,
      style: 'destructive',
      onPress: () => resolve(true),
    },
  ])
  return promise
}
