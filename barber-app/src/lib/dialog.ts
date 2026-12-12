import { Alert, Platform } from 'react-native';
import { tr } from './i18n';

// הודעות ואישורים שעובדים גם באפליקציה וגם בדפדפן (Alert לא עובד באתר)

export function notify(title: string, message?: string) {
  title = tr(title); message = message && tr(message);
  if (Platform.OS === 'web') window.alert(message ? `${title}\n\n${message}` : title);
  else Alert.alert(title, message);
}

export function ask(title: string, message: string, yes = 'כן', no = 'לא'): Promise<boolean> {
  title = tr(title); message = tr(message); yes = tr(yes); no = tr(no);
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: no, style: 'cancel', onPress: () => resolve(false) },
      { text: yes, style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}
